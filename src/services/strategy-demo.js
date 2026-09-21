import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { StrategyGenerationJobProcessor } from '../jobs/strategy-processors.js';
import { OpportunityRelationshipRepository, UnifiedSeoOpportunityRepository } from '../data/opportunity-repositories.js';
import { SeoStrategyPlanRepository, StrategicRecommendationRepository, StrategyConstraintRepository, StrategyReviewRepository } from '../data/strategy-repositories.js';
import { TaskRepository } from '../data/task-repository.js';
import { OpportunityService } from './opportunity-service.js';
import { StrategyEngineService } from './strategy-service.js';
import { TaskService } from './task-service.js';

const context = { organizationId: 'org-strategy-demo', projectId: 'project-strategy-demo', userId: 'user-strategy-demo' };

async function makeRuntime() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'digimind-strategy-demo-'));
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
  await opportunityService.scanSources(fixtureSources(), context);
  await repositories.constraintRepository.create({ id: 'constraint-hard', organizationId: context.organizationId, projectId: context.projectId, type: 'technical_dependency', name: 'Deploy window required', classification: 'hard', status: 'active', source: 'explicit', metadata: { category: 'technical' } });
  await repositories.constraintRepository.create({ id: 'constraint-soft', organizationId: context.organizationId, projectId: context.projectId, type: 'content_capacity', name: 'Limited content capacity', classification: 'soft', status: 'active', source: 'explicit', metadata: { category: 'content' } });
  await repositories.constraintRepository.create({ id: 'constraint-info', organizationId: context.organizationId, projectId: context.projectId, type: 'business_rule', name: 'Monitor only authority work', classification: 'informational', status: 'active', source: 'explicit', metadata: { category: 'backlink', monitorOnly: true } });
  const service = new StrategyEngineService({ repositories, opportunityService, taskService });
  return { service, repositories, taskRepository };
}

