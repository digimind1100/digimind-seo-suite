export const EXECUTION_ATTEMPT_STATES = Object.freeze([
  'intent_recorded',
  'dispatch_in_progress',
  'provider_accepted',
  'provider_completed',
  'confirmed_failed'
]);

export const TERMINAL_EXECUTION_ATTEMPT_STATES = Object.freeze(['provider_completed', 'confirmed_failed']);
export const ACTIVE_EXECUTION_ATTEMPT_STATES = Object.freeze(EXECUTION_ATTEMPT_STATES.filter((state) => !TERMINAL_EXECUTION_ATTEMPT_STATES.includes(state)));
export const IMMUTABLE_EXECUTION_ATTEMPT_FIELDS = Object.freeze([
  'attemptId',
  'logicalOperationId',
  'organizationId',
  'projectId',
  'taskId',
  'jobId',
  'operationType',
  'idempotencyKey'
]);
export const ONE_TIME_EXECUTION_ATTEMPT_FIELDS = Object.freeze(['providerId', 'providerRequestId']);

export function createExecutionAttempt(input = {}, { now = new Date().toISOString() } = {}) {
  if (input.state !== undefined && input.state !== null && input.state !== '' && !EXECUTION_ATTEMPT_STATES.includes(input.state)) {
    throw new Error(`Invalid execution attempt state: ${input.state}`);
  }
  const attempt = {
    attemptId: stringOr(input.attemptId || input.id),
    logicalOperationId: stringOr(input.logicalOperationId),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    taskId: nullableString(input.taskId),
    jobId: nullableString(input.jobId),
    operationType: stringOr(input.operationType),
    providerId: nullableString(input.providerId),
    providerRequestId: nullableString(input.providerRequestId),
    idempotencyKey: stringOr(input.idempotencyKey),
    claimId: nullableString(input.claimId),
    claimedBy: nullableString(input.claimedBy),
    leaseExpiresAt: nullableString(input.leaseExpiresAt),
    fencingToken: numberOr(input.fencingToken, 0),
    attemptVersion: numberOr(input.attemptVersion, 1),
    dispatchStartedAt: nullableString(input.dispatchStartedAt),
    providerAcceptedAt: nullableString(input.providerAcceptedAt),
    providerCompletedAt: nullableString(input.providerCompletedAt),
    state: input.state || 'intent_recorded',
    evidenceRefs: normalizeEvidenceRefs(input.evidenceRefs),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateExecutionAttempt(attempt);
  return attempt;
}

export function validateExecutionAttempt(attempt = {}) {
  const missing = ['attemptId', 'logicalOperationId', 'organizationId', 'projectId', 'operationType', 'idempotencyKey']
    .filter((field) => !attempt[field]);
  if (missing.length > 0) throw new Error(`Missing execution attempt fields: ${missing.join(', ')}`);
  if (!attempt.taskId && !attempt.jobId) throw new Error('Execution attempt requires taskId or jobId.');
  if (!EXECUTION_ATTEMPT_STATES.includes(attempt.state)) throw new Error(`Invalid execution attempt state: ${attempt.state}`);
  if (attempt.providerRequestId && !attempt.providerId) throw new Error('providerId is required when providerRequestId is present.');
  if (attempt.fencingToken < 0) throw new Error('fencingToken must be non-negative.');
  if (attempt.attemptVersion < 1) throw new Error('attemptVersion must be at least 1.');
  if (isTerminalExecutionAttempt(attempt)) validateTerminalExecutionAttemptEvidence(attempt, attempt.state, attempt.evidenceRefs);
  return true;
}

export function isTerminalExecutionAttempt(attempt = {}) {
  return TERMINAL_EXECUTION_ATTEMPT_STATES.includes(attempt.state);
}

export function canTransitionExecutionAttempt(from, to) {
  if (from === to) return true;
  if (isTerminalExecutionAttempt({ state: from })) return false;
  const transitions = {
    intent_recorded: ['dispatch_in_progress', 'confirmed_failed'],
    dispatch_in_progress: ['provider_accepted', 'provider_completed', 'confirmed_failed'],
    provider_accepted: ['provider_completed', 'confirmed_failed'],
    provider_completed: [],
    confirmed_failed: []
  };
  return (transitions[from] || []).includes(to);
}

export function assertExecutionAttemptIdentityStable(current = {}, next = {}) {
  for (const field of IMMUTABLE_EXECUTION_ATTEMPT_FIELDS) {
    if (normalizeComparable(current[field]) !== normalizeComparable(next[field])) {
      throw new Error(`execution_attempt_identity_immutable: ${field}`);
    }
  }
  for (const field of ONE_TIME_EXECUTION_ATTEMPT_FIELDS) {
    const currentValue = normalizeComparable(current[field]);
    const nextValue = normalizeComparable(next[field]);
    if (currentValue && currentValue !== nextValue) {
      throw new Error(`execution_attempt_identity_immutable: ${field}`);
    }
  }
  return true;
}

export function validateTerminalExecutionAttemptEvidence(attempt = {}, state = attempt.state, evidenceRefs = attempt.evidenceRefs) {
  if (!TERMINAL_EXECUTION_ATTEMPT_STATES.includes(state)) return true;
  const refs = normalizeEvidenceRefs(evidenceRefs);
  const valid = refs.some((ref) => (
    ref.evidenceSource
    && ref.evidenceType
    && ref.evidenceId
    && ref.attemptId === attempt.attemptId
    && ref.logicalOperationId === attempt.logicalOperationId
    && ref.organizationId === attempt.organizationId
    && ref.projectId === attempt.projectId
    && ref.outcome === state
  ));
  if (!valid) throw new Error(`terminal_execution_attempt_evidence_required: ${state}`);
  return true;
}

export function normalizeEvidenceRefs(value = []) {
  if (!Array.isArray(value)) return [];
  return value.map((ref) => {
    if (!ref || typeof ref !== 'object' || Array.isArray(ref)) return null;
    return {
      evidenceSource: stringOr(ref.evidenceSource || ref.source),
      evidenceType: stringOr(ref.evidenceType || ref.type),
      evidenceId: stringOr(ref.evidenceId || ref.id),
      attemptId: stringOr(ref.attemptId),
      logicalOperationId: stringOr(ref.logicalOperationId),
      organizationId: stringOr(ref.organizationId),
      projectId: stringOr(ref.projectId),
      outcome: stringOr(ref.outcome),
      providerId: nullableString(ref.providerId),
      recordedAt: nullableString(ref.recordedAt),
      metadata: ref.metadata && typeof ref.metadata === 'object' && !Array.isArray(ref.metadata) ? ref.metadata : {}
    };
  }).filter((ref) => ref && ref.evidenceSource && ref.evidenceType && ref.evidenceId);
}

function stringOr(value, fallback = '') {
  if (value === undefined || value === null || value === '') return fallback;
  return String(value).trim();
}

function nullableString(value) {
  if (value === undefined || value === null || value === '') return null;
  return String(value).trim();
}

function numberOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeComparable(value) {
  return value === undefined || value === null || value === '' ? '' : String(value).trim();
}
