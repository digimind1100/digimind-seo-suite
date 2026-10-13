import crypto from 'node:crypto';
import { OPERATIONAL_NEED_TYPES } from './operational-assessment.js';

export const COORDINATION_POLICY_VERSION = 'operational-coordination:v1';

export const COORDINATION_MODES = Object.freeze(['synchronous', 'asynchronous', 'human_gated', 'observation_only']);
export const COORDINATION_DEPENDENCY_TYPES = Object.freeze(['data_dependency', 'state_dependency', 'authority_dependency', 'temporal_dependency']);
export const COORDINATION_OUTCOMES = Object.freeze(['completed', 'dispatched', 'human_gated', 'skipped', 'blocked', 'deferred', 'already_in_progress', 'failed']);

export const DEFAULT_COORDINATION_POLICY = Object.freeze({
  policyVersion: COORDINATION_POLICY_VERSION,
  maxNodesPerPlan: 50,
  maxEdgesPerPlan: 75,
  maxRefsPerNode: 5,
  maxDependencyDepth: 8
});

export function createCoordinationNode({
  organizationId,
  projectId,
  needId,
  needType,
  capabilityId,
  mode,
  sourceRefs = [],
  dependencyNodeIds = [],
  authorityRequirements = [],
  reasonCodes = [],
  warnings = [],
  policyVersion = COORDINATION_POLICY_VERSION
} = {}) {
  if (!organizationId) throw new Error('organizationId is required');
  if (!projectId) throw new Error('projectId is required');
  if (!needId) throw new Error('needId is required');
  if (!OPERATIONAL_NEED_TYPES.includes(needType)) throw new Error(`Unsupported operational need type: ${needType}`);
  if (!capabilityId) throw new Error('capabilityId is required');
  if (!COORDINATION_MODES.includes(mode)) throw new Error(`Unsupported coordination mode: ${mode}`);

  const refs = sourceRefs.map((ref) => compactPlanRef(ref, { organizationId, projectId }));
  const inputFingerprint = fingerprint({
    organizationId,
    projectId,
    needId,
    needType,
    capabilityId,
    mode,
    sourceRefs: refs,
    policyVersion
  });
  const idempotencyKey = `coord_node_${inputFingerprint}`;
  return {
    nodeId: idempotencyKey,
    needId,
    needType,
    capabilityId,
    mode,
    organizationId,
    projectId,
    sourceRefs: refs,
    dependencyNodeIds: normalizeStrings(dependencyNodeIds),
    authorityRequirements: normalizeStrings(authorityRequirements),
    inputFingerprint,
    idempotencyKey,
    reasonCodes: normalizeStrings(reasonCodes),
    warnings: normalizeStrings(warnings)
  };
}

export function createCoordinationPlan({
  organizationId,
  projectId,
  operationalRunId = null,
  assessmentId,
  stateVersion,
  assessmentPolicyVersion,
  coordinationPolicyVersion = COORDINATION_POLICY_VERSION,
  createdAt,
  nodes = [],
  edges = [],
  rootNeedIds = [],
  truncated = false,
  warnings = [],
  reasonCodes = [],
  registry,
  policy = DEFAULT_COORDINATION_POLICY
} = {}) {
  if (!organizationId) throw new Error('organizationId is required');
  if (!projectId) throw new Error('projectId is required');
  if (!assessmentId) throw new Error('assessmentId is required');
  if (!stateVersion) throw new Error('stateVersion is required');
  if (!assessmentPolicyVersion) throw new Error('assessmentPolicyVersion is required');
  if (!createdAt) throw new Error('createdAt is required');

  validateGraph({ organizationId, projectId, nodes, edges, registry, policy });
  const normalizedNodes = [...nodes].sort((a, b) => a.nodeId.localeCompare(b.nodeId));
  const normalizedEdges = [...edges].sort((a, b) => edgeKey(a).localeCompare(edgeKey(b)));
  const planFingerprint = fingerprint({
    organizationId,
    projectId,
    operationalRunId,
    assessmentId,
    stateVersion,
    assessmentPolicyVersion,
    coordinationPolicyVersion,
    nodes: normalizedNodes.map((node) => ({
      nodeId: node.nodeId,
      needId: node.needId,
      needType: node.needType,
      capabilityId: node.capabilityId,
      mode: node.mode,
      dependencyNodeIds: node.dependencyNodeIds
    })),
    edges: normalizedEdges
  });

  return {
    planId: `coord_plan_${planFingerprint}`,
    organizationId,
    projectId,
    operationalRunId,
    assessmentId,
    stateVersion,
    assessmentPolicyVersion,
    coordinationPolicyVersion,
    createdAt,
    nodes: normalizedNodes,
    edges: normalizedEdges,
    rootNeedIds: normalizeStrings(rootNeedIds),
    truncated: Boolean(truncated),
    warnings: normalizeStrings(warnings),
    reasonCodes: normalizeStrings(reasonCodes),
    planFingerprint
  };
}