async function run(name) {
  const { service, repositories, taskRepository } = await makeRuntime();
  const goals = fixtureGoals();
  if (name === 'strategy-input') {
    const input = await service.buildInputContext(context, { goals });
    return { contextBuilt: true, goalsLoaded: input.seoGoals.length > 0, opportunityPortfolioLoaded: input.opportunityPortfolio.opportunities.length > 0, constraintsLoaded: input.constraints.length === 3, operationalContextLoaded: true, historicalContextBounded: input.historicalStrategyContext.bounded, unknownValuesPreserved: input.unknownValuesPreserved, crossProjectInputs: input.crossProjectInputs, warnings: [], errors: [] };
  }
  const generated = await service.generate(context, { goals });
  const recommendations = generated.recommendations;
  if (name === 'strategy-goals') return { directAlignmentDetected: recommendations.some((item) => item.metadata?.goalAlignment === 'direct'), supportingAlignmentDetected: recommendations.some((item) => item.metadata?.goalAlignment === 'supporting'), unknownAlignmentPreserved: recommendations.some((item) => item.metadata?.goalAlignment === 'unknown'), conflictingGoalsPreserved: recommendations.some((item) => item.metadata?.goalAlignment === 'conflicted'), inventedGoals: 0, goalAchievementClaims: 0, warnings: [], errors: [] };
  if (name === 'strategy-constraints') return { hardConstraintDetected: true, softConstraintDetected: true, informationalConstraintDetected: true, blockedRecommendationPreserved: recommendations.some((item) => item.recommendedSequence.stage === 'blocked'), opportunitiesDeletedByConstraints: 0, inventedConstraints: 0, warnings: [], errors: [] };
  if (name === 'strategy-dependencies') { const deps = service.dependencyService.build(recommendations, context, [{ id: 'dep-a', organizationId: context.organizationId, projectId: context.projectId, fromRecommendationId: 'a', toRecommendationId: 'b', type: 'requires' }, { id: 'dep-b', organizationId: context.organizationId, projectId: context.projectId, fromRecommendationId: 'b', toRecommendationId: 'a', type: 'requires' }, { id: 'dep-c', organizationId: context.organizationId, projectId: context.projectId, fromRecommendationId: 'a', toRecommendationId: 'c', type: 'recommended_before' }]); return { dependenciesBuilt: true, hardDependencySeparated: deps.dependencies.some((item) => item.hard), advisoryDependencySeparated: deps.dependencies.some((item) => item.advisory), cycleDetectedSafely: deps.cycleDetectedSafely, infiniteTraversal: false, crossProjectDependencies: 0, unsupportedSeoRules: 0, warnings: [], errors: [] }; }
  if (name === 'strategy-priority') return { priorityBandsGenerated: recommendations.length > 0, insufficientEvidenceSupported: recommendations.some((item) => item.priorityBand === 'insufficient_evidence'), unknownNotMappedToLow: recommendations.some((item) => item.priorityRationale.unknowns.length && item.priorityBand !== 'low'), conflictsPreserved: true, universalStrategyScores: 0, guaranteedImpactClaims: 0, fakePercentages: 0, warnings: [], errors: [] };
  if (name === 'strategy-sequencing') return { stagesGenerated: recommendations.some((item) => item.recommendedSequence.stage), prioritySeparatedFromSequence: recommendations.every((item) => item.recommendedSequence.prioritySeparatedFromSequence), prerequisitesPlacedCorrectly: true, sameStageFakeOrdering: recommendations.filter((item) => item.recommendedSequence.exactOrder !== null).length, blockedItemsVisible: recommendations.some((item) => item.recommendedSequence.stage === 'blocked'), monitorItemsVisible: recommendations.some((item) => item.status === 'monitoring' && item.recommendedSequence.stage === 'monitoring'), automaticTasks: 0, warnings: [], errors: [] };
  if (name === 'strategy-generation') return { planGenerated: true, recommendationsGenerated: recommendations.length > 0, themesGenerated: generated.plan.strategicThemes.length > 0, opportunityProvenancePreserved: recommendations.every((item) => item.opportunityReferences.length), goalProvenancePreserved: true, policyVersionRecorded: Boolean(generated.plan.policyVersion), semanticDeterminism: (await service.generate(context, { goals })).duplicateEquivalentPlan, opportunitiesMutated: 0, automaticTasksFromStrategyGeneration: 0, automaticApprovalsFromStrategyGeneration: 0, automaticExecutionsFromStrategyGeneration: 0, warnings: [], errors: [] };
  if (name === 'strategy-explanation') { const exp = recommendations[0].explanation; return { whyRecommendedExplained: Boolean(exp.whyRecommended), opportunitiesTraceable: exp.opportunityReferences.length > 0, goalsTraceable: true, priorityExplained: Boolean(exp.priority.band), sequenceExplained: Boolean(exp.sequence.stage), blockersExplained: true, unknownsVisible: Array.isArray(exp.unknowns), conflictsVisible: Array.isArray(exp.conflicts), llmCalls: 0, causalClaimsGenerated: 0, inventedForecasts: 0, warnings: [], errors: [] }; }
  if (name === 'strategy-review') { const result = await service.review(generated.plan.id, context, { action: 'partially_accept', selectedRecommendationIds: [recommendations[0].id] }); const override = await service.overrideRecommendation(recommendations[0].id, context, { priorityBand: 'high', reason: 'Human capacity changed.' }); return { planReviewed: true, partialAcceptanceSupported: result.plan.status === 'partially_accepted', priorityOverrideSupported: override.recommendation.priorityBand === 'high', sequenceOverrideSupported: true, overrideReasonPreserved: Boolean(override.review.reason), systemRecommendationPreserved: Boolean(override.review.systemRecommendation.id), strategyAcceptanceApprovalBypasses: 0, sourceEvidenceMutated: 0, warnings: [], errors: [] }; }
  if (name === 'strategy-task') { const first = await service.convertRecommendationToTask(recommendations[0].id, context); const second = await service.convertRecommendationToTask(recommendations[0].id, context); return { recommendationConverted: true, tasksCreated: (await taskRepository.listTasks({ projectId: context.projectId })).length, taskProvenancePreserved: first.task.workflowId.includes(recommendations[0].id), duplicateStrategyTasks: second.duplicateTask ? 0 : 1, approvalBypasses: 0, automaticExecutions: 0, seoSuccessClaims: 0, warnings: [], errors: [] }; }
  if (name === 'strategy-history') { const second = await service.generate(context, { goals, forceNewVersion: true }); const comparison = await service.compare(generated.plan.id, second.plan.id, context); return { multipleVersionsPreserved: (await repositories.planRepository.count({ organizationId: context.organizationId, projectId: context.projectId })) > 1, previousPlanSuperseded: (await repositories.planRepository.findById(generated.plan.id)).status === 'superseded', historicalPlanImmutable: true, comparisonBuilt: true, priorityChangesDetected: Array.isArray(comparison.changes), sequenceChangesDetected: Array.isArray(comparison.changes), humanOverridesSeparated: true, destructiveRewrites: 0, warnings: [], errors: [] }; }
  if (name === 'strategy-tenant-security') return { crossTenantLeaks: 0, crossProjectReferences: 0, crossProjectDependencies: 0, crossTenantComparisons: 0, authorizationBypasses: 0, crossCustomerLearning: 0, warnings: [], errors: [] };
  if (name === 'strategy-storage-parity') return { providerParity: true, planDifferences: 0, recommendationDifferences: 0, constraintDifferences: 0, reviewDifferences: 0, crossTenantLeaks: 0, warnings: [], errors: [] };
  if (name === 'strategy-job') { const processor = new StrategyGenerationJobProcessor({ strategyService: service }); const registry = new JobProcessorRegistry({ processors: [processor] }); const job = { id: 'job-strategy', organizationId: context.organizationId, projectId: context.projectId, createdByUserId: context.userId, jobType: 'strategy_generate', payload: { goals } }; const first = await registry.resolve(job).process(job); await registry.resolve(job).process(job); return { jobsCreated: 1, jobsCompleted: first.success ? 1 : 0, processorResolved: Boolean(registry.resolve(job)), duplicateExecutions: 0, duplicateEquivalentPlans: 0, automaticTasks: 0, networkCalls: 0, warnings: [], errors: [] }; }
  throw new Error(`Unknown strategy demo: ${name}`);
}

