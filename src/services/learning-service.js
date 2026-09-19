import { JobProcessor } from '../jobs/job-processor.js';
import { ContentOpportunityRepository } from '../data/content-seo-repositories.js';
import { SeoChangeRepository, SeoImpactObservationRepository } from '../data/seo-impact-repositories.js';
import { SeoLearningEvidenceRepository, SeoLearningPatternRepository, SeoOptimizationCandidateRepository } from '../data/learning-repositories.js';
import { SearchPerformanceSignalRepository } from '../data/search-performance-repositories.js';
import { TechnicalSeoIssueRepository } from '../data/technical-seo-repositories.js';
import { learningConfig } from '../config/learning.config.js';
import { createAuditEventFromContext } from './audit-event-factory.js';
import { createSeoLearningEvidence, createSeoLearningPattern, createSeoOptimizationCandidate, patternKey } from '../models/learning.js';

const DEFAULT_LIMIT = 25;

export class LearningEvidenceService {
  constructor({ repositories = {}, auditService, domainEventService, clock, config = learningConfig } = {}) {
    this.evidenceRepository = repositories.evidenceRepository || repositories.seoLearningEvidence || new SeoLearningEvidenceRepository();
    this.changeRepository = repositories.changeRepository || repositories.seoChanges || new SeoChangeRepository();
    this.observationRepository = repositories.observationRepository || repositories.seoImpactObservations || new SeoImpactObservationRepository();
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
    this.clock = clock || { now: () => new Date(), isoNow: () => new Date().toISOString() };
    this.config = config;
  }
  async buildFromImpactObservation(observationId, context = {}) {
    const observation = await this.requireObservation(observationId, context);
    const change = await this.requireChange(observation.changeId, context);
    const evidence = await this.evidenceRepository.create(createSeoLearningEvidence({
      organizationId: context.organizationId,
      projectId: context.projectId,
      subjectType: subjectTypeFromObservation(observation),
      subjectId: observation.affectedEntityId,
      evidenceType: 'impact_observation',
      changeId: change.id,
      changeSetId: change.changeSetId,
      impactObservationId: observation.id,
      taskId: change.taskId,
      executionRecordId: change.executionRecordId,
      projectPageId: observation.affectedEntityType === 'project_page' ? observation.affectedEntityId : firstEntity(change, 'project_page'),
      contentItemId: observation.affectedEntityType === 'content_item' ? observation.affectedEntityId : firstEntity(change, 'content_item'),
      keywordId: observation.affectedEntityType === 'seo_keyword' ? observation.affectedEntityId : firstEntity(change, 'seo_keyword'),
      technicalIssueId: firstEntity(change, 'technical_seo_issue'),
      changeType: change.changeType,
      context: normalizeContext(change, observation),
      observedMetrics: normalizeMetrics(observation.comparison?.performance || {}),
      impactDirection: observation.impactDirection,
      evidenceCompleteness: completenessFromObservation(observation),
      dataFreshness: freshness(observation.observedAt || observation.createdAt, this.clock, this.config),
      overlappingChangeCount: observation.overlappingChangeCount,
      causalAttribution: 'not_established',
      sourceType: 'impact_observation',
      sourceId: observation.id,
      observedAt: observation.observedAt || observation.createdAt,
      metadata: { trace: { impactObservationId: observation.id, changeId: change.id, taskId: change.taskId, executionRecordId: change.executionRecordId }, noCausalClaims: true }
    }));
    await this.audit(context, 'learning_evidence_created', 'seo_learning_evidence', evidence.id);
    return { success: true, evidence };
  }
  async buildForProject(context = {}, filters = {}) {
    const observations = await this.observationRepository.listForProject({ organizationId: context.organizationId, projectId: context.projectId, limit: this.limit(filters) });
    const created = [];
    for (const observation of observations) created.push((await this.buildFromImpactObservation(observation.id, context)).evidence);
    return { success: true, evidence: created, createdCount: created.length };
  }
  async requireObservation(id, context) { const item = await this.observationRepository.findById(id); if (!item || item.organizationId !== context.organizationId || item.projectId !== context.projectId) throw new Error('Impact observation not found.'); return item; }
  async requireChange(id, context) { const item = await this.changeRepository.findById(id); if (!item || item.organizationId !== context.organizationId || item.projectId !== context.projectId) throw new Error('SEO change not found.'); return item; }
  async audit(context, action, targetType, targetId, metadata = {}) { if (!this.auditService) return null; return this.auditService.record(createAuditEventFromContext({ context, action, category: 'project', target: { type: targetType, id: targetId }, outcome: 'success', summary: action.replace(/_/g, ' '), metadata })); }
  limit(filters = {}) { return Math.min(Math.max(Number(filters.limit || this.config.defaultLimit || DEFAULT_LIMIT), 1), this.config.maxLimit || 100); }
}

