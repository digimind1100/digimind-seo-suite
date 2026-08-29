import { ExecutionRepository } from '../data/execution-repository.js';

export class ExecutionTrackingService {
  constructor({ repository } = {}) {
    this.repository = repository || new ExecutionRepository();
  }

  async startExecution({ projectId, taskId, workflowId, workerName, taskCategory, approvalRequired, approvalStatus, attemptNumber = 0, startedAt = new Date().toISOString() }) {
    const workerAttemptNumber = workerName
      ? (Number.isFinite(Number(attemptNumber)) ? Number(attemptNumber) : await this.calculateAttemptNumber(taskId))
      : 0;
    const record = {
      projectId,
      taskId,
      workflowId,
      workerName: workerName || null,
      taskCategory,
      attemptNumber: workerAttemptNumber,
      executionStatus: 'started',
      workerStatus: workerName ? 'starting' : 'not_started',
      startedAt,
      completedAt: '',
      durationMs: null,
      approvalRequired: Boolean(approvalRequired),
      approvalStatus: approvalStatus || '',
      resultSummary: '',
      resultData: {},
      reason: '',
      errorMessage: '',
      retryable: false,
      retryCount: 0,
      createdAt: startedAt,
      updatedAt: startedAt
    };

    return this.repository.create(record);
  }

  async completeExecution(executionId, { workerName, resultSummary, resultData, reason = 'task_executed', completedAt = new Date().toISOString(), startedAt } = {}) {
    const existing = await this.repository.findById(executionId);
    if (!existing) {
      throw new Error(`Execution record not found: ${executionId}`);
    }

    const started = new Date(existing.startedAt || startedAt || completedAt).getTime();
    const end = new Date(completedAt).getTime();
    const durationMs = Number.isFinite(started) && Number.isFinite(end) ? Math.max(0, end - started) : 0;

    return this.repository.update(executionId, {
      workerName: workerName || existing.workerName,
      executionStatus: 'executed',
      workerStatus: 'completed',
      completedAt,
      durationMs,
      resultSummary: resultSummary || existing.resultSummary || 'execution_completed',
      resultData: resultData || existing.resultData || {},
      reason: reason || existing.reason || 'task_executed',
      retryable: false,
      updatedAt: completedAt
    });
  }

  async failExecution(executionId, { workerName, reason, errorMessage, resultSummary, resultData, completedAt = new Date().toISOString(), startedAt } = {}) {
    const existing = await this.repository.findById(executionId);
    if (!existing) {
      throw new Error(`Execution record not found: ${executionId}`);
    }

    const started = new Date(existing.startedAt || startedAt || completedAt).getTime();
    const end = new Date(completedAt).getTime();
    const durationMs = Number.isFinite(started) && Number.isFinite(end) ? Math.max(0, end - started) : 0;

    return this.repository.update(executionId, {
      workerName: workerName || existing.workerName,
      executionStatus: 'failed',
      workerStatus: 'failed',
      completedAt,
      durationMs,
      resultSummary: resultSummary || existing.resultSummary || 'execution_failed',
      resultData: resultData || existing.resultData || {},
      reason: reason || existing.reason || 'worker_execution_failed',
      errorMessage: errorMessage || existing.errorMessage || '',
      retryable: true,
      updatedAt: completedAt
    });
  }

  async recordBlockedExecution({ projectId, taskId, workflowId, workerName = null, taskCategory, approvalRequired = false, approvalStatus = 'pending', reason = 'approval_pending', retryable = true, startedAt = new Date().toISOString(), attemptNumber = 0 } = {}) {
    const record = {
      projectId,
      taskId,
      workflowId,
      workerName,
      taskCategory,
      attemptNumber: Number.isFinite(Number(attemptNumber)) ? Number(attemptNumber) : 0,
      executionStatus: 'blocked',
      workerStatus: workerName ? 'skipped' : 'not_started',
      startedAt,
      completedAt: startedAt,
      durationMs: 0,
      approvalRequired,
      approvalStatus,
      resultSummary: 'execution_blocked',
      resultData: { blocked: true },
      reason,
      errorMessage: '',
      retryable,
      retryCount: 0,
      createdAt: startedAt,
      updatedAt: startedAt
    };

    return this.repository.create(record);
  }

  async getExecutionHistory(taskId) {
    return this.repository.findByTaskId(taskId);
  }

  async getLatestExecution(taskId) {
    const records = await this.getExecutionHistory(taskId);
    return records.length > 0 ? records.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] : null;
  }

  async listProjectExecutions(projectId) {
    return this.repository.list({ projectId });
  }

  async calculateAttemptNumber(taskId) {
    const records = await this.getExecutionHistory(taskId);
    const workerAttemptRecords = records.filter((record) => record.workerName !== null && record.workerName !== '' && record.executionStatus !== 'blocked');
    return workerAttemptRecords.length + 1;
  }
}
