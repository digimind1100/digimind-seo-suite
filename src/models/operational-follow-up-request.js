import crypto from 'node:crypto';

export const OPERATIONAL_FOLLOW_UP_TYPES = Object.freeze([
  'async_completion',
  'future_verification',
  'future_impact_observation',
  'freshness_reassessment',
  'human_state_change',
  'coordination_retry',
  'reconciliation'
]);

export const DEFAULT_OPERATIONAL_FOLLOW_UP_POLICY = Object.freeze({
  maxReasonCodes: 20,
  maxMetadataEntries: 10
});

export function createOperationalFollowUpRequest({
  organizationId,
  projectId,
  followUpType,
  sourceRunId,
  sourceNeedId = null,
  sourceResultId = null,
  reasonCodes = [],
  notBefore = null,
  dueAt = null,
  sourceStateVersion = null,
  requestedScope = {},
  metadata = {},
  policyVersion = 'operational-follow-up:v1',
  policy = DEFAULT_OPERATIONAL_FOLLOW_UP_POLICY
} = {}) {
  if (!organizationId) throw new Error('organizationId is required');
  if (!projectId) throw new Error('projectId is required');
  if (!OPERATIONAL_FOLLOW_UP_TYPES.includes(followUpType)) throw new Error(`Unsupported follow-up type: ${followUpType}`);
  if (followUpType === 'execution_retry') throw new Error('execution_retry follow-up is not allowed');
  if (!sourceRunId) throw new Error('sourceRunId is required');

  const scope = compactScope(requestedScope, { organizationId, projectId });
  const boundedMetadata = boundMetadata(metadata, policy.maxMetadataEntries);
  const idempotencyKey = semanticFollowUpKey({
    organizationId,
    projectId,
    followUpType,
    sourceNeedId,
    sourceResultId,
    reasonCodes: normalizeStrings(reasonCodes),
    notBefore,
    dueAt,
    sourceStateVersion,
    requestedScope: scope,
    policyVersion
  });

  return Object.freeze({
    followUpId: idempotencyKey,
    organizationId,
    projectId,
    followUpType,
    sourceRunId,
    sourceNeedId,
    sourceResultId,
    reasonCodes: normalizeStrings(reasonCodes).slice(0, policy.maxReasonCodes),
    notBefore: notBefore || null,
    dueAt: dueAt || null,
    sourceStateVersion: sourceStateVersion || null,
    idempotencyKey,
    requestedScope: scope,
    metadata: boundedMetadata
  });
}

export function summarizeOperationalFollowUpRequest(request) {
  return {
    followUpId: request.followUpId,
    followUpType: request.followUpType,
    sourceNeedId: request.sourceNeedId,
    sourceResultId: request.sourceResultId,
    dueAt: request.dueAt,
    notBefore: request.notBefore,
    reasonCodes: request.reasonCodes
  };
}

export function semanticFollowUpKey(value) {
  return `followup_${hash(stableStringify(scrubVolatile(value)))}`;
}

function compactScope(scope = {}, context = {}) {
  return {
    organizationId: context.organizationId,
    projectId: context.projectId,
    scopeKey: scope.scopeKey || 'project:default'
  };
}

function boundMetadata(metadata, maxEntries) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return {};
  const clean = {};
  for (const [key, value] of Object.entries(metadata).slice(0, maxEntries)) {
    if (/service|function|worker|provider|prompt|token|secret|apiKey|authority/i.test(key)) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value === null) clean[key] = value;
  }
  return clean;
}

function normalizeStrings(values) {
  return [...new Set((Array.isArray(values) ? values : []).filter(Boolean).map(String))].sort();
}

function scrubVolatile(value) {
  if (Array.isArray(value)) return value.map(scrubVolatile);
  if (!value || typeof value !== 'object') return value;
  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'sourceRunId' || key === 'createdAt' || key === 'observedAt') continue;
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