export class LearningPatternService {
  constructor({ repositories = {}, auditService, domainEventService, clock, config = learningConfig } = {}) {
    this.evidenceRepository = repositories.evidenceRepository || repositories.seoLearningEvidence || new SeoLearningEvidenceRepository();
    this.patternRepository = repositories.patternRepository || repositories.seoLearningPatterns || new SeoLearningPatternRepository();
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
    this.clock = clock || { now: () => new Date(), isoNow: () => new Date().toISOString() };
    this.config = config;
  }
  async refreshProjectPatterns(context = {}, filters = {}) {
    const evidence = await this.evidenceRepository.listForProject({ organizationId: context.organizationId, projectId: context.projectId, limit: this.limit(filters) });
    const groups = groupEvidence(evidence);
    const patterns = [];
    for (const group of groups.values()) {
      const calculated = this.calculatePattern(context, group);
      const existing = await this.patternRepository.findEquivalent(calculated);
      const pattern = existing ? await this.patternRepository.recalculate(existing.id, calculated) : await this.patternRepository.create(calculated);
      await this.audit(context, existing ? 'learning_pattern_updated' : 'learning_pattern_created', 'seo_learning_pattern', pattern.id, { evidenceStrength: pattern.evidenceStrength });
      if (['established', 'conflicted'].includes(pattern.evidenceStrength)) await this.event(context, pattern.evidenceStrength === 'conflicted' ? 'learning_pattern_conflicted' : 'learning_pattern_established', 'seo_learning_pattern', pattern.id, { evidenceStrength: pattern.evidenceStrength });
      patterns.push(pattern);
    }
    return { success: true, patterns };
  }
  calculatePattern(context, evidence = []) {
    const sampleSize = evidence.length;
    const directionCounts = countByAllowed(evidence, 'impactDirection', ['positive', 'negative', 'mixed', 'neutral', 'unknown']);
    const completenessCounts = countByAllowed(evidence, 'evidenceCompleteness', ['complete', 'partial', 'missing', 'unknown']);
    const contradictoryEvidenceCount = contradictionCount(directionCounts);
    const overlappingEvidenceCount = evidence.filter((item) => Number(item.overlappingChangeCount || 0) > 0).length;
    const contextShape = patternContext(evidence[0]);
    return createSeoLearningPattern({
      organizationId: context.organizationId,
      projectId: context.projectId,
      patternType: contextShape.patternType,
      patternKey: patternKey(contextShape.patternType, contextShape.context),
      subjectType: evidence[0]?.subjectType || 'project',
      context: contextShape.context,
      sampleSize,
      directionCounts,
      completenessCounts,
      overlappingEvidenceCount,
      contradictoryEvidenceCount,
      evidenceStrength: evidenceStrength({ sampleSize, directionCounts, completenessCounts, contradictoryEvidenceCount, overlappingEvidenceCount }, this.config),
      freshness: freshness(evidence.map((item) => item.observedAt).sort().at(-1), this.clock, this.config),
      evidenceIds: evidence.map((item) => item.id),
      firstObservedAt: evidence.map((item) => item.observedAt).sort()[0] || null,
      lastObservedAt: evidence.map((item) => item.observedAt).sort().at(-1) || null,
      lastCalculatedAt: this.isoNow(),
      metadata: { noCausalClaims: true, universalSeoRulesGenerated: 0, fakeConfidenceScores: 0 }
    });
  }
  async listPatterns(context = {}, filters = {}) { return paginate(await this.patternRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters, this.config); }
  async getPattern(patternId, context = {}) { const pattern = await this.patternRepository.findById(patternId); if (!pattern || pattern.organizationId !== context.organizationId || pattern.projectId !== context.projectId) throw new Error('Learning pattern not found.'); return pattern; }
  async getPatternDetail(patternId, context = {}) {
    const pattern = await this.getPattern(patternId, context);
    const evidence = [];
    for (const id of pattern.evidenceIds.slice(0, this.config.maxLimit || 100)) {
      const item = await this.evidenceRepository.findById(id);
      if (item && item.organizationId === context.organizationId && item.projectId === context.projectId) evidence.push(item);
    }
    return { pattern, evidence };
  }
  async audit(context, action, targetType, targetId, metadata = {}) { if (!this.auditService) return null; return this.auditService.record(createAuditEventFromContext({ context, action, category: 'project', target: { type: targetType, id: targetId }, outcome: 'success', summary: action.replace(/_/g, ' '), metadata })); }
  async event(context, eventType, sourceType, sourceId, payload = {}) { if (!this.domainEventService) return null; return this.domainEventService.publish({ organizationId: context.organizationId, projectId: context.projectId, actorUserId: context.userId || '', eventType, category: 'system', sourceType, sourceId, payload }); }
  isoNow() { return this.clock.isoNow ? this.clock.isoNow() : new Date().toISOString(); }
  limit(filters = {}) { return Math.min(Math.max(Number(filters.limit || this.config.defaultLimit || DEFAULT_LIMIT), 1), this.config.maxLimit || 100); }
}

