import {
  COORDINATION_POLICY_VERSION,
  DEFAULT_COORDINATION_POLICY,
  createCoordinationEdge,
  createCoordinationNode,
  createCoordinationPlan
} from '../models/coordination-plan.js';
import { createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';

const NEED_CAPABILITY_MAP = Object.freeze({
  evidence_refresh: 'seo.evidence.evaluate_refresh',
  opportunity_refresh: 'seo.opportunity.evaluate_refresh',
  strategy_refresh: 'seo.strategy.evaluate_refresh',
  ai_advisory_refresh: 'seo.ai.evaluate_advisory_refresh',
  decision_proposal_evaluation: 'seo.decision.evaluate_proposals',
  decision_human_review: 'seo.decision.human_review',
  action_generation: 'seo.action.evaluate_generation',
  action_revalidation: 'seo.action.revalidate',
  action_human_review: 'seo.action.human_review',
  task_conversion_review: 'seo.action.task_conversion_review',
  approval_attention: 'seo.approval.attention',
  verification_assessment: 'seo.verification.evaluate',
  verification_review: 'seo.verification.review',
  change_qualification: 'seo.change.evaluate_qualification',
  impact_observation: 'seo.impact.evaluate_observation',
  impact_review: 'seo.impact.review',
  learning_refresh: 'seo.learning.evaluate_refresh',
  reporting_refresh: 'seo.reporting.evaluate_refresh',
  operational_reconciliation: 'seo.operations.reconcile'
});

const DEPENDENCY_RULES = Object.freeze([
  rule('evidence_refresh', 'opportunity_refresh', 'data_dependency', 'opportunity_depends_on_evidence'),
  rule('opportunity_refresh', 'strategy_refresh', 'state_dependency', 'strategy_depends_on_opportunity'),
  rule('strategy_refresh', 'decision_proposal_evaluation', 'state_dependency', 'decision_proposal_depends_on_strategy'),
  rule('decision_human_review', 'action_generation', 'authority_dependency', 'action_generation_depends_on_decision_authority'),
  rule('verification_assessment', 'change_qualification', 'state_dependency', 'change_qualification_depends_on_verification'),
  rule('change_qualification', 'impact_observation', 'state_dependency', 'impact_observation_depends_on_change_qualification')
]);

export class CoordinationPlanner {
  constructor({ registry = createDefaultOperationalCapabilityRegistry(), clock = { now: () => new Date() }, policy = {} } = {}) {
    this.registry = registry;
    this.clock = clock;
    this.policy = { ...DEFAULT_COORDINATION_POLICY, ...policy, policyVersion: policy.policyVersion || COORDINATION_POLICY_VERSION };
  }

  plan(assessment = {}) {
    validateAssessment(assessment);
    const createdAt = toIso(this.clock.now());
    const nodes = [];
    const warnings = [];
    const reasonCodes = [];
    const needs = collectPlanEligibleNeeds(assessment);

    for (const need of needs) {
      const capabilityId = NEED_CAPABILITY_MAP[need.needType];
      if (!capabilityId) throw new Error(`No capability mapping for need type: ${need.needType}`);
      const capability = this.registry.require(capabilityId);
      const mode = modeForNeed(need, capability);
      if (mode === null) continue;
      nodes.push(createCoordinationNode({
        organizationId: assessment.organizationId,
        projectId: assessment.projectId,
        needId: need.needId,
        needType: need.needType,
        capabilityId,
        mode,
        sourceRefs: (need.sourceRefs || []).slice(0, this.policy.maxRefsPerNode),
        authorityRequirements: capability.authorityClass === 'human_authority_required' ? [need.needType] : [],
        reasonCodes: [...(need.reasonCodes || []), `classification_${need.classification}`],
        warnings: need.sourceRefs?.length > this.policy.maxRefsPerNode ? ['source_refs_truncated'] : [],
        policyVersion: this.policy.policyVersion
      }));
    }

    if (nodes.length > this.policy.maxNodesPerPlan) throw new Error('coordination_plan_node_bound_exceeded');
    const edges = buildDependencyEdges(nodes);
    if (edges.length > this.policy.maxEdgesPerPlan) throw new Error('coordination_plan_edge_bound_exceeded');
    applyDependencyNodeIds(nodes, edges);

    return createCoordinationPlan({
      organizationId: assessment.organizationId,
      projectId: assessment.projectId,
      operationalRunId: assessment.operationalRunId || null,
      assessmentId: assessment.assessmentId,
      stateVersion: assessment.stateVersion,
      assessmentPolicyVersion: assessment.policyVersion,
      coordinationPolicyVersion: this.policy.policyVersion,
      createdAt,
      nodes,
      edges,
      rootNeedIds: rootNeedIds(nodes, edges),
      truncated: false,
      warnings,
      reasonCodes,
      registry: this.registry,
      policy: this.policy
    });
  }
}

export function coordinationNeedCapabilityMap() {
  return { ...NEED_CAPABILITY_MAP };
}

export function coordinationDependencyRules() {
  return [...DEPENDENCY_RULES];
}

function collectPlanEligibleNeeds(assessment) {
  return [
    ...assessment.workNow,
    ...assessment.humanAttention,
    ...assessment.blocked,
    ...assessment.deferred,
    ...assessment.followUpRequired,
    ...assessment.alreadyInProgress
  ];
}

function modeForNeed(need, capability) {
  if (need.classification === 'no_action_needed') return null;
  if (need.classification === 'human_attention') return 'human_gated';
  if (need.classification === 'blocked' || need.classification === 'deferred' || need.classification === 'follow_up_required' || need.classification === 'already_in_progress') return 'observation_only';
  if (need.classification === 'work_now') {
    if (capability.authorityClass === 'human_authority_required') return 'human_gated';
    return capability.mode;
  }
  throw new Error(`Unsupported need classification: ${need.classification}`);
}

function buildDependencyEdges(nodes) {
  const byNeedType = new Map();
  for (const node of nodes) {
    const list = byNeedType.get(node.needType) || [];
    list.push(node);
    byNeedType.set(node.needType, list);
  }
  const edges = [];
  for (const dependency of DEPENDENCY_RULES) {
    for (const from of byNeedType.get(dependency.fromNeedType) || []) {
      for (const to of byNeedType.get(dependency.toNeedType) || []) {
        edges.push(createCoordinationEdge({
          fromNodeId: from.nodeId,
          toNodeId: to.nodeId,
          dependencyType: dependency.dependencyType,
          reasonCodes: [dependency.reasonCode]
        }));
      }
    }
  }
  return edges;
}

function applyDependencyNodeIds(nodes, edges) {
  for (const node of nodes) {
    const dependencies = edges.filter((edge) => edge.toNodeId === node.nodeId).map((edge) => edge.fromNodeId);
    node.dependencyNodeIds = [...new Set(dependencies)].sort();
  }
}

function rootNeedIds(nodes, edges) {
  const dependentNodeIds = new Set(edges.map((edge) => edge.toNodeId));
  return nodes.filter((node) => !dependentNodeIds.has(node.nodeId)).map((node) => node.needId);
}

function validateAssessment(assessment) {
  if (!assessment.organizationId) throw new Error('assessment organizationId is required');
  if (!assessment.projectId) throw new Error('assessment projectId is required');
  if (!assessment.assessmentId) throw new Error('assessmentId is required');
  if (!assessment.stateVersion) throw new Error('assessment stateVersion is required');
  if (!assessment.policyVersion) throw new Error('assessment policyVersion is required');
  for (const need of collectPlanEligibleNeeds({ ...emptyAssessmentBuckets(), ...assessment })) {
    if (need.organizationId && need.organizationId !== assessment.organizationId) throw new Error('tenant_scope_violation: operational need organization mismatch');
    if (need.projectId && need.projectId !== assessment.projectId) throw new Error('project_scope_violation: operational need project mismatch');
    for (const ref of need.sourceRefs || []) {
      if (ref.organizationId && ref.organizationId !== assessment.organizationId) throw new Error('tenant_scope_violation: need source ref organization mismatch');
      if (ref.projectId && ref.projectId !== assessment.projectId) throw new Error('project_scope_violation: need source ref project mismatch');
    }
  }
}

function emptyAssessmentBuckets() {
  return {
    workNow: [],
    humanAttention: [],
    blocked: [],
    deferred: [],
    followUpRequired: [],
    alreadyInProgress: []
  };
}

function rule(fromNeedType, toNeedType, dependencyType, reasonCode) {
  return { fromNeedType, toNeedType, dependencyType, reasonCode };
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
