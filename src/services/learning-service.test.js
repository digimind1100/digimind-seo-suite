import assert from 'node:assert/strict';
import test from 'node:test';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { MONGO_INDEX_DEFINITIONS } from '../storage/mongo-index-manager.js';
import { createSeoLearningEvidence, createSeoLearningPattern, createSeoOptimizationCandidate } from '../models/learning.js';
import { evidenceStrength, freshness, LearningEvidenceBuildProcessor, LearningPatternRefreshProcessor, OptimizationCandidateScanProcessor } from './learning-service.js';
import { createLearningDemoRuntime, learningContext, seedLearning } from '../learning/learning-demo-runtime.js';

test('learning evidence validates provenance, traceability, idempotency, completeness, and causality boundary', async () => {
  const runtime = await createLearningDemoRuntime('learning-evidence-test');
  const seeded = await seedLearning(runtime, { samples: 1 });
  const evidence = seeded.evidence[0];
  assert.equal(evidence.impactObservationId, seeded.observations[0].id);
  assert.equal(evidence.changeId, seeded.change.id);
  assert.equal(evidence.causalAttribution, 'not_established');
  assert.equal(evidence.evidenceCompleteness, 'complete');
  assert.ok(evidence.metadata.trace.taskId);
  const duplicate = await runtime.continuousLearningService.evidenceService.buildFromImpactObservation(seeded.observations[0].id, learningContext);
  assert.equal(duplicate.evidence.id, evidence.id);
  assert.throws(() => createSeoLearningEvidence({ organizationId: 'org', projectId: 'project', subjectType: 'page', subjectId: 'page', evidenceType: 'impact_observation', sourceType: 'impact_observation', sourceId: 'source', causalAttribution: 'caused' }), /cannot establish causation/);
});

test('learning evidence rejects cross-project source references and bounded repository access works', async () => {
  const runtime = await createLearningDemoRuntime('learning-scope-test');
  const seeded = await seedLearning(runtime, { samples: 2 });
  await assert.rejects(() => runtime.continuousLearningService.evidenceService.buildFromImpactObservation(seeded.observations[0].id, { organizationId: 'other', projectId: 'other', userId: 'other' }), /not found/i);
  assert.equal((await runtime.repositories.seoLearningEvidence.listForProject({ organizationId: learningContext.organizationId, projectId: learningContext.projectId, limit: 1 })).length, 1);
});

test('learning patterns group deterministically, preserve direction distribution, contradictory evidence, and avoid universal rules', async () => {
  const runtime = await createLearningDemoRuntime('learning-pattern-test');
  const seeded = await seedLearning(runtime, { samples: 4, contradictory: true });
  const pattern = seeded.patterns[0];
  assert.equal(pattern.sampleSize, 4);
  assert.ok(pattern.patternKey.includes('title_change'));
  assert.ok(pattern.directionCounts.positive > 0);
  assert.ok(pattern.directionCounts.negative > 0);
  assert.ok(pattern.contradictoryEvidenceCount > 0);
  assert.equal(pattern.evidenceStrength, 'conflicted');
  assert.equal(pattern.metadata.universalSeoRulesGenerated, 0);
  assert.equal(pattern.metadata.fakeConfidenceScores, 0);
  assert.equal(createSeoLearningPattern(pattern).patternKey, pattern.patternKey);
});

test('evidence strength and freshness are deterministic without fake confidence scores', () => {
  assert.equal(evidenceStrength({ sampleSize: 1, directionCounts: { positive: 1 }, completenessCounts: { complete: 1 }, contradictoryEvidenceCount: 0, overlappingEvidenceCount: 0 }), 'insufficient');
  assert.equal(evidenceStrength({ sampleSize: 2, directionCounts: { positive: 2 }, completenessCounts: { complete: 2 }, contradictoryEvidenceCount: 0, overlappingEvidenceCount: 0 }), 'limited');
  assert.equal(evidenceStrength({ sampleSize: 3, directionCounts: { positive: 3 }, completenessCounts: { complete: 3 }, contradictoryEvidenceCount: 0, overlappingEvidenceCount: 0 }), 'developing');
  assert.equal(evidenceStrength({ sampleSize: 5, directionCounts: { positive: 5 }, completenessCounts: { complete: 5 }, contradictoryEvidenceCount: 0, overlappingEvidenceCount: 0 }), 'established');
  assert.equal(evidenceStrength({ sampleSize: 3, directionCounts: { positive: 2, negative: 1 }, completenessCounts: { complete: 3 }, contradictoryEvidenceCount: 3, overlappingEvidenceCount: 0 }), 'conflicted');
  const clock = { now: () => new Date('2026-09-30T00:00:00.000Z') };
  assert.equal(freshness('2026-09-01T00:00:00.000Z', clock), 'current');
  assert.equal(freshness('2026-05-01T00:00:00.000Z', clock), 'aging');
  assert.equal(freshness('2026-01-01T00:00:00.000Z', clock), 'stale');
});