export class OptimizationCandidateService {
  constructor({ repositories = {}, auditService, domainEventService, taskService, clock, config = learningConfig } = {}) {
    this.candidateRepository = repositories.candidateRepository || repositories.seoOptimizationCandidates || new SeoOptimizationCandidateRepository();
    this.patternRepository = repositories.patternRepository || repositories.seoLearningPatterns || new SeoLearningPatternRepository();
    this.evidenceRepository = repositories.evidenceRepository || repositories.seoLearningEvidence || new SeoLearningEvidenceRepository();
    this.performanceSignalRepository = repositories.performanceSignalRepository || repositories.searchPerformanceSignals || new SearchPerformanceSignalRepository();
    this.technicalIssueRepository = repositories.technicalIssueRepository || repositories.technicalSeoIssues || new TechnicalSeoIssueRepository();
    this.contentOpportunityRepository = repositories.contentOpportunityRepository || repositories.contentOpportunities || new ContentOpportunityRepository();
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
    this.taskService = taskService || null;
    this.clock = clock || { now: () => new Date(), isoNow: () => new Date().toISOString() };
    this.config = config;
  }
  async scanProject(context = {}, filters = {}) {
    const candidates = [];
    const patterns = (await this.patternRepository.listForProject({ organizationId: context.organizationId, projectId: context.projectId, limit: this.config.maxLimit })).filter((pattern) => this.config.candidateMinimumStrengths.includes(pattern.evidenceStrength));
    for (const pattern of patterns) candidates.push(await this.createFromPattern(pattern, context));
    return { success: true, candidates };
  }
  async createFromPattern(pattern, context = {}) {
    if (pattern.organizationId !== context.organizationId || pattern.projectId !== context.projectId) throw new Error('Learning pattern not found.');
    const candidate = await this.candidateRepository.create(createSeoOptimizationCandidate({
      organizationId: context.organizationId,
      projectId: context.projectId,
      candidateType: 'historical_optimization_review',
      subjectType: pattern.subjectType,
      subjectId: pattern.context?.pageType || pattern.context?.contentType || pattern.context?.changeType || pattern.id,
      title: `Review historical ${pattern.context?.changeType || pattern.patternType} pattern`,
      summary: `Review ${pattern.sampleSize} historical observations for this project. This is observational evidence only.`,
      sourceType: 'learning_pattern',
      sourceId: pattern.id,
      learningPatternId: pattern.id,
      evidenceStrength: pattern.evidenceStrength,
      evidenceSummary: { sampleSize: pattern.sampleSize, directionCounts: pattern.directionCounts, causalAttribution: 'not_established' },
      priorityInputs: { evidenceStrength: pattern.evidenceStrength, overlappingEvidenceCount: pattern.overlappingEvidenceCount },
      metadata: { noCausalClaims: true, automaticSeoChanges: 0, aiRecommendations: 0 }
    }));
    await this.audit(context, 'optimization_candidate_created', 'seo_optimization_candidate', candidate.id);
    await this.event(context, 'optimization_candidate_created', 'seo_optimization_candidate', candidate.id, { candidateType: candidate.candidateType });
    return candidate;
  }
  async listCandidates(context = {}, filters = {}) { return paginate(await this.candidateRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters, this.config); }
  async getCandidate(candidateId, context = {}) { const candidate = await this.candidateRepository.findById(candidateId); if (!candidate || candidate.organizationId !== context.organizationId || candidate.projectId !== context.projectId) throw new Error('Optimization candidate not found.'); return candidate; }
  async acceptCandidate(candidateId, context = {}) { return this.updateCandidate(candidateId, 'accepted', context, 'optimization_candidate_accepted'); }
  async dismissCandidate(candidateId, context = {}) { return this.updateCandidate(candidateId, 'dismissed', context, 'optimization_candidate_dismissed'); }
  async updateCandidate(candidateId, status, context, action) { const candidate = await this.getCandidate(candidateId, context); const updated = await this.candidateRepository.updateStatus(candidate.id, status); await this.audit(context, action, 'seo_optimization_candidate', candidate.id); return { success: true, candidate: updated }; }
  async convertCandidateToTask(candidateId, context = {}) {
    if (!this.taskService) throw new Error('Task service is not configured.');
    const candidate = await this.getCandidate(candidateId, context);
    const title = `Review optimization candidate: ${candidate.title}`;
    const existing = await this.taskService.repository.findByProjectAndTitle(context.projectId, title, `optimization-candidate:${candidate.id}`);
    if (existing) return { success: true, candidate, task: existing, duplicateTask: true };
    const created = await this.taskService.createTask({ organizationId: context.organizationId, projectId: context.projectId, workflowId: `optimization-candidate:${candidate.id}`, title, description: candidate.summary, category: 'optimization', priority: candidate.evidenceStrength === 'established' ? 'high' : 'medium', assignedRole: 'editor', estimatedHours: 1, sourceAgent: 'continuous_learning' });
    const updated = await this.candidateRepository.updateStatus(candidate.id, 'converted_to_task', { taskId: created.task.id });
    await this.audit(context, 'optimization_candidate_converted_to_task', 'seo_optimization_candidate', candidate.id, { taskId: created.task.id });
    return { success: true, candidate: updated, task: created.task, duplicateTask: false };
  }
  async audit(context, action, targetType, targetId, metadata = {}) { if (!this.auditService) return null; return this.auditService.record(createAuditEventFromContext({ context, action, category: 'project', target: { type: targetType, id: targetId }, outcome: 'success', summary: action.replace(/_/g, ' '), metadata })); }
  async event(context, eventType, sourceType, sourceId, payload = {}) { if (!this.domainEventService) return null; return this.domainEventService.publish({ organizationId: context.organizationId, projectId: context.projectId, actorUserId: context.userId || '', eventType, category: 'system', sourceType, sourceId, payload }); }
}

