import { opportunitiesConfig } from '../config/opportunities.config.js';
import { OpportunityRelationshipRepository, UnifiedSeoOpportunityRepository } from '../data/opportunity-repositories.js';
import { createUnifiedSeoOpportunity } from '../models/opportunities.js';
import { defaultOpportunitySourceAdapters } from '../opportunities/source-adapters.js';
import { OpportunitySourceAdapterRegistry } from '../opportunities/source-adapter-registry.js';
import { OpportunityFingerprintService } from '../opportunities/fingerprint-service.js';
import { OpportunityLifecycleService } from '../opportunities/lifecycle-service.js';
import { OpportunityExplanationService } from '../opportunities/explanation-service.js';

export class OpportunityService {
  constructor({ repositories = {}, taskService, domainEventService, adapterRegistry, config = opportunitiesConfig } = {}) {
    this.opportunityRepository = repositories.opportunityRepository || repositories.unifiedSeoOpportunities || new UnifiedSeoOpportunityRepository();
    this.relationshipRepository = repositories.relationshipRepository || repositories.opportunityRelationships || new OpportunityRelationshipRepository();
    this.taskService = taskService || null;
    this.domainEventService = domainEventService || null;
    this.adapterRegistry = adapterRegistry || new OpportunitySourceAdapterRegistry({ adapters: defaultOpportunitySourceAdapters() });
    this.fingerprintService = new OpportunityFingerprintService();
    this.lifecycleService = new OpportunityLifecycleService();
    this.explanationService = new OpportunityExplanationService();
    this.config = config;
  }

  async scanSources(sources = [], context = {}, options = {}) {
    const limit = Math.min(Number(options.limit || this.config.scanLimit), this.config.scanLimit);
    const stats = { sourcesExamined: 0, eligibleCandidates: 0, ineligibleCandidates: 0, unsupportedSources: 0, duplicatesPrevented: 0, opportunitiesCreated: 0, opportunitiesRefreshed: 0 };
    const opportunities = [];
    for (const source of sources.slice(0, limit)) {
      stats.sourcesExamined += 1;
      const before = structuredClone(source);
      const normalized = this.adapterRegistry.normalize(source, context);
      assertSourceUnchanged(before, source);
      if (normalized.reason === 'opportunity_cross_project_reference') throw new Error('opportunity_cross_project_reference');
      if (normalized.status === 'unsupported') { stats.unsupportedSources += 1; continue; }
      if (normalized.status !== 'eligible') { stats.ineligibleCandidates += 1; continue; }
      stats.eligibleCandidates += 1;
      const opportunity = await this.createFromCandidate(normalized.candidate, context);
      opportunities.push(opportunity.opportunity);
      if (opportunity.duplicate) stats.duplicatesPrevented += 1;
      if (opportunity.created) stats.opportunitiesCreated += 1;
      if (opportunity.refreshed) stats.opportunitiesRefreshed += 1;
    }
    await this.createConservativeRelationships(opportunities, context);
    return { success: true, opportunities, stats };
  }

  async createFromCandidate(candidate, context = {}) {
    if (candidate.organizationId !== context.organizationId || candidate.projectId !== context.projectId) throw new Error('opportunity_cross_project_reference');
    const fingerprint = this.fingerprintService.fingerprint(candidate);
    const existing = await this.opportunityRepository.findByFingerprint({ organizationId: context.organizationId, projectId: context.projectId, fingerprint });
    const entity = createUnifiedSeoOpportunity({ ...candidate, fingerprint });
    const saved = await this.opportunityRepository.create(entity);
    const duplicate = Boolean(existing);
    if (!duplicate) await this.publish(context, 'opportunity_created', saved.id, { category: saved.category, opportunityType: saved.opportunityType });
    return { success: true, opportunity: saved, duplicate, created: !duplicate, refreshed: duplicate };
  }

  async getOpportunity(opportunityId, context = {}) {
    const opportunity = await this.opportunityRepository.findById(opportunityId);
    if (!opportunity || opportunity.organizationId !== context.organizationId || opportunity.projectId !== context.projectId) throw new Error('opportunity_not_found');
    return opportunity;
  }

  async listOpportunities(context = {}, filters = {}) {
    const limit = Math.min(Number(filters.limit || this.config.portfolioLimit), this.config.portfolioLimit);
    const offset = Math.max(0, Number(filters.offset || 0));
    const items = await this.opportunityRepository.list({ organizationId: context.organizationId, projectId: context.projectId, ...(filters.status ? { status: filters.status } : {}), ...(filters.category ? { category: filters.category } : {}) });
    return { opportunities: items.slice(offset, offset + limit), count: items.length, limit, offset };
  }

  async portfolio(context = {}, filters = {}) {
    const items = (await this.listOpportunities(context, { ...filters, limit: this.config.portfolioLimit })).opportunities;
    return {
      projectId: context.projectId,
      total: items.length,
      active: items.filter((item) => !['dismissed', 'resolved', 'superseded', 'stale'].includes(item.status)).length,
      historical: items.filter((item) => ['dismissed', 'resolved', 'superseded', 'stale'].includes(item.status)).length,
      byCategory: countBy(items, 'category'),
      byStatus: countBy(items, 'status'),
      byFreshness: countBy(items.map((item) => ({ freshness: item.freshness?.state || 'unknown' })), 'freshness'),
      bySource: countSources(items),
      healthScoresGenerated: 0,
      unboundedResults: 0
    };
  }