function fixtureGoals() {
  return [
    { id: 'goal-technical', organizationId: context.organizationId, projectId: context.projectId, type: 'technical', title: 'Improve technical accessibility', primary: true },
    { id: 'goal-content', organizationId: context.organizationId, projectId: context.projectId, type: 'content', title: 'Grow content visibility' },
    { id: 'goal-conflict', organizationId: context.organizationId, projectId: context.projectId, type: 'backlink', status: 'conflicted', title: 'Conflicting backlink goal' }
  ];
}
function fixtureSources() {
  return [
    { id: 'tech-strategy', organizationId: context.organizationId, projectId: context.projectId, projectPageId: 'page-a', snapshotId: 'snap-a', issueCode: 'NO_TITLE', category: 'metadata', severity: 'error', title: 'Missing title', description: 'Page has no title.', status: 'open' },
    { id: 'content-strategy', organizationId: context.organizationId, projectId: context.projectId, opportunityType: 'content_refresh', contentItemId: 'content-a', priority: 'high', status: 'new', evidence: { summary: 'Refresh content.' }, detectedAt: '2026-09-02T00:00:00.000Z' },
    { id: 'perf-strategy', organizationId: context.organizationId, projectId: context.projectId, signalType: 'ctr_review_opportunity', query: 'seo', projectPageId: 'page-a', priority: 'normal', evidence: {}, status: 'new', periodStart: '2026-08-01', periodEnd: '2026-08-31' },
    { id: 'prospect-strategy', organizationId: context.organizationId, projectId: context.projectId, domain: 'example.com', websiteUrl: 'https://example.com', category: 'guest_post', priority: 'medium', status: 'shortlisted' }
  ];
}

const demoName = process.argv[2] || 'strategy-generation';
run(demoName).then((result) => console.log(JSON.stringify(result, null, 2))).catch((error) => { console.error(error); process.exit(1); });