export class ContinuousLearningService {
  constructor(options = {}) {
    this.evidenceService = options.evidenceService || new LearningEvidenceService(options);
    this.patternService = options.patternService || new LearningPatternService(options);
    this.candidateService = options.candidateService || new OptimizationCandidateService(options);
    this.repositories = options.repositories || {};
    this.clock = options.clock || { isoNow: () => new Date().toISOString() };
    this.config = { ...learningConfig, ...(options.config || {}) };
  }
  async build(context = {}, filters = {}) {
    const evidence = await this.evidenceService.buildForProject(context, filters);
    const patterns = await this.patternService.refreshProjectPatterns(context, filters);
    const candidates = await this.candidateService.scanProject(context, filters);
    return { success: true, evidence: evidence.evidence, patterns: patterns.patterns, candidates: candidates.candidates };
  }
  async getProjectLearningSummary(context = {}, filters = {}) {
    const [evidence, patterns, candidates] = await Promise.all([
      this.evidenceService.evidenceRepository.listForProject({ organizationId: context.organizationId, projectId: context.projectId, limit: this.config.maxLimit }),
      this.patternService.patternRepository.listForProject({ organizationId: context.organizationId, projectId: context.projectId, limit: this.config.maxLimit }),
      this.candidateService.candidateRepository.listForProject({ organizationId: context.organizationId, projectId: context.projectId, limit: this.config.maxLimit })
    ]);
    return { projectId: context.projectId, period: { dateFrom: filters.dateFrom || '', dateTo: filters.dateTo || '' }, evidenceCount: evidence.length, patternCount: patterns.length, patternsByStrength: countBy(patterns, 'evidenceStrength'), conflictedPatternCount: patterns.filter((p) => p.evidenceStrength === 'conflicted').length, stalePatternCount: patterns.filter((p) => p.freshness === 'stale').length, optimizationCandidateCount: candidates.length, candidatesByStatus: countBy(candidates, 'status'), candidatesByType: countBy(candidates, 'candidateType'), candidateToTaskConversions: candidates.filter((c) => c.taskId).length, recentPatterns: patterns.slice(0, this.config.defaultLimit), recentCandidates: candidates.slice(0, this.config.defaultLimit), dataFreshness: { generatedAt: this.clock.isoNow ? this.clock.isoNow() : new Date().toISOString() } };
  }
  async getLearningContext(context = {}, filters = {}) {
    const summary = await this.getProjectLearningSummary(context, filters);
    return { projectId: context.projectId, historicalPatterns: summary.recentPatterns, unresolvedOptimizationCandidates: summary.recentCandidates.filter((c) => ['new', 'reviewing', 'accepted'].includes(c.status)), recentLearningEvidence: await this.evidenceService.evidenceRepository.listForProject({ organizationId: context.organizationId, projectId: context.projectId, limit: this.config.defaultLimit }), noPlannerMutation: true };
  }
  async getOptimizationHistory(candidateId, context = {}) {
    const candidate = await this.candidateService.getCandidate(candidateId, context);
    const pattern = candidate.learningPatternId ? await this.patternService.patternRepository.findById(candidate.learningPatternId) : null;
    const evidence = pattern ? (await Promise.all(pattern.evidenceIds.map((id) => this.evidenceService.evidenceRepository.findById(id)))).filter(Boolean).filter((item) => item.organizationId === context.organizationId && item.projectId === context.projectId) : [];
    return { candidate, pattern, taskId: candidate.taskId || '', evidence, traceComplete: Boolean(candidate.id && pattern?.id && evidence.length) };
  }
}

