export const JOB_STATUSES = ['pending', 'scheduled', 'ready', 'running', 'waiting_retry', 'completed', 'failed', 'cancelled', 'blocked'];
export const TERMINAL_JOB_STATUSES = ['completed', 'failed', 'cancelled'];
export const JOB_PRIORITIES = ['low', 'normal', 'high', 'critical'];
export const JOB_SOURCES = ['manual', 'workflow', 'scheduler', 'recovery', 'system'];
export const JOB_OWNER_TYPES = ['system', 'user', 'workflow', 'project', 'task'];
export const JOB_TYPES = [
  'seo_planning',
  'discovery',
  'qualification',
  'scoring',
  'task_generation',
  'approval_check',
  'task_execution',
  'monitoring',
  'report_generation',
  'optimization',
  'workflow_resume',
  'notification_delivery',
  'keyword_metrics_refresh',
  'serp_snapshot_refresh',
  'technical_page_fetch',
  'technical_crawl_run',
  'search_performance_sync',
  'impact_observation_prepare',
  'impact_observation_evaluate',
  'learning_evidence_build',
  'learning_pattern_refresh',
  'optimization_candidate_scan',
  'seo_operations_evaluation',
  'ai_intelligence_generate',
  'ai_strategy_explain',
  'ai_project_brief_generate',
  'ai_evidence_gap_analyze'
];

