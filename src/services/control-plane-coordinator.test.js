import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { createSourceSummary, createProjectOperationalState } from '../models/project-operational-state.js';
import { createOperationalAssessment } from '../models/operational-assessment.js';
import { OperationalRunService } from './operational-run-service.js';
import { ControlPlaneCoordinator } from './control-plane-coordinator.js';
import { CoordinationPlanner } from './coordination-planner.js';
import { createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';
import { DeterministicControlPlaneCapabilityAdapter, OperationalCapabilityAdapterRegistry } from './operational-capability-adapter-registry.js';

const context = { organizationId: 'org-a', projectId: 'project-a' };
const clock = { now: () => new Date('2026-10-07T12:00:00.000Z') };

function tempFile(name) {
  return path.join(os.tmpdir(), `digimind-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.csv`);
}

function state(version = 'state-v1') {
  return createProjectOperationalState({
    organizationId: context.organizationId,
    projectId: context.projectId,
    capturedAt: '2026-10-07T11:59:00.000Z',
    stateVersion: version,
    projectState: summary('project'),
    evidenceState: summary('evidence'),
    opportunityState: summary('opportunity'),
    strategyState: summary('strategy'),
    aiState: summary('ai'),
    decisionState: summary('decision'),
    actionState: summary('action'),
    taskState: summary('task'),
    approvalState: summary('approval'),
    executionState: summary('execution'),
    verificationState: summary('verification'),
    changeState: summary('change'),
    impactState: summary('impact'),
    learningState: summary('learning')
  });
}

function summary(type) {
  return createSourceSummary({
    availability: 'available',
    count: 1,
    refs: [{ id: `${type}-1`, type, organizationId: context.organizationId, projectId: context.projectId }],
    freshness: { state: 'fresh', evaluatedAt: '2026-10-07T12:00:00.000Z' },
    sourceStateVersion: `${type}-v1`
  });
}

function need(needType, classification = 'work_now') {
  return {
    needId: `need-${needType}-${classification}`,
    needType,
    sourceDomain: `${needType}State`,
    sourceRefs: [{ id: `${needType}-ref`, type: needType, organizationId: context.organizationId, projectId: context.projectId }],
    classification,
    reasonCodes: [`${needType}_reason`],
    prerequisites: [],
    blockedBy: [],
    freshnessState: 'fresh',
    detectedAt: '2026-10-07T11:59:30.000Z',
    sourceStateVersion: `${needType}-state-v1`,
    idempotencyKey: `need-${needType}-${classification}`,
    timing: null,
    facts: {}
  };
}

function assessment(needs) {
  return createOperationalAssessment({
    organizationId: context.organizationId,
    projectId: context.projectId,
    operationalRunId: 'run-test',
    stateVersion: 'state-v1',
    stateCapturedAt: '2026-10-07T11:59:00.000Z',
    assessedAt: '2026-10-07T11:59:30.000Z',
    needs,
    policy: { policyVersion: 'operational-assessment:v1' }
  });
}

async function runtime({ needs, projectStatus = 'active', adapters = null, policy = {}, stateVersions = ['state-v1', 'state-v2'] } = {}) {
  const filePath = tempFile('control-plane-runs');
  const operationalRunService = new OperationalRunService({ repository: new OperationalRunRepository({ filePath }) });
  const registry = createDefaultOperationalCapabilityRegistry();
  const counters = { evidence: 0, reporting: 0, async: 0, failing: 0, revalidations: 0, projectReads: 0 };
  const safeService = {
    async evaluateEvidence(input) {
      counters.evidence += 1;
      return { id: `evidence-result-${counters.evidence}`, type: 'evidence_refresh', organizationId: input.organizationId, projectId: input.projectId, changed: true };
    },
    async evaluateReporting(input) {
      counters.reporting += 1;
      return { id: `reporting-result-${counters.reporting}`, type: 'reporting_refresh', organizationId: input.organizationId, projectId: input.projectId, changed: false };
    },
    async requestAsync(input) {
      counters.async += 1;
      return { id: `ai-accepted-${counters.async}`, type: 'ai_advisory', organizationId: input.organizationId, projectId: input.projectId, asyncDispatch: true, uncertainDispatch: true };
    },
    async failCapability() {
      counters.failing += 1;
      throw new Error('deterministic capability failure');
    }
  };
  const defaultAdapters = [
    new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.evidence.evaluate_refresh', owningService: safeService, methodName: 'evaluateEvidence', revalidationScope: ['evidenceState', 'opportunityState'], resultType: 'evidence_refresh' }),
    new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.reporting.evaluate_refresh', owningService: safeService, methodName: 'evaluateReporting', revalidationScope: ['reportingState'], resultType: 'reporting_refresh' }),
    new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.ai.evaluate_advisory_refresh', owningService: safeService, methodName: 'requestAsync', revalidationScope: ['aiState'], resultType: 'ai_advisory', asyncDispatch: true })
  ];
  const adapterRegistry = new OperationalCapabilityAdapterRegistry({ capabilityRegistry: registry, adapters: adapters || defaultAdapters });
  const stateBuilder = { build: async () => state(stateVersions[Math.min(counters.revalidations, stateVersions.length - 1)]) };
  const assessmentObject = assessment(needs || [need('evidence_refresh'), need('decision_human_review', 'human_attention'), need('action_generation'), need('reporting_refresh')]);
  const assessmentService = { assess: () => assessmentObject };
  const projectService = {
    async findProjectById(projectId) {
      counters.projectReads += 1;
      return { id: projectId, organizationId: context.organizationId, status: typeof projectStatus === 'function' ? projectStatus(counters.projectReads) : projectStatus };
    }
  };
  const revalidationService = {
    async revalidate(args) {
      counters.revalidations += 1;
      return {
        revalidatedAt: '2026-10-07T12:00:00.000Z',
        affectedDomains: ['evidenceState', 'opportunityState'],
        skipped: false,
        stateVersion: stateVersions[Math.min(counters.revalidations, stateVersions.length - 1)],
        assessmentId: args.originalAssessment.assessmentId,
        assessmentNeedCount: needs?.length || 4,
        reasonCodes: ['targeted_revalidation_completed']
      };
    }
  };
  const coordinator = new ControlPlaneCoordinator({
    operationalRunService,
    stateBuilder,
    assessmentService,
    planner: new CoordinationPlanner({ registry, clock }),
    capabilityRegistry: registry,
    adapterRegistry,
    revalidationService,
    projectService,
    clock,
    policy
  });
  return { coordinator, operationalRunService, filePath, counters, registry, safeService };
}

test('ControlPlaneCoordinator coordinates safe nodes, preserves human gates, and completes the run', async () => {
  const { coordinator, filePath, counters } = await runtime();
  const result = await coordinator.run(context);

  assert.equal(result.run.runType, 'seo_operations_control');
  assert.notEqual(result.run.status, 'waiting_approval');
  assert.equal(result.results.some((entry) => entry.capabilityId === 'seo.evidence.evaluate_refresh' && entry.outcome === 'completed'), true);
  assert.equal(result.results.some((entry) => entry.capabilityId === 'seo.decision.human_review' && entry.outcome === 'human_gated'), true);
  assert.equal(result.results.some((entry) => entry.capabilityId === 'seo.action.evaluate_generation' && entry.outcome === 'blocked'), true);
  assert.equal(result.results.some((entry) => entry.capabilityId === 'seo.reporting.evaluate_refresh' && entry.outcome === 'completed'), true);
  assert.equal(counters.evidence, 1);
  assert.equal(counters.reporting, 1);
  assert.equal(counters.revalidations >= 1, true);
  assert.equal(result.run.metadata.controlPlane.resultSummaries.length > 0, true);
  assert.equal('projectState' in result.run.metadata.controlPlane, false);
  assert.equal('workNow' in result.run.metadata.controlPlane, false);
  assert.equal('nodes' in result.run.metadata.controlPlane, false);
  await fs.rm(filePath, { force: true });
});

test('ControlPlaneCoordinator fails closed on run type and scope mismatches', async () => {
  const { coordinator, operationalRunService, filePath } = await runtime();
  const legacy = await operationalRunService.createRun({ id: 'legacy-run', organizationId: context.organizationId, projectId: context.projectId, runType: 'full_seo_cycle' });
  await assert.rejects(() => coordinator.run({ ...context, operationalRunId: legacy.id }), /seo_operations_control/);
  await assert.rejects(() => coordinator.run({ organizationId: 'org-b', projectId: context.projectId, operationalRunId: legacy.id }), /operational_run_not_found|tenant_scope/);
  await fs.rm(filePath, { force: true });
});

test('ControlPlaneCoordinator rechecks project eligibility before material coordination', async () => {
  const paused = await runtime({ projectStatus: 'paused' });
  await assert.rejects(() => paused.coordinator.run(context), /project_not_eligible/);
  await fs.rm(paused.filePath, { force: true });

  const flips = await runtime({ projectStatus: (reads) => reads < 2 ? 'active' : 'paused' });
  await assert.rejects(() => flips.coordinator.run(context), /project_not_eligible/);
  assert.equal(flips.counters.evidence, 0);
  await fs.rm(flips.filePath, { force: true });
});

test('ControlPlaneCoordinator isolates adapter failure to dependent branches', async () => {
  const registry = createDefaultOperationalCapabilityRegistry();
  const failingService = { async fail() { throw new Error('boom'); }, async report(input) { return { id: 'report-ok', type: 'reporting_refresh', organizationId: input.organizationId, projectId: input.projectId }; } };
  const adapters = [
    new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.evidence.evaluate_refresh', owningService: failingService, methodName: 'fail', resultType: 'evidence_refresh' }),
    new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.reporting.evaluate_refresh', owningService: failingService, methodName: 'report', resultType: 'reporting_refresh' })
  ];
  const { coordinator, filePath } = await runtime({
    adapters,
    needs: [need('evidence_refresh'), need('opportunity_refresh'), need('reporting_refresh')]
  });
  const result = await coordinator.run(context);

  assert.equal(result.results.some((entry) => entry.capabilityId === 'seo.evidence.evaluate_refresh' && entry.outcome === 'failed'), true);
  assert.equal(result.results.some((entry) => entry.capabilityId === 'seo.opportunity.evaluate_refresh' && entry.outcome === 'blocked'), true);
  assert.equal(result.results.some((entry) => entry.capabilityId === 'seo.reporting.evaluate_refresh' && entry.outcome === 'completed'), true);
  assert.equal(registry.get('seo.evidence.evaluate_refresh').allowedForSystemActor, true);
  await fs.rm(filePath, { force: true });
});

test('ControlPlaneCoordinator handles async acceptance without retrying uncertain dispatch', async () => {
  const { coordinator, filePath, counters } = await runtime({ needs: [need('ai_advisory_refresh')] });
  const result = await coordinator.run(context);

  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].outcome, 'dispatched');
  assert.equal(result.results[0].uncertainDispatch, true);
  assert.equal(counters.async, 1);
  await fs.rm(filePath, { force: true });
});

