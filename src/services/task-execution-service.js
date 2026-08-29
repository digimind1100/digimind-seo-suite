import { TaskService } from './task-service.js';
import { ExecutionTrackingService } from './execution-tracking-service.js';

export class TaskExecutionService {
  constructor({ taskService, approvalService, registry, trackingService } = {}) {
    this.taskService = taskService || new TaskService();
    this.approvalService = approvalService || this.taskService.approvalService;
    this.registry = registry || null;
    this.trackingService = trackingService || new ExecutionTrackingService();
  }

  async executeTask(taskId, context = {}) {
    const taskLookup = await this.taskService.repository.findById(taskId);
    if (!taskLookup) {
      const record = await this.trackingService.recordBlockedExecution({
        projectId: context.projectId || '',
        taskId,
        workflowId: context.workflowId || '',
        taskCategory: '',
        approvalRequired: false,
        approvalStatus: 'not_found',
        reason: 'task_not_found',
        retryable: true,
        attemptNumber: 1
      });

      return {
        taskId,
        projectId: context.projectId || '',
        category: '',
        approvalRequired: false,
        approvalStatus: 'not_found',
        workerName: null,
        executionStatus: 'failed',
        previousTaskStatus: null,
        finalTaskStatus: null,
        result: null,
        reason: 'task_not_found',
        warnings: [],
        errors: ['Task not found.'],
        executionRecordId: record.id
      };
    }

    const previousTaskStatus = taskLookup.status;
    const approvalRequired = this.taskService.requiresApproval(taskLookup);
    const attemptNumber = await this.trackingService.calculateAttemptNumber(taskId);

    if (previousTaskStatus === 'completed') {
      const record = await this.trackingService.recordBlockedExecution({
        projectId: taskLookup.projectId,
        taskId: taskLookup.id,
        workflowId: taskLookup.workflowId,
        taskCategory: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'approved' : 'not_required',
        reason: 'task_already_completed',
        retryable: false,
        attemptNumber,
        startedAt: new Date().toISOString()
      });

      return {
        taskId,
        projectId: taskLookup.projectId,
        category: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'approved' : 'not_required',
        workerName: null,
        executionStatus: 'blocked',
        previousTaskStatus,
        finalTaskStatus: taskLookup.status,
        result: null,
        reason: 'task_already_completed',
        warnings: [],
        errors: [],
        executionRecordId: record.id
      };
    }

    if (previousTaskStatus === 'cancelled') {
      const record = await this.trackingService.recordBlockedExecution({
        projectId: taskLookup.projectId,
        taskId: taskLookup.id,
        workflowId: taskLookup.workflowId,
        taskCategory: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'cancelled' : 'not_required',
        reason: 'task_cancelled',
        retryable: false,
        attemptNumber,
        startedAt: new Date().toISOString()
      });

      return {
        taskId,
        projectId: taskLookup.projectId,
        category: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'cancelled' : 'not_required',
        workerName: null,
        executionStatus: 'blocked',
        previousTaskStatus,
        finalTaskStatus: taskLookup.status,
        result: null,
        reason: 'task_cancelled',
        warnings: [],
        errors: [],
        executionRecordId: record.id
      };
    }

    if (approvalRequired) {
      const approvalResult = await this.approvalService.findApprovalRequestByTaskId(taskLookup.id);
      const approvalRequest = approvalResult?.request || null;

      if (!approvalRequest) {
        const record = await this.trackingService.recordBlockedExecution({
          projectId: taskLookup.projectId,
          taskId: taskLookup.id,
          workflowId: taskLookup.workflowId,
          taskCategory: taskLookup.category,
          approvalRequired: true,
          approvalStatus: 'missing',
          reason: 'approval_required',
          retryable: true,
          attemptNumber,
          startedAt: new Date().toISOString()
        });

        return {
          taskId,
          projectId: taskLookup.projectId,
          category: taskLookup.category,
          approvalRequired: true,
          approvalStatus: 'missing',
          workerName: null,
          executionStatus: 'blocked',
          previousTaskStatus,
          finalTaskStatus: taskLookup.status,
          result: null,
          reason: 'approval_required',
          warnings: [],
          errors: [],
          executionRecordId: record.id
        };
      }

      if (approvalRequest.status === 'pending') {
        const record = await this.trackingService.recordBlockedExecution({
          projectId: taskLookup.projectId,
          taskId: taskLookup.id,
          workflowId: taskLookup.workflowId,
          taskCategory: taskLookup.category,
          approvalRequired: true,
          approvalStatus: 'pending',
          reason: 'approval_pending',
          retryable: true,
          attemptNumber: 0,
          startedAt: new Date().toISOString()
        });

        return {
          taskId,
          projectId: taskLookup.projectId,
          category: taskLookup.category,
          approvalRequired: true,
          approvalStatus: 'pending',
          workerName: null,
          executionStatus: 'blocked',
          previousTaskStatus,
          finalTaskStatus: taskLookup.status,
          result: null,
          reason: 'approval_pending',
          warnings: [],
          errors: [],
          executionRecordId: record.id
        };
      }

      if (approvalRequest.status === 'rejected') {
        const cancelled = await this.taskService.updateStatus(taskLookup.id, 'cancelled');
        const record = await this.trackingService.recordBlockedExecution({
          projectId: taskLookup.projectId,
          taskId: taskLookup.id,
          workflowId: taskLookup.workflowId,
          taskCategory: taskLookup.category,
          approvalRequired: true,
          approvalStatus: 'rejected',
          reason: 'approval_rejected',
          retryable: false,
          attemptNumber: 0,
          startedAt: new Date().toISOString()
        });

        return {
          taskId,
          projectId: taskLookup.projectId,
          category: taskLookup.category,
          approvalRequired: true,
          approvalStatus: 'rejected',
          workerName: null,
          executionStatus: 'blocked',
          previousTaskStatus,
          finalTaskStatus: cancelled.task.status,
          result: null,
          reason: 'approval_rejected',
          warnings: [],
          errors: [],
          executionRecordId: record.id
        };
      }

      if (approvalRequest.status === 'cancelled') {
        const record = await this.trackingService.recordBlockedExecution({
          projectId: taskLookup.projectId,
          taskId: taskLookup.id,
          workflowId: taskLookup.workflowId,
          taskCategory: taskLookup.category,
          approvalRequired: true,
          approvalStatus: 'cancelled',
          reason: 'approval_cancelled',
          retryable: false,
          attemptNumber: 0,
          startedAt: new Date().toISOString()
        });

        return {
          taskId,
          projectId: taskLookup.projectId,
          category: taskLookup.category,
          approvalRequired: true,
          approvalStatus: 'cancelled',
          workerName: null,
          executionStatus: 'blocked',
          previousTaskStatus,
          finalTaskStatus: taskLookup.status,
          result: null,
          reason: 'approval_cancelled',
          warnings: [],
          errors: [],
          executionRecordId: record.id
        };
      }
    }

    if (!this.registry) {
      const record = await this.trackingService.startExecution({
        projectId: taskLookup.projectId,
        taskId: taskLookup.id,
        workflowId: taskLookup.workflowId,
        workerName: null,
        taskCategory: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'approved' : 'not_required',
        attemptNumber: 0,
        startedAt: new Date().toISOString()
      });

      const failed = await this.trackingService.failExecution(record.id, {
        workerName: null,
        reason: 'worker_not_found',
        errorMessage: 'No worker registry configured.',
        resultSummary: 'worker_not_found',
        resultData: { taskCategory: taskLookup.category },
        completedAt: new Date().toISOString(),
        startedAt: record.startedAt
      });

      return {
        taskId,
        projectId: taskLookup.projectId,
        category: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'approved' : 'not_required',
        workerName: null,
        executionStatus: 'failed',
        previousTaskStatus,
        finalTaskStatus: taskLookup.status,
        result: null,
        reason: 'worker_not_found',
        warnings: [],
        errors: ['No worker registry configured.'],
        executionRecordId: failed.id
      };
    }

    const worker = this.registry.findWorkerByCategory(taskLookup.category);
    if (!worker) {
      const record = await this.trackingService.startExecution({
        projectId: taskLookup.projectId,
        taskId: taskLookup.id,
        workflowId: taskLookup.workflowId,
        workerName: null,
        taskCategory: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'approved' : 'not_required',
        attemptNumber: 0,
        startedAt: new Date().toISOString()
      });

      const failed = await this.trackingService.failExecution(record.id, {
        workerName: null,
        reason: 'worker_not_found',
        errorMessage: `No worker registered for category ${taskLookup.category}.`,
        resultSummary: 'worker_not_found',
        resultData: { taskCategory: taskLookup.category },
        completedAt: new Date().toISOString(),
        startedAt: record.startedAt
      });

      return {
        taskId,
        projectId: taskLookup.projectId,
        category: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'approved' : 'not_required',
        workerName: null,
        executionStatus: 'failed',
        previousTaskStatus,
        finalTaskStatus: taskLookup.status,
        result: null,
        reason: 'worker_not_found',
        warnings: [],
        errors: [`No worker registered for category ${taskLookup.category}.`],
        executionRecordId: failed.id
      };
    }

    let started;
    try {
      const initializedTask = await this.taskService.repository.findById(taskId);
      started = await this.trackingService.startExecution({
        projectId: initializedTask.projectId,
        taskId: initializedTask.id,
        workflowId: initializedTask.workflowId,
        workerName: worker.workerName,
        taskCategory: initializedTask.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'approved' : 'not_required',
        attemptNumber,
        startedAt: new Date().toISOString()
      });

      await this.taskService.updateStatus(initializedTask.id, 'in_progress');
      const dispatchResult = this.registry.dispatch(initializedTask, { ...context, approvalValidated: true });
      await this.taskService.updateStatus(initializedTask.id, 'completed');

      const executionRecord = await this.trackingService.completeExecution(started.id, {
        workerName: dispatchResult.worker.workerName,
        resultSummary: dispatchResult.result?.status || 'completed',
        resultData: dispatchResult.result || {},
        reason: 'task_executed',
        completedAt: new Date().toISOString(),
        startedAt: started.startedAt
      });

      return {
        taskId,
        projectId: taskLookup.projectId,
        category: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'approved' : 'not_required',
        workerName: dispatchResult.worker.workerName,
        executionStatus: 'executed',
        previousTaskStatus,
        finalTaskStatus: 'completed',
        result: dispatchResult.result,
        reason: 'task_executed',
        warnings: [],
        errors: [],
        executionRecordId: executionRecord.id
      };
    } catch (error) {
      if (!started) {
        started = await this.trackingService.startExecution({
          projectId: taskLookup.projectId,
          taskId: taskLookup.id,
          workflowId: taskLookup.workflowId,
          workerName: worker?.workerName || null,
          taskCategory: taskLookup.category,
          approvalRequired,
          approvalStatus: approvalRequired ? 'approved' : 'not_required',
          attemptNumber: worker?.workerName ? attemptNumber : 0,
          startedAt: new Date().toISOString()
        });
      }

      const failed = await this.trackingService.failExecution(started.id, {
        workerName: worker?.workerName || null,
        reason: 'worker_execution_failed',
        errorMessage: error.message,
        resultSummary: 'worker_execution_failed',
        resultData: { taskCategory: taskLookup.category },
        completedAt: new Date().toISOString(),
        startedAt: started.startedAt
      });

      return {
        taskId,
        projectId: taskLookup.projectId,
        category: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'approved' : 'not_required',
        workerName: worker?.workerName || null,
        executionStatus: 'failed',
        previousTaskStatus,
        finalTaskStatus: taskLookup.status,
        result: null,
        reason: 'worker_execution_failed',
        warnings: [],
        errors: [error.message],
        executionRecordId: failed.id
      };
    }
  }
}
