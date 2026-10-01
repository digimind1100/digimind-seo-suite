import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { TaskRepository } from '../data/task-repository.js';
import {
  ActionCandidateRepository,
  ActionConflictRepository,
  ActionDependencyRepository,
  ActionProgressionAssessmentRepository,
  ActionVerificationRepository,
  SeoDecisionRepository,
  VerificationPlanRepository
} from '../data/seo-decision-orchestration-repositories.js';
import { ACTION_TYPE_DEFINITIONS, createActionCandidate, createSeoDecision } from '../models/seo-decision-orchestration.js';
import { AccessControlService } from './access-control-service.js';
import { ApprovalService } from './approval-service.js';
import { SeoDecisionActionOrchestrationService } from './seo-decision-orchestration-service.js';
import { TaskService } from './task-service.js';

const context = { organizationId: 'org-orch', projectId: 'project-orch', userId: 'user-owner', role: 'owner', actorType: 'human' };
const evidenceRef = { referenceType: 'technical_page_snapshot', referenceId: 'snap-1', organizationId: context.organizationId, projectId: context.projectId, relationship: 'supports', observedAt: '2026-09-20T00:00:00.000Z' };
const opportunityRef = { referenceType: 'unified_seo_opportunity', referenceId: 'opp-1', organizationId: context.organizationId, projectId: context.projectId, relationship: 'motivates' };
const strategyRef = { referenceType: 'strategic_recommendation', referenceId: 'rec-1', organizationId: context.organizationId, projectId: context.projectId, relationship: 'motivates' };

test('SEO decision proposals are deterministic, evidence-backed, deduped, and cannot be accepted by system or AI', async () => {
  const runtime = await makeRuntime();
  const first = await runtime.service.proposeDecision(context, proposalInput());
  const second = await runtime.service.proposeDecision(context, proposalInput());
  assert.equal(first.decision.status, 'proposed');
  assert.equal(first.duplicateProposal, false);
  assert.equal(second.duplicateProposal, true);
  assert.equal(second.decision.id, first.decision.id);
  await assert.rejects(() => runtime.service.acceptDecision(first.decision.id, { ...context, actorType: 'system', system: true }), /Only an authenticated authorized human/);
  await assert.rejects(() => runtime.service.acceptDecision(first.decision.id, { ...context, actorType: 'ai' }), /Only an authenticated authorized human/);
  const accepted = await runtime.service.acceptDecision(first.decision.id, context);
  assert.equal(accepted.decision.status, 'accepted');
  assert.deepEqual(accepted.decision.metadata.history.map((item) => item.eventType), ['decision_proposed', 'decision_under_review', 'decision_accepted']);
  assert.equal(accepted.taskCreatedAutomatically, false);
});

test('decision transitions protect terminal states, support defer review flow, and reject optimistic concurrency conflicts', async () => {
  const runtime = await makeRuntime();
  const decision = (await runtime.service.proposeDecision(context, { ...proposalInput(), title: 'Defer canonical review' })).decision;
  await runtime.service.reviewDecision(decision.id, context);
  const deferred = await runtime.service.deferDecision(decision.id, context, { reason: 'Wait for crawl recency', deferredUntil: '2026-10-01' });
  assert.equal(deferred.decision.status, 'deferred');
  const reviewed = await runtime.service.transitionDecision(decision.id, 'under_review', context);
  assert.equal(reviewed.status, 'under_review');
  const rejected = await runtime.service.rejectDecision(decision.id, context, { reason: 'No longer relevant' });
  assert.equal(rejected.decision.status, 'rejected');
  await assert.rejects(() => runtime.service.acceptDecision(decision.id, context), /Invalid decision transition/);
  await assert.rejects(() => runtime.repositories.decisionRepository.update(decision.id, { title: 'stale write' }, { expectedRecordVersion: 1 }), /concurrency_conflict/);
});

test('AI-only and insufficient evidence cannot create actionable decision authority', async () => {
  const runtime = await makeRuntime();
  await assert.rejects(() => runtime.service.proposeDecision(context, {
    ...proposalInput(),
    title: 'AI-only proposal',
    provenance: { aiInsightReferences: [{ referenceType: 'ai_intelligence_result', referenceId: 'ai-1', organizationId: context.organizationId, projectId: context.projectId }] },
    evidenceState: { sufficiency: 'sufficient', freshness: 'current', supportingEvidenceCount: 1 }
  }), /AI-only references cannot satisfy primary evidence/);
  await assert.rejects(() => runtime.service.proposeDecision(context, {
    ...proposalInput(),
    title: 'No evidence proposal',
    provenance: {},
    evidenceState: { sufficiency: 'unknown', freshness: 'unknown', supportingEvidenceCount: 0 }
  }), /No primary evidence/);
});