test('ControlPlaneCoordinator enforces deterministic bounds', async () => {
  const nodeBound = await runtime({ needs: [need('evidence_refresh'), need('reporting_refresh')], policy: { maxNodesPerPass: 1 } });
  await assert.rejects(() => nodeBound.coordinator.run(context), /nodes_per_pass_exceeded/);
  await fs.rm(nodeBound.filePath, { force: true });

  const capabilityBound = await runtime({ needs: [need('evidence_refresh'), need('reporting_refresh')], policy: { maxCapabilitiesPerRun: 1 } });
  const result = await capabilityBound.coordinator.run(context);
  assert.equal(result.warnings.includes('control_plane_capability_bound_reached'), true);
  await fs.rm(capabilityBound.filePath, { force: true });
});

test('Capability adapter registry is closed and rejects authority/external adapters', () => {
  const registry = createDefaultOperationalCapabilityRegistry();
  assert.equal(typeof new OperationalCapabilityAdapterRegistry({ capabilityRegistry: registry }).register, 'undefined');
  const service = { async ok() { return {}; } };
  assert.throws(() => new OperationalCapabilityAdapterRegistry({ capabilityRegistry: registry, adapters: [
    new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.decision.human_review', owningService: service, methodName: 'ok' })
  ] }), /protected authority|system-actor/);
  assert.throws(() => new OperationalCapabilityAdapterRegistry({ capabilityRegistry: registry, adapters: [
    new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.unknown', owningService: service, methodName: 'ok' })
  ] }), /Unknown capability/);
});

