import { TaskService } from './task-service.js';

export class TaskExecutionService {
  constructor({ taskService, approvalService, registry } = {}) {
    this.taskService = taskService || new TaskService();
    this.approvalService = approvalService || this.taskService.approvalService;
    this.registry = registry || null;
  }

  async executeTask(taskId, context = {}) {
    const taskLookup = await this.taskService.repository.findById(taskId);
    if (!taskLookup) {
      return {
        taskId,
        projectId: '',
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
        errors: ['Task not found.']
      };
    }

    const previousTaskStatus = taskLookup.status;
    if (previousTaskStatus === 'completed') {
      return {
        taskId,
        projectId: taskLookup.projectId,
        category: taskLookup.category,
        approvalRequired: this.taskService.requiresApproval(taskLookup),
        approvalStatus: this.taskService.requiresApproval(taskLookup) ? 'approved' : 'not_required',
        workerName: null,
        executionStatus: 'blocked',
        previousTaskStatus,
        finalTaskStatus: taskLookup.status,
        result: null,
        reason: 'task_already_completed',
        warnings: [],
        errors: []
      };
    }

    if (previousTaskStatus === 'cancelled') {
      return {
        taskId,
        projectId: taskLookup.projectId,
        category: taskLookup.category,
        approvalRequired: this.taskService.requiresApproval(taskLookup),
        approvalStatus: this.taskService.requiresApproval(taskLookup) ? 'cancelled' : 'not_required',
        workerName: null,
        executionStatus: 'blocked',
        previousTaskStatus,
        finalTaskStatus: taskLookup.status,
        result: null,
        reason: 'task_cancelled',
        warnings: [],
        errors: []
      };
    }

    const approvalRequired = this.taskService.requiresApproval(taskLookup);
    if (approvalRequired) {
      const approvalResult = await this.approvalService.findApprovalRequestByTaskId(taskLookup.id);
      const approvalRequest = approvalResult?.request || null;

      if (!approvalRequest) {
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
          errors: []
        };
      }

      if (approvalRequest.status === 'pending') {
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
          errors: []
        };
      }

      if (approvalRequest.status === 'rejected') {
        const cancelled = await this.taskService.updateStatus(taskLookup.id, 'cancelled');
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
          errors: []
        };
      }

      if (approvalRequest.status === 'cancelled') {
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
          errors: []
        };
      }
    }

    if (!this.registry) {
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
        errors: ['No worker registry configured.']
      };
    }

    const worker = this.registry.findWorkerByCategory(taskLookup.category);
    if (!worker) {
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
        errors: [`No worker registered for category ${taskLookup.category}.`]
      };
    }

    try {
      const initializedTask = await this.taskService.repository.findById(taskId);
      const inProgress = await this.taskService.updateStatus(initializedTask.id, 'in_progress');
      const dispatchResult = this.registry.dispatch(initializedTask, { ...context, approvalValidated: true });
      const completion = await this.taskService.updateStatus(initializedTask.id, 'completed');

      return {
        taskId,
        projectId: taskLookup.projectId,
        category: taskLookup.category,
        approvalRequired,
        approvalStatus: approvalRequired ? 'approved' : 'not_required',
        workerName: dispatchResult.worker.workerName,
        executionStatus: 'executed',
        previousTaskStatus,
        finalTaskStatus: completion.task.status,
        result: dispatchResult.result,
        reason: 'task_executed',
        warnings: [],
        errors: []
      };
    } catch (error) {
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
        reason: 'worker_execution_failed',
        warnings: [],
        errors: [error.message]
      };
    }
  }
}