test('ActionCandidate validates controlled taxonomy, target, scope, parameter fingerprinting, and avoids worker lifecycle duplication', async () => {
  const runtime = await acceptedRuntime();
  const action = (await runtime.service.createActionCandidate(runtime.decision.id, context, actionInput())).actionCandidate;
  assert.equal(action.actionType, 'metadata_update');
  assert.equal(action.lifecycleState, 'proposed');
  assert.ok(action.parameters.parameterFingerprint);
  assert.equal(JSON.stringify(action).includes('running'), false);
  assert.equal(JSON.stringify(action).includes('workerName'), false);
  await assert.rejects(() => runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput(), title: 'bad type', actionType: 'custom_worker_action' }), /invalid_action_type|Missing required/);
  await assert.rejects(() => runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput(), title: 'bad target', target: { targetType: 'project' }, scope: { scopeType: 'organization_wide' } }), /invalid_action_scope|invalid_action_target/);
  await assert.rejects(() => runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput(), title: 'secret', parameters: { schemaVersion: 'v1', parameters: { apiKey: 'secret' } } }), /Sensitive action parameter/);
  const changed = await runtime.service.updateActionMaterialParameters(action.id, context, { schemaVersion: 'v1', parameters: { title: 'Updated deterministic title' } });
  assert.equal(changed.actionCandidate.actionVersion, 2);
  assert.equal(changed.revalidationRequired, true);
  assert.equal(changed.staleApprovalReused, false);
});

test('progression assessment separates blockers from candidate lifecycle and handles preconditions, dependencies, conflicts, freshness, and project state', async () => {
  const runtime = await acceptedRuntime();
  const blockedAction = (await runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput(), preconditions: [{ preconditionId: 'pre-hard', requirementClass: 'hard', status: 'unknown', description: 'Need current crawl' }] })).actionCandidate;
  const blocked = await runtime.service.evaluateActionProgression(blockedAction.id, context);
  assert.equal(blocked.assessment.progressionAllowed, false);
  assert.equal(blocked.assessment.blockers.some((item) => item.code === 'precondition_unknown'), true);
  assert.equal((await runtime.service.requireAction(blockedAction.id, context)).lifecycleState, 'proposed');

  const advisoryAction = (await runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput('advisory-action'), title: 'Advisory metadata', preconditions: [{ preconditionId: 'pre-adv', requirementClass: 'advisory', status: 'failed', description: 'Nice to have' }] })).actionCandidate;
  const advisory = await runtime.service.evaluateActionProgression(advisoryAction.id, context);
  assert.equal(advisory.assessment.progressionAllowed, true);
  assert.equal(advisory.assessment.warnings.length, 1);

  const parent = (await runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput('parent'), title: 'Parent metadata' })).actionCandidate;
  const child = (await runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput('child'), title: 'Child metadata' })).actionCandidate;
  await runtime.service.addDependency(context, { actionCandidateId: child.id, dependsOnActionCandidateId: parent.id, dependencyClass: 'hard', reason: 'Parent first' });
  const depBlocked = await runtime.service.evaluateActionProgression(child.id, context);
  assert.equal(depBlocked.assessment.blockers.some((item) => item.code === 'dependency_incomplete'), true);
  await assert.rejects(async () => {
    await runtime.service.addDependency(context, { actionCandidateId: parent.id, dependsOnActionCandidateId: child.id, dependencyClass: 'hard', reason: 'cycle' });
  }, /dependency cycle|cycle/i);

  const left = (await runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput('left'), title: 'Left metadata' })).actionCandidate;
  const right = (await runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput('right'), title: 'Right metadata' })).actionCandidate;
  const conflict = (await runtime.service.createConflict(context, { actionCandidateIds: [left.id, right.id], conflictType: 'target_collision', severity: 'blocking', reason: 'Same target' })).conflict;
  const conflictBlocked = await runtime.service.evaluateActionProgression(left.id, context);
  assert.equal(conflictBlocked.assessment.blockers.some((item) => item.code === 'action_conflict_unresolved'), true);
  await assert.rejects(() => runtime.service.resolveConflict(conflict.id, context, { resolutionType: 'accept_conflict' }), /requires an explicit reason/);
  const resolved = await runtime.service.resolveConflict(conflict.id, context, { resolutionType: 'sequence_actions', reason: 'Sequence preserves intent' });
  assert.equal(resolved.conflict.status, 'resolved');
  assert.equal(resolved.conflict.resolutionHistory.length, 1);

  const staleAction = (await runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput('stale'), title: 'Stale metadata', freshness: 'stale' })).actionCandidate;
  const stale = await runtime.service.evaluateActionProgression(staleAction.id, context, { projectState: 'active' });
  assert.equal(stale.assessment.blockers.some((item) => item.code === 'stale_evidence'), true);
  const inactive = await runtime.service.evaluateActionProgression(advisoryAction.id, context, { projectState: 'paused' });
  assert.equal(inactive.assessment.blockers.some((item) => item.code === 'project_state_blocks_progression'), true);
});

