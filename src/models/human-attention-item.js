import crypto from 'node:crypto';

export const HUMAN_ATTENTION_TYPES = Object.freeze([
  'decision_review',
  'action_review',
  'task_conversion_review',
  'approval_required',
  'conflict_resolution',
  'verification_review',
  'impact_review',
  'operational_failure_review',
  'evidence_review'
]);

export const HUMAN_ATTENTION_URGENCIES = Object.freeze(['low', 'normal', 'high', 'critical']);

export const DEFAULT_HUMAN_ATTENTION_POLICY = Object.freeze({
  maxSourceRefs: 5,
  maxReasonCodes: 20
});

export function createHumanAttentionItem({
  organizationId,
  projectId,
  attentionType,
  sourceDomain,
  sourceRefs = [],
  reasonCodes = [],
  urgency = 'normal',
  authoritativeWorkflow,
  requiredPermission = null,
  firstObservedAt,
  lastObservedAt,
  sourceStateVersion = null,
  policyVersion = 'human-attention:v1',
  policy = DEFAULT_HUMAN_ATTENTION_POLICY
} = {}) {
  if (!organizationId) throw new Error('organizationId is required');
  if (!projectId) throw new Error('projectId is required');
  if (!HUMAN_ATTENTION_TYPES.includes(attentionType)) throw new Error(`Unsupported human attention type: ${attentionType}`);
  if (!sourceDomain) throw new Error('sourceDomain is required');
  if (!HUMAN_ATTENTION_URGENCIES.includes(urgency)) throw new Error(`Unsupported human attention urgency: ${urgency}`);
  if (!authoritativeWorkflow) throw new Error('authoritativeWorkflow is required');
  if (!firstObservedAt) throw new Error('firstObservedAt is required');
  if (!lastObservedAt) throw new Error('lastObservedAt is required');

  const refs = sourceRefs.slice(0, policy.maxSourceRefs).map((ref) => compactAttentionRef(ref, { organizationId, projectId }));
  const refsTruncated = sourceRefs.length > refs.length;
  const idempotencyKey = semanticAttentionKey({
    organizationId,
    projectId,
    attentionType,
    sourceDomain,
    sourceRefs: refs,
    authoritativeWorkflow,
    sourceStateVersion,
    policyVersion
  });

  return Object.freeze({
    attentionId: idempotencyKey,
    organizationId,
    projectId,
    attentionType,
    sourceDomain,
    sourceRefs: refs,
    sourceRefsTruncated: refsTruncated,
    reasonCodes: normalizeStrings([...reasonCodes, refsTruncated ? 'attention_refs_truncated' : null]).slice(0, policy.maxReasonCodes),
    urgency,
    authoritativeWorkflow,
    requiredPermission: requiredPermission || null,
    firstObservedAt,
    lastObservedAt,
    sourceStateVersion: sourceStateVersion || null,
    idempotencyKey
  });
}

export function compactAttentionRef(ref = {}, context = {}) {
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

export function summarizeHumanAttentionItem(item) {
  return {
    attentionId: item.attentionId,
    attentionType: item.attentionType,
    sourceDomain: item.sourceDomain,
    sourceRefCount: item.sourceRefs.length,
    sourceRefsTruncated: Boolean(item.sourceRefsTruncated),
    urgency: item.urgency,
    authoritativeWorkflow: item.authoritativeWorkflow,
    requiredPermission: item.requiredPermission
  };
}

export function semanticAttentionKey(value) {
  return `attention_${hash(stableStringify(scrubVolatile(value)))}`;
}

function normalizeStrings(values) {
  return [...new Set((Array.isArray(values) ? values : []).filter(Boolean).map(String))].sort();
}

function scrubVolatile(value) {
  if (Array.isArray(value)) return value.map(scrubVolatile);
  if (!value || typeof value !== 'object') return value;
  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'firstObservedAt' || key === 'lastObservedAt' || key === 'runId' || key === 'operationalRunId') continue;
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