  async explain(opportunityId, context = {}) {
    const opportunity = await this.getOpportunity(opportunityId, context);
    const relationships = (await this.relationshipRepository.list({ organizationId: context.organizationId, projectId: context.projectId })).filter((item) => item.fromOpportunityId === opportunity.id || item.toOpportunityId === opportunity.id).slice(0, this.config.relationshipLimit);
    return this.explanationService.explain(opportunity, { relationships });
  }

  async transition(opportunityId, status, context = {}, metadata = {}) {
    const opportunity = await this.getOpportunity(opportunityId, context);
    const patch = this.lifecycleService.transition(opportunity, status, { ...metadata, actorUserId: context.userId });
    const updated = await this.opportunityRepository.update(opportunity.id, patch);
    if (['accepted', 'resolved'].includes(status)) await this.publish(context, `opportunity_${status}`, updated.id, { status });
    return { success: true, opportunity: updated };
  }

  async dismiss(opportunityId, context = {}, { reason = '' } = {}) { return this.transition(opportunityId, 'dismissed', context, { reason, patch: { dismissedAt: new Date().toISOString(), dismissReason: reason } }); }
  async defer(opportunityId, context = {}, { reason = '', revisitAt = '' } = {}) { return this.transition(opportunityId, 'deferred', context, { reason, patch: { deferredAt: new Date().toISOString(), deferReason: reason, revisitAt } }); }
  async accept(opportunityId, context = {}) { return this.transition(opportunityId, 'accepted', context); }
  async resolve(opportunityId, context = {}, { reason = '' } = {}) { return this.transition(opportunityId, 'resolved', context, { reason, patch: { resolvedAt: new Date().toISOString(), causalImpactEstablished: false } }); }

  async convertToTask(opportunityId, context = {}) {
    if (!this.taskService) throw new Error('opportunity_task_service_unavailable');
    const opportunity = await this.getOpportunity(opportunityId, context);
    const title = `Opportunity: ${opportunity.title}`;
    const workflowId = `unified-opportunity:${opportunity.id}`;
    const existing = await this.taskService.repository.findByProjectAndTitle(context.projectId, title, workflowId);
    if (opportunity.status === 'converted_to_task' && existing) return { success: true, opportunity, task: existing, duplicateTask: true };
    if (!['accepted', 'reviewing', 'new'].includes(opportunity.status)) throw new Error('opportunity_already_converted');
    const created = existing ? { task: existing } : await this.taskService.createTask({ organizationId: context.organizationId, projectId: context.projectId, workflowId, title, description: opportunity.summary, category: opportunity.category === 'backlink' ? 'outreach' : opportunity.category, priority: priorityForTask(opportunity), assignedRole: 'editor', estimatedHours: 1, sourceAgent: 'unified_opportunity_layer' });
    const task = created.task;
    const patch = this.lifecycleService.transition(opportunity, 'converted_to_task', { actorUserId: context.userId, taskId: task.id, reason: 'explicit_task_conversion' });
    const updated = await this.opportunityRepository.update(opportunity.id, patch);
    return { success: true, opportunity: updated, task, duplicateTask: Boolean(existing) };
  }

  async createRelationship(input = {}, context = {}) {
    const from = await this.getOpportunity(input.fromOpportunityId, context);
    const to = await this.getOpportunity(input.toOpportunityId, context);
    if (from.projectId !== to.projectId || from.organizationId !== to.organizationId) throw new Error('opportunity_cross_project_reference');
    return this.relationshipRepository.create({ ...input, organizationId: context.organizationId, projectId: context.projectId });
  }

  async createConservativeRelationships(opportunities = [], context = {}) {
    for (let i = 0; i < opportunities.length; i += 1) {
      for (let j = i + 1; j < opportunities.length; j += 1) {
        const a = opportunities[i];
        const b = opportunities[j];
        if (a.id !== b.id && a.primaryEntityType === b.primaryEntityType && a.primaryEntityId === b.primaryEntityId && a.fingerprint !== b.fingerprint) {
          await this.createRelationship({ fromOpportunityId: a.id, toOpportunityId: b.id, relationshipType: 'related_to', evidence: { reason: 'shared_primary_entity' } }, context);
        }
      }
    }
  }

  async publish(context, eventType, sourceId, payload = {}) {
    if (!this.domainEventService) return null;
    return this.domainEventService.publish({ organizationId: context.organizationId, projectId: context.projectId, eventType, category: 'opportunity', sourceType: 'unified_seo_opportunity', sourceId, actorUserId: context.userId, payload });
  }
}

function assertSourceUnchanged(before, after) {
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error('Opportunity source adapter mutated source evidence.');
}
function countBy(items, field) { return items.reduce((acc, item) => ({ ...acc, [item[field] || 'unknown']: (acc[item[field] || 'unknown'] || 0) + 1 }), {}); }
function countSources(items) {
  const counts = {};
  for (const item of items) for (const ref of item.sourceReferences || []) counts[ref.sourceDomain || ref.entityType || 'unknown'] = (counts[ref.sourceDomain || ref.entityType || 'unknown'] || 0) + 1;
  return counts;
}
function priorityForTask(opportunity) {
  const urgency = opportunity.priorityDimensions?.urgency;
  if (urgency === 'high') return 'high';
  if (urgency === 'low') return 'low';
  return 'medium';
}
