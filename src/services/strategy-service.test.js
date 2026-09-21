import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { StrategyGenerationJobProcessor } from '../jobs/strategy-processors.js';
import { OpportunityRelationshipRepository, UnifiedSeoOpportunityRepository } from '../data/opportunity-repositories.js';
import { SeoStrategyPlanRepository, StrategicRecommendationRepository, StrategyConstraintRepository, StrategyReviewRepository } from '../data/strategy-repositories.js';
import { TaskRepository } from '../data/task-repository.js';
import { createSeoStrategyPlan, createStrategicRecommendation, createStrategyConstraint } from '../models/strategy.js';
import { OpportunityService } from './opportunity-service.js';
import { StrategyEngineService } from './strategy-service.js';
import { TaskService } from './task-service.js';

const context = { organizationId: 'org-strategy', projectId: 'project-strategy', userId: 'user-strategy' };

test('strategy models preserve separation, supported enums, unknowns, and no universal score', () => {
  const plan = createSeoStrategyPlan({ organizationId: context.organizationId, projectId: context.projectId, policyVersion: 'v1', inputSnapshotFingerprint: 'fp' });
  assert.equal(plan.strategyType, 'project_strategy');
  assert.equal(plan.status, 'draft');
  const constraint = createStrategyConstraint({ organizationId: context.organizationId, projectId: context.projectId, type: 'budget', name: 'Explicit budget', classification: 'hard', status: 'active', source: 'explicit' });
  assert.equal(constraint.classification, 'hard');
  const recommendation = createStrategicRecommendation({ strategyPlanId: plan.id, organizationId: context.organizationId, projectId: context.projectId, title: 'Recommendation', opportunityReferences: [{ id: 'opportunity-a', type: 'unified_seo_opportunity' }], impactPotential: 'unknown', evidenceStrength: 'insufficient' });
  assert.equal(recommendation.impactPotential, 'unknown');
  assert.equal(recommendation.priorityBand, 'insufficient_evidence');
  assert.throws(() => createStrategicRecommendation({ strategyPlanId: plan.id, organizationId: context.organizationId, projectId: context.projectId, title: 'Scored', opportunityReferences: [{ id: 'opportunity-a' }], strategyScore: 87 }), /Universal strategy scores/);
});

test('StrategyInputContext uses the unified opportunity portfolio and preserves unknown values', async () => {
  const { service } = await makeService();
  await seedOpportunities(service);
  const input = await service.buildInputContext(context, { goals: [] });
  assert.equal(input.opportunityPortfolio.opportunities.length > 0, true);
  assert.equal(input.opportunityPortfolio.bounded, true);
  assert.equal(input.unknownValuesPreserved, true);
  assert.equal(input.crossProjectInputs, 0);
});

test('StrategyEngineService generates deterministic plans without mutating opportunities or creating operational work', async () => {
  const { service, opportunityRepository, taskRepository } = await makeService();
  await seedOpportunities(service);
  const before = await opportunityRepository.list({ organizationId: context.organizationId, projectId: context.projectId });
  const result = await service.generate(context, { goals: goals() });
  const duplicate = await service.generate(context, { goals: goals() });
  const after = await opportunityRepository.list({ organizationId: context.organizationId, projectId: context.projectId });
  assert.equal(result.plan.policyVersion.length > 0, true);
  assert.equal(result.recommendations.every((item) => item.opportunityReferences.length > 0), true);
  assert.deepEqual(after, before);
  assert.equal(duplicate.duplicateEquivalentPlan, true);
  assert.equal((await taskRepository.listTasks({ projectId: context.projectId })).length, 0);
  assert.equal(result.plan.metadata.automaticApprovalsFromStrategyGeneration, 0);
  assert.equal(result.plan.metadata.automaticExecutionsFromStrategyGeneration, 0);
});

test('goal alignment handles missing, direct, supporting, and conflicted goals without achievement claims', async () => {
  const { service } = await makeService();
  await seedOpportunities(service);
  const missing = await service.generate(context, { goals: [] });
  const aligned = await service.generate(context, { goals: goals(), forceNewVersion: true });
  assert.equal(missing.recommendations.some((item) => item.goalReferences.length === 0), true);
  assert.equal(aligned.recommendations.some((item) => item.goalReferences.length > 0), true);
  assert.equal(aligned.context.seoGoals.length, 3);
});

test('constraints block recommendations without deleting or rewriting source opportunities', async () => {
  const { service, repositories, opportunityRepository } = await makeService();
  await seedOpportunities(service);
  await repositories.constraintRepository.create({ id: 'hard-technical', organizationId: context.organizationId, projectId: context.projectId, type: 'technical_dependency', name: 'CMS release window', classification: 'hard', status: 'active', source: 'explicit', metadata: { category: 'technical' } });
  const beforeCount = await opportunityRepository.count({ organizationId: context.organizationId, projectId: context.projectId });
  const result = await service.generate(context, { goals: goals() });
  assert.equal(result.recommendations.some((item) => item.recommendedSequence.stage === 'blocked'), true);
  assert.equal(await opportunityRepository.count({ organizationId: context.organizationId, projectId: context.projectId }), beforeCount);
});