export function createCoordinationEdge({ fromNodeId, toNodeId, dependencyType, reasonCodes = [] } = {}) {
  if (!fromNodeId) throw new Error('fromNodeId is required');
  if (!toNodeId) throw new Error('toNodeId is required');
  if (fromNodeId === toNodeId) throw new Error('self edge is not allowed');
  if (!COORDINATION_DEPENDENCY_TYPES.includes(dependencyType)) throw new Error(`Unsupported dependency type: ${dependencyType}`);
  return { fromNodeId, toNodeId, dependencyType, reasonCodes: normalizeStrings(reasonCodes) };
}

export function validateGraph({ organizationId, projectId, nodes = [], edges = [], registry, policy = DEFAULT_COORDINATION_POLICY } = {}) {
  if (nodes.length > policy.maxNodesPerPlan) throw new Error('coordination_plan_node_bound_exceeded');
  if (edges.length > policy.maxEdgesPerPlan) throw new Error('coordination_plan_edge_bound_exceeded');
  const nodeIds = new Set();
  for (const node of nodes) {
    if (nodeIds.has(node.nodeId)) throw new Error(`duplicate coordination node: ${node.nodeId}`);
    nodeIds.add(node.nodeId);
    if (node.organizationId !== organizationId) throw new Error('tenant_scope_violation: coordination node organization mismatch');
    if (node.projectId !== projectId) throw new Error('project_scope_violation: coordination node project mismatch');
    if (!OPERATIONAL_NEED_TYPES.includes(node.needType)) throw new Error(`Unsupported operational need type: ${node.needType}`);
    if (!COORDINATION_MODES.includes(node.mode)) throw new Error(`Unsupported coordination mode: ${node.mode}`);
    if (registry && !registry.get(node.capabilityId)) throw new Error(`Unknown capability: ${node.capabilityId}`);
    if ((node.sourceRefs || []).length > policy.maxRefsPerNode) throw new Error('coordination_node_ref_bound_exceeded');
    for (const ref of node.sourceRefs || []) {
      if (ref.organizationId && ref.organizationId !== organizationId) throw new Error('tenant_scope_violation: coordination source ref organization mismatch');
      if (ref.projectId && ref.projectId !== projectId) throw new Error('project_scope_violation: coordination source ref project mismatch');
    }
  }
  const edgeIds = new Set();
  for (const edge of edges) {
    if (edge.fromNodeId === edge.toNodeId) throw new Error('self edge is not allowed');
    if (!nodeIds.has(edge.fromNodeId) || !nodeIds.has(edge.toNodeId)) throw new Error('coordination edge references unknown node');
    if (!COORDINATION_DEPENDENCY_TYPES.includes(edge.dependencyType)) throw new Error(`Unsupported dependency type: ${edge.dependencyType}`);
    const key = edgeKey(edge);
    if (edgeIds.has(key)) throw new Error('duplicate coordination edge');
    edgeIds.add(key);
  }
  ensureAcyclic(nodes, edges, policy.maxDependencyDepth);
  return true;
}

export function compactPlanRef(ref = {}, context = {}) {
  const compact = {
    id: ref.id || ref._id || null,
    type: ref.type || ref.entityType || ref.kind || null,
    organizationId: ref.organizationId || context.organizationId || null,
    projectId: ref.projectId || context.projectId || null,
    status: ref.status || null,
    sourceVersion: ref.sourceVersion || ref.version || null
  };
  for (const key of Object.keys(compact)) if (compact[key] === null || compact[key] === undefined) delete compact[key];
  return compact;
}

function ensureAcyclic(nodes, edges, maxDepth) {
  const adjacency = new Map(nodes.map((node) => [node.nodeId, []]));
  for (const edge of edges) adjacency.get(edge.fromNodeId).push(edge.toNodeId);
  const visiting = new Set();
  const visited = new Set();
  const walk = (nodeId, depth) => {
    if (depth > maxDepth) throw new Error('coordination dependency depth exceeded');
    if (visiting.has(nodeId)) throw new Error('coordination dependency graph cycle detected');
    if (visited.has(nodeId)) return;
    visiting.add(nodeId);
    for (const next of adjacency.get(nodeId) || []) walk(next, depth + 1);
    visiting.delete(nodeId);
    visited.add(nodeId);
  };
  for (const node of nodes) walk(node.nodeId, 0);
}

function edgeKey(edge) {
  return `${edge.fromNodeId}->${edge.toNodeId}:${edge.dependencyType}`;
}

function normalizeStrings(values) {
  return [...new Set((Array.isArray(values) ? values : []).filter(Boolean).map(String))].sort();
}

function fingerprint(value) {
  return crypto.createHash('sha256').update(stableStringify(scrubVolatile(value))).digest('hex').slice(0, 32);
}

function scrubVolatile(value) {
  if (Array.isArray(value)) return value.map(scrubVolatile);
  if (!value || typeof value !== 'object') return value;
  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'createdAt') continue;
    clean[key] = scrubVolatile(entry);
  }
  return clean;
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}
