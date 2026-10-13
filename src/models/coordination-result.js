import crypto from 'node:crypto';
import { COORDINATION_OUTCOMES, COORDINATION_MODES } from './coordination-plan.js';

export const DEFAULT_COORDINATION_RESULT_POLICY = Object.freeze({
  maxResultRefs: 5,
  maxWarnings: 20,
  maxReasonCodes: 20
});

export function createCoordinationResult({
  organizationId,
  projectId,
  operationalRunId,
  planId,
  nodeId,
  capabilityId,
  needId,
  mode,
  outcome,
  startedAt,
  completedAt,
  inputFingerprint,
  resultRefs = [],
  warnings = [],
  reasonCodes = [],
  authorityState = 'not_required',
  revalidationState = 'not_required',
  uncertainDispatch = false,
  policy = DEFAULT_COORDINATION_RESULT_POLICY
} = {}) {
  if (!organizationId) throw new Error('organizationId is required');
  if (!projectId) throw new Error('projectId is required');
  if (!operationalRunId) throw new Error('operationalRunId is required');
  if (!planId) throw new Error('planId is required');
  if (!nodeId) throw new Error('nodeId is required');
  if (!capabilityId) throw new Error('capabilityId is required');
  if (!needId) throw new Error('needId is required');
  if (!COORDINATION_MODES.includes(mode)) throw new Error(`Unsupported coordination mode: ${mode}`);
  if (!COORDINATION_OUTCOMES.includes(outcome)) throw new Error(`Unsupported coordination outcome: ${outcome}`);
  if (!startedAt) throw new Error('startedAt is required');
  if (!completedAt) throw new Error('completedAt is required');
  if (!inputFingerprint) throw new Error('inputFingerprint is required');

  const refs = resultRefs.slice(0, policy.maxResultRefs).map((ref) => compactResultRef(ref, { organizationId, projectId }));
  const refsTruncated = resultRefs.length > refs.length;
  const idempotencyKey = semanticResultKey({ organizationId, projectId, operationalRunId, planId, nodeId, capabilityId, needId, mode, inputFingerprint });
  return {
    resultId: idempotencyKey,
    organizationId,
    projectId,
    operationalRunId,
    planId,
    nodeId,
    capabilityId,
    needId,
    mode,
    outcome,
    startedAt,
    completedAt,
    inputFingerprint,
    idempotencyKey,
    resultRefs: refs,
    resultRefsTruncated: refsTruncated,
    warnings: normalizeStrings([...warnings, refsTruncated ? 'result_refs_truncated' : null]).slice(0, policy.maxWarnings),
    reasonCodes: normalizeStrings(reasonCodes).slice(0, policy.maxReasonCodes),
    authorityState,
    revalidationState,
    uncertainDispatch: Boolean(uncertainDispatch)
  };
}

export function summarizeCoordinationResult(result) {
  return {
    resultId: result.resultId,
    nodeId: result.nodeId,
    capabilityId: result.capabilityId,
    needId: result.needId,
    mode: result.mode,
    outcome: result.outcome,
    resultRefCount: result.resultRefs.length,
    resultRefsTruncated: Boolean(result.resultRefsTruncated),
    authorityState: result.authorityState,
    revalidationState: result.revalidationState,
    uncertainDispatch: Boolean(result.uncertainDispatch)
  };
}

export function compactResultRef(ref = {}, context = {}) {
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

export function semanticResultKey(value) {
  return `coord_result_${hash(stableStringify(scrubVolatile(value)))}`;
}

function normalizeStrings(values) {
  return [...new Set((Array.isArray(values) ? values : []).filter(Boolean).map(String))].sort();
}

function scrubVolatile(value) {
  if (Array.isArray(value)) return value.map(scrubVolatile);
  if (!value || typeof value !== 'object') return value;
  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'startedAt' || key === 'completedAt') continue;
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

function hash(value) {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 32);
}