test('Coordination result refs are bounded and architecture has no protected execution surface', async () => {
  const manyRefService = {
    async many(input) {
      return { resultRefs: Array.from({ length: 8 }, (_, index) => ({ id: `ref-${index}`, type: 'evidence', organizationId: input.organizationId, projectId: input.projectId })) };
    }
  };
  const registry = createDefaultOperationalCapabilityRegistry();
  const adapters = [new DeterministicControlPlaneCapabilityAdapter({ capabilityId: 'seo.evidence.evaluate_refresh', owningService: manyRefService, methodName: 'many' })];
  const { coordinator, filePath } = await runtime({ adapters, needs: [need('evidence_refresh')], policy: { maxResultRefs: 3 } });
  const result = await coordinator.run(context);
  const coordinatorSource = await fs.readFile(new URL('./control-plane-coordinator.js', import.meta.url), 'utf8');
  const adapterSource = await fs.readFile(new URL('./operational-capability-adapter-registry.js', import.meta.url), 'utf8');
  const serviceDir = path.dirname(fileURLToPath(new URL('./control-plane-coordinator.js', import.meta.url)));

  assert.equal(result.results[0].resultRefs.length, 3);
  assert.equal(result.results[0].resultRefsTruncated, true);
  assert.equal(/acceptDecision|grantApproval|convertActionToTask|startTaskExecution|executeTask|executionRecovery|runFullSeoCycle|executeRun|executeTasks|resumeRun|OpenAi|DataForSEO|fetch\(|axios|scheduleJob|publishCommand|new Function|eval\(/i.test(`${coordinatorSource}\n${adapterSource}`), false);
  assert.equal((await fs.readdir(serviceDir)).some((entry) => /control-plane-recovery|trigger-service/i.test(entry)), false);
  assert.equal(registry.get('seo.approval.attention').allowedForSystemActor, false);
  await fs.rm(filePath, { force: true });
});
