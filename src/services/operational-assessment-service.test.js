import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createProjectOperationalState, createSourceSummary } from '../models/project-operational-state.js';
import { OPERATIONAL_NEED_TYPES } from '../models/operational-assessment.js';
import { OperationalAssessmentService } from './operational-assessment-service.js';

const context = { organizationId: 'org-a', projectId: 'project-a' };
const clockA = { now: () => new Date('2026-10-07T10:00:00.000Z') };
const clockB = { now: () => new Date('2026-10-07T11:00:00.000Z') };

function domain(name, overrides = {}) {
  const refs = overrides.refs || [{ id: `${name}-1`, type: name, organizationId: context.organizationId, projectId: context.projectId, status: overrides.status || 'current', sourceVersion: `${name}-v1` }];
  return createSourceSummary({
    availability: 'available',
    count: refs.length,
    countsByStatus: refs.reduce((acc, ref) => {
      acc[ref.status || 'current'] = (acc[ref.status || 'current'] || 0) + 1;
      return acc;
    }, {}),
    refs,
    latestObservedAt: '2026-10-07T09:00:00.000Z',
    freshness: { state: 'fresh', evaluatedAt: '2026-10-07T10:00:00.000Z' },
    sourceStateVersion: `${name}-v1`,
    ...overrides
  });
}

function state(overrides = {}) {
  return createProjectOperationalState({
    organizationId: context.organizationId,
    projectId: context.projectId,
    capturedAt: overrides.capturedAt || '2026-10-07T09:59:00.000Z',
    stateVersion: overrides.stateVersion || 'state-v1',
    projectState: domain('project', { goalStateVersion: 'goal-v1' }),
    evidenceState: domain('evidence'),
    opportunityState: domain('opportunity', { basisEvidenceStateVersion: 'evidence-v1' }),
    strategyState: domain('strategy', { basisOpportunityStateVersion: 'opportunity-v1', basisGoalStateVersion: 'goal-v1' }),
    aiState: domain('ai', { providerCallsStarted: 0, generationRequested: false }),
    decisionState: domain('decision', { count: 0, refs: [], countsByStatus: {} }),
    actionState: domain('action', { count: 0, refs: [], countsByStatus: {} }),
    taskState: domain('task', { count: 0, refs: [], countsByStatus: {} }),
    approvalState: domain('approval', { count: 0, refs: [], countsByStatus: {} }),
    executionState: domain('execution', { count: 0, refs: [], countsByStatus: {} }),
    verificationState: domain('verification', { count: 0, refs: [], countsByStatus: {} }),
    changeState: domain('change', { count: 0, refs: [], countsByStatus: {} }),
    impactState: domain('impact', { count: 0, refs: [], countsByStatus: {} }),
    learningState: domain('learning', { count: 0, refs: [], countsByStatus: {} }),
    ...overrides
  });
}

function assess(projectState, clock = clockA, policy = {}) {
  return new OperationalAssessmentService({ clock, policy }).assess(projectState);
}

function allNeeds(assessment) {
  return [
    ...assessment.workNow,
    ...assessment.humanAttention,
    ...assessment.blocked,
    ...assessment.deferred,
    ...assessment.followUpRequired,
    ...assessment.alreadyInProgress,
    ...assessment.noActionNeeded
  ];
}

function has(assessment, needType, classification) {
  return allNeeds(assessment).some((need) => need.needType === needType && need.classification === classification);
}

test('OperationalAssessment produces deterministic semantic need identity across assessment time', () => {
  const first = assess(state({
    evidenceState: domain('evidence', { freshness: { state: 'stale', evaluatedAt: '2026-10-07T09:59:00.000Z' } })
  }), clockA);
  const second = assess(state({
    evidenceState: domain('evidence', { freshness: { state: 'stale', evaluatedAt: '2026-10-07T11:00:00.000Z' } })
  }), clockB);
  const changed = assess(state({
    evidenceState: domain('evidence', { sourceStateVersion: 'evidence-v2', freshness: { state: 'stale', evaluatedAt: '2026-10-07T11:00:00.000Z' } })
  }), clockB);
  const firstNeed = first.workNow.find((need) => need.needType === 'evidence_refresh');
  const secondNeed = second.workNow.find((need) => need.needType === 'evidence_refresh');
  const changedNeed = changed.workNow.find((need) => need.needType === 'evidence_refresh');

  assert.equal(firstNeed.idempotencyKey, secondNeed.idempotencyKey);
  assert.notEqual(first.assessedAt, second.assessedAt);
  assert.notEqual(firstNeed.idempotencyKey, changedNeed.idempotencyKey);
  assert.equal(first.assessmentId, second.assessmentId);
  assert.notEqual(first.assessmentId, changed.assessmentId);
});

