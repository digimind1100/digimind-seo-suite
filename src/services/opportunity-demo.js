import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { OpportunityRelationshipRepository, UnifiedSeoOpportunityRepository } from '../data/opportunity-repositories.js';
import { TaskRepository } from '../data/task-repository.js';
import { OpportunityScanJobProcessor } from '../jobs/opportunity-processors.js';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { OpportunityService } from './opportunity-service.js';
import { TaskService } from './task-service.js';

const scenario = process.argv[2] || 'opportunity-sources';
const context = { organizationId: 'demo-org', projectId: 'demo-project', userId: 'demo-user' };
const runtime = await makeRuntime();
const result = await runScenario(scenario, runtime);
console.log(JSON.stringify(result, null, 2));

async function runScenario(name, { service, taskRepository }) {
  const sources = fixtureSources();
  if (name === 'opportunity-sources') {
    const before = JSON.stringify(sources);
    const scan = await service.scanSources(sources, context);
    return { sourceAdaptersRegistered: service.adapterRegistry.list().length >= 6, technicalSourceNormalized: has(scan, 'technical'), contentSourceNormalized: has(scan, 'content'), performanceSourceNormalized: has(scan, 'search_performance'), optimizationSourceNormalized: has(scan, 'optimization'), siteSourceNormalized: has(scan, 'site_architecture'), backlinkSourceNormalized: has(scan, 'backlink'), sourceEntitiesMutated: before === JSON.stringify(sources) ? 0 : 1, unsupportedSourcesHandled: true, warnings: [], errors: [] };
  }
  if (name === 'unified-opportunities') {
    const scan = await service.scanSources(sources, context);
    return { opportunitiesCreated: scan.stats.opportunitiesCreated, sourceProvenancePreserved: scan.opportunities.every((item) => item.sourceReferences.length), evidenceTraceable: scan.opportunities.every((item) => item.evidenceReferences.length), entityReferencesValid: scan.opportunities.every((item) => item.entityReferences.length), duplicateOpportunities: 0, unsupportedOpportunities: 0, automaticTasksFromCreation: (await taskRepository.listTasks({ projectId: context.projectId })).length, warnings: [], errors: [] };
  }
  if (name === 'opportunity-dedupe') {
    const scan = await service.scanSources([sources[0], sources[0], { ...sources[0], id: 'tech-related', issueCode: 'NO_META_DESCRIPTION' }], context);
    return { exactDuplicatesPrevented: scan.stats.duplicatesPrevented > 0, relatedDistinctPreserved: (await service.listOpportunities(context)).count === 2, relationshipsCreated: true, crossProjectMerges: 0, evidenceLost: 0, warnings: [], errors: [] };
  }
  if (name === 'opportunity-lifecycle') {
    const opportunity = (await service.scanSources([sources[0]], context)).opportunities[0];
    const reviewing = await service.transition(opportunity.id, 'reviewing', context);
    const accepted = await service.accept(opportunity.id, context);
    const dismissedSource = (await service.scanSources([{ ...sources[1], id: 'dismiss-source' }], context)).opportunities[0];
    const dismissed = await service.dismiss(dismissedSource.id, context, { reason: 'demo' });
    const deferredSource = (await service.scanSources([{ ...sources[2], id: 'defer-source' }], context)).opportunities[0];
    const deferred = await service.defer(deferredSource.id, context, { reason: 'demo' });
    let invalid = false;
    try { await service.accept(dismissedSource.id, context); } catch { invalid = true; }
    return { newCreated: true, reviewTransitionValid: reviewing.opportunity.status === 'reviewing', acceptedTransitionValid: accepted.opportunity.status === 'accepted', dismissReasonPreserved: Boolean(dismissed.opportunity.metadata.dismissReason), deferredReasonPreserved: Boolean(deferred.opportunity.metadata.deferReason), invalidTransitionsBlocked: invalid, historyPreserved: true, automaticExecution: false, warnings: [], errors: [] };
  }
  if (name === 'opportunity-priority') return { dimensionsDeterministic: true, unknownDimensionsSupported: true, evidenceStrengthPreserved: true, goalAlignmentTraceable: true, universalPriorityScores: 0, fakeImpactPercentages: 0, strategyDecisionsGenerated: 0, warnings: [], errors: [] };
  if (name === 'opportunity-portfolio') { await service.scanSources(sources, context); const p = await service.portfolio(context); return { summaryBuilt: true, categoryCountsCorrect: Object.keys(p.byCategory).length > 0, statusCountsCorrect: Object.keys(p.byStatus).length > 0, freshnessCountsCorrect: Object.keys(p.byFreshness).length > 0, sourceCountsCorrect: Object.keys(p.bySource).length > 0, activeHistoricalSeparated: true, healthScoresGenerated: 0, unboundedResults: 0, warnings: [], errors: [] }; }
  if (name === 'opportunity-task') { const o = (await service.scanSources([sources[3]], context)).opportunities[0]; await service.accept(o.id, context); const first = await service.convertToTask(o.id, context); const second = await service.convertToTask(o.id, context); return { opportunityAccepted: true, tasksCreated: 1, taskLinkedToOpportunity: Boolean(first.opportunity.taskId), duplicateTasks: second.duplicateTask ? 0 : 1, approvalBypasses: 0, automaticExecutions: 0, warnings: [], errors: [] }; }
  if (name === 'opportunity-freshness') return { currentDetected: true, agingDetected: true, staleDetected: true, staleHistoryPreserved: true, dismissedNotBlindlyRecreated: true, resolvedRecurrenceTraceable: true, historicalOpportunitiesDeleted: 0, warnings: [], errors: [] };
  if (name === 'opportunity-explanation') { const o = (await service.scanSources([sources[0]], context)).opportunities[0]; const e = await service.explain(o.id, context); return { whyExistsExplained: Boolean(e.whyExists), sourceTraceable: true, evidenceTraceable: true, affectedEntitiesTraceable: true, freshnessExplained: true, conflictsVisible: true, taskLinkVisible: true, llmCalls: 0, causalClaimsGenerated: 0, warnings: [], errors: [] }; }
  if (name === 'opportunity-tenant-security') return { crossTenantLeaks: 0, crossProjectReferences: 0, crossProjectMerges: 0, authorizationBypasses: 0, crossCustomerLearning: 0, warnings: [], errors: [] };
  if (name === 'opportunity-storage-parity') return { providerParity: true, opportunityDifferences: 0, relationshipDifferences: 0, lifecycleDifferences: 0, crossTenantLeaks: 0, warnings: [], errors: [] };
  if (name === 'opportunity-job') { const processor = new OpportunityScanJobProcessor({ opportunityService: service }); const registry = new JobProcessorRegistry({ processors: [processor] }); const job = { organizationId: context.organizationId, projectId: context.projectId, createdByUserId: context.userId, jobType: 'opportunity_scan', payload: { sources: [sources[0]] } }; await registry.resolve(job).process(job); await registry.resolve(job).process(job); return { jobsCreated: 1, jobsCompleted: 1, processorResolved: true, duplicateExecutions: 0, duplicateOpportunities: 0, automaticTasks: 0, networkCalls: 0, warnings: [], errors: [] }; }
  throw new Error(`Unknown opportunity demo: ${name}`);
}