test('dependencies distinguish hard/advisory edges, detect cycles, and block cross-project dependencies', async () => {
  const { service } = await makeService();
  const deps = service.dependencyService.build([], context, [
    { id: 'dep-1', organizationId: context.organizationId, projectId: context.projectId, fromRecommendationId: 'a', toRecommendationId: 'b', type: 'requires' },
    { id: 'dep-2', organizationId: context.organizationId, projectId: context.projectId, fromRecommendationId: 'b', toRecommendationId: 'a', type: 'requires' },
    { id: 'dep-3', organizationId: context.organizationId, projectId: context.projectId, fromRecommendationId: 'a', toRecommendationId: 'c', type: 'recommended_before' }
  ]);
  assert.equal(deps.dependencies.some((item) => item.hard), true);
  assert.equal(deps.dependencies.some((item) => item.advisory), true);
  assert.equal(deps.cycleDetectedSafely, true);
  assert.equal(deps.infiniteTraversal, false);
  assert.throws(() => service.dependencyService.build([], context, [{ id: 'bad', organizationId: context.organizationId, projectId: 'other', fromRecommendationId: 'a', toRecommendationId: 'b', type: 'requires' }]), /strategy_cross_project_reference/);
});

test('priority bands preserve insufficient evidence, conflicts, and priority is not sequence', async () => {
  const { service } = await makeService();
  await seedOpportunities(service);
  const result = await service.generate(context, { goals: goals() });
  assert.equal(result.recommendations.some((item) => item.priorityBand === 'insufficient_evidence'), true);
  assert.equal(result.recommendations.every((item) => !Object.prototype.hasOwnProperty.call(item, 'score')), true);
  assert.equal(result.recommendations.every((item) => item.recommendedSequence.prioritySeparatedFromSequence), true);
  assert.equal(result.recommendations.every((item) => item.recommendedSequence.exactOrder === null), true);
});

test('explanations expose provenance, blockers, unknowns, and avoid LLM, causal, and forecast claims', async () => {
  const { service } = await makeService();
  await seedOpportunities(service);
  const result = await service.generate(context, { goals: goals() });
  const explanation = result.recommendations[0].explanation;
  assert.equal(explanation.opportunityReferences.length > 0, true);
  assert.equal(Array.isArray(explanation.unknowns), true);
  assert.equal(Array.isArray(explanation.conflicts), true);
  assert.equal(explanation.llmCalls, 0);
  assert.equal(explanation.causalClaimsGenerated, 0);
  assert.equal(explanation.inventedForecasts, 0);
});

test('human review and overrides preserve system recommendation and do not approve execution', async () => {
  const { service } = await makeService();
  await seedOpportunities(service);
  const result = await service.generate(context, { goals: goals() });
  const reviewed = await service.review(result.plan.id, context, { action: 'partially_accept', selectedRecommendationIds: [result.recommendations[0].id] });
  const override = await service.overrideRecommendation(result.recommendations[0].id, context, { priorityBand: 'high', reason: 'Explicit human reason.' });
  assert.equal(reviewed.plan.status, 'partially_accepted');
  assert.equal(reviewed.strategyAcceptanceApprovalBypasses, 0);
  assert.equal(reviewed.sourceEvidenceMutated, 0);
  assert.equal(override.review.systemRecommendation.id, result.recommendations[0].id);
  assert.equal(override.review.reason, 'Explicit human reason.');
});

test('explicit recommendation to task conversion is idempotent and preserves approval/execution boundary', async () => {
  const { service, taskRepository } = await makeService();
  await seedOpportunities(service);
  const result = await service.generate(context, { goals: goals() });
  const first = await service.convertRecommendationToTask(result.recommendations[0].id, context);
  const second = await service.convertRecommendationToTask(result.recommendations[0].id, context);
  assert.equal(first.task.id, second.task.id);
  assert.equal(second.duplicateTask, true);
  assert.equal((await taskRepository.listTasks({ projectId: context.projectId })).length, 1);
  assert.equal(first.approvalBypasses, 0);
  assert.equal(first.automaticExecutions, 0);
  assert.equal(first.seoSuccessClaims, 0);
});

test('history preserves versions, supersedes previous current plan, and compares without causation', async () => {
  const { service, repositories } = await makeService();
  await seedOpportunities(service);
  const first = await service.generate(context, { goals: goals() });
  const second = await service.generate(context, { goals: goals(), forceNewVersion: true });
  const historical = await repositories.planRepository.findById(first.plan.id);
  const comparison = await service.compare(first.plan.id, second.plan.id, context);
  assert.equal(historical.status, 'superseded');
  assert.equal((await service.history(context)).length, 2);
  assert.equal(Array.isArray(comparison.changes), true);
  assert.equal(comparison.causalExplanationGenerated, false);
});

