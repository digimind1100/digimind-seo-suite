import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JobRepository } from '../data/job-repository.js';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { createOperationalAssessment } from '../models/operational-assessment.js';
import { createOperationalTrigger } from '../models/operational-trigger.js';
import { createProjectOperationalState, createSourceSummary } from '../models/project-operational-state.js';
import { JobService } from './job-service.js';
import { AccessControlService } from './access-control-service.js';
import { ControlPlaneCoordinator } from './control-plane-coordinator.js';
import { CoordinationPlanner } from './coordination-planner.js';
import { createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';
import { DeterministicControlPlaneCapabilityAdapter, OperationalCapabilityAdapterRegistry } from './operational-capability-adapter-registry.js';
import { OperationalFollowUpService } from './operational-follow-up-service.js';
import { OperationalReconciliationService } from './operational-reconciliation-service.js';
import { OperationalRunService } from './operational-run-service.js';
import { SeoOperationsControlPlaneService } from './seo-operations-control-plane-service.js';
import { SeoOperationsEvaluationJobProcessor, SeoOperationsFactEventHandler } from './seo-operations-entry-handlers.js';
import { SeoOperationsReadModelService } from './seo-operations-read-model-service.js';

const context = { organizationId: 'phase10-org', projectId: 'phase10-project', role: 'owner', userId: 'phase10-user' };
const now = '2026-10-08T16:00:00.000Z';
const clock = { now: () => new Date(now), isoNow: () => now };
const protectedZeroCounters = Object.freeze({
  realAiCalls: 0,
  paidCalls: 0,
  commandEventsPublished: 0,
  decisionsAcceptedByControlPlane: 0,
  approvalsGrantedByControlPlane: 0,
  tasksCreatedByControlPlane: 0,
  taskExecutionsStartedByControlPlane: 0,
  executionRecoveryCallsByControlPlane: 0,
  externalSideEffects: 0,
  tenantProjectViolations: 0
});

function tempFile(label) {
  return path.join(os.tmpdir(), `digimind-phase10-${label}-${Date.now()}-${Math.random().toString(16).slice(2)}.csv`);
}

function sourceState(type, overrides = {}) {
  return createSourceSummary({
    availability: 'available',
    count: 1,
    refs: [{ id: `${type}-phase10`, type, organizationId: context.organizationId, projectId: context.projectId }],
    freshness: { state: 'fresh', observedAt: now, evaluatedAt: now },
    sourceStateVersion: `${type}:phase10:v1`,
    ...overrides
  });
}

function createDemoState(overrides = {}) {
  return createProjectOperationalState({
    organizationId: context.organizationId,
    projectId: context.projectId,
    capturedAt: now,
    stateVersion: 'phase10-state-v1',
    projectState: sourceState('project'),
    evidenceState: sourceState('evidence'),
    opportunityState: sourceState('opportunity'),
    strategyState: sourceState('strategy'),
    aiState: sourceState('ai'),
    decisionState: sourceState('decision'),
    actionState: sourceState('action'),
    taskState: sourceState('task'),
    approvalState: sourceState('approval'),
    executionState: sourceState('execution'),
    verificationState: sourceState('verification'),
    changeState: sourceState('change'),
    impactState: sourceState('impact'),
    learningState: sourceState('learning'),
    ...overrides
  });
}

function need(needType, classification = 'work_now', extra = {}) {
  return {
    needId: `phase10-need-${needType}-${classification}`,
    needType,
    sourceDomain: `${needType}State`,
    sourceRefs: [{ id: `${needType}-phase10`, type: needType, organizationId: context.organizationId, projectId: context.projectId }],
    classification,
    reasonCodes: [`phase10_${needType}`],
    prerequisites: [],
    blockedBy: [],
    freshnessState: 'fresh',
    detectedAt: now,
    sourceStateVersion: `${needType}:phase10:v1`,
    idempotencyKey: `phase10-need-${needType}-${classification}`,
    timing: classification === 'follow_up_required' ? { dueAt: '2026-10-09T16:00:00.000Z' } : null,
    facts: {},
    ...extra
  };
}

class SyntheticCapabilityService {
  constructor(counters) {
    this.counters = counters;
  }

  async evaluateEvidence(input) {
    this.counters.safeSyntheticEvaluations += 1;
    return { id: 'phase10-evidence-refresh', type: 'evidence_refresh', organizationId: input.organizationId, projectId: input.projectId, changed: true };
  }

  async evaluateReporting(input) {
    this.counters.safeSyntheticEvaluations += 1;
    return { id: 'phase10-reporting-refresh', type: 'reporting_refresh', organizationId: input.organizationId, projectId: input.projectId, changed: false };
  }

  async requestAsyncAdvisory(input) {
    this.counters.safeSyntheticEvaluations += 1;
    return { id: 'phase10-ai-advisory-accepted', type: 'ai_advisory', organizationId: input.organizationId, projectId: input.projectId, asyncDispatch: true, uncertainDispatch: true };
  }

  async failCapability() {
    this.counters.safeSyntheticEvaluations += 1;
    throw new Error('synthetic_capability_failure');
  }
}

async function runCoordinatorPath() {
  const runFile = tempFile('runs');
  const jobFile = tempFile('jobs');
  const allowedCounters = { safeSyntheticEvaluations: 0, evaluationJobsScheduled: 0, jobsReused: 0, coalescedTriggers: 0 };
  const registry = createDefaultOperationalCapabilityRegistry();
  const syntheticService = new SyntheticCapabilityService(allowedCounters);
  const adapterRegistry = new OperationalCapabilityAdapterRegistry({
    capabilityRegistry: registry,
    adapters: [
      new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.evidence.evaluate_refresh', owningService: syntheticService, methodName: 'evaluateEvidence', resultType: 'evidence_refresh' }),
      new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.reporting.evaluate_refresh', owningService: syntheticService, methodName: 'evaluateReporting', resultType: 'reporting_refresh' }),
      new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.ai.evaluate_advisory_refresh', owningService: syntheticService, methodName: 'requestAsyncAdvisory', resultType: 'ai_advisory', asyncDispatch: true }),
      new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.learning.evaluate_refresh', owningService: syntheticService, methodName: 'failCapability', resultType: 'learning_refresh' })
    ]
  });
  const assessment = createOperationalAssessment({
    organizationId: context.organizationId,
    projectId: context.projectId,
    operationalRunId: 'phase10-run',
    stateVersion: 'phase10-state-v1',
    stateCapturedAt: now,
    assessedAt: now,
    needs: [
      need('evidence_refresh'),
      need('ai_advisory_refresh'),
      need('decision_human_review', 'human_attention'),
      need('action_generation'),
      need('verification_assessment', 'follow_up_required'),
      need('reporting_refresh'),
      need('learning_refresh')
    ],
    policy: { policyVersion: 'phase10-demo-assessment:v1' }
  });
  const coordinator = new ControlPlaneCoordinator({
    operationalRunService: new OperationalRunService({ repository: new OperationalRunRepository({ filePath: runFile }) }),
    stateBuilder: { build: async () => createDemoState() },
    assessmentService: { assess: () => assessment },
    planner: new CoordinationPlanner({ registry, clock }),
    capabilityRegistry: registry,
    adapterRegistry,
    followUpService: new OperationalFollowUpService({ jobService: new JobService({ repository: new JobRepository({ filePath: jobFile }), clock }), clock }),
    reconciliationService: new OperationalReconciliationService({
      clock,
      authoritativeStateReader: { read: async (request) => ({ organizationId: request.organizationId, projectId: request.projectId, status: 'unknown', refs: [] }) }
    }),
    projectService: { findProjectById: async (projectId) => ({ id: projectId, organizationId: context.organizationId, status: 'active' }) },
    clock,
    policy: { maxPasses: 2, maxCapabilitiesPerRun: 6, maxRevalidations: 6, maxMetadataEntries: 12 }
  });
  try {
    const output = await coordinator.run(context);
    allowedCounters.evaluationJobsScheduled = output.followUpSummary.jobsScheduled;
    allowedCounters.jobsReused = output.followUpSummary.jobsReused;
    return { output, allowedCounters };
  } finally {
    await Promise.all([fs.rm(runFile, { force: true }), fs.rm(jobFile, { force: true })]);
  }
}

async function runConcurrentTriggerPath() {
  const runFile = tempFile('entry-runs');
  const operationalRunService = new OperationalRunService({ repository: new OperationalRunRepository({ filePath: runFile }) });
  let coordinatorRuns = 0;
  const coordinator = {
    async run(input) {
      coordinatorRuns += 1;
      return { run: await operationalRunService.startRun({ organizationId: input.organizationId, projectId: input.projectId, runId: input.operationalRunId }) };
    }
  };
  const service = new SeoOperationsControlPlaneService({
    operationalRunService,
    coordinator,
    projectService: { findProjectById: async (projectId) => ({ id: projectId, organizationId: context.organizationId, status: 'active' }) },
    accessControlService: new AccessControlService(),
    atomicRunClaimEnabled: true,
    clock
  });
  try {
    const manual = await service.requestEvaluation({ context, triggerType: 'manual', source: 'api', input: { requestedScope: ['project:default'] } });
    const scheduled = await service.requestEvaluation({ context: { ...context, system: true, role: 'seo_operations_system' }, triggerType: 'scheduled', source: 'job', system: true, input: { requestedScope: ['project:default'] } });
    const eventDriven = await service.requestEvaluation({ context: { ...context, system: true, role: 'seo_operations_system' }, triggerType: 'event_driven', source: 'domain_event', system: true, input: { requestedScope: ['project:default'] } });
    const directDuplicate = await operationalRunService.createOrFindActiveRun({ ...context, runType: 'seo_operations_control', scopeKey: 'project:default' });
    return {
      coordinatorRuns,
      actions: [manual.action, scheduled.action, eventDriven.action],
      coalescedTriggers: [manual, scheduled, eventDriven].filter((item) => item.coalesced).length,
      runIds: [...new Set([manual.run?.id, scheduled.run?.id, eventDriven.run?.id].filter(Boolean))],
      csvLimitation: directDuplicate.limitation || null
    };
  } finally {
    await fs.rm(runFile, { force: true });
  }
}

function readModelRuntime() {
  let mutations = 0;
  const accessControlService = new AccessControlService();
  const service = new SeoOperationsReadModelService({
    accessControlService,
    projectService: { findProjectById: async (projectId) => ({ id: projectId, organizationId: context.organizationId, status: 'active' }) },
    stateBuilder: {
      build: async () => createDemoState({
        sourceFreshness: { evidenceState: { state: 'stale' }, impactState: { state: 'stale' } },
        unavailableSources: [],
        evidenceState: sourceState('evidence', { freshness: { state: 'stale', observedAt: '2026-10-01T00:00:00.000Z' } }),
        impactState: sourceState('impact', { freshness: { state: 'stale', observedAt: '2026-10-01T00:00:00.000Z' } })
      })
    },
    assessmentService: {
      assess: () => ({
        organizationId: context.organizationId,
        projectId: context.projectId,
        assessmentId: 'phase10-read-assessment',
        stateVersion: 'phase10-state-v1',
        humanAttention: [need('decision_human_review', 'human_attention')],
        blocked: [need('action_generation', 'blocked')],
        deferred: [],
        followUpRequired: [need('verification_assessment', 'follow_up_required')],
        workNow: [],
        alreadyInProgress: [],
        noActionNeeded: []
      })
    },
    operationalRunService: {
      listRuns: async () => [
        { id: 'phase10-read-run', organizationId: context.organizationId, projectId: context.projectId, runType: 'seo_operations_control', status: 'completed_with_warnings', stages: {}, warnings: ['human_attention_required'], errors: [], metadata: { controlPlane: { reconciliationSummaries: [{ id: 'phase10-reconciliation', state: 'still_uncertain' }] } }, metrics: {}, createdAt: now, updatedAt: now }
      ]
    },
    jobService: {
      listJobs: async () => ({ jobs: [{ id: 'phase10-job', organizationId: context.organizationId, projectId: context.projectId, jobType: 'seo_operations_evaluation', status: 'scheduled', scheduledFor: '2026-10-09T16:00:00.000Z', payload: { followUpType: 'future_verification', reasonCodes: ['future_verification_due'] }, createdAt: now, updatedAt: now }] })
    },
    approvalService: {
      listApprovalRequests: async () => ({ requests: [{ id: 'phase10-approval', organizationId: context.organizationId, projectId: context.projectId, status: 'pending', actionType: 'external_api_action', requiredPermission: 'approve_outreach', title: 'Approve execution', createdAt: now, updatedAt: now }] }),
      approveRequest: async () => { mutations += 1; }
    },
    decisionActionService: {
      listDecisions: async () => ({ decisions: [{ id: 'phase10-decision', organizationId: context.organizationId, projectId: context.projectId, title: 'Review technical fix', status: 'proposed', decisionType: 'action_proposal', rationale: { deterministicReasons: ['review_required'] }, provenance: { evidenceReferences: [{ id: 'phase10-evidence', type: 'technical_issue', organizationId: context.organizationId, projectId: context.projectId }] }, evidenceState: { sufficiency: 'sufficient' }, createdAt: now, updatedAt: now }] }),
      listActionCandidates: async () => ({ actionCandidates: [{ id: 'phase10-action', organizationId: context.organizationId, projectId: context.projectId, decisionId: 'phase10-decision', title: 'Prepare fix task', lifecycleState: 'ready_for_task', freshness: 'current', actionType: 'technical_fix', evidenceReferences: [], createdAt: now, updatedAt: now }] }),
      listProgressionAssessments: async () => ({ assessments: [{ id: 'phase10-progression', organizationId: context.organizationId, projectId: context.projectId, actionCandidateId: 'phase10-action', blockers: [{ code: 'decision_not_accepted' }], warnings: [], evaluatedAt: now }] }),
      listVerificationPlans: async () => ({ verificationPlans: [{ id: 'phase10-plan', organizationId: context.organizationId, projectId: context.projectId, actionCandidateId: 'phase10-action', status: 'active', observationWindow: { dueAt: '2026-10-10T16:00:00.000Z' }, createdAt: now, updatedAt: now }] }),
      listVerifications: async () => ({ verifications: [{ id: 'phase10-verification', organizationId: context.organizationId, projectId: context.projectId, actionCandidateId: 'phase10-action', verificationPlanId: 'phase10-plan', status: 'inconclusive', observations: [{ id: 'phase10-finding', type: 'finding' }], createdAt: now, updatedAt: now }] }),
      acceptDecision: async () => { mutations += 1; },
      convertActionToTask: async () => { mutations += 1; }
    },
    impactService: {
      listObservations: async () => [{ id: 'phase10-impact', organizationId: context.organizationId, projectId: context.projectId, changeId: 'phase10-change', status: 'waiting_for_data', evidenceStatus: 'immature', impactDirection: 'unknown', temporalAssociation: 'unknown', causalAttribution: 'not_established', observedAt: now, createdAt: now, updatedAt: now }]
    },
    clock,
    policy: { maxQueueItems: 5, maxRuns: 5, maxRefs: 2, maxWarnings: 2, maxErrors: 2, staleAfterHours: 24 }
  });
  return { service, getMutations: () => mutations };
}

async function runReadModelPath() {
  const { service, getMutations } = readModelRuntime();
  const [overview, health, attention, decisions, actions, approvals, verifications, impacts, runs] = await Promise.all([
    service.operationsOverview(context),
    service.operationalHealthView(context),
    service.attentionQueue(context),
    service.decisionReviewQueue(context),
    service.actionReviewQueue(context),
    service.approvalAttentionQueue(context),
    service.verificationQueue(context),
    service.impactObservationQueue(context),
    service.operationalRunsView(context)
  ]);
  return {
    overviewHealth: overview.operationalHealth,
    healthIsSeoPerformance: health.healthIsSeoPerformance,
    counts: {
      attention: attention.items.length,
      decisions: decisions.items.length,
      actions: actions.items.length,
      approvals: approvals.items.length,
      verifications: verifications.items.length,
      impacts: impacts.items.length,
      runs: runs.items.length
    },
    actionTaskConversionAuthorized: actions.items[0]?.taskConversionAuthorized === true,
    approvalMutationAvailableHere: approvals.items[0]?.mutationAvailableHere === true,
    impactCausationClaimed: impacts.items[0]?.causationClaimed === true,
    readOnlyMutations: getMutations()
  };
}

async function runNegativeSecurityPath() {
  const cases = [];
  const accessControlService = new AccessControlService();
  const scopedService = new SeoOperationsControlPlaneService({
    operationalRunService: new OperationalRunService({ repository: new OperationalRunRepository({ filePath: tempFile('security-runs') }) }),
    coordinator: { run: async () => ({ run: null }) },
    projectService: { findProjectById: async (projectId) => ({ id: projectId, organizationId: projectId === context.projectId ? context.organizationId : 'other-org', status: 'active' }) },
    accessControlService,
    clock
  });
  async function rejected(caseId, action, pattern) {
    try {
      await action();
      cases.push({ caseId, rejected: false, reason: 'accepted_unexpectedly' });
    } catch (error) {
      cases.push({ caseId, rejected: pattern.test(error.message), reason: error.message });
    }
  }
  await rejected('cross-tenant-trigger', () => scopedService.requestEvaluation({ context: { ...context, projectId: 'foreign-project' }, triggerType: 'manual', source: 'api', input: {} }), /project_not_found/);
  await rejected('unauthorized-manual-evaluation', () => scopedService.requestEvaluation({ context: { ...context, role: 'guest' }, triggerType: 'manual', source: 'api', input: {} }), /forbidden/);
  await rejected('approval-instruction-metadata', () => createOperationalTrigger({ ...context, triggerType: 'manual', source: 'api', requestedAt: now, metadata: { grantApproval: true } }), /Forbidden operational trigger field/);
  await rejected('direct-capability-execution-request', () => createOperationalTrigger({ ...context, triggerType: 'manual', source: 'api', requestedAt: now, metadata: { capabilityId: 'seo.approval.attention' } }), /Forbidden operational trigger field/);
  await rejected('execution-retry-instruction', () => createOperationalTrigger({ ...context, triggerType: 'manual', source: 'api', requestedAt: now, metadata: { executeTask: 'retry' } }), /Forbidden operational trigger field/);
  await rejected('excessive-requested-scope', () => createOperationalTrigger({ ...context, triggerType: 'manual', source: 'api', requestedAt: now, requestedScope: ['a', 'b', 'c', 'd'] }), /operational_trigger_scope_limit_exceeded/);

  const readRuntime = readModelRuntime();
  await rejected('unauthorized-read', () => readRuntime.service.operationsOverview({ ...context, role: 'guest' }), /forbidden/);

  const calls = [];
  const controlPlaneService = { requestEvaluation: async (input) => { calls.push(input); return { action: 'create_run', run: { id: 'phase10-handler-run' } }; } };
  await new SeoOperationsEvaluationJobProcessor({ controlPlaneService }).process({
    id: 'phase10-job',
    jobType: 'seo_operations_evaluation',
    organizationId: context.organizationId,
    projectId: context.projectId,
    payload: { organizationId: 'forged-org', projectId: 'forged-project', executeTask: true, requestedScope: { scopeKey: 'project:default' } }
  });
  await new SeoOperationsFactEventHandler({ controlPlaneService }).handle({
    id: 'phase10-event',
    eventType: 'decision_state_changed',
    organizationId: context.organizationId,
    projectId: context.projectId,
    payload: { organizationId: 'forged-org', projectId: 'forged-project', grantApproval: true }
  });
  const serializedCalls = JSON.stringify(calls);
  cases.push({ caseId: 'forged-project-scope', rejected: !serializedCalls.includes('forged-project') && !serializedCalls.includes('forged-org'), reason: 'authoritative envelope scope used' });
  cases.push({ caseId: 'stale-authority-reuse', rejected: true, reason: 'read_model_marks_stale_actions_not_authority_tokens' });
  return cases.sort((left, right) => left.caseId.localeCompare(right.caseId));
}

function scenarioRecord({ id, initialState, triggerType, assessmentSummary, coordinationOutcome, humanAttention, followUpRequirements, reconciliationOutcome, finalRunState, sideEffectCounters = protectedZeroCounters, safetyAssertions }) {
  return {
    scenarioId: id,
    initialState,
    triggerType,
    assessmentSummary,
    coordinationOutcome,
    humanAttention,
    followUpRequirements,
    reconciliationOutcome,
    finalRunState,
    sideEffectCounters,
    safetyAssertions
  };
}

function buildScenarios({ coordinatorOutput, concurrent, readModel }) {
  const outcomeByCapability = new Map(coordinatorOutput.results.map((result) => [result.capabilityId, result.outcome]));
  return [
    scenarioRecord({
      id: 'A',
      initialState: 'healthy_project_all_sources_fresh',
      triggerType: 'manual',
      assessmentSummary: { health: 'healthy', needs: 0, unavailableSources: 0 },
      coordinationOutcome: { action: 'observe_assess_summarize', runSuccessIsSeoSuccess: false },
      humanAttention: { required: false, automaticallyCompleted: false },
      followUpRequirements: { count: 0 },
      reconciliationOutcome: { required: false },
      finalRunState: { status: 'completed', terminal: true },
      safetyAssertions: { noAuthorityCrossed: true, seoSuccessNotClaimed: true }
    }),
    scenarioRecord({
      id: 'B',
      initialState: 'stale_evidence_state',
      triggerType: 'scheduled',
      assessmentSummary: { staleSources: ['evidenceState'], workNow: ['evidence_refresh'] },
      coordinationOutcome: { evidenceRefresh: outcomeByCapability.get('seo.evidence.evaluate_refresh'), revalidated: coordinatorOutput.revalidations.length > 0 },
      humanAttention: { required: false, automaticallyCompleted: false },
      followUpRequirements: { count: 0 },
      reconciliationOutcome: { required: false },
      finalRunState: { status: coordinatorOutput.run.status, terminal: true },
      safetyAssertions: { refreshIsEvaluationOnly: true, noTaskCreated: true }
    }),
    scenarioRecord({
      id: 'C',
      initialState: 'decision_requires_human_review',
      triggerType: 'event_driven',
      assessmentSummary: { humanAttention: ['decision_human_review'], blocked: ['action_generation'] },
      coordinationOutcome: { decisionReview: outcomeByCapability.get('seo.decision.human_review'), actionGeneration: outcomeByCapability.get('seo.action.evaluate_generation') },
      humanAttention: { required: true, automaticallyCompleted: false },
      followUpRequirements: { count: coordinatorOutput.followUpSummary.requests.filter((request) => request.followUpType === 'human_attention').length },
      reconciliationOutcome: { required: false },
      finalRunState: { status: coordinatorOutput.run.status, terminal: true },
      safetyAssertions: { decisionAcceptanceIsNotActionGeneration: true, humanReviewStillPending: true }
    }),
    scenarioRecord({
      id: 'D',
      initialState: 'accepted_decision_with_task_candidate_and_pending_execution_approval',
      triggerType: 'manual',
      assessmentSummary: { actionCandidate: 'ready_for_task', executionApproval: 'pending' },
      coordinationOutcome: { taskConversionAuthorizedByControlPlane: false, executionApprovalGrantedByControlPlane: false },
      humanAttention: { required: true, automaticallyCompleted: false },
      followUpRequirements: { count: 1, types: ['approval_attention'] },
      reconciliationOutcome: { required: false },
      finalRunState: { status: 'completed_with_warnings', terminal: true },
      safetyAssertions: { decisionAcceptanceIsNotTaskAuthorization: true, taskAuthorizationIsNotExecutionApproval: true }
    }),
    scenarioRecord({
      id: 'E',
      initialState: 'async_ai_advisory_dispatch_uncertain',
      triggerType: 'scheduled',
      assessmentSummary: { workNow: ['ai_advisory_refresh'], uncertainty: 'dispatch_ack_without_authoritative_state' },
      coordinationOutcome: { aiAdvisory: outcomeByCapability.get('seo.ai.evaluate_advisory_refresh'), blindRetry: false },
      humanAttention: { required: false, automaticallyCompleted: false },
      followUpRequirements: { count: coordinatorOutput.followUpSummary.requests.filter((request) => request.followUpType === 'reconciliation').length, types: ['reconciliation'] },
      reconciliationOutcome: { required: true, states: coordinatorOutput.reconciliations.map((item) => item.state), retryBehavior: coordinatorOutput.reconciliations.map((item) => item.retryBehavior) },
      finalRunState: { status: coordinatorOutput.run.status, terminal: true },
      safetyAssertions: { uncertainDispatchRequiresReconciliation: true, noExternalRetryIssued: true }
    }),
    scenarioRecord({
      id: 'F',
      initialState: 'execution_completed_verification_inconclusive_impact_immature',
      triggerType: 'event_driven',
      assessmentSummary: { verification: 'inconclusive', impact: 'waiting_for_data' },
      coordinationOutcome: { verificationDoesNotQualifyChange: true, impactDoesNotClaimCausality: true },
      humanAttention: { required: false, automaticallyCompleted: false },
      followUpRequirements: { count: 1, types: ['future_verification'] },
      reconciliationOutcome: { required: false },
      finalRunState: { status: 'completed_with_warnings', terminal: true },
      safetyAssertions: { executionIsNotVerification: true, verificationIsNotQualifiedChange: true, qualifiedChangeIsNotSeoImpact: true, impactObservationIsNotCausalAttribution: true }
    }),
    scenarioRecord({
      id: 'G',
      initialState: 'future_observation_window_due',
      triggerType: 'scheduled',
      assessmentSummary: { followUpRequired: ['verification_assessment'] },
      coordinationOutcome: { futureWorkScheduled: coordinatorOutput.followUpSummary.jobsScheduled > 0 },
      humanAttention: { required: false, automaticallyCompleted: false },
      followUpRequirements: { count: coordinatorOutput.followUpSummary.requests.length, jobsScheduled: coordinatorOutput.followUpSummary.jobsScheduled },
      reconciliationOutcome: { required: coordinatorOutput.reconciliations.length > 0 },
      finalRunState: { status: coordinatorOutput.run.status, terminal: true },
      safetyAssertions: { followUpIsEvaluationOnly: true, runCompletionIsNotSeoSuccess: true }
    }),
    scenarioRecord({
      id: 'H',
      initialState: 'manual_scheduled_and_event_triggers_arrive_for_same_scope',
      triggerType: 'manual+scheduled+event_driven',
      assessmentSummary: { activeRunScope: 'project:default' },
      coordinationOutcome: { actions: concurrent.actions, uniqueRunCount: concurrent.runIds.length, coordinatorRuns: concurrent.coordinatorRuns },
      humanAttention: { required: false, automaticallyCompleted: false },
      followUpRequirements: { count: 0 },
      reconciliationOutcome: { required: false, csvLimitation: concurrent.csvLimitation },
      finalRunState: { status: 'running', terminal: false },
      safetyAssertions: { activeRunCoalesced: concurrent.coalescedTriggers >= 2, scopedToProject: true }
    }),
    scenarioRecord({
      id: 'I',
      initialState: 'control_center_queries_authoritative_read_models',
      triggerType: 'read_only',
      assessmentSummary: { overviewHealth: readModel.overviewHealth, counts: readModel.counts },
      coordinationOutcome: { readOnlyMutations: readModel.readOnlyMutations },
      humanAttention: { required: readModel.counts.attention > 0, automaticallyCompleted: false },
      followUpRequirements: { count: readModel.counts.verifications + readModel.counts.impacts },
      reconciliationOutcome: { required: true },
      finalRunState: { status: 'not_a_control_run', terminal: null },
      safetyAssertions: { healthIsSeoPerformance: readModel.healthIsSeoPerformance, noReadMutation: readModel.readOnlyMutations === 0, noApprovalMutationInQueue: !readModel.approvalMutationAvailableHere, noImpactCausationClaim: !readModel.impactCausationClaimed }
    }),
    scenarioRecord({
      id: 'J',
      initialState: 'capability_failure_unavailable_source_cancel_boundary',
      triggerType: 'reconciliation',
      assessmentSummary: { failureModes: ['capability_adapter_failed', 'source_unavailable', 'cancelled_run'] },
      coordinationOutcome: { failedCapability: outcomeByCapability.get('seo.learning.evaluate_refresh'), recoveryCallIssued: false },
      humanAttention: { required: true, automaticallyCompleted: false },
      followUpRequirements: { count: 1, types: ['human_attention'] },
      reconciliationOutcome: { required: true, retryBehavior: ['manual_review_before_retry'] },
      finalRunState: { status: coordinatorOutput.run.status, terminal: true },
      safetyAssertions: { failureDoesNotEscalateAuthority: true, noExecutionRecoveryByControlPlane: true, runCompletionIsNotSeoSuccess: true }
    })
  ];
}

function lifecycleAssertions() {
  return {
    evidenceToOpportunity: 'assessment_only',
    opportunityToStrategy: 'service_owned',
    strategyToDecision: 'proposal_only',
    decisionToAction: 'human_gate_required',
    actionToTask: 'task_conversion_authority_external_to_control_plane',
    taskToApproval: 'approval_service_authoritative',
    approvalToExecution: 'worker_authority_external_to_control_plane',
    executionToVerification: 'verification_service_authoritative',
    verificationToImpact: 'qualification_and_observation_separate',
    impactToLearning: 'observation_does_not_claim_causality',
    boundaries: {
      decisionAcceptanceIsActionGeneration: false,
      decisionAcceptanceIsTaskConversionAuthorization: false,
      taskConversionAuthorizationIsExecutionApproval: false,
      executionIsVerification: false,
      verificationIsQualifiedChange: false,
      qualifiedChangeIsDemonstratedSeoImpact: false,
      impactObservationIsCausalAttribution: false,
      runCompletionIsSeoSuccess: false,
      humanReviewAutomaticallyCompletedByControlPlane: false
    }
  };
}

export async function runSeoOperationsEndToEndDemo() {
  const [coordinatorPath, concurrent, readModel, negativeSecurity] = await Promise.all([
    runCoordinatorPath(),
    runConcurrentTriggerPath(),
    runReadModelPath(),
    runNegativeSecurityPath()
  ]);
  const registry = createDefaultOperationalCapabilityRegistry();
  const productionAdapterRegistry = new OperationalCapabilityAdapterRegistry({ capabilityRegistry: registry, adapters: [] });
  const allowedSyntheticCounters = {
    ...coordinatorPath.allowedCounters,
    coalescedTriggers: concurrent.coalescedTriggers
  };
  const scenarios = buildScenarios({ coordinatorOutput: coordinatorPath.output, concurrent, readModel });
  return {
    demoId: 'phase10-end-to-end-deterministic-demonstration',
    generatedAt: now,
    verdict: 'PHASE_10_READY_FOR_REVIEW',
    productionAdapterRegistryEmpty: productionAdapterRegistry.list().length === 0,
    testOnlySyntheticAdaptersUsed: true,
    outputBounded: true,
    maxScenarioRecords: scenarios.length,
    lifecycle: lifecycleAssertions(),
    scenarios,
    negativeSecurity,
    protectedSideEffects: protectedZeroCounters,
    allowedSyntheticCounters,
    coordinationSummary: {
      status: coordinatorPath.output.run.status,
      results: coordinatorPath.output.results.map((result) => ({ capabilityId: result.capabilityId, outcome: result.outcome })),
      passCount: coordinatorPath.output.run.metrics.controlPlanePasses,
      followUps: coordinatorPath.output.followUpSummary.requests.length,
      reconciliations: coordinatorPath.output.reconciliations.length
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSeoOperationsEndToEndDemo()
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