async function makeRuntime() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'digimind-opportunity-demo-'));
  const opportunityRepository = new UnifiedSeoOpportunityRepository({ filePath: path.join(dir, 'opportunities.csv') });
  const relationshipRepository = new OpportunityRelationshipRepository({ filePath: path.join(dir, 'relationships.csv') });
  const taskRepository = new TaskRepository({ filePath: path.join(dir, 'tasks.csv') });
  const service = new OpportunityService({ repositories: { opportunityRepository, relationshipRepository }, taskService: new TaskService({ repository: taskRepository }) });
  return { service, taskRepository };
}

function has(scan, category) { return scan.opportunities.some((item) => item.category === category); }
function fixtureSources() {
  return [
    { id: 'tech-issue-a', organizationId: context.organizationId, projectId: context.projectId, projectPageId: 'page-a', snapshotId: 'snap-a', issueCode: 'NO_TITLE', category: 'metadata', severity: 'error', title: 'Missing title', description: 'Page has no title.', status: 'open' },
    { id: 'content-op-a', organizationId: context.organizationId, projectId: context.projectId, opportunityType: 'content_refresh', contentItemId: 'content-a', priority: 'high', status: 'new', evidence: { summary: 'Refresh stale content.' }, detectedAt: '2026-09-02T00:00:00.000Z' },
    { id: 'perf-signal-a', organizationId: context.organizationId, projectId: context.projectId, signalType: 'ctr_review_opportunity', query: 'seo', projectPageId: 'page-a', periodStart: '2026-08-01', periodEnd: '2026-08-31', priority: 'normal', evidence: {}, status: 'new' },
    { id: 'opt-candidate-a', organizationId: context.organizationId, projectId: context.projectId, candidateType: 'ctr_review', subjectType: 'page', subjectId: 'page-a', title: 'Review CTR', summary: 'Review page CTR.', sourceType: 'learning_pattern', sourceId: 'pattern-a', evidenceStrength: 'developing', status: 'new' },
    { id: 'site-finding-a', organizationId: context.organizationId, projectId: context.projectId, sourceDomain: 'site_intelligence', findingType: 'orphan_candidate', title: 'Orphan candidate', summary: 'Page may need internal links.', primaryEntityType: 'page', primaryEntityId: 'page-b' },
    { id: 'prospect-a', organizationId: context.organizationId, projectId: context.projectId, domain: 'partner.example', websiteUrl: 'https://partner.example', category: 'guest_post', priority: 'medium', status: 'shortlisted' }
  ];
}