test('Intelligence detection preserves unknown and unavailable semantics', () => {
  const missing = assess(state({ evidenceState: domain('evidence', { count: 0, refs: [], countsByStatus: {} }) }));
  const unavailable = assess(state({ evidenceState: domain('evidence', { availability: 'unavailable', count: null, refs: [], countsByStatus: {}, freshness: { state: 'unknown', evaluatedAt: '2026-10-07T10:00:00.000Z' } }) }));
  const unknownStrategyBasis = assess(state({ strategyState: domain('strategy', { basisOpportunityStateVersion: null, basisGoalStateVersion: null }) }));

  assert.equal(has(missing, 'evidence_refresh', 'work_now'), true);
  assert.equal(has(unavailable, 'evidence_refresh', 'work_now'), false);
  assert.equal(has(unavailable, 'operational_reconciliation', 'blocked'), true);
  assert.equal(unavailable.blocked[0].facts.count, null);
  assert.equal(has(unknownStrategyBasis, 'strategy_refresh', 'work_now'), false);
});

test('Opportunity, strategy, and AI needs use only explicit bounded basis facts', () => {
  const assessment = assess(state({
    evidenceState: domain('evidence', { sourceStateVersion: 'evidence-v2' }),
    opportunityState: domain('opportunity', { basisEvidenceStateVersion: 'evidence-v1', sourceStateVersion: 'opportunity-v2' }),
    strategyState: domain('strategy', { basisOpportunityStateVersion: 'opportunity-v1', basisGoalStateVersion: 'goal-v1' }),
    aiState: domain('ai', { availability: 'unavailable', count: null, refs: [], providerCallsStarted: 0, generationRequested: false })
  }));

  assert.equal(has(assessment, 'opportunity_refresh', 'work_now'), true);
  assert.equal(has(assessment, 'strategy_refresh', 'work_now'), true);
  assert.equal(has(assessment, 'ai_advisory_refresh', 'deferred'), true);
  assert.equal(has(assessment, 'evidence_refresh', 'no_action_needed'), true);
  assert.equal(assessment.workNow.some((need) => need.needType === 'ai_advisory_refresh'), false);
});

test('Decision and action detection classifies authority needs without granting authority', () => {
  const assessment = assess(state({
    decisionState: domain('decision', { countsByStatus: { proposed: 1 }, proposalEvaluationDueCount: 1, acceptedWithoutActionCount: 1 }),
    actionState: domain('action', { needsRevalidationCount: 1, humanReviewRequiredCount: 1, taskConversionReadyCount: 1, blockedByDecisionAuthorityCount: 1, activeEquivalentCount: 1 })
  }));

  assert.equal(has(assessment, 'decision_proposal_evaluation', 'work_now'), true);
  assert.equal(has(assessment, 'decision_human_review', 'human_attention'), true);
  assert.equal(has(assessment, 'action_generation', 'work_now'), true);
  assert.equal(has(assessment, 'action_revalidation', 'work_now'), true);
  assert.equal(has(assessment, 'action_human_review', 'human_attention'), true);
  assert.equal(has(assessment, 'task_conversion_review', 'human_attention'), true);
  assert.equal(has(assessment, 'action_generation', 'blocked'), true);
  assert.equal(has(assessment, 'action_generation', 'already_in_progress'), true);
  assert.equal(assessment.humanAttention.some((need) => need.needType === 'decision_human_review'), true);
});

test('Execution and outcome detection keeps approval, verification, change, impact, and learning separate', () => {
  const assessment = assess(state({
    approvalState: domain('approval', { countsByStatus: { pending: 1 }, attentionRequiredCount: 1 }),
    executionState: domain('execution', { countsByStatus: { running: 1 }, activeEquivalentCount: 1 }),
    verificationState: domain('verification', { assessmentDueCount: 1, reviewRequiredCount: 1 }),
    changeState: domain('change', { qualificationPendingCount: 1 }),
    impactState: domain('impact', { observationNotMatureCount: 1, ambiguousObservationCount: 1, maturesAt: '2026-10-14T00:00:00.000Z' }),
    learningState: domain('learning', { refreshAvailableCount: 1 })
  }));

  assert.equal(has(assessment, 'approval_attention', 'human_attention'), true);
  assert.equal(has(assessment, 'verification_assessment', 'work_now'), true);
  assert.equal(has(assessment, 'verification_review', 'human_attention'), true);
  assert.equal(has(assessment, 'change_qualification', 'work_now'), true);
  assert.equal(has(assessment, 'impact_observation', 'deferred'), true);
  assert.equal(has(assessment, 'impact_observation', 'follow_up_required'), true);
  assert.equal(has(assessment, 'impact_review', 'human_attention'), true);
  assert.equal(has(assessment, 'learning_refresh', 'work_now'), true);
  assert.equal(has(assessment, 'verification_assessment', 'already_in_progress'), true);
  assert.equal(assessment.deferred[0].timing.maturesAt, '2026-10-14T00:00:00.000Z');
});

