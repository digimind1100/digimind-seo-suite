import crypto from 'node:crypto';

export const OPERATIONAL_RECONCILIATION_STATES = Object.freeze([
  'confirmed_completed',
  'confirmed_dispatched',
  'confirmed_not_started',
  'still_uncertain',
  'conflict_detected',
  'human_review_required'
]);

export const DEFAULT_OPERATIONAL_RECONCILIATION_POLICY = Object.freeze({
  maxRefs: 5,
  maxReasonCodes: 20
});

export function createOperationalReconciliationResult({
  organizationId,
  projectId,
  operationalRunId,
  nodeId,
  capabilityId,
  idempotencyKey,
  inputFingerprint,
  uncertainReason,
  reconciledAt,
  state,
  authoritativeRefs = [],
  reasonCodes = [],
  retryBehavior = 'no_retry_in_reconciliation_service',
  policy = DEFAULT_OPERATIONAL_RECONCILIATION_POLICY
} = {}) {
  if (!organizationId) throw new Error('organizationId is required');
  if (!projectId) throw new Error('projectId is required');
  if (!operationalRunId) throw new Error('operationalRunId is required');
  if (!nodeId) throw new Error('nodeId is required');
  if (!capabilityId) throw new Error('capabilityId is required');
  if (!idempotencyKey) throw new Error('idempotencyKey is required');
  if (!inputFingerprint) throw new Error('inputFingerprint is required');
  if (!uncertainReason) throw new Error('uncertainReason is required');
  if (!reconciledAt) throw new Error('reconciledAt is required');
  if (!OPERATIONAL_RECONCILIATION_STATES.includes(state)) throw new Error(`Unsupported reconciliation state: ${state}`);

  const refs = authoritativeRefs.slice(0, policy.maxRefs).map((ref) => compactReconciliationRef(ref, { organizationId, projectId }));
  const refsTruncated = authoritativeRefs.length > refs.length;
  const resultId = semanticReconciliationKey({ organizationId, projectId, operationalRunId, nodeId, capabilityId, idempotencyKey, inputFingerprint, uncertainReason });
  return Object.freeze({
    reconciliationId: resultId,
    organizationId,
    projectId,
    operationalRunId,
    nodeId,
    capabilityId,
    idempotencyKey,
    inputFingerprint,
    uncertainReason,
    reconciledAt,
    state,
    authoritativeRefs: refs,
    authoritativeRefsTruncated: refsTruncated,
    reasonCodes: normalizeStrings([...reasonCodes, refsTruncated ? 'reconciliation_refs_truncated' : null]).slice(0, policy.maxReasonCodes),
    retryBehavior
  });
}

export function compactReconciliationRef(ref = {}, context = {}) {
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

export function summarizeOperationalReconciliationResult(result) {
  return {
    reconciliationId: result.reconciliationId,
    capabilityId: result.capabilityId,
    state: result.state,
    retryBehavior: result.retryBehavior,
    authoritativeRefCount: result.authoritativeRefs.length,
    authoritativeRefsTruncated: Boolean(result.authoritativeRefsTruncated)
  };
}

function semanticReconciliationKey(value) {
  return `reconcile_${hash(stableStringify(value))}`;
}

function normalizeStrings(values) {
  return [...new Set((Array.isArray(values) ? values : []).filter(Boolean).map(String))].sort();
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