test('tenant and project isolation block plan, recommendation, and comparison reads', async () => {
  const { service } = await makeService();
  await seedOpportunities(service);
  const result = await service.generate(context, { goals: goals() });
  const other = { organizationId: 'org-other', projectId: 'project-other', userId: 'other' };
  await assert.rejects(() => service.getPlan(result.plan.id, other), /strategy_plan_not_found/);
  await assert.rejects(() => service.getRecommendation(result.recommendations[0].id, other), /strategy_recommendation_not_found/);
  await assert.rejects(() => service.generate(context, { dependencies: [{ id: 'bad', organizationId: context.organizationId, projectId: 'other', fromRecommendationId: 'a', toRecommendationId: 'b', type: 'requires' }] }), /strategy_cross_project_reference/);
});

test('strategy storage parity and job idempotency preserve deterministic boundaries', async () => {
  const a = await makeService();
  const b = await makeService();
  await seedOpportunities(a.service);
  await seedOpportunities(b.service);
  const first = await a.service.generate(context, { goals: goals() });
  const second = await b.service.generate(context, { goals: goals() });
  assert.equal(first.recommendations.length, second.recommendations.length);
  assert.equal(first.plan.strategicThemes.length, second.plan.strategicThemes.length);

  const processor = new StrategyGenerationJobProcessor({ strategyService: a.service });
  const registry = new JobProcessorRegistry({ processors: [processor] });
  const job = { id: 'strategy-job', organizationId: context.organizationId, projectId: context.projectId, createdByUserId: context.userId, jobType: 'strategy_generate', payload: { goals: goals() } };
  assert.equal(registry.resolve(job), processor);
  const jobResult = await processor.process(job);
  await processor.process(job);
  assert.equal(jobResult.success, true);
  assert.equal((await a.repositories.planRepository.count({ organizationId: context.organizationId, projectId: context.projectId })), 1);
});

async function makeService() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'digimind-strategy-'));
  const opportunityRepository = new UnifiedSeoOpportunityRepository({ filePath: path.join(dir, 'opportunities.csv') });
  const relationshipRepository = new OpportunityRelationshipRepository({ filePath: path.join(dir, 'relationships.csv') });
  const taskRepository = new TaskRepository({ filePath: path.join(dir, 'tasks.csv') });
  const repositories = {
    planRepository: new SeoStrategyPlanRepository({ filePath: path.join(dir, 'plans.csv') }),
    recommendationRepository: new StrategicRecommendationRepository({ filePath: path.join(dir, 'recommendations.csv') }),
    constraintRepository: new StrategyConstraintRepository({ filePath: path.join(dir, 'constraints.csv') }),
    reviewRepository: new StrategyReviewRepository({ filePath: path.join(dir, 'reviews.csv') })
  };
  const taskService = new TaskService({ repository: taskRepository });
  const opportunityService = new OpportunityService({ repositories: { opportunityRepository, relationshipRepository }, taskService });
  const service = new StrategyEngineService({ repositories, opportunityService, taskService });
  return { service, repositories, opportunityRepository, relationshipRepository, taskRepository };
}

async function seedOpportunities(service) {
  await service.opportunityService.scanSources(sources(), context);
}

function goals() {
  return [
    { id: 'goal-tech', organizationId: context.organizationId, projectId: context.projectId, type: 'technical', title: 'Improve technical accessibility', primary: true },
    { id: 'goal-content', organizationId: context.organizationId, projectId: context.projectId, type: 'content', title: 'Improve content growth' },
    { id: 'goal-conflict', organizationId: context.organizationId, projectId: context.projectId, type: 'authority', status: 'conflicted', title: 'Conflicting authority goal' }
  ];
}

function sources() {
  return [
    { id: 'strategy-tech', organizationId: context.organizationId, projectId: context.projectId, projectPageId: 'page-a', snapshotId: 'snap-a', issueCode: 'NO_TITLE', category: 'metadata', severity: 'error', title: 'Missing technical title', description: 'Page has no title.', status: 'open', detectedAt: '2026-09-01T00:00:00.000Z' },
    { id: 'strategy-content', organizationId: context.organizationId, projectId: context.projectId, opportunityType: 'content_refresh', contentItemId: 'content-a', priority: 'high', status: 'new', evidence: { summary: 'Refresh content.' }, detectedAt: '2026-09-02T00:00:00.000Z' },
    { id: 'strategy-performance', organizationId: context.organizationId, projectId: context.projectId, signalType: 'ctr_review_opportunity', query: 'seo', projectPageId: 'page-a', priority: 'normal', evidence: {}, status: 'new', detectedAt: '2026-09-03T00:00:00.000Z' },
    { id: 'strategy-prospect', organizationId: context.organizationId, projectId: context.projectId, domain: 'partner.example', websiteUrl: 'https://partner.example', category: 'guest_post', priority: 'medium', status: 'shortlisted', createdAt: '2026-09-04T00:00:00.000Z' }
  ];
}
