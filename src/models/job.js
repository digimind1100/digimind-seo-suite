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
  return {
    id: stringOr(input.id, `job-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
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
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return {
    claimedBy: stringOr(value.claimedBy),
    claimedAt: nullableString(value.claimedAt),
    claimExpiresAt: nullableString(value.claimExpiresAt)
  };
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
