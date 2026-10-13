import crypto from 'node:crypto';

export const FRESHNESS_STATES = Object.freeze(['fresh', 'aging', 'stale', 'unknown', 'not_applicable']);
export const AVAILABILITY_STATES = Object.freeze(['available', 'unavailable', 'unknown']);
export const OPERATIONAL_HEALTH_STATES = Object.freeze(['healthy', 'attention', 'degraded', 'blocked', 'unknown']);

export const DEFAULT_PROJECT_OPERATIONAL_STATE_POLICY = Object.freeze({
  stateVersion: 'project-operational-state:v1',
  freshnessPolicyVersion: 'source-domain-v1',
  maxRefsPerDomain: 5
});

const DOMAIN_KEYS = Object.freeze([
  'projectState',
  'evidenceState',
  'opportunityState',
  'strategyState',
  'aiState',
  'decisionState',
  'actionState',
  'taskState',
  'approvalState',
  'executionState',
  'verificationState',
  'changeState',
  'impactState',
  'learningState'
]);

export function createFreshnessAssessment({
  state = 'unknown',
  observedAt = null,
  evaluatedAt,
  policyVersion = DEFAULT_PROJECT_OPERATIONAL_STATE_POLICY.freshnessPolicyVersion,
  reasonCodes = []
} = {}) {
  const normalized = state === 'current' ? 'fresh' : state;
  if (!FRESHNESS_STATES.includes(normalized)) throw new Error(`Unsupported freshness state: ${state}`);
  return {
    state: normalized,
    observedAt: observedAt || null,
    evaluatedAt: evaluatedAt || new Date().toISOString(),
    policyVersion,
    reasonCodes: Array.isArray(reasonCodes) ? [...new Set(reasonCodes)] : []
  };
}

export function createSourceSummary({
  availability = 'unknown',
  count = null,
  countsByStatus = {},
  refs = [],
  refsTruncated = false,
  latestObservedAt = null,
  freshness,
  warnings = [],
  reasonCodes = [],
  ...extra
} = {}) {
  if (!AVAILABILITY_STATES.includes(availability)) throw new Error(`Unsupported availability: ${availability}`);
  const evaluatedAt = freshness?.evaluatedAt || new Date().toISOString();
  return {
    availability,
    count: count === undefined ? null : count,
    countsByStatus: sanitizeObject(countsByStatus),
    refs: refs.map(compactRef),
    refsTruncated: Boolean(refsTruncated),
    latestObservedAt: latestObservedAt || null,
    freshness: createFreshnessAssessment({
      ...freshness,
      evaluatedAt,
      observedAt: freshness?.observedAt || latestObservedAt || null,
      reasonCodes: freshness?.reasonCodes || reasonCodes
    }),
    warnings: Array.isArray(warnings) ? warnings.map(String) : [],
    ...sanitizeObject(extra)
  };
}

export function createProjectOperationalState({
  organizationId,
  projectId,
  capturedAt,
  operationalHealth = 'unknown',
  sourceFreshness = {},
  unavailableSources = [],
  warnings = [],
  policy = DEFAULT_PROJECT_OPERATIONAL_STATE_POLICY,
  stateVersion,
  ...domains
} = {}) {
  if (!organizationId) throw new Error('organizationId is required');
  if (!projectId) throw new Error('projectId is required');
  if (!capturedAt) throw new Error('capturedAt is required');
  if (!OPERATIONAL_HEALTH_STATES.includes(operationalHealth)) throw new Error(`Unsupported operational health: ${operationalHealth}`);

  const normalizedDomains = {};
  for (const key of DOMAIN_KEYS) {
    normalizedDomains[key] = domains[key] || createSourceSummary({
      availability: 'unknown',
      freshness: { state: 'unknown', evaluatedAt: capturedAt, reasonCodes: ['source_not_configured'] }
    });
  }

  const payload = {
    schema: policy.stateVersion,
    organizationId,
    projectId,
    capturedAt,
    operationalHealth,
    sourceFreshness: sanitizeObject(sourceFreshness),
    unavailableSources: Array.isArray(unavailableSources) ? unavailableSources.map(String).sort() : [],
    warnings: Array.isArray(warnings) ? warnings.map(String) : [],
    ...normalizedDomains
  };

  payload.stateVersion = stateVersion || stableStateVersion(scrubVolatileStateFields({
    ...payload,
    capturedAt: undefined,
    stateVersion: undefined
  }));
  return payload;
}

export function stableStateVersion(value) {
  return crypto.createHash('sha256').update(stableStringify(value)).digest('hex').slice(0, 32);
}

export function compactRef(ref = {}) {
  const compact = {
    id: ref.id || ref._id || null,
    type: ref.type || ref.entityType || ref.kind || null,
    organizationId: ref.organizationId || null,
    projectId: ref.projectId || null,
    status: ref.status || ref.lifecycleStatus || null,
    observedAt: ref.observedAt || ref.updatedAt || ref.createdAt || ref.generatedAt || null
  };
  for (const key of Object.keys(compact)) if (compact[key] === null || compact[key] === undefined) delete compact[key];
  return compact;
}

export function boundedRefs(items = [], mapper = compactRef, max = DEFAULT_PROJECT_OPERATIONAL_STATE_POLICY.maxRefsPerDomain) {
  const list = Array.isArray(items) ? items : [];
  return {
    refs: list.slice(0, max).map((item) => compactRef(mapper(item))),
    refsTruncated: list.length > max
  };
}

export function DOMAIN_STATE_KEYS() {
  return [...DOMAIN_KEYS];
}

function sanitizeObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function scrubVolatileStateFields(value) {
  if (Array.isArray(value)) return value.map(scrubVolatileStateFields);
  if (!value || typeof value !== 'object') return value;
  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'capturedAt' || key === 'evaluatedAt') continue;
    clean[key] = scrubVolatileStateFields(entry);
  }
  return clean;
}
