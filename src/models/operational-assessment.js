import crypto from 'node:crypto';

export const OPERATIONAL_ASSESSMENT_POLICY_VERSION = 'operational-assessment:v1';

export const NEED_CLASSIFICATIONS = Object.freeze([
  'work_now',
  'human_attention',
  'blocked',
  'deferred',
  'follow_up_required',
  'already_in_progress',
  'no_action_needed'
]);

export const OPERATIONAL_NEED_TYPES = Object.freeze([
  'evidence_refresh',
  'opportunity_refresh',
  'strategy_refresh',
  'ai_advisory_refresh',
  'decision_proposal_evaluation',
  'decision_human_review',
  'action_generation',
  'action_revalidation',
  'action_human_review',
  'task_conversion_review',
  'approval_attention',
  'verification_assessment',
  'verification_review',
  'change_qualification',
  'impact_observation',
  'impact_review',
  'learning_refresh',
  'reporting_refresh',
  'operational_reconciliation'
]);

export const DEFAULT_OPERATIONAL_ASSESSMENT_POLICY = Object.freeze({
  policyVersion: OPERATIONAL_ASSESSMENT_POLICY_VERSION,
  maxNeedsPerAssessment: 50,
  maxRefsPerNeed: 5,
  maxNoActionEntries: 5
});

const CLASSIFICATION_BUCKETS = Object.freeze({
  work_now: 'workNow',
  human_attention: 'humanAttention',
  blocked: 'blocked',
  deferred: 'deferred',
  follow_up_required: 'followUpRequired',
  already_in_progress: 'alreadyInProgress',
  no_action_needed: 'noActionNeeded'
});

const CLASSIFICATION_PRECEDENCE = Object.freeze({
  human_attention: 20,
  blocked: 30,
  already_in_progress: 40,
  deferred: 50,
  work_now: 60,
  follow_up_required: 70,
  no_action_needed: 80
});

export function createOperationalNeed({
  organizationId,
  projectId,
  needType,
  sourceDomain,
  sourceRefs = [],
  classification,
  reasonCodes = [],
  prerequisites = [],
  blockedBy = [],
  freshnessState = 'unknown',
  detectedAt,
  sourceStateVersion,
  policyVersion = OPERATIONAL_ASSESSMENT_POLICY_VERSION,
  timing = null,
  facts = {}
} = {}) {
  if (!organizationId) throw new Error('organizationId is required');
  if (!projectId) throw new Error('projectId is required');
  if (!OPERATIONAL_NEED_TYPES.includes(needType)) throw new Error(`Unsupported operational need type: ${needType}`);
  if (!NEED_CLASSIFICATIONS.includes(classification)) throw new Error(`Unsupported need classification: ${classification}`);
  if (!sourceDomain) throw new Error('sourceDomain is required');

  const refs = sourceRefs.map((ref) => compactNeedRef(ref, { organizationId, projectId }));
  const idempotencyKey = semanticNeedKey({
    organizationId,
    projectId,
    needType,
    sourceDomain,
    classification,
    sourceRefs: refs,
    sourceStateVersion,
    policyVersion,
    reasonCodes
  });

  return {
    needId: idempotencyKey,
    needType,
    sourceDomain,
    sourceRefs: refs,
    classification,
    reasonCodes: normalizeStrings(reasonCodes),
    prerequisites: normalizeStrings(prerequisites),
    blockedBy: normalizeStrings(blockedBy),
    freshnessState,
    detectedAt,
    sourceStateVersion: sourceStateVersion || null,
    idempotencyKey,
    timing,
    facts: sanitizeFacts(facts)
  };
}

export function createOperationalAssessment({
  organizationId,
  projectId,
  operationalRunId = null,
  stateVersion,
  stateCapturedAt,
  assessedAt,
  needs = [],
  warnings = [],
  reasonCodes = [],
  policy = DEFAULT_OPERATIONAL_ASSESSMENT_POLICY,
  truncated = false,
  totalNeeds = needs.length
} = {}) {
  if (!organizationId) throw new Error('organizationId is required');
  if (!projectId) throw new Error('projectId is required');
  if (!stateVersion) throw new Error('stateVersion is required');
  if (!stateCapturedAt) throw new Error('stateCapturedAt is required');
  if (!assessedAt) throw new Error('assessedAt is required');

  const buckets = Object.fromEntries(Object.values(CLASSIFICATION_BUCKETS).map((bucket) => [bucket, []]));
  for (const need of needs) buckets[CLASSIFICATION_BUCKETS[need.classification]].push(need);
  const assessmentId = semanticAssessmentId({ organizationId, projectId, operationalRunId, stateVersion, policyVersion: policy.policyVersion, needs });

  return {
    assessmentId,
    organizationId,
    projectId,
    operationalRunId,
    stateVersion,
    stateCapturedAt,
    assessedAt,
    ...buckets,
    truncated: Boolean(truncated),
    totalNeeds,
    warnings: normalizeStrings(warnings),
    reasonCodes: normalizeStrings(reasonCodes),
    policyVersion: policy.policyVersion
  };
}

export function normalizeNeeds(needs, policy = DEFAULT_OPERATIONAL_ASSESSMENT_POLICY) {
  const bestByKey = new Map();
  for (const need of needs) {
    const existing = bestByKey.get(need.idempotencyKey);
    if (!existing || CLASSIFICATION_PRECEDENCE[need.classification] < CLASSIFICATION_PRECEDENCE[existing.classification]) {
      bestByKey.set(need.idempotencyKey, need);
    }
  }
  const ordered = [...bestByKey.values()].sort((a, b) => {
    const bucket = CLASSIFICATION_PRECEDENCE[a.classification] - CLASSIFICATION_PRECEDENCE[b.classification];
    if (bucket !== 0) return bucket;
    return a.idempotencyKey.localeCompare(b.idempotencyKey);
  });
  return {
    needs: ordered.slice(0, policy.maxNeedsPerAssessment),
    truncated: ordered.length > policy.maxNeedsPerAssessment,
    totalNeeds: ordered.length
  };
}

export function compactNeedRef(ref = {}, context = {}) {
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

export function semanticNeedKey(value) {
  return `need_${hash(stableStringify(scrubVolatile(value)))}`;
}

function semanticAssessmentId(value) {
  return `assessment_${hash(stableStringify(scrubVolatile(value)))}`;
}

function sanitizeFacts(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (/service|worker|provider|prompt|apiKey|secret|token/i.test(key)) continue;
    if (typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean' || entry === null) clean[key] = entry;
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
    if (key === 'detectedAt' || key === 'assessedAt' || key === 'capturedAt') continue;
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
