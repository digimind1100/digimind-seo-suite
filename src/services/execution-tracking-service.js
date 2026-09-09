import { ExecutionRepository } from '../data/execution-repository.js';
import { createAuditEventFromContext } from './audit-event-factory.js';

export class ExecutionTrackingService {
  constructor({ repository, auditService } = {}) {
    this.repository = repository || new ExecutionRepository();
    this.auditService = auditService || null;
  }

  async startExecution({ organizationId = '', projectId, taskId, workflowId, workerName, taskCategory, approvalRequired, approvalStatus, attemptNumber = 0, startedAt = new Date().toISOString() }) {
    const workerAttemptNumber = workerName
      ? (Number.isFinite(Number(attemptNumber)) ? Number(attemptNumber) : await this.calculateAttemptNumber(taskId))
      : 0;
    const record = {
      organizationId,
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

    const created = await this.repository.create(record);
    await this.recordAudit(created, 'worker_execution_started', 'success', 'Worker execution started');
    return created;
  }

  async completeExecution(executionId, { workerName, resultSummary, resultData, reason = 'task_executed', completedAt = new Date().toISOString(), startedAt } = {}) {
    const existing = await this.repository.findById(executionId);
    if (!existing) {
      throw new Error(`Execution record not found: ${executionId}`);
    }

    const started = new Date(existing.startedAt || startedAt || completedAt).getTime();
    const end = new Date(completedAt).getTime();
    const durationMs = Number.isFinite(started) && Number.isFinite(end) ? Math.max(0, end - started) : 0;

    const updated = await this.repository.update(executionId, {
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
    await this.recordAudit(updated, 'worker_execution_completed', 'success', 'Worker execution completed');
    return updated;
  }

  async failExecution(executionId, { workerName, reason, errorMessage, resultSummary, resultData, completedAt = new Date().toISOString(), startedAt } = {}) {
    const existing = await this.repository.findById(executionId);
    if (!existing) {
      throw new Error(`Execution record not found: ${executionId}`);
    }

    const started = new Date(existing.startedAt || startedAt || completedAt).getTime();
    const end = new Date(completedAt).getTime();
    const durationMs = Number.isFinite(started) && Number.isFinite(end) ? Math.max(0, end - started) : 0;

    const updated = await this.repository.update(executionId, {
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
    await this.recordAudit(updated, 'worker_execution_failed', 'failure', 'Worker execution failed');
    return updated;
  }

  async recordBlockedExecution({ organizationId = '', projectId, taskId, workflowId, workerName = null, taskCategory, approvalRequired = false, approvalStatus = 'pending', reason = 'approval_pending', retryable = true, startedAt = new Date().toISOString(), attemptNumber = 0 } = {}) {
    const record = {
      organizationId,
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

    const created = await this.repository.create(record);
    await this.recordAudit(created, 'execution_blocked', 'blocked', 'Execution blocked');
    return created;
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

  async recordAudit(record, action, outcome, summary) {
    if (!this.auditService) return;
    try {
      await this.auditService.record(createAuditEventFromContext({
        context: {
          organizationId: record.organizationId || '',
          projectId: record.projectId || '',
          workflowId: record.workflowId || ''
        },
        action,
        category: 'execution',
        target: { type: 'execution', id: record.id },
        outcome,
        summary,
        metadata: {
          executionRecordId: record.id,
          taskId: record.taskId,
          workerName: record.workerName || '',
          attemptNumber: record.attemptNumber,
          reason: record.reason || ''
        }
      }));
    } catch (error) {
      console.warn(`Audit warning: ${error.message}`);
    }
  }
}