export class LearningEvidenceBuildProcessor extends JobProcessor { constructor({ learningService } = {}) { super({ processorName: 'learning-evidence-build', supportedJobTypes: ['learning_evidence_build'] }); this.learningService = learningService || new ContinuousLearningService(); } async process(job, context = {}) { const result = await this.learningService.evidenceService.buildForProject({ ...context, organizationId: job.organizationId || context.organizationId, projectId: job.projectId || context.projectId }, job.payload || {}); return { success: true, evidenceCreated: result.evidence.length, networkCalls: 0 }; } }
export class LearningPatternRefreshProcessor extends JobProcessor { constructor({ learningService } = {}) { super({ processorName: 'learning-pattern-refresh', supportedJobTypes: ['learning_pattern_refresh'] }); this.learningService = learningService || new ContinuousLearningService(); } async process(job, context = {}) { const result = await this.learningService.patternService.refreshProjectPatterns({ ...context, organizationId: job.organizationId || context.organizationId, projectId: job.projectId || context.projectId }, job.payload || {}); return { success: true, patternsCreated: result.patterns.length, networkCalls: 0 }; } }
export class OptimizationCandidateScanProcessor extends JobProcessor { constructor({ learningService } = {}) { super({ processorName: 'optimization-candidate-scan', supportedJobTypes: ['optimization_candidate_scan'] }); this.learningService = learningService || new ContinuousLearningService(); } async process(job, context = {}) { const result = await this.learningService.candidateService.scanProject({ ...context, organizationId: job.organizationId || context.organizationId, projectId: job.projectId || context.projectId }, job.payload || {}); return { success: true, candidatesCreated: result.candidates.length, networkCalls: 0 }; } }

