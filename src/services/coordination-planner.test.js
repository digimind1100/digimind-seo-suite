import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createCoordinationEdge, createCoordinationNode, createCoordinationPlan } from '../models/coordination-plan.js';
import { createOperationalAssessment, createOperationalNeed } from '../models/operational-assessment.js';
import { CoordinationPlanner, coordinationNeedCapabilityMap } from './coordination-planner.js';
import { OperationalCapabilityRegistry, createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';

const context = { organizationId: 'org-a', projectId: 'project-a' };
const clockA = { now: () => new Date('2026-10-07T10:00:00.000Z') };
const clockB = { now: () => new Date('2026-10-07T11:00:00.000Z') };

function need(needType, classification = 'work_now', suffix = needType, extra = {}) {
  return createOperationalNeed({
    organizationId: context.organizationId,
    projectId: context.projectId,
    needType,
    sourceDomain: `${needType}State`,
    sourceRefs: [{ id: `${suffix}-ref`, type: needType, organizationId: context.organizationId, projectId: context.projectId, sourceVersion: `${suffix}-v1` }],
    classification,
    reasonCodes: [`${needType}_reason`],
    sourceStateVersion: `${suffix}-state-v1`,
    detectedAt: '2026-10-07T09:59:00.000Z',
    ...extra
  });
}

function assessment(needs = [], overrides = {}) {
  return createOperationalAssessment({
    organizationId: context.organizationId,
    projectId: context.projectId,
    assessmentId: overrides.assessmentId || 'assessment-a',
    stateVersion: overrides.stateVersion || 'state-v1',
    stateCapturedAt: '2026-10-07T09:58:00.000Z',
    assessedAt: '2026-10-07T09:59:00.000Z',
    needs,
    policy: { policyVersion: 'operational-assessment:v1' },
    ...overrides
  });
}

function planFor(needs, clock = clockA, policy = {}) {
  return new CoordinationPlanner({ clock, policy }).plan(assessment(needs));
}

function node(plan, needType) {
  return plan.nodes.find((entry) => entry.needType === needType);
}

test('CoordinationPlanner maps classifications to deterministic safe node modes', () => {
  const plan = planFor([
    need('evidence_refresh', 'work_now'),
    need('decision_human_review', 'human_attention'),
    need('action_generation', 'blocked'),
    need('impact_observation', 'deferred'),
    need('learning_refresh', 'follow_up_required'),
    need('strategy_refresh', 'already_in_progress'),
    need('reporting_refresh', 'no_action_needed')
  ]);

  assert.equal(node(plan, 'evidence_refresh').capabilityId, 'seo.evidence.evaluate_refresh');
  assert.equal(node(plan, 'evidence_refresh').mode, 'synchronous');
  assert.equal(node(plan, 'decision_human_review').mode, 'human_gated');
  assert.equal(node(plan, 'action_generation').mode, 'observation_only');
  assert.equal(node(plan, 'impact_observation').mode, 'observation_only');
  assert.equal(node(plan, 'learning_refresh').mode, 'observation_only');
  assert.equal(node(plan, 'strategy_refresh').mode, 'observation_only');
  assert.equal(node(plan, 'reporting_refresh'), undefined);
  assert.equal(plan.nodes.some((entry) => entry.mode === 'execute'), false);
});

test('CoordinationPlan and node identities are semantic and stable across createdAt', () => {
  const needs = [need('evidence_refresh'), need('opportunity_refresh'), need('strategy_refresh')];
  const first = planFor(needs, clockA);
  const second = planFor(needs, clockB);
  const changed = planFor([need('evidence_refresh', 'work_now', 'evidence-v2'), need('opportunity_refresh'), need('strategy_refresh')], clockB);

  assert.notEqual(first.createdAt, second.createdAt);
  assert.equal(first.planFingerprint, second.planFingerprint);
  assert.equal(node(first, 'evidence_refresh').idempotencyKey, node(second, 'evidence_refresh').idempotencyKey);
  assert.notEqual(first.planFingerprint, changed.planFingerprint);
  assert.notEqual(node(first, 'evidence_refresh').idempotencyKey, node(changed, 'evidence_refresh').idempotencyKey);
});

test('CoordinationPlanner creates only present need nodes and deterministic dependency edges', () => {
  const plan = planFor([
    need('evidence_refresh'),
    need('opportunity_refresh'),
    need('strategy_refresh'),
    need('decision_proposal_evaluation'),
    need('decision_human_review', 'human_attention'),
    need('action_generation'),
    need('reporting_refresh')
  ]);

  assert.equal(plan.nodes.length, 7);
  assert.ok(plan.edges.some((edge) => edge.fromNodeId === node(plan, 'evidence_refresh').nodeId && edge.toNodeId === node(plan, 'opportunity_refresh').nodeId && edge.dependencyType === 'data_dependency'));
  assert.ok(plan.edges.some((edge) => edge.fromNodeId === node(plan, 'opportunity_refresh').nodeId && edge.toNodeId === node(plan, 'strategy_refresh').nodeId));
  assert.ok(plan.edges.some((edge) => edge.fromNodeId === node(plan, 'strategy_refresh').nodeId && edge.toNodeId === node(plan, 'decision_proposal_evaluation').nodeId));
  assert.ok(plan.edges.some((edge) => edge.fromNodeId === node(plan, 'decision_human_review').nodeId && edge.toNodeId === node(plan, 'action_generation').nodeId && edge.dependencyType === 'authority_dependency'));
  assert.equal(node(plan, 'decision_human_review').mode, 'human_gated');
  assert.equal(node(plan, 'reporting_refresh').dependencyNodeIds.length, 0);
});

test('CoordinationPlanner preserves verification/change lifecycle dependencies without impact causation', () => {
  const plan = planFor([
    need('verification_assessment'),
    need('change_qualification'),
    need('impact_observation')
  ]);

  assert.ok(plan.edges.some((edge) => edge.fromNodeId === node(plan, 'verification_assessment').nodeId && edge.toNodeId === node(plan, 'change_qualification').nodeId));
  assert.ok(plan.edges.some((edge) => edge.fromNodeId === node(plan, 'change_qualification').nodeId && edge.toNodeId === node(plan, 'impact_observation').nodeId));
  assert.equal(plan.nodes.some((entry) => /causation|seo_success|ranking_improved/i.test(entry.reasonCodes.join(' '))), false);
});

test('Coordination graph validation rejects cycles, invalid edges, modes, dependency types, and unknown capabilities', () => {
  const registry = createDefaultOperationalCapabilityRegistry();
  const a = createCoordinationNode({ organizationId: context.organizationId, projectId: context.projectId, needId: 'need-a', needType: 'evidence_refresh', capabilityId: 'seo.evidence.evaluate_refresh', mode: 'synchronous' });
  const b = createCoordinationNode({ organizationId: context.organizationId, projectId: context.projectId, needId: 'need-b', needType: 'opportunity_refresh', capabilityId: 'seo.opportunity.evaluate_refresh', mode: 'synchronous' });
  const base = {
    organizationId: context.organizationId,
    projectId: context.projectId,
    assessmentId: 'assessment-a',
    stateVersion: 'state-v1',
    assessmentPolicyVersion: 'operational-assessment:v1',
    createdAt: '2026-10-07T10:00:00.000Z',
    registry
  };

  assert.throws(() => createCoordinationEdge({ fromNodeId: a.nodeId, toNodeId: a.nodeId, dependencyType: 'data_dependency' }), /self edge/);
  assert.throws(() => createCoordinationEdge({ fromNodeId: a.nodeId, toNodeId: b.nodeId, dependencyType: 'bad_dependency' }), /Unsupported dependency type/);
  assert.throws(() => createCoordinationNode({ organizationId: context.organizationId, projectId: context.projectId, needId: 'need-c', needType: 'evidence_refresh', capabilityId: 'seo.evidence.evaluate_refresh', mode: 'force' }), /Unsupported coordination mode/);
  assert.throws(() => createCoordinationPlan({ ...base, nodes: [a], edges: [createCoordinationEdge({ fromNodeId: a.nodeId, toNodeId: b.nodeId, dependencyType: 'data_dependency' })] }), /unknown node/);
  assert.throws(() => createCoordinationPlan({ ...base, nodes: [{ ...a, capabilityId: 'seo.unknown.capability' }], edges: [] }), /Unknown capability/);
  assert.throws(() => createCoordinationPlan({ ...base, nodes: [a, b], edges: [
    createCoordinationEdge({ fromNodeId: a.nodeId, toNodeId: b.nodeId, dependencyType: 'data_dependency' }),
    createCoordinationEdge({ fromNodeId: b.nodeId, toNodeId: a.nodeId, dependencyType: 'state_dependency' })
  ] }), /cycle/);
});

test('CoordinationPlanner enforces bounds and fails closed on unsafe truncation and scope mismatches', () => {
  assert.throws(() => planFor([need('evidence_refresh'), need('opportunity_refresh')], clockA, { maxNodesPerPlan: 1 }), /node_bound_exceeded/);
  assert.throws(() => planFor([need('evidence_refresh'), need('opportunity_refresh')], clockA, { maxEdgesPerPlan: 0 }), /edge_bound_exceeded/);
  const refBounded = planFor([need('evidence_refresh', 'work_now', 'evidence', {
    sourceRefs: Array.from({ length: 3 }, (_, index) => ({ id: `ref-${index}`, type: 'evidence', organizationId: context.organizationId, projectId: context.projectId }))
  })], clockA, { maxRefsPerNode: 2 });
  assert.equal(refBounded.nodes[0].sourceRefs.length, 2);
  assert.equal(refBounded.nodes[0].warnings.includes('source_refs_truncated'), true);

  const badNeed = { ...need('evidence_refresh'), sourceRefs: [{ id: 'cross', type: 'evidence', organizationId: 'org-b', projectId: context.projectId }] };
  assert.throws(() => new CoordinationPlanner({ clock: clockA }).plan(assessment([badNeed])), /tenant_scope_violation/);
  assert.throws(() => new CoordinationPlanner({ clock: clockA }).plan({ ...assessment([need('evidence_refresh')]), projectId: 'project-b' }), /project_scope_violation/);
});

test('OperationalCapabilityRegistry is closed and rejects forbidden registration attempts', () => {
  const registry = createDefaultOperationalCapabilityRegistry();
  assert.equal(typeof registry.register, 'undefined');
  assert.equal(Object.isFrozen(registry), true);
  assert.equal(registry.get('seo.evidence.evaluate_refresh').allowedForSystemActor, true);
  assert.equal(registry.get('seo.decision.human_review').allowedForSystemActor, false);

  for (const capabilityId of [
    'runFullSeoCycle',
    'executeRun',
    'executeTasks',
    'resumeRun',
    'TaskExecutionService.executeTask',
    'Approval grant',
    'Decision acceptance',
    'RecoveryService.executionRecovery',
    'OpenAiProvider.generate',
    'DataForSEO.search',
    'external mutation publish'
  ]) {
    assert.throws(() => new OperationalCapabilityRegistry([{
      capabilityId,
      supportedNeedTypes: ['evidence_refresh'],
      mode: 'synchronous',
      domainOwner: 'test',
      authorityClass: 'deterministic_evaluation',
      mutabilityClass: 'internal_state_refresh',
      allowedForSystemActor: true,
      requiresRevalidation: true
    }]), /Forbidden|External/);
  }
  assert.throws(() => new OperationalCapabilityRegistry([{ capabilityId: 'seo.bad.external', supportedNeedTypes: ['evidence_refresh'], mode: 'synchronous', domainOwner: 'bad', authorityClass: 'deterministic_evaluation', mutabilityClass: 'external_side_effect', allowedForSystemActor: true, requiresRevalidation: true }]), /External/);
  assert.throws(() => new OperationalCapabilityRegistry([{ capabilityId: 'seo.bad.need', supportedNeedTypes: ['arbitrary_need'], mode: 'synchronous', domainOwner: 'bad', authorityClass: 'deterministic_evaluation', mutabilityClass: 'read_only', allowedForSystemActor: true, requiresRevalidation: true }]), /Unsupported operational need type/);
});

test('Coordination planning remains metadata-only and has no Phase 5 execution surface', async () => {
  const plan = planFor([need('ai_advisory_refresh')]);
  const plannerSource = await fs.readFile(new URL('./coordination-planner.js', import.meta.url), 'utf8');
  const registrySource = await fs.readFile(new URL('./operational-capability-registry.js', import.meta.url), 'utf8');
  const modelSource = await fs.readFile(new URL('../models/coordination-plan.js', import.meta.url), 'utf8');
  const serviceDir = path.dirname(fileURLToPath(new URL('./coordination-planner.js', import.meta.url)));
  const modelDir = path.dirname(fileURLToPath(new URL('../models/coordination-plan.js', import.meta.url)));
  const serviceEntries = await fs.readdir(serviceDir);
  const modelEntries = await fs.readdir(modelDir);

  assert.equal(plan.nodes[0].capabilityId, 'seo.ai.evaluate_advisory_refresh');
  assert.equal(/executeCapability|invokeCapability|ControlPlaneCoordinator|createTask|approveRequest|executeTask|scheduleJob|publishCommand|acceptDecision|OpenAi|DataForSEO|fetch\(|axios|eval\(|new Function|import\(/i.test(`${plannerSource}\n${modelSource}`), false);
  assert.equal(/adapter|functionRef|workerName|repositoryName|providerName/i.test(plannerSource), false);
  assert.equal(serviceEntries.some((entry) => /coordination-plan-repository/i.test(entry)), false);
  assert.equal(modelEntries.some((entry) => /coordination-plan-repository/i.test(entry)), false);
  assert.equal(Object.keys(coordinationNeedCapabilityMap()).includes('evidence_refresh'), true);
  assert.equal(/adapter|functionRef|repositoryName|providerName/i.test(registrySource), false);
});
