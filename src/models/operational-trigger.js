import crypto from 'node:crypto';

export const OPERATIONAL_TRIGGER_TYPES = Object.freeze(['manual', 'scheduled', 'event_driven', 'reconciliation']);

export const DEFAULT_OPERATIONAL_TRIGGER_POLICY = Object.freeze({
  maxRequestedScopes: 3,
  maxReasonCodes: 10,
  maxMetadataEntries: 10
});

const FORBIDDEN_TRIGGER_FIELDS = Object.freeze([
  'approveDecision',
  'grantApproval',
  'executeTask',
  'forceAction',
  'skipRevalidation',
  'bypassPolicy',
  'impersonateRole',
  'capabilityId',
  'nodeId',
  'taskId',
  'provider',
  'model',
  'prompt',
  'worker',
  'serviceName',
  'functionName'
]);

export function createOperationalTrigger({
  organizationId,
  projectId,
  triggerType,
  source,
  sourceEventId = null,
  sourceJobId = null,
  sourceRunId = null,
  sourceFollowUpId = null,
  requestedScope = ['project:default'],
  reasonCodes = [],
  occurredAt = null,
  requestedAt,
  correlationId = null,
  metadata = {},
  policy = DEFAULT_OPERATIONAL_TRIGGER_POLICY
} = {}) {
  if (!organizationId) throw new Error('organizationId is required');
  if (!projectId) throw new Error('projectId is required');
  if (!OPERATIONAL_TRIGGER_TYPES.includes(triggerType)) throw new Error(`Unsupported operational trigger type: ${triggerType}`);
  if (!source) throw new Error('source is required');
  if (!requestedAt) throw new Error('requestedAt is required');
  rejectForbiddenTriggerPayload(metadata);
  const normalizedScopes = normalizeScopes(requestedScope);
  if (normalizedScopes.length > policy.maxRequestedScopes) throw new Error('operational_trigger_scope_limit_exceeded');
  const scopes = normalizedScopes.slice(0, policy.maxRequestedScopes);
  const safeReasonCodes = normalizeStrings(reasonCodes).slice(0, policy.maxReasonCodes);
  const safeMetadata = boundMetadata(metadata, policy.maxMetadataEntries);
  const idempotencyKey = semanticTriggerKey({
    organizationId,
    projectId,
    triggerType,
    source,
    sourceEventId,
    sourceJobId,
    sourceRunId,
    sourceFollowUpId,
    requestedScope: scopes,
    reasonCodes: safeReasonCodes
  });
  return Object.freeze({
    triggerId: idempotencyKey,
    organizationId,
    projectId,
    triggerType,
    source,
    sourceEventId: sourceEventId || null,
    sourceJobId: sourceJobId || null,
    sourceRunId: sourceRunId || null,
    sourceFollowUpId: sourceFollowUpId || null,
    requestedScope: scopes,
    reasonCodes: safeReasonCodes,
    occurredAt: occurredAt || null,
    requestedAt,
    idempotencyKey,
    correlationId: correlationId || idempotencyKey,
    metadata: safeMetadata
  });
}

export function rejectForbiddenTriggerPayload(value = {}) {
  const lowerKeys = new Set(Object.keys(value || {}).map((key) => key.toLowerCase()));
  for (const field of FORBIDDEN_TRIGGER_FIELDS) {
    if (lowerKeys.has(field.toLowerCase())) throw new Error(`Forbidden operational trigger field: ${field}`);
  }
  return true;
}

export function summarizeOperationalTrigger(trigger) {
  return {
    triggerId: trigger.triggerId,
    triggerType: trigger.triggerType,
    source: trigger.source,
    sourceEventId: trigger.sourceEventId,
    sourceJobId: trigger.sourceJobId,
    sourceRunId: trigger.sourceRunId,
    sourceFollowUpId: trigger.sourceFollowUpId,
    requestedScope: trigger.requestedScope,
    reasonCodes: trigger.reasonCodes,
    correlationId: trigger.correlationId
  };
}

function normalizeScopes(value) {
  const scopes = Array.isArray(value) ? value : [value || 'project:default'];
  return [...new Set(scopes.filter(Boolean).map(String))].sort();
}

function boundMetadata(metadata, maxEntries) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return {};
  const clean = {};
  for (const [key, value] of Object.entries(metadata).slice(0, maxEntries)) {
    if (/service|function|worker|provider|prompt|token|secret|apiKey|authority|approve|accept|execute|bypass|impersonate/i.test(key)) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value === null) clean[key] = value;
  }
  return clean;
}

function normalizeStrings(values) {
  return [...new Set((Array.isArray(values) ? values : []).filter(Boolean).map(String))].sort();
}

function semanticTriggerKey(value) {
  return `trigger_${hash(stableStringify(scrubVolatile(value)))}`;
}

function scrubVolatile(value) {
  if (Array.isArray(value)) return value.map(scrubVolatile);
  if (!value || typeof value !== 'object') return value;
  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'requestedAt' || key === 'occurredAt' || key === 'triggerId' || key === 'correlationId') continue;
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