test('explicit task conversion requires accepted decision, human actor, progression, idempotency, and reuses TaskService without executing', async () => {
  const runtime = await makeRuntime();
  const proposed = (await runtime.service.proposeDecision(context, { ...proposalInput(), title: 'Task blocked until accepted' })).decision;
  const action = (await runtime.service.createActionCandidate(proposed.id, context, actionInput())).actionCandidate;
  await assert.rejects(() => runtime.service.convertActionToTask(action.id, context), /Decision must be accepted/);
  await runtime.service.acceptDecision(proposed.id, context);
  await assert.rejects(() => runtime.service.convertActionToTask(action.id, { ...context, actorType: 'job', system: true }), /Only an authenticated authorized human/);
  const ready = await runtime.service.markReadyForTask(action.id, context);
  assert.equal(ready.actionCandidate.lifecycleState, 'ready_for_task');
  const first = await runtime.service.convertActionToTask(action.id, context);
  const second = await runtime.service.convertActionToTask(action.id, context);
  assert.equal(first.task.id, second.task.id);
  assert.equal(second.duplicateTask, true);
  assert.equal(first.actionCandidate.lifecycleState, 'task_linked');
  assert.equal(first.task.status, 'pending');
  assert.equal(runtime.service.retryExecution, undefined);
  assert.equal(runtime.service.retryTask, undefined);
});

test('verification is distinct from execution and only qualifying verified changes cross existing change boundary', async () => {
  const calls = [];
  const runtime = await acceptedRuntime({ impactService: { recordChange: async (input) => { calls.push(input); return { success: true, change: { id: 'change-1', ...input } }; } } });
  const reporting = (await runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput('reporting'), title: 'Reporting action', actionType: 'reporting', target: { targetType: 'project' }, scope: { scopeType: 'project_limited' } })).actionCandidate;
  const plan = (await runtime.service.createVerificationPlan(reporting.id, context, { requiredEvidenceTypes: ['report_snapshot'] })).verificationPlan;
  const verification = await runtime.service.recordVerification(reporting.id, context, { verificationPlanId: plan.id, executionRecordId: 'execution-1', observationIdentity: 'window-1', observations: [{ source: 'report_snapshot', id: 'report-1' }] });
  assert.equal(verification.verification.status, 'completed');
  assert.equal(verification.verification.changeQualification.qualifies, false);
  assert.equal(verification.verification.changeQualification.verificationEqualsImpact, false);
  assert.equal(calls.length, 0);

  const mutating = (await runtime.service.createActionCandidate(runtime.decision.id, context, { ...actionInput('content-change'), title: 'Content update', actionType: 'content_update', target: { targetType: 'content_item', targetId: 'content-1' }, scope: { scopeType: 'single_target', entityIds: ['content-1'] }, preconditions: [{ preconditionId: 'ok', requirementClass: 'hard', status: 'satisfied' }] })).actionCandidate;
  const mutatingPlan = (await runtime.service.createVerificationPlan(mutating.id, context, { requiredEvidenceTypes: ['content_analysis_snapshot'] })).verificationPlan;
  const changed = await runtime.service.recordVerification(mutating.id, context, { verificationPlanId: mutatingPlan.id, executionRecordId: 'execution-2', observationIdentity: 'window-2', observations: [{ source: 'content_analysis_snapshot', id: 'content-snap-1' }] });
  const duplicate = await runtime.service.recordVerification(mutating.id, context, { verificationPlanId: mutatingPlan.id, executionRecordId: 'execution-2', observationIdentity: 'window-2', observations: [{ source: 'content_analysis_snapshot', id: 'content-snap-1' }] });
  assert.equal(changed.verification.changeQualification.qualifies, true);
  assert.equal(duplicate.duplicateVerification, true);
  assert.equal(calls.length, 1);
});

