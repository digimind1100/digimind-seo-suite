import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { JobRepository } from '../data/job-repository.js';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { createHumanAttentionItem } from '../models/human-attention-item.js';
import { createOperationalFollowUpRequest } from '../models/operational-follow-up-request.js';
import { createOperationalAssessment } from '../models/operational-assessment.js';
import { createProjectOperationalState, createSourceSummary } from '../models/project-operational-state.js';
import { JobService } from './job-service.js';
import { OperationalRunService } from './operational-run-service.js';
import { HumanAttentionProjectionService } from './human-attention-projection-service.js';
import { OperationalFollowUpService, followUpScheduleMode } from './operational-follow-up-service.js';
import { OperationalReconciliationService, decideReconciliation } from './operational-reconciliation-service.js';
import { ControlPlaneCoordinator } from './control-plane-coordinator.js';
import { CoordinationPlanner } from './coordination-planner.js';
import { createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';
import { DeterministicControlPlaneCapabilityAdapter, OperationalCapabilityAdapterRegistry } from './operational-capability-adapter-registry.js';

const context = { organizationId: 'org-p6', projectId: 'project-p6' };
const clock = { now: () => new Date('2026-10-07T13:00:00.000Z'), isoNow: () => '2026-10-07T13:00:00.000Z' };

function tempFile(name) {
  return path.join(os.tmpdir(), `digimind-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.csv`);
}

function source(type) {
  return createSourceSummary({
    availability: 'available',
    count: 1,
    refs: [{ id: `${type}-1`, type, organizationId: context.organizationId, projectId: context.projectId }],
    freshness: { state: 'fresh', evaluatedAt: '2026-10-07T13:00:00.000Z' },
    sourceStateVersion: `${type}:v1`
  });
}

function state() {
  return createProjectOperationalState({
    organizationId: context.organizationId,
    projectId: context.projectId,
    capturedAt: '2026-10-07T12:59:00.000Z',
    stateVersion: 'phase6-state-v1',
    projectState: source('project'),
    evidenceState: source('evidence'),
    opportunityState: source('opportunity'),
    strategyState: source('strategy'),
    aiState: source('ai'),
    decisionState: source('decision'),
    actionState: source('action'),
    taskState: source('task'),
    approvalState: source('approval'),
    executionState: source('execution'),
    verificationState: source('verification'),
    changeState: source('change'),
    impactState: source('impact'),
    learningState: source('learning')
  });
}

function need(needType, classification = 'human_attention', overrides = {}) {
  return {
    needId: `need-${needType}-${classification}`,
    needType,
    sourceDomain: overrides.sourceDomain || `${needType}State`,
    sourceRefs: overrides.sourceRefs || [{ id: `${needType}-ref`, type: needType, organizationId: context.organizationId, projectId: context.projectId }],
    classification,
    reasonCodes: overrides.reasonCodes || [`${needType}_reason`],
    prerequisites: [],
    blockedBy: [],
    freshnessState: 'fresh',
    detectedAt: '2026-10-07T12:59:30.000Z',
    sourceStateVersion: overrides.sourceStateVersion || `${needType}:v1`,
    idempotencyKey: `need-${needType}-${classification}`,
    timing: overrides.timing || null,
    facts: overrides.facts || {}
  };
}

function assessment(needs) {
  return createOperationalAssessment({
    organizationId: context.organizationId,
    projectId: context.projectId,
    operationalRunId: 'run-phase6',
    stateVersion: 'phase6-state-v1',
    stateCapturedAt: '2026-10-07T12:59:00.000Z',
    assessedAt: '2026-10-07T12:59:30.000Z',
    needs,
    policy: { policyVersion: 'operational-assessment:v1' }
  });
}

test('HumanAttentionProjectionService maps human needs to projection-only attention and deduplicates semantically', () => {
  const service = new HumanAttentionProjectionService({ clock, policy: { maxAttentionRefs: 2 } });
  const manyRefs = Array.from({ length: 4 }, (_, index) => ({ id: `decision-${index}`, type: 'decision', organizationId: context.organizationId, projectId: context.projectId }));
  const facts = assessment([
    need('decision_human_review', 'human_attention', { sourceRefs: manyRefs }),
    need('action_human_review'),
    need('task_conversion_review'),
    need('approval_attention'),
    need('verification_review'),
    need('impact_review')
  ]);
  const projected = service.project({ context, assessment: facts, results: [] });
  const repeated = service.project({ context, assessment: facts, results: [], previousItems: projected.items });
  const byType = new Map(projected.items.map((item) => [item.attentionType, item]));

  assert.equal(byType.has('decision_review'), true);
  assert.equal(byType.has('action_review'), true);
  assert.equal(byType.has('task_conversion_review'), true);
  assert.equal(byType.has('approval_required'), true);
  assert.equal(byType.has('verification_review'), true);
  assert.equal(byType.has('impact_review'), true);
  assert.equal(projected.items.some((item) => ['approve', 'reject', 'resolve', 'accept', 'execute', 'convert', 'force', 'override'].some((method) => typeof item[method] === 'function')), false);
  assert.deepEqual(projected.items.map((item) => item.idempotencyKey), repeated.items.map((item) => item.idempotencyKey));
  assert.equal(repeated.items[0].firstObservedAt, projected.items[0].firstObservedAt);
  assert.equal(byType.get('decision_review').sourceRefs.length, 2);
  assert.equal(byType.get('decision_review').sourceRefsTruncated, true);
  assert.equal(byType.get('decision_review').urgency, 'normal');
});

test('Human attention resolves from authoritative assessment state and fails closed on scoped refs', () => {
  const service = new HumanAttentionProjectionService({ clock });
  const open = service.project({ context, assessment: assessment([need('decision_human_review')]) });
  const resolved = service.project({ context, assessment: assessment([]) });
  const crossTenant = assessment([need('decision_human_review', 'human_attention', { sourceRefs: [{ id: 'bad', type: 'decision', organizationId: 'other-org', projectId: context.projectId }] })]);

  assert.equal(open.items.length, 1);
  assert.equal(resolved.items.length, 0);
  assert.throws(() => service.project({ context, assessment: crossTenant }), /tenant_scope_violation/);
  assert.equal(open.items[0].urgency.includes('ranking'), false);
  assert.equal(open.items[0].urgency.includes('ROI'), false);
});

test('OperationalFollowUpService uses closed types, bounded payloads, and existing JobService idempotency', async () => {
  const jobFile = tempFile('phase6-jobs');
  const jobService = new JobService({ repository: new JobRepository({ filePath: jobFile }), clock });
  const service = new OperationalFollowUpService({ jobService, clock });
  const run = { id: 'run-phase6', organizationId: context.organizationId, projectId: context.projectId };
  const facts = assessment([
    need('verification_assessment', 'follow_up_required', { timing: { dueAt: '2026-10-08T13:00:00.000Z' } }),
    need('impact_observation', 'follow_up_required', { timing: { dueAt: '2026-10-09T13:00:00.000Z' } }),
    need('evidence_refresh', 'follow_up_required')
  ]);
  const first = await service.requestFollowUps({ context, run, assessment: facts });
  const second = await service.requestFollowUps({ context, run, assessment: facts });
  const jobs = await jobService.listJobs({}, { ...context, system: true });

  assert.throws(() => createOperationalFollowUpRequest({ ...context, followUpType: 'execution_retry', sourceRunId: run.id }), /Unsupported|not allowed/);
  assert.equal(first.requests.some((item) => item.followUpType === 'future_verification'), true);
  assert.equal(first.requests.some((item) => item.followUpType === 'future_impact_observation'), true);
  assert.equal(first.requests.some((item) => item.followUpType === 'freshness_reassessment'), true);
  assert.equal(first.jobsScheduled, 2);
  assert.equal(second.jobsReused, 2);
  assert.equal(jobs.jobs.length, 2);
  for (const job of jobs.jobs) {
    assert.equal(job.jobType, 'seo_operations_evaluation');
    assert.equal('state' in job.payload, false);
    assert.equal('assessment' in job.payload, false);
    assert.equal('plan' in job.payload, false);
    assert.equal('serviceName' in job.payload, false);
    assert.equal('functionName' in job.payload, false);
    assert.equal(job.payload.followUpType === 'freshness_reassessment', false);
  }
  assert.equal(first.requests.filter((item) => item.followUpType === 'freshness_reassessment').map(followUpScheduleMode)[0], 'unscheduled_due_to_unknown_time');
  await fs.rm(jobFile, { force: true });
});

test('Human-state and async follow-ups are event-driven or reconciliation requirements, not polling or old-plan execution', async () => {
  const service = new OperationalFollowUpService({ clock });
  const run = { id: 'run-phase6', organizationId: context.organizationId, projectId: context.projectId };
  const facts = assessment([]);
  const attention = [createHumanAttentionItem({
    ...context,
    attentionType: 'decision_review',
    sourceDomain: 'decisionState',
    authoritativeWorkflow: 'SEO Decision workflow',
    firstObservedAt: '2026-10-07T13:00:00.000Z',
    lastObservedAt: '2026-10-07T13:00:00.000Z'
  })];
  const results = [{ resultId: 'result-1', organizationId: context.organizationId, projectId: context.projectId, needId: 'need-ai', inputFingerprint: 'fp-ai', uncertainDispatch: true, reasonCodes: [], idempotencyKey: 'result-1' }];
  const output = await service.requestFollowUps({ context, run, assessment: facts, results, attentionItems: attention });
  const modes = new Map(output.requests.map((request) => [request.followUpType, followUpScheduleMode(request)]));

  assert.equal(modes.get('human_state_change'), 'event_driven_only');
  assert.equal(modes.get('async_completion'), 'event_driven_only');
  assert.equal(modes.get('reconciliation'), 'reconciliation_requirement');
  assert.equal(output.jobsScheduled, 0);
  assert.equal(output.requests.some((request) => JSON.stringify(request).includes('execute')), false);
});

test('OperationalReconciliationService reads authoritative state and never retries or invokes capability', async () => {
  const calls = { reads: 0, adapter: 0, recovery: 0 };
  const service = new OperationalReconciliationService({
    clock,
    authoritativeStateReader: {
      async read(request) {
        calls.reads += 1;
        return { organizationId: request.organizationId, projectId: request.projectId, completed: true, refs: [{ id: 'target-1', type: 'ai', organizationId: request.organizationId, projectId: request.projectId }] };
      }
    }
  });
  const result = await service.reconcile({
    ...context,
    operationalRunId: 'run-phase6',
    nodeId: 'node-ai',
    capabilityId: 'seo.ai.evaluate_advisory_refresh',
    idempotencyKey: 'result-ai',
    inputFingerprint: 'fp-ai',
    uncertainReason: 'uncertain_dispatch'
  });

  assert.equal(result.state, 'confirmed_completed');
  assert.equal(result.retryBehavior, 'do_not_retry_completed_authoritative_state_exists');
  assert.equal(calls.reads, 1);
  assert.equal(calls.adapter, 0);
  assert.equal(calls.recovery, 0);
  assert.equal(decideReconciliation({ activeEquivalent: true }).state, 'confirmed_dispatched');
  assert.equal(decideReconciliation({ notStarted: true }).state, 'confirmed_not_started');
  assert.equal(decideReconciliation({}).state, 'still_uncertain');
  assert.equal(decideReconciliation({ conflict: true }).state, 'conflict_detected');
  assert.equal(decideReconciliation({ conflict: true, requiresHumanReview: true }).state, 'human_review_required');
});

test('Reconciliation fails closed on cross-scope authoritative state', async () => {
  const tenantService = new OperationalReconciliationService({ authoritativeStateReader: { read: async () => ({ organizationId: 'other-org', projectId: context.projectId }) } });
  const projectService = new OperationalReconciliationService({ authoritativeStateReader: { read: async () => ({ organizationId: context.organizationId, projectId: 'other-project' }) } });
  const request = {
    ...context,
    operationalRunId: 'run-phase6',
    nodeId: 'node-ai',
    capabilityId: 'seo.ai.evaluate_advisory_refresh',
    idempotencyKey: 'result-ai',
    inputFingerprint: 'fp-ai',
    uncertainReason: 'uncertain_dispatch'
  };

  await assert.rejects(() => tenantService.reconcile(request), /tenant_scope_violation/);
  await assert.rejects(() => projectService.reconcile(request), /project_scope_violation/);
});

test('ControlPlaneCoordinator projects attention, requests follow-up, reconciles uncertain dispatch, and completes the run', async () => {
  const runFile = tempFile('phase6-runs');
  const jobFile = tempFile('phase6-control-jobs');
  const registry = createDefaultOperationalCapabilityRegistry();
  const counters = { ai: 0 };
  const safeService = {
    async asyncAi(input) {
      counters.ai += 1;
      return { id: 'async-ai-accepted', type: 'ai_advisory', organizationId: input.organizationId, projectId: input.projectId, asyncDispatch: true, uncertainDispatch: true };
    }
  };
  const coordinator = new ControlPlaneCoordinator({
    operationalRunService: new OperationalRunService({ repository: new OperationalRunRepository({ filePath: runFile }) }),
    stateBuilder: { build: async () => state() },
    assessmentService: { assess: () => assessment([
      need('ai_advisory_refresh', 'work_now'),
      need('decision_human_review', 'human_attention'),
      need('verification_assessment', 'follow_up_required', { timing: { dueAt: '2026-10-08T13:00:00.000Z' } })
    ]) },
    planner: new CoordinationPlanner({ registry, clock }),
    capabilityRegistry: registry,
    adapterRegistry: new OperationalCapabilityAdapterRegistry({
      capabilityRegistry: registry,
      adapters: [new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.ai.evaluate_advisory_refresh', owningService: safeService, methodName: 'asyncAi', asyncDispatch: true })]
    }),
    followUpService: new OperationalFollowUpService({ jobService: new JobService({ repository: new JobRepository({ filePath: jobFile }), clock }), clock }),
    reconciliationService: new OperationalReconciliationService({ clock, authoritativeStateReader: { read: async (request) => ({ organizationId: request.organizationId, projectId: request.projectId, status: 'unknown' }) } }),
    projectService: { findProjectById: async (projectId) => ({ id: projectId, organizationId: context.organizationId, status: 'active' }) },
    clock
  });
  const output = await coordinator.run(context);

  assert.equal(output.run.status, 'completed');
  assert.equal(output.run.status === 'waiting_approval', false);
  assert.equal(output.attentionProjection.items.length, 1);
  assert.equal(output.followUpSummary.requests.some((request) => request.followUpType === 'future_verification'), true);
  assert.equal(output.followUpSummary.requests.some((request) => request.followUpType === 'reconciliation'), true);
  assert.equal(output.followUpSummary.jobsScheduled, 1);
  assert.equal(output.reconciliations.length, 1);
  assert.equal(output.reconciliations[0].state, 'still_uncertain');
  assert.equal(counters.ai, 1);
  assert.equal(output.run.metrics.attentionItemsProjected, 1);
  assert.equal(output.run.metrics.followUpsRequested >= 2, true);
  assert.equal(output.run.metrics.reconciliationsPerformed, 1);
  assert.equal('projectState' in output.run.metadata.controlPlane, false);
  assert.equal('workNow' in output.run.metadata.controlPlane, false);
  await fs.rm(runFile, { force: true });
  await fs.rm(jobFile, { force: true });
});

test('Phase 6 architecture keeps protected authority and duplicated infrastructure absent', async () => {
  const serviceDir = path.dirname(fileURLToPath(new URL('./control-plane-coordinator.js', import.meta.url)));
  const phase6Sources = await Promise.all([
    fs.readFile(new URL('./human-attention-projection-service.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./operational-follow-up-service.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./operational-reconciliation-service.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./control-plane-coordinator.js', import.meta.url), 'utf8')
  ]);
  const serviceNames = await fs.readdir(serviceDir);
  const registry = new OperationalCapabilityAdapterRegistry({ capabilityRegistry: createDefaultOperationalCapabilityRegistry(), adapters: [] });

  assert.equal(/acceptDecision|grantApproval|convertActionToTask|startTaskExecution|executeTask|executionRecovery|RecoveryService|runFullSeoCycle|executeRun|executeTasks|resumeRun|OpenAi|DataForSEO|fetch\(|axios|publishCommand|new Function|eval\(/i.test(phase6Sources.join('\n')), false);
  assert.equal(serviceNames.some((entry) => /HumanAttentionRepository|FollowUpQueue|ControlPlaneQueue|NewScheduler|NewJobRepository|execution-retry|control-plane-recovery/i.test(entry)), false);
  assert.equal(typeof registry.register, 'undefined');
  assert.equal(registry.list().length, 0);
});
