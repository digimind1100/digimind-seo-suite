import { createAuditEventFromContext } from './audit-event-factory.js';

export class RecoveryService {
  constructor({ taskService, approvalService, executionService, trackingService, retryPolicyService, auditService } = {}) {
    this.taskService = taskService;
    this.approvalService = approvalService;
    this.executionService = executionService;
    this.trackingService = trackingService;
    this.retryPolicyService = retryPolicyService || { getPolicy: () => ({ maxAttempts: 3, retryableReasons: ['worker_execution_failed'] }), isRetryAllowed: () => ({ allowed: false, reason: 'not_retryable', attemptNumber: 1, maxAttempts: 3, remainingAttempts: 0, retryDelaySeconds: 0, nextRetryAfter: null, requiresApprovalAgain: false }) };
    this.recoveryHistory = [];
    this.auditService = auditService || null;
  }

  recordDecision(decision) {
    const entry = {
      id: `recovery-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      ...decision,
      createdAt: new Date().toISOString()
    };

    this.recoveryHistory.push(entry);
    return entry;
  }

  async evaluateRecovery(taskId) {
    if (!this.taskService || !this.taskService.repository || typeof this.taskService.repository.findById !== 'function') {
      return {
        taskId,
        projectId: '',
        recoverable: false,
        recoveryAction: 'not_recoverable',
        retryAllowed: false,
        currentAttempts: 0,
        maxAttempts: 3,
        remainingAttempts: 0,
        nextAttemptNumber: 0,
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApproval: false,
        reason: 'missing_task_service',
        warnings: [],
        errors: ['TaskService unavailable for recovery evaluation.']
      };
    }

    const task = await this.taskService.repository.findById(taskId);
    if (!task) {
      return {
        taskId,
        projectId: '',
        recoverable: false,
        recoveryAction: 'not_recoverable',
        retryAllowed: false,
        currentAttempts: 0,
        maxAttempts: 3,
        remainingAttempts: 0,
        nextAttemptNumber: 0,
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApproval: false,
        reason: 'task_not_found',
        warnings: [],
        errors: ['Task not found.']
      };
    }

    const policy = this.retryPolicyService.getPolicy(task.category);
    const history = this.trackingService ? await this.trackingService.getExecutionHistory(taskId) : [];
    const latestExecution = history.length > 0 ? [...history].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] : null;

    if (task.status === 'completed') {
      return {
        taskId,
        projectId: task.projectId,
        recoverable: false,
        recoveryAction: 'not_recoverable',
        retryAllowed: false,
        currentAttempts: history.filter((record) => Number(record.attemptNumber) > 0).length,
        maxAttempts: policy.maxAttempts,
        remainingAttempts: 0,
        nextAttemptNumber: history.filter((record) => Number(record.attemptNumber) > 0).length + 1,
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApproval: this.taskService.requiresApproval(task),
        reason: 'task_already_completed',
        warnings: [],
        errors: []
      };
    }

    if (!latestExecution) {
      return {
        taskId,
        projectId: task.projectId,
        recoverable: false,
        recoveryAction: 'not_recoverable',
        retryAllowed: false,
        currentAttempts: 0,
        maxAttempts: policy.maxAttempts,
        remainingAttempts: policy.maxAttempts,
        nextAttemptNumber: 1,
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApproval: this.taskService.requiresApproval(task),
        reason: 'no_execution_history',
        warnings: [],
        errors: []
      };
    }

    if (latestExecution.executionStatus === 'blocked') {
      if (latestExecution.reason === 'approval_pending' || latestExecution.reason === 'approval_required') {
        return {
          taskId,
          projectId: task.projectId,
          recoverable: true,
          recoveryAction: 'wait_for_approval',
          retryAllowed: false,
          currentAttempts: 0,
          maxAttempts: policy.maxAttempts,
          remainingAttempts: policy.maxAttempts,
          nextAttemptNumber: 1,
          retryDelaySeconds: 0,
          nextRetryAfter: null,
          requiresApproval: true,
          reason: latestExecution.reason,
          warnings: [],
          errors: []
        };
      }

      if (latestExecution.reason === 'approval_rejected') {
        return {
          taskId,
          projectId: task.projectId,
          recoverable: false,
          recoveryAction: 'not_recoverable',
          retryAllowed: false,
          currentAttempts: 0,
          maxAttempts: policy.maxAttempts,
          remainingAttempts: 0,
          nextAttemptNumber: 1,
          retryDelaySeconds: 0,
          nextRetryAfter: null,
          requiresApproval: true,
          reason: 'approval_rejected',
          warnings: [],
          errors: []
        };
      }
    }

    if (latestExecution.executionStatus === 'failed') {
      if (latestExecution.reason === 'worker_not_found') {
        return {
          taskId,
          projectId: task.projectId,
          recoverable: true,
          recoveryAction: 'manual_intervention',
          retryAllowed: false,
          currentAttempts: Number(latestExecution.attemptNumber) || 0,
          maxAttempts: policy.maxAttempts,
          remainingAttempts: Math.max(0, policy.maxAttempts - (Number(latestExecution.attemptNumber) || 0)),
          nextAttemptNumber: (Number(latestExecution.attemptNumber) || 0) + 1,
          retryDelaySeconds: 0,
          nextRetryAfter: null,
          requiresApproval: this.taskService.requiresApproval(task),
          reason: 'worker_not_found',
          warnings: [],
          errors: []
        };
      }

      const candidate = this.retryPolicyService.isRetryAllowed({ task, latestExecution, executionHistory: history });

      if (candidate.allowed) {
        return {
          taskId,
          projectId: task.projectId,
          recoverable: true,
          recoveryAction: 'retry_worker',
          retryAllowed: true,
          currentAttempts: Number(latestExecution.attemptNumber) || 0,
          maxAttempts: candidate.maxAttempts,
          remainingAttempts: candidate.remainingAttempts,
          nextAttemptNumber: candidate.attemptNumber,
          retryDelaySeconds: candidate.retryDelaySeconds,
          nextRetryAfter: candidate.nextRetryAfter,
          requiresApproval: this.retryPolicyService.requiresApprovalAgain(task, latestExecution),
          reason: candidate.reason,
          warnings: [],
          errors: []
        };
      }

      return {
        taskId,
        projectId: task.projectId,
        recoverable: false,
        recoveryAction: 'not_recoverable',
        retryAllowed: false,
        currentAttempts: Number(latestExecution.attemptNumber) || 0,
        maxAttempts: candidate.maxAttempts,
        remainingAttempts: candidate.remainingAttempts,
        nextAttemptNumber: candidate.attemptNumber,
        retryDelaySeconds: candidate.retryDelaySeconds,
        nextRetryAfter: candidate.nextRetryAfter,
        requiresApproval: this.retryPolicyService.requiresApprovalAgain(task, latestExecution),
        reason: candidate.reason,
        warnings: [],
        errors: []
      };
    }

    return {
      taskId,
      projectId: task.projectId,
      recoverable: false,
      recoveryAction: 'not_recoverable',
      retryAllowed: false,
      currentAttempts: Number(latestExecution.attemptNumber) || 0,
      maxAttempts: policy.maxAttempts,
      remainingAttempts: 0,
      nextAttemptNumber: Number(latestExecution.attemptNumber) || 0,
      retryDelaySeconds: 0,
      nextRetryAfter: null,
      requiresApproval: this.taskService.requiresApproval(task),
      reason: 'no_retry_needed',
      warnings: [],
      errors: []
    };
  }

  async requestRetry(taskId, context = {}) {
    const evaluation = await this.evaluateRecovery(taskId);
    await this.recordRecoveryAudit(evaluation, context, 'recovery_evaluated', 'success', 'Recovery evaluated');
    const requestedByRole = context.requestedByRole || 'owner';

    const decision = this.recordDecision({
      taskId,
      projectId: evaluation.projectId,
      executionRecordId: context.executionRecordId || null,
      decision: evaluation.retryAllowed ? 'approved' : 'rejected',
      reason: evaluation.reason,
      requestedByRole
    });

    const response = {
      ...evaluation,
      decision: decision.decision,
      requestedByRole
    };
    await this.recordRecoveryAudit(response, context, evaluation.retryAllowed ? 'retry_requested' : 'retry_denied', evaluation.retryAllowed ? 'pending' : 'denied', evaluation.retryAllowed ? 'Retry requested' : 'Retry denied');
    return response;
  }

  async retryTask(taskId, context = {}) {
    const task = await this.taskService.repository.findById(taskId);
    if (!task) {
      return {
        taskId,
        projectId: '',
        recoverable: false,
        recoveryAction: 'not_recoverable',
        retryAllowed: false,
        currentAttempts: 0,
        maxAttempts: 3,
        remainingAttempts: 0,
        nextAttemptNumber: 0,
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApproval: false,
        reason: 'task_not_found',
        warnings: [],
        errors: ['Task not found.'],
        executionResult: null
      };
    }

    const evaluation = await this.evaluateRecovery(taskId);
    await this.recordRecoveryAudit(evaluation, context, 'recovery_evaluated', 'success', 'Recovery evaluated');
    if (!evaluation.retryAllowed) {
      const decision = this.recordDecision({
        taskId,
        projectId: task.projectId,
        decision: 'rejected',
        reason: evaluation.reason,
        requestedByRole: context.requestedByRole || 'owner'
      });

      const response = {
        ...evaluation,
        decision: decision.decision,
        executionResult: null
      };
      await this.recordRecoveryAudit(response, context, 'retry_denied', 'denied', 'Retry denied');
      return response;
    }

    if (this.taskService.requiresApproval(task) && this.retryPolicyService.requiresApprovalAgain(task, await this.getLatestExecution(taskId))) {
      await this.taskService.markWaitingApproval(taskId);
      const decision = this.recordDecision({
        taskId,
        projectId: task.projectId,
        decision: 'waiting_for_approval',
        reason: 'approval_required',
        requestedByRole: context.requestedByRole || 'owner'
      });

      const response = {
        taskId,
        projectId: task.projectId,
        recoverable: true,
        recoveryAction: 'request_new_approval',
        retryAllowed: false,
        currentAttempts: evaluation.currentAttempts,
        maxAttempts: evaluation.maxAttempts,
        remainingAttempts: evaluation.remainingAttempts,
        nextAttemptNumber: evaluation.nextAttemptNumber,
        retryDelaySeconds: evaluation.retryDelaySeconds,
        nextRetryAfter: evaluation.nextRetryAfter,
        requiresApproval: true,
        reason: 'approval_required',
        warnings: [],
        errors: [],
        decision: decision.decision,
        executionResult: null
      };
      await this.recordRecoveryAudit(response, context, 'manual_intervention_required', 'pending', 'Manual intervention required');
      return response;
    }

    if (!this.executionService) {
      const response = {
        ...evaluation,
        recoverable: true,
        recoveryAction: 'manual_intervention',
        retryAllowed: false,
        executionResult: null,
        warnings: [],
        errors: ['ExecutionService unavailable.']
      };
      await this.recordRecoveryAudit(response, context, 'manual_intervention_required', 'pending', 'Manual intervention required');
      return response;
    }

    const executionResult = await this.executionService.executeTask(taskId, {
      runId: context.runId || `retry-${Date.now()}`,
      requestedByRole: context.requestedByRole || 'owner',
      reason: context.reason || 'manual_retry'
    });

    const postRetryEvaluation = executionResult.executionStatus === 'executed'
      ? {
          recoverable: false,
          recoveryAction: 'recovered',
          retryAllowed: false,
          reason: 'retry_succeeded',
          currentAttempts: Number(executionResult.attemptNumber) || Number(evaluation.nextAttemptNumber) || 0,
          maxAttempts: evaluation.maxAttempts,
          remainingAttempts: 0,
          nextAttemptNumber: Number(evaluation.nextAttemptNumber) || 0,
          retryDelaySeconds: 0,
          nextRetryAfter: null,
          requiresApproval: false
        }
      : await this.evaluateRecovery(taskId);

    const decision = this.recordDecision({
      taskId,
      projectId: task.projectId,
      decision: executionResult.executionStatus === 'executed' ? 'retry_executed' : (postRetryEvaluation.retryAllowed ? 'retry_failed_retry_available' : 'retry_failed_exhausted'),
      reason: executionResult.executionStatus === 'executed' ? 'retry_succeeded' : postRetryEvaluation.reason,
      requestedByRole: context.requestedByRole || 'owner'
    });

    const response = {
      ...evaluation,
      decision: decision.decision,
      executionResult,
      recoverable: postRetryEvaluation.recoverable,
      recoveryAction: postRetryEvaluation.recoveryAction,
      retryAllowed: postRetryEvaluation.retryAllowed,
      currentAttempts: postRetryEvaluation.currentAttempts,
      maxAttempts: postRetryEvaluation.maxAttempts,
      remainingAttempts: postRetryEvaluation.remainingAttempts,
      nextAttemptNumber: postRetryEvaluation.nextAttemptNumber,
      retryDelaySeconds: postRetryEvaluation.retryDelaySeconds,
      nextRetryAfter: postRetryEvaluation.nextRetryAfter,
      requiresApproval: postRetryEvaluation.requiresApproval,
      reason: executionResult.executionStatus === 'executed' ? 'retry_succeeded' : postRetryEvaluation.reason,
      warnings: [],
      errors: executionResult.errors || []
    };
    await this.recordRecoveryAudit(response, context, 'retry_executed', executionResult.executionStatus === 'executed' ? 'success' : 'failure', 'Retry executed');
    return response;
  }

  async getLatestExecution(taskId) {
    if (!this.trackingService) {
      return null;
    }

    const history = await this.trackingService.getExecutionHistory(taskId);
    return history.length > 0 ? [...history].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] : null;
  }

  async getRecoveryHistory(taskId) {
    return this.recoveryHistory.filter((entry) => entry.taskId === taskId);
  }

  async getRecoverableTasks(projectId) {
    if (!this.taskService || !this.trackingService) {
      return [];
    }

    const tasks = await this.taskService.listTasks();
    const projectTasks = tasks.tasks.filter((task) => task.projectId === projectId);
    const recoverable = [];

    for (const task of projectTasks) {
      const evaluation = await this.evaluateRecovery(task.id);
      if (evaluation.recoverable || evaluation.retryAllowed) {
        recoverable.push({ taskId: task.id, projectId: task.projectId, recoveryAction: evaluation.recoveryAction, reason: evaluation.reason });
      }
    }

    return recoverable;
  }

  async recordRecoveryAudit(evaluation, context = {}, action, outcome, summary) {
    if (!this.auditService) return;
    try {
      await this.auditService.record(createAuditEventFromContext({
        context: {
          userId: context.userId || context.performedByUserId || '',
          role: context.role || context.requestedByRole || context.performedByRole || '',
          organizationId: context.organizationId || '',
          projectId: evaluation.projectId || context.projectId || '',
          requestId: context.requestId || '',
          workflowId: context.workflowId || '',
          runId: context.runId || ''
        },
        action,
        category: 'recovery',
        target: { type: 'task', id: evaluation.taskId },
        outcome,
        summary,
        metadata: { taskId: evaluation.taskId, reason: evaluation.reason || '', recoveryAction: evaluation.recoveryAction || '', retryAllowed: Boolean(evaluation.retryAllowed) }
      }));
    } catch (error) {
      console.warn(`Audit warning: ${error.message}`);
    }
  }
}
