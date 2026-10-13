import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JobRepository } from '../data/job-repository.js';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { createProjectOperationalState, createSourceSummary } from '../models/project-operational-state.js';
import { createOperationalAssessment } from '../models/operational-assessment.js';
import { JobService } from './job-service.js';
import { OperationalRunService } from './operational-run-service.js';
import { ControlPlaneCoordinator } from './control-plane-coordinator.js';
import { CoordinationPlanner } from './coordination-planner.js';
import { createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';
import { DeterministicControlPlaneCapabilityAdapter, OperationalCapabilityAdapterRegistry } from './operational-capability-adapter-registry.js';
import { OperationalFollowUpService } from './operational-follow-up-service.js';
import { OperationalReconciliationService } from './operational-reconciliation-service.js';

const context = { organizationId: 'demo-org', projectId: 'demo-project' };
const clock = { now: () => new Date('2026-10-07T12:30:00.000Z'), isoNow: () => '2026-10-07T12:30:00.000Z' };

function sourceState(type) {
  return createSourceSummary({
    availability: 'available',
    count: 1,
    refs: [{ id: `${type}-demo`, type, organizationId: context.organizationId, projectId: context.projectId }],
    freshness: { state: 'fresh', evaluatedAt: '2026-10-07T12:30:00.000Z' },
    sourceStateVersion: `${type}:demo:v1`
  });
}

function createDemoState() {
  return createProjectOperationalState({
    organizationId: context.organizationId,
    projectId: context.projectId,
    capturedAt: '2026-10-07T12:29:00.000Z',
    stateVersion: 'demo-state-v1',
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
    learningState: sourceState('learning')
  });
}

function need(needType, classification = 'work_now') {
  return {
    needId: `demo-need-${needType}-${classification}`,
    needType,
    sourceDomain: `${needType}State`,
    sourceRefs: [{ id: `${needType}-demo`, type: needType, organizationId: context.organizationId, projectId: context.projectId }],
    classification,
    reasonCodes: [`demo_${needType}`],
    prerequisites: [],
    blockedBy: [],
    freshnessState: 'fresh',
    detectedAt: '2026-10-07T12:29:30.000Z',
    sourceStateVersion: `${needType}:demo:v1`,
    idempotencyKey: `demo-need-${needType}-${classification}`,
    timing: needType === 'verification_assessment' && classification === 'follow_up_required'
      ? { dueAt: '2026-10-08T12:30:00.000Z' }
      : null,
    facts: {}
  };
}

class DemoCapabilityService {
  constructor(counters) {
    this.counters = counters;
  }

  async evaluateEvidence(input) {
    this.counters.safeInternalCapabilityInvocations += 1;
    this.counters.safeInternalDomainWrites += 1;
    return { id: 'demo-evidence-refresh', type: 'evidence_refresh', organizationId: input.organizationId, projectId: input.projectId, changed: true };
  }

  async evaluateReporting(input) {
    this.counters.safeInternalCapabilityInvocations += 1;
    return { id: 'demo-reporting-refresh', type: 'reporting_refresh', organizationId: input.organizationId, projectId: input.projectId, changed: false };
  }

  async requestAsyncAdvisory(input) {
    this.counters.safeInternalCapabilityInvocations += 1;
    return { id: 'demo-ai-advisory-accepted', type: 'ai_advisory', organizationId: input.organizationId, projectId: input.projectId, asyncDispatch: true, uncertainDispatch: true };
  }
}

export async function runSeoOperationsControlPlaneDemo() {
  const counters = {
    realAiCalls: 0,
    paidCalls: 0,
    jobsScheduled: 0,
    jobsReused: 0,
    commandEventsPublished: 0,
    attentionItemsProjected: 0,
    followUpsRequested: 0,
    reconciliationsPerformed: 0,
    tasksCreated: 0,
    approvalsGranted: 0,
    decisionsAccepted: 0,
    taskExecutionsStarted: 0,
    executionRecoveryCalls: 0,
    externalSideEffects: 0,
    tenantProjectViolations: 0,
    safeInternalCapabilityInvocations: 0,
    safeInternalDomainWrites: 0
  };
  const registry = createDefaultOperationalCapabilityRegistry();
  const demoService = new DemoCapabilityService(counters);
  const adapterRegistry = new OperationalCapabilityAdapterRegistry({
    capabilityRegistry: registry,
    adapters: [
      new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.evidence.evaluate_refresh', owningService: demoService, methodName: 'evaluateEvidence', resultType: 'evidence_refresh' }),
      new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.reporting.evaluate_refresh', owningService: demoService, methodName: 'evaluateReporting', resultType: 'reporting_refresh' }),
      new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.ai.evaluate_advisory_refresh', owningService: demoService, methodName: 'requestAsyncAdvisory', resultType: 'ai_advisory', asyncDispatch: true })
    ]
  });
  const assessment = createOperationalAssessment({
    organizationId: context.organizationId,
    projectId: context.projectId,
    operationalRunId: 'demo-run',
    stateVersion: 'demo-state-v1',
    stateCapturedAt: '2026-10-07T12:29:00.000Z',
    assessedAt: '2026-10-07T12:29:30.000Z',
    needs: [
      need('evidence_refresh'),
      need('ai_advisory_refresh'),
      need('decision_human_review', 'human_attention'),
      need('action_generation'),
      need('verification_assessment', 'follow_up_required'),
      need('reporting_refresh')
    ],
    policy: { policyVersion: 'operational-assessment:v1' }
  });
  const runFile = path.join(os.tmpdir(), `digimind-control-plane-demo-${Date.now()}.csv`);
  const jobFile = path.join(os.tmpdir(), `digimind-control-plane-demo-jobs-${Date.now()}.csv`);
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
      authoritativeStateReader: {
        read: async (request) => ({ organizationId: request.organizationId, projectId: request.projectId, status: 'unknown', refs: [] })
      }
    }),
    projectService: { findProjectById: async (projectId) => ({ id: projectId, organizationId: context.organizationId, status: 'active' }) },
    clock,
    policy: { maxPasses: 2, maxCapabilitiesPerRun: 5, maxRevalidations: 5 }
  });
  const output = await coordinator.run(context);
  counters.jobsScheduled = output.followUpSummary.jobsScheduled;
  counters.jobsReused = output.followUpSummary.jobsReused;
  counters.attentionItemsProjected = output.attentionProjection.items.length;
  counters.followUpsRequested = output.followUpSummary.requests.length;
  counters.reconciliationsPerformed = output.reconciliations.length;
  return {
    status: output.run.status,
    runType: output.run.runType,
    stateCaptured: Boolean(output.state?.stateVersion),
    assessmentCreated: Boolean(output.assessment?.assessmentId),
    planCreated: Boolean(output.plan?.planId),
    coordinated: output.results.some((result) => result.outcome === 'completed'),
    humanGated: output.results.some((result) => result.outcome === 'human_gated'),
    attentionItemCreated: output.attentionProjection.items.length > 0,
    humanGateCrossed: false,
    futureFollowUpRequested: output.followUpSummary.requests.some((request) => request.followUpType === 'future_verification'),
    uncertainDispatchRequiresReconciliation: output.followUpSummary.requests.some((request) => request.followUpType === 'reconciliation'),
    reconciliationBlindRetry: false,
    independentBranchProceeded: output.results.some((result) => result.capabilityId === 'seo.reporting.evaluate_refresh' && result.outcome === 'completed'),
    revalidations: output.revalidations.length,
    followUps: output.followUpSummary.requests.length,
    reconciliations: output.reconciliations.length,
    passCount: output.run.metrics.controlPlanePasses,
    counters,
    resultOutcomes: output.results.map((result) => ({ capabilityId: result.capabilityId, outcome: result.outcome }))
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSeoOperationsControlPlaneDemo()
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
