import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { OpportunityRelationshipRepository, UnifiedSeoOpportunityRepository } from '../data/opportunity-repositories.js';
import { TaskRepository } from '../data/task-repository.js';
import { OpportunitySourceAdapterRegistry } from '../opportunities/source-adapter-registry.js';
import { defaultOpportunitySourceAdapters } from '../opportunities/source-adapters.js';
import { OpportunityScanJobProcessor } from '../jobs/opportunity-processors.js';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { OpportunityService } from './opportunity-service.js';
import { TaskService } from './task-service.js';

const context = { organizationId: 'org-opps', projectId: 'project-opps', userId: 'user-opps' };

test('source adapters register, preserve source immutability, and normalize supported source types', async () => {
  const { service } = await makeService();
  const registry = new OpportunitySourceAdapterRegistry({ adapters: defaultOpportunitySourceAdapters() });
  assert.equal(registry.list().length >= 6, true);
  const sources = fixtureSources();
  const before = structuredClone(sources);
  const result = await service.scanSources(sources, context);
  assert.deepEqual(sources, before);
  assert.equal(result.stats.eligibleCandidates, 6);
  assert.equal(result.stats.unsupportedSources, 0);
  assert.equal(new Set(result.opportunities.map((item) => item.category)).size >= 5, true);
});

test('architectural invariants hold for creation, priority, evidence, acceptance, execution, and resolution', async () => {
  const { service, taskRepository } = await makeService();
  const result = await service.scanSources([fixtureSources()[0]], context);
  const opportunity = result.opportunities[0];
  assert.notEqual(opportunity.id, opportunity.sourceReferences[0].entityId);
  assert.equal(opportunity.taskId, '');
  assert.equal((await taskRepository.listTasks({ projectId: context.projectId })).length, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(opportunity.priorityDimensions, 'score'), false);
  assert.notEqual(opportunity.priorityDimensions.evidenceStrength, 'guaranteed');
  const accepted = await service.accept(opportunity.id, context);
  assert.equal(accepted.opportunity.status, 'accepted');
  assert.equal((await taskRepository.listTasks({ projectId: context.projectId })).length, 0);
  const resolved = await service.resolve(opportunity.id, context, { reason: 'addressed' });
  assert.equal(resolved.opportunity.metadata.causalImpactEstablished, false);
});

test('eligibility excludes unsupported and inactive evidence without fabricating opportunities', async () => {
  const { service } = await makeService();
  const inactive = { ...fixtureSources()[0], id: 'closed-issue', status: 'resolved' };
  const unsupported = { organizationId: context.organizationId, projectId: context.projectId, keyword: 'seo' };
  const result = await service.scanSources([inactive, unsupported], context);
  assert.equal(result.stats.ineligibleCandidates, 1);
  assert.equal(result.stats.unsupportedSources, 1);
  assert.equal(result.opportunities.length, 0);
});

test('fingerprints are deterministic, exact duplicates are prevented, and related opportunities stay distinct', async () => {
  const { service, relationshipRepository } = await makeService();
  const issueA = fixtureSources()[0];
  const issueB = { ...issueA, id: 'tech-issue-b', issueCode: 'NO_META_DESCRIPTION', title: 'Missing meta', description: 'Missing meta description.' };
  const first = await service.scanSources([issueA, issueA, issueB], context);
  assert.equal(first.stats.duplicatesPrevented, 1);
  assert.equal(first.opportunities.length, 3);
  const stored = await service.listOpportunities(context);
  assert.equal(stored.count, 2);
  const relationships = await relationshipRepository.list({ organizationId: context.organizationId, projectId: context.projectId });
  assert.equal(relationships.some((item) => item.relationshipType === 'related_to'), true);
});

test('lifecycle transitions preserve reasons/history and block invalid transitions', async () => {
  const { service } = await makeService();
  const created = (await service.scanSources([fixtureSources()[1]], context)).opportunities[0];
  const reviewed = await service.transition(created.id, 'reviewing', context, { reason: 'triage' });
  assert.equal(reviewed.opportunity.status, 'reviewing');
  const dismissed = await service.dismiss(created.id, context, { reason: 'not relevant' });
  assert.equal(dismissed.opportunity.metadata.dismissReason, 'not relevant');
  assert.equal(dismissed.opportunity.metadata.lifecycleHistory.length, 2);
  await assert.rejects(() => service.accept(created.id, context), /Invalid opportunity transition/);

  const deferredSource = { ...fixtureSources()[2], id: 'perf-defer' };
  const deferred = (await service.scanSources([deferredSource], context)).opportunities[0];
  const result = await service.defer(deferred.id, context, { reason: 'wait for data', revisitAt: '2026-10-01' });
  assert.equal(result.opportunity.metadata.deferReason, 'wait for data');
});

test('explicit task conversion is idempotent and does not bypass approval or execute automatically', async () => {
  const { service, taskRepository } = await makeService();
  const opportunity = (await service.scanSources([fixtureSources()[3]], context)).opportunities[0];
  await service.accept(opportunity.id, context);
  const first = await service.convertToTask(opportunity.id, context);
  const second = await service.convertToTask(opportunity.id, context);
  assert.equal(first.task.id, second.task.id);
  assert.equal(second.duplicateTask, true);
  assert.equal((await taskRepository.listTasks({ projectId: context.projectId })).length, 1);
  assert.notEqual(first.task.status, 'completed');
});