export function createJobModel(input = {}, { now = new Date().toISOString() } = {}) {
  const ownership = normalizeOwnership(input.ownership);
  const job = {
    id: stringOr(input.id, `job-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    ...(input.scopeType !== undefined && input.scopeType !== null && input.scopeType !== '' ? { scopeType: input.scopeType } : {}),
    jobType: stringOr(input.jobType),
    jobName: stringOr(input.jobName || input.jobType),
    payload: objectOr(input.payload),
    status: stringOr(input.status || 'pending'),
    priority: stringOr(input.priority || 'normal'),
    scheduledFor: nullableString(input.scheduledFor),
    availableAt: nullableString(input.availableAt),
    startedAt: nullableString(input.startedAt),
    completedAt: nullableString(input.completedAt),
    failedAt: nullableString(input.failedAt),
    cancelledAt: nullableString(input.cancelledAt),
    attemptNumber: numberOr(input.attemptNumber, 0),
    maxAttempts: numberOr(input.maxAttempts, 3),
    retryPolicy: objectOr(input.retryPolicy),
    idempotencyKey: stringOr(input.idempotencyKey),
    ownership,
    source: stringOr(input.source || 'manual'),
    createdByUserId: stringOr(input.createdByUserId),
    workflowId: stringOr(input.workflowId),
    runId: stringOr(input.runId),
    taskId: stringOr(input.taskId),
    lastError: objectOr(input.lastError),
    claim: normalizeClaim(input.claim),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  if (job.scopeType !== undefined) validateJobScope(job);
  if (job.claim && inspectJobClaim(job.claim).kind !== 'legacy') validateJobClaim(job.claim, { scope: validateJobScope(job) });
  return job;
}

export function validateJob(job) {
  const missing = ['organizationId', 'jobType', 'jobName'].filter((field) => !job[field]);
  if (missing.length > 0) throw new Error(`Missing job fields: ${missing.join(', ')}`);
  if (!JOB_STATUSES.includes(job.status)) throw new Error(`Invalid job status: ${job.status}`);
  if (!JOB_PRIORITIES.includes(job.priority)) throw new Error(`Invalid job priority: ${job.priority}`);
  if (!JOB_TYPES.includes(job.jobType)) throw new Error(`Invalid job type: ${job.jobType}`);
  if (!JOB_SOURCES.includes(job.source)) throw new Error(`Invalid job source: ${job.source}`);
  if (!JOB_OWNER_TYPES.includes(job.ownership.ownerType)) throw new Error(`Invalid job owner type: ${job.ownership.ownerType}`);
  if (job.maxAttempts < 1) throw new Error('maxAttempts must be at least 1.');
  if (job.scopeType !== undefined) validateJobScope(job);
  if (job.claim !== null && job.claim !== undefined) {
    validateJobClaim(job.claim, { allowLegacy: true });
    if (inspectJobClaim(job.claim).kind !== 'legacy') validateJobClaim(job.claim, { scope: validateJobScope(job) });
  }
  return true;
}

export function isTerminalJob(job) {
  return TERMINAL_JOB_STATUSES.includes(job?.status);
}

function normalizeOwnership(value = {}) {
  return {
    ownerType: stringOr(value.ownerType || 'system'),
    ownerId: stringOr(value.ownerId || 'system')
  };
}

function normalizeClaim(value = null) {
  if (value === null || value === undefined) return null;
  validateJobClaim(value, { allowLegacy: true });
  if (inspectJobClaim(value).kind !== 'legacy') return {
    claimId: value.claimId,
    claimedBy: value.claimedBy,
    fencingToken: value.fencingToken,
    leaseExpiresAt: value.leaseExpiresAt,
    scope: validateJobScope(value.scope)
  };
  return {
    claimedBy: stringOr(value.claimedBy),
    claimedAt: nullableString(value.claimedAt),
    claimExpiresAt: nullableString(value.claimExpiresAt)
  };
}

// Structural checks only. No caller timestamp or normalized record grants ownership.
export function validateJobScope(scope = {}) {
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)) throw new Error('job_scope_required');
  const organizationId = scope.organizationId;
  const projectId = scope.projectId ?? '';
  const scopeType = scope.scopeType ?? (projectId ? 'project' : undefined);
  if (!nonemptyString(organizationId)) throw new Error('job_organization_scope_required');
  if (scopeType === 'project' && nonemptyString(projectId)) return { scopeType, organizationId, projectId };
  if (scopeType === 'organization' && projectId === '') return { scopeType, organizationId, projectId: '' };
  throw new Error('job_explicit_scope_required');
}

export function inspectJobClaim(claim, { referenceTime } = {}) {
  const result = (kind, leaseState = 'unverified') => ({ kind, leaseState, authorizesExecution: false, ownershipVerified: false });
  if (claim === null || claim === undefined) return result('unclaimed');
  if (!claim || typeof claim !== 'object' || Array.isArray(claim)) return result('malformed');
  const fenced = ['claimId', 'fencingToken', 'leaseExpiresAt', 'scope'].some((key) => Object.hasOwn(claim, key));
  if (!fenced) {
    return nonemptyString(claim.claimedBy) && validLegacyTimestamp(claim.claimedAt) && validLegacyTimestamp(claim.claimExpiresAt)
      ? result('legacy') : result('malformed');
  }
  try { validateJobScope(claim.scope); } catch { return result('malformed'); }
  if (!Number.isSafeInteger(claim.fencingToken) || claim.fencingToken < 1) return result('malformed');
  if (Object.hasOwn(claim, 'claimedAt') || Object.hasOwn(claim, 'claimExpiresAt')) return result('malformed');
  // Released records retain generation; the future storage authority performs release.
  if (claim.claimId === null && claim.claimedBy === null && claim.leaseExpiresAt === null) return result('released');
  if (!nonemptyString(claim.claimId) || !nonemptyString(claim.claimedBy) || !validTimestamp(claim.leaseExpiresAt)) return result('malformed');
  if (referenceTime === undefined) return result('fenced');
  if (!validTimestamp(referenceTime)) throw new Error('job_reference_time_invalid');
  return result('fenced', Date.parse(claim.leaseExpiresAt) <= Date.parse(referenceTime) ? 'expired' : 'not_expired');
}

export function validateJobClaim(claim, { scope, allowLegacy = false } = {}) {
  const { kind } = inspectJobClaim(claim);
  if (kind === 'malformed' || (kind === 'legacy' && !allowLegacy)) throw new Error('job_claim_credentials_invalid');
  if (scope !== undefined && kind !== 'unclaimed') {
    if (kind === 'legacy') throw new Error('job_legacy_claim_unfenced');
    const expected = validateJobScope(scope);
    const actual = validateJobScope(claim.scope);
    if (['scopeType', 'organizationId', 'projectId'].some((key) => expected[key] !== actual[key])) throw new Error('job_claim_scope_mismatch');
  }
  return true;
}

function nonemptyString(value) {
  return typeof value === 'string' && value.trim().length > 0 && value === value.trim();
}

function validTimestamp(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function validLegacyTimestamp(value) {
  if (!nonemptyString(value) || !Number.isFinite(Date.parse(value))) return false;
  // Keep parseable legacy representations unchanged, but reject ISO calendar overflow
  // that Date.parse would silently roll forward (for example February 30).
  const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!date) return true;
  const [year, month, day] = date.slice(1).map(Number);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth[month - 1];
}

function objectOr(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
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