export function evidenceStrength({ sampleSize, directionCounts, completenessCounts, contradictoryEvidenceCount, overlappingEvidenceCount }, config = learningConfig) {
  if (contradictoryEvidenceCount > 0 && contradictoryEvidenceCount / Math.max(sampleSize, 1) >= config.contradictionRatio) return 'conflicted';
  if (sampleSize < config.minimumPatternSamples) return 'insufficient';
  if (sampleSize >= config.establishedThreshold && Number(completenessCounts.complete || 0) >= config.developingThreshold && overlappingEvidenceCount / Math.max(sampleSize, 1) < config.overlapHighRatio) return 'established';
  if (sampleSize >= config.developingThreshold) return 'developing';
  if (sampleSize >= config.limitedThreshold) return 'limited';
  return 'insufficient';
}

export function freshness(value, clock = { now: () => new Date() }, config = learningConfig) {
  if (!value) return 'unknown';
  const ageDays = (new Date(clock.now ? clock.now() : new Date()).getTime() - new Date(value).getTime()) / 86400000;
  if (!Number.isFinite(ageDays)) return 'unknown';
  if (ageDays >= config.staleDays) return 'stale';
  if (ageDays >= config.agingDays) return 'aging';
  return 'current';
}

function groupEvidence(evidence = []) {
  const groups = new Map();
  for (const item of evidence) {
    const shape = patternContext(item);
    const key = patternKey(shape.patternType, shape.context);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}
function patternContext(evidence = {}) {
  const context = { changeType: evidence.changeType || evidence.context?.changeType || 'other' };
  if (evidence.context?.pageType) { context.pageType = evidence.context.pageType; return { patternType: 'change_type_by_page_type', context }; }
  if (evidence.context?.contentType) { context.contentType = evidence.context.contentType; return { patternType: 'change_type_by_content_type', context }; }
  if (evidence.context?.technicalIssueType) return { patternType: 'technical_issue_resolution', context: { technicalIssueType: evidence.context.technicalIssueType } };
  return { patternType: 'change_type_by_page_type', context: { ...context, pageType: 'unknown' } };
}
function normalizeContext(change, observation) { return { changeType: change.changeType, pageType: change.metadata?.pageType || observation.beforeEvidence?.technical?.pageType || 'landing_page', contentType: change.metadata?.contentType || 'landing_page', affectedEntityType: observation.affectedEntityType }; }
function normalizeMetrics(performance = {}) { return { clicksChange: performance.clicks?.percent ?? null, impressionsChange: performance.impressions?.percent ?? null, ctrChange: performance.ctr?.percent ?? null, positionDirection: performance.averagePosition?.positionDirection || 'unknown', positionDelta: performance.averagePosition?.positionDelta ?? null }; }
function completenessFromObservation(observation) { if (observation.evidenceStatus === 'available') return 'complete'; if (observation.evidenceStatus === 'partial') return 'partial'; if (observation.evidenceStatus === 'missing') return 'missing'; return 'unknown'; }
function subjectTypeFromObservation(observation) { return observation.affectedEntityType === 'project_page' ? 'page' : observation.affectedEntityType === 'content_item' ? 'content' : observation.affectedEntityType === 'seo_keyword' ? 'keyword' : observation.affectedEntityType === 'technical_seo_issue' ? 'technical_issue' : 'project'; }
function firstEntity(change, type) { return (change.affectedEntities || []).find((entity) => entity.entityType === type)?.entityId || ''; }
function countByAllowed(items, field, allowed) { return Object.fromEntries(allowed.map((key) => [key, items.filter((item) => item[field] === key).length])); }
function contradictionCount(counts) { const nonZero = ['positive', 'negative', 'mixed'].filter((key) => Number(counts[key] || 0) > 0); return nonZero.includes('positive') && nonZero.includes('negative') ? Number(counts.positive || 0) + Number(counts.negative || 0) : 0; }
function countBy(items, field) { return items.reduce((acc, item) => ({ ...acc, [item[field] || 'unknown']: (acc[item[field] || 'unknown'] || 0) + 1 }), {}); }
function repoFilters(filters = {}) { const { limit, offset, dateFrom, dateTo, ...rest } = filters; return rest; }
function paginate(items, filters = {}, config = learningConfig) { const limit = Math.min(Math.max(Number(filters.limit || config.defaultLimit || DEFAULT_LIMIT), 1), config.maxLimit || 100); const offset = Math.max(Number(filters.offset || 0), 0); return items.slice(offset, offset + limit); }