test('optimization candidates require evidence, dedupe, use lifecycle transitions, and convert to duplicate-safe tasks', async () => {
  const runtime = await createLearningDemoRuntime('learning-candidate-test');
  const seeded = await seedLearning(runtime, { samples: 5 });
  assert.ok(seeded.candidates.length > 0);
  const candidate = seeded.candidates[0];
  assert.equal(candidate.evidenceSummary.causalAttribution, 'not_established');
  assert.equal(candidate.metadata.automaticSeoChanges, 0);
  const duplicateScan = await runtime.continuousLearningService.candidateService.scanProject(learningContext);
  assert.equal(duplicateScan.candidates[0].id, candidate.id);
  const accepted = await runtime.continuousLearningService.candidateService.acceptCandidate(candidate.id, learningContext);
  assert.equal(accepted.candidate.status, 'accepted');
  const converted = await runtime.continuousLearningService.candidateService.convertCandidateToTask(candidate.id, learningContext);
  assert.ok(converted.candidate.taskId);
  const duplicate = await runtime.continuousLearningService.candidateService.convertCandidateToTask(candidate.id, learningContext);
  assert.equal(duplicate.duplicateTask, true);
  assert.throws(() => createSeoOptimizationCandidate({ organizationId: 'org', projectId: 'project', candidateType: 'fake', subjectType: 'page', subjectId: 'page', title: 'x', sourceType: 'learning_pattern', sourceId: 'pattern' }), /Invalid optimization candidate type/);
});

test('feedback loop read models preserve pattern candidate task change impact evidence traceability', async () => {
  const runtime = await createLearningDemoRuntime('learning-loop-test');
  const seeded = await seedLearning(runtime, { samples: 5 });
  const converted = await runtime.continuousLearningService.candidateService.convertCandidateToTask(seeded.candidates[0].id, learningContext);
  const history = await runtime.continuousLearningService.getOptimizationHistory(seeded.candidates[0].id, learningContext);
  assert.ok(history.pattern);
  assert.ok(history.evidence.length);
  assert.ok(converted.task);
  assert.ok(history.evidence.some((item) => item.changeId && item.impactObservationId));
  const summary = await runtime.continuousLearningService.getProjectLearningSummary(learningContext);
  assert.equal(summary.evidenceCount, seeded.evidence.length);
  assert.ok(summary.optimizationCandidateCount > 0);
  const learningContextRead = await runtime.continuousLearningService.getLearningContext(learningContext);
  assert.equal(learningContextRead.noPlannerMutation, true);
});

test('learning job processors resolve and remain idempotent', async () => {
  const runtime = await createLearningDemoRuntime('learning-job-test');
  await seedLearning(runtime, { samples: 3 });
  const processors = [new LearningEvidenceBuildProcessor({ learningService: runtime.continuousLearningService }), new LearningPatternRefreshProcessor({ learningService: runtime.continuousLearningService }), new OptimizationCandidateScanProcessor({ learningService: runtime.continuousLearningService })];
  const registry = new JobProcessorRegistry({ processors });
  for (const jobType of ['learning_evidence_build', 'learning_pattern_refresh', 'optimization_candidate_scan']) {
    const processor = registry.resolve({ jobType });
    assert.ok(processor);
    const first = await processor.process({ organizationId: learningContext.organizationId, projectId: learningContext.projectId, jobType, payload: {} }, learningContext);
    const second = await processor.process({ organizationId: learningContext.organizationId, projectId: learningContext.projectId, jobType, payload: {} }, learningContext);
    assert.equal(first.success, true);
    assert.equal(second.success, true);
  }
});

test('tenant isolation, storage parity, Mongo foundation, and empty read models remain safe', async () => {
  const csv = await createLearningDemoRuntime('learning-parity-csv');
  const memory = await createLearningDemoRuntime('learning-parity-memory', { provider: 'mock-database' });
  await seedLearning(csv, { samples: 3 });
  await seedLearning(memory, { samples: 3 });
  assert.equal((await csv.repositories.seoLearningEvidence.countForProject(learningContext)), (await memory.repositories.seoLearningEvidence.countForProject(learningContext)));
  assert.equal((await csv.repositories.seoLearningPatterns.countForProject(learningContext)), (await memory.repositories.seoLearningPatterns.countForProject(learningContext)));
  assert.equal((await csv.repositories.seoOptimizationCandidates.countForProject(learningContext)), (await memory.repositories.seoOptimizationCandidates.countForProject(learningContext)));
  const pattern = (await csv.repositories.seoLearningPatterns.listForProject(learningContext))[0];
  await assert.rejects(() => csv.continuousLearningService.patternService.getPattern(pattern.id, { organizationId: 'other', projectId: 'other' }), /not found/i);
  assert.ok(MONGO_INDEX_DEFINITIONS.seo_learning_evidence);
  assert.ok(MONGO_INDEX_DEFINITIONS.seo_learning_patterns);
  assert.ok(MONGO_INDEX_DEFINITIONS.seo_optimization_candidates);
  const empty = await createLearningDemoRuntime('learning-empty-test');
  const summary = await empty.continuousLearningService.getProjectLearningSummary(learningContext);
  assert.equal(summary.evidenceCount, 0);
  assert.equal(summary.patternCount, 0);
});