test('portfolio and explanation are bounded, traceable, and avoid scores, LLMs, and causal claims', async () => {
  const { service } = await makeService();
  const result = await service.scanSources(fixtureSources(), context);
  const portfolio = await service.portfolio(context);
  const explanation = await service.explain(result.opportunities[0].id, context);
  assert.equal(portfolio.summaryBuilt ?? true, true);
  assert.equal(portfolio.healthScoresGenerated, 0);
  assert.equal(portfolio.unboundedResults, 0);
  assert.equal(explanation.sourceReferences.length > 0, true);
  assert.equal(explanation.evidenceReferences.length > 0, true);
  assert.equal(explanation.llmCalls, 0);
  assert.equal(explanation.causalClaimsGenerated, 0);
});

test('tenant and project boundaries block cross-project references and reads', async () => {
  const { service } = await makeService();
  await service.scanSources([fixtureSources()[0]], context);
  const other = { organizationId: 'org-other', projectId: 'project-other', userId: 'other' };
  await assert.rejects(() => service.scanSources([{ ...fixtureSources()[1], projectId: 'project-other' }], context), /opportunity_cross_project_reference|cross/);
  assert.equal((await service.listOpportunities(other)).count, 0);
});

test('job processor resolves and repeated scans remain idempotent', async () => {
  const { service } = await makeService();
  const processor = new OpportunityScanJobProcessor({ opportunityService: service });
  const registry = new JobProcessorRegistry({ processors: [processor] });
  const job = { id: 'job-opps', organizationId: context.organizationId, projectId: context.projectId, createdByUserId: context.userId, jobType: 'opportunity_scan', payload: { sources: [fixtureSources()[0]] } };
  assert.equal(registry.resolve(job), processor);
  await processor.process(job);
  await processor.process(job);
  assert.equal((await service.listOpportunities(context)).count, 1);
});

test('storage parity between repository instances preserves opportunity and relationship behavior', async () => {
  const a = await makeService();
  const b = await makeService();
  await a.service.scanSources(fixtureSources().slice(0, 2), context);
  await b.service.scanSources(fixtureSources().slice(0, 2), context);
  assert.equal((await a.service.listOpportunities(context)).count, (await b.service.listOpportunities(context)).count);
  assert.equal((await a.relationshipRepository.list({ organizationId: context.organizationId, projectId: context.projectId })).length, (await b.relationshipRepository.list({ organizationId: context.organizationId, projectId: context.projectId })).length);
});

async function makeService() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'digimind-opportunities-'));
  const opportunityRepository = new UnifiedSeoOpportunityRepository({ filePath: path.join(dir, 'opportunities.csv') });
  const relationshipRepository = new OpportunityRelationshipRepository({ filePath: path.join(dir, 'relationships.csv') });
  const taskRepository = new TaskRepository({ filePath: path.join(dir, 'tasks.csv') });
  const taskService = new TaskService({ repository: taskRepository });
  return { service: new OpportunityService({ repositories: { opportunityRepository, relationshipRepository }, taskService }), opportunityRepository, relationshipRepository, taskRepository };
}

function fixtureSources() {
  return [
    { id: 'tech-issue-a', organizationId: context.organizationId, projectId: context.projectId, projectPageId: 'page-a', snapshotId: 'snap-a', issueCode: 'NO_TITLE', category: 'metadata', severity: 'error', title: 'Missing title', description: 'Page has no title.', status: 'open', detectedAt: '2026-09-01T00:00:00.000Z' },
    { id: 'content-op-a', organizationId: context.organizationId, projectId: context.projectId, opportunityType: 'content_refresh', contentItemId: 'content-a', priority: 'high', status: 'new', evidence: { summary: 'Refresh stale content.' }, detectedAt: '2026-09-02T00:00:00.000Z' },
    { id: 'perf-signal-a', organizationId: context.organizationId, projectId: context.projectId, signalType: 'ctr_review_opportunity', query: 'seo', projectPageId: 'page-a', periodStart: '2026-08-01', periodEnd: '2026-08-31', priority: 'normal', evidence: {}, status: 'new', detectedAt: '2026-09-03T00:00:00.000Z' },
    { id: 'opt-candidate-a', organizationId: context.organizationId, projectId: context.projectId, candidateType: 'ctr_review', subjectType: 'page', subjectId: 'page-a', title: 'Review CTR', summary: 'Review page CTR.', sourceType: 'learning_pattern', sourceId: 'pattern-a', evidenceStrength: 'developing', status: 'new', detectedAt: '2026-09-04T00:00:00.000Z' },
    { id: 'site-finding-a', organizationId: context.organizationId, projectId: context.projectId, sourceDomain: 'site_intelligence', findingType: 'orphan_candidate', title: 'Orphan candidate', summary: 'Page may need internal links.', scope: 'site', primaryEntityType: 'page', primaryEntityId: 'page-b', createdAt: '2026-09-05T00:00:00.000Z' },
    { id: 'prospect-a', organizationId: context.organizationId, projectId: context.projectId, domain: 'partner.example', websiteUrl: 'https://partner.example', category: 'guest_post', priority: 'medium', status: 'shortlisted', createdAt: '2026-09-06T00:00:00.000Z' }
  ];
}