test('Assessment preserves independent branches and bounds no-action and total results explicitly', () => {
  const assessment = assess(state({
    evidenceState: domain('evidence', { availability: 'unavailable', count: null, refs: [], countsByStatus: {} }),
    learningState: domain('learning', { refreshAvailableCount: 1 }),
    decisionState: domain('decision', { proposalEvaluationDueCount: 1 }),
    approvalState: domain('approval', { countsByStatus: { pending: 1 } }),
    verificationState: domain('verification', { assessmentDueCount: 1 }),
    impactState: domain('impact', { ambiguousObservationCount: 1 })
  }), clockA, { maxNeedsPerAssessment: 3, maxNoActionEntries: 1 });

  assert.equal(assessment.truncated, true);
  assert.equal(assessment.totalNeeds > 3, true);
  assert.equal(assessment.warnings.includes('operational_assessment_truncated'), true);
  assert.equal(assessment.blocked.length, 1);
  assert.equal(assessment.humanAttention.length <= 2, true);
  assert.equal(has(assessment, 'learning_refresh', 'work_now') || assessment.totalNeeds > assessment.workNow.length, true);
});

test('OperationalAssessmentService enforces controlled taxonomy, scope, and read-only architecture', async () => {
  const projectState = state({
    evidenceState: domain('evidence', { refs: Array.from({ length: 8 }, (_, index) => ({ id: `evidence-${index}`, type: 'evidence', organizationId: context.organizationId, projectId: context.projectId, status: 'stale' })), freshness: { state: 'stale', evaluatedAt: '2026-10-07T10:00:00.000Z' } })
  });
  const assessment = assess(projectState, clockA, { maxRefsPerNeed: 4 });
  const need = assessment.workNow.find((entry) => entry.needType === 'evidence_refresh');
  const serviceSource = await fs.readFile(new URL('./operational-assessment-service.js', import.meta.url), 'utf8');
  const detectorSource = await fs.readFile(new URL('./operational-need-detectors.js', import.meta.url), 'utf8');
  const modelSource = await fs.readFile(new URL('../models/operational-assessment.js', import.meta.url), 'utf8');
  const serviceDir = path.dirname(fileURLToPath(new URL('./operational-assessment-service.js', import.meta.url)));
  const entries = await fs.readdir(serviceDir);

  assert.equal(need.sourceRefs.length, 4);
  assert.deepEqual([...new Set(allNeeds(assessment).map((entry) => entry.needType))].every((needType) => OPERATIONAL_NEED_TYPES.includes(needType)), true);
  assert.equal(allNeeds(assessment).every((entry) => entry.sourceRefs.every((ref) => ref.organizationId === context.organizationId && ref.projectId === context.projectId)), true);
  assert.equal(/createTask|approveRequest|executeTask|scheduleJob|publishCommand|recordChange|evaluateImpact|buildLearning|OpenAi|DataForSEO|fetch\(|axios|dynamic import|require\(/i.test(`${serviceSource}\n${detectorSource}`), false);
  assert.equal(/execute_now|auto_approve|auto_fix|seo_success|ranking_improved|guaranteed|high_confidence_action/i.test(modelSource), false);
  assert.equal(entries.some((entry) => /operational-assessment-repository/i.test(entry)), false);
  assert.equal(entries.some((entry) => /operational-assessment-repository/i.test(entry)), false);
  assert.equal(/registerDetector|addDetector|constructor\(\{\s*detectors/.test(serviceSource), false);
});

test('OperationalAssessmentService fails closed on cross-scope source references', () => {
  assert.throws(() => assess(state({
    evidenceState: domain('evidence', { refs: [{ id: 'cross', type: 'evidence', organizationId: 'org-b', projectId: context.projectId }] })
  })), /tenant_scope_violation/);
  assert.throws(() => assess(state({
    approvalState: domain('approval', { refs: [{ id: 'cross-project', type: 'approval', organizationId: context.organizationId, projectId: 'project-b', status: 'pending' }], countsByStatus: { pending: 1 } })
  })), /project_scope_violation/);
});
