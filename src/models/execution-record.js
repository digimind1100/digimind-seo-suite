export const EXECUTION_STATUSES = ['started', 'executed', 'failed', 'blocked', 'cancelled'];

export function createExecutionRecordModel(record = {}) {
  const now = new Date().toISOString();

  return {
    id: record.id || `execution-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    organizationId: String(record.organizationId || '').trim(),
    projectId: String(record.projectId || '').trim(),
    taskId: String(record.taskId || '').trim(),
    workflowId: String(record.workflowId || '').trim(),
    workerName: record.workerName ? String(record.workerName).trim() : null,
    taskCategory: String(record.taskCategory || '').trim(),
    attemptNumber: Number.isFinite(Number(record.attemptNumber)) ? Number(record.attemptNumber) : 0,
    executionStatus: EXECUTION_STATUSES.includes(record.executionStatus) ? record.executionStatus : 'started',
    workerStatus: String(record.workerStatus || 'pending').trim(),
    startedAt: record.startedAt || now,
    completedAt: record.completedAt || '',
    durationMs: Number.isFinite(Number(record.durationMs)) ? Number(record.durationMs) : null,
    approvalRequired: Boolean(record.approvalRequired),
    approvalStatus: String(record.approvalStatus || '').trim(),
    resultSummary: String(record.resultSummary || '').trim(),
    resultData: record.resultData && typeof record.resultData === 'object' ? record.resultData : {},
    reason: String(record.reason || '').trim(),
    errorMessage: String(record.errorMessage || '').trim(),
    retryable: Boolean(record.retryable),
    retryCount: Number.isFinite(Number(record.retryCount)) ? Number(record.retryCount) : 0,
    createdAt: record.createdAt || now,
    updatedAt: record.updatedAt || now
  };
}