test('tenant and project boundaries reject cross-scope decisions, actions, dependencies, and references', async () => {
  const runtime = await makeRuntime();
  await assert.rejects(() => runtime.service.proposeDecision(context, { ...proposalInput(), organizationId: 'org-other' }), /Cross-tenant/);
  await assert.rejects(() => runtime.service.proposeDecision(context, { ...proposalInput(), title: 'Cross evidence', provenance: { evidenceReferences: [{ ...evidenceRef, projectId: 'project-other' }] } }), /project_scope_violation/);
  const accepted = await acceptedRuntime();
  await assert.rejects(() => accepted.service.createActionCandidate(accepted.decision.id, context, { ...actionInput(), projectId: 'project-other' }), /Cross-project/);
});

test('model and registry safety constants preserve controlled action taxonomy and no execution lifecycle states', () => {
  assert.equal(Boolean(ACTION_TYPE_DEFINITIONS.metadata_update), true);
  assert.equal(Boolean(ACTION_TYPE_DEFINITIONS.custom), false);
  const decision = createSeoDecision({ ...proposalInput(), organizationId: context.organizationId, projectId: context.projectId });
  assert.equal(decision.status, 'proposed');
  const action = createActionCandidate({ ...actionInput(), organizationId: context.organizationId, projectId: context.projectId, decisionId: 'decision-1' });
  assert.equal(['running', 'retrying', 'execution_failed', 'awaiting_verification', 'approved'].includes(action.lifecycleState), false);
});

async function acceptedRuntime(options = {}) {
  const runtime = await makeRuntime(options);
  const decision = (await runtime.service.proposeDecision(context, proposalInput())).decision;
  const accepted = await runtime.service.acceptDecision(decision.id, context);
  return { ...runtime, decision: accepted.decision };
}

async function makeRuntime({ impactService } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'digimind-orchestration-test-'));
  const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(dir, 'approvals.csv') });
  const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
  const taskService = new TaskService({ repository: new TaskRepository({ filePath: path.join(dir, 'tasks.csv') }), approvalService });
  const repositories = {
    decisionRepository: new SeoDecisionRepository({ filePath: path.join(dir, 'decisions.csv') }),
    actionRepository: new ActionCandidateRepository({ filePath: path.join(dir, 'actions.csv') }),
    dependencyRepository: new ActionDependencyRepository({ filePath: path.join(dir, 'dependencies.csv') }),
    conflictRepository: new ActionConflictRepository({ filePath: path.join(dir, 'conflicts.csv') }),
    verificationPlanRepository: new VerificationPlanRepository({ filePath: path.join(dir, 'verification-plans.csv') }),
    verificationRepository: new ActionVerificationRepository({ filePath: path.join(dir, 'verifications.csv') }),
    assessmentRepository: new ActionProgressionAssessmentRepository({ filePath: path.join(dir, 'assessments.csv') })
  };
  const service = new SeoDecisionActionOrchestrationService({ repositories, taskService, accessControlService: new AccessControlService(), impactService });
  return { dir, service, repositories, taskService, approvalService };
}

function proposalInput() {
  return {
    title: 'Update metadata for synthetic landing page',
    description: 'Evidence-backed metadata update proposal.',
    decisionType: 'action_proposal',
    provenance: { evidenceReferences: [evidenceRef], opportunityReferences: [opportunityRef], strategyRecommendationReferences: [strategyRef], aiInsightReferences: [{ referenceType: 'ai_intelligence_result', referenceId: 'ai-ctx-1', organizationId: context.organizationId, projectId: context.projectId, relationship: 'contextualizes' }] },
    rationale: { deterministicReasons: ['Metadata issue is present in current technical evidence.'], knownUnknowns: ['Impact is not known before observation.'] },
    evidenceState: { sufficiency: 'sufficient', freshness: 'current', conflictState: 'none', supportingEvidenceCount: 1, conflictingEvidenceCount: 0 },
    policyReferences: [{ policyId: 'decision-authority-v1' }]
  };
}

function actionInput(suffix = 'main') {
  return {
    actionType: 'metadata_update',
    title: `Update synthetic page metadata ${suffix}`,
    description: 'Apply a bounded metadata update after human decision acceptance.',
    target: { targetType: 'page', targetId: `page-${suffix}`, url: `https://example.test/${suffix}` },
    scope: { scopeType: 'single_target', entityIds: [`page-${suffix}`] },
    parameters: { schemaVersion: 'v1', parameters: { title: `Synthetic title ${suffix}`, metaDescription: 'Synthetic description' } },
    evidenceReferences: [evidenceRef],
    preconditions: [{ preconditionId: `pre-${suffix}`, requirementClass: 'hard', status: 'satisfied', description: 'Evidence is current' }],
    freshness: 'current'
  };
}
