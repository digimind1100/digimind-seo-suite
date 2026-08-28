import { TaskRepository } from '../data/task-repository.js';
import { TASK_CATEGORIES, TASK_STATUSES } from '../models/task.js';
import { ApprovalService } from './approval-service.js';

const ALLOWED_TASK_CATEGORIES = TASK_CATEGORIES;
const ALLOWED_TASK_STATUSES = TASK_STATUSES;
const SENSITIVE_TASK_CATEGORIES = ['outreach', 'directory_submission', 'guest_post', 'browser_automation', 'external_api_action'];
const APPROVAL_ACTION_TYPES = {
  outreach: 'outreach_email',
  directory_submission: 'directory_submission',
  guest_post: 'guest_post_submission',
  browser_automation: 'browser_automation',
  external_api_action: 'external_api_action'
};

function createId() {
  return `task-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export class TaskService {
  constructor({ repository, approvalService } = {}) {
    this.repository = repository || new TaskRepository();
    this.approvalService = approvalService || new ApprovalService();
  }

  validateTaskData(task) {
    if (!task || typeof task !== 'object' || Array.isArray(task)) {
      throw new Error('Task data must be an object.');
    }

    const requiredFields = ['projectId', 'workflowId', 'title', 'description', 'category', 'priority', 'assignedRole', 'estimatedHours', 'sourceAgent'];
    const missing = requiredFields.filter((field) => {
      const value = task[field];
      if (field === 'estimatedHours') {
        return typeof value !== 'number' || Number.isNaN(value) || value < 0;
      }

      return typeof value !== 'string' || value.trim() === '';
    });

    if (missing.length > 0) {
      throw new Error(`Missing required fields: ${missing.join(', ')}`);
    }

    if (!ALLOWED_TASK_CATEGORIES.includes(task.category)) {
      throw new Error(`Unsupported task category: ${task.category}`);
    }

    return true;
  }

  normalizeTask(task) {
    this.validateTaskData(task);

    const now = new Date().toISOString();

    return {
      ...task,
      id: task.id || createId(),
      projectId: String(task.projectId).trim(),
      workflowId: String(task.workflowId).trim(),
      title: String(task.title).trim(),
      description: String(task.description).trim(),
      category: String(task.category).trim(),
      priority: String(task.priority).trim(),
      status: ALLOWED_TASK_STATUSES.includes(task.status) ? task.status : 'pending',
      assignedRole: String(task.assignedRole).trim(),
      estimatedHours: Number(task.estimatedHours),
      dueDate: String(task.dueDate || '').trim(),
      dependencies: Array.isArray(task.dependencies) ? task.dependencies.map((dependency) => String(dependency).trim()).filter(Boolean) : [],
      sourceAgent: String(task.sourceAgent).trim(),
      createdAt: task.createdAt || now,
      updatedAt: task.updatedAt || now
    };
  }

  async createTask(task) {
    const normalized = this.normalizeTask(task);
    const existing = await this.repository.findByProjectAndTitle(normalized.projectId, normalized.title, normalized.workflowId);

    if (existing) {
      throw new Error(`Duplicate task for project ${normalized.projectId}: ${normalized.title}`);
    }

    const created = await this.repository.createTask(normalized);
    return {
      success: true,
      task: created
    };
  }

  async createTasks(tasks) {
    if (!Array.isArray(tasks)) {
      throw new Error('Tasks must be an array.');
    }

    const createdTasks = [];

    for (const task of tasks) {
      const created = await this.createTask(task);
      createdTasks.push(created.task);
    }

    return {
      success: true,
      count: createdTasks.length,
      tasks: createdTasks
    };
  }

  async listTasks(filters = {}) {
    const tasks = await this.repository.listTasks();
    const normalizedFilters = {
      status: filters?.status,
      category: filters?.category
    };

    const filtered = tasks.filter((task) => {
      const matchesStatus = !normalizedFilters.status || task.status === normalizedFilters.status;
      const matchesCategory = !normalizedFilters.category || task.category === normalizedFilters.category;
      return matchesStatus && matchesCategory;
    });

    return {
      success: true,
      count: filtered.length,
      tasks: filtered
    };
  }

  async updateStatus(id, status) {
    if (!ALLOWED_TASK_STATUSES.includes(status)) {
      throw new Error(`Unsupported task status: ${status}`);
    }

    const updated = await this.repository.updateStatus(id, status);
    return {
      success: true,
      task: updated
    };
  }

  async calculateCompletionPercentage(projectId) {
    if (typeof projectId !== 'string' || projectId.trim() === '') {
      throw new Error('Project id is required.');
    }

    const tasks = await this.repository.listTasks();
    const projectTasks = tasks.filter((task) => task.projectId === projectId.trim());

    if (projectTasks.length === 0) {
      return {
        success: true,
        projectId,
        percentage: 0,
        completedCount: 0,
        totalCount: 0
      };
    }

    const completedCount = projectTasks.filter((task) => task.status === 'completed').length;
    const percentage = Math.round((completedCount / projectTasks.length) * 100);

    return {
      success: true,
      projectId,
      percentage,
      completedCount,
      totalCount: projectTasks.length
    };
  }

  requiresApproval(task) {
    const normalizedTask = task && typeof task === 'object' ? task : null;
    return Boolean(normalizedTask && SENSITIVE_TASK_CATEGORIES.includes(normalizedTask.category));
  }

  async markWaitingApproval(taskId) {
    if (typeof taskId !== 'string' || taskId.trim() === '') {
      throw new Error('Task id is required.');
    }

    const updatedTask = await this.repository.updateStatus(taskId, 'waiting_approval');
    return {
      success: true,
      task: updatedTask
    };
  }

  async dispatchTask(task, registry, context = {}) {
    const normalizedTask = typeof task === 'string' ? await this.repository.findById(task) : task;
    if (!normalizedTask) {
      throw new Error('Task not found.');
    }

    if (this.requiresApproval(normalizedTask)) {
      const existingApproval = await this.approvalService.findApprovalRequestByTaskId(normalizedTask.id);

      if (existingApproval.request?.status === 'rejected' || existingApproval.request?.status === 'cancelled') {
        return {
          success: false,
          pendingApproval: false,
          blocked: true,
          task: normalizedTask,
          approvalRequest: existingApproval.request,
          worker: null,
          result: {
            status: existingApproval.request.status,
            message: `Task ${normalizedTask.title} cannot execute because approval was ${existingApproval.request.status}.`,
            category: normalizedTask.category
          }
        };
      }

      if (existingApproval.request?.status === 'approved') {
        const result = registry.dispatch(normalizedTask, { ...context, approvalValidated: true });
        const updatedTask = await this.repository.updateStatus(normalizedTask.id, 'completed');

        return {
          success: true,
          pendingApproval: false,
          task: updatedTask,
          approvalRequest: existingApproval.request,
          worker: result.worker,
          result: result.result
        };
      }

      if (existingApproval.request) {
        await this.markWaitingApproval(normalizedTask.id);
        return {
          success: true,
          pendingApproval: true,
          task: await this.repository.findById(normalizedTask.id),
          approvalRequest: existingApproval.request,
          worker: null,
          result: {
            status: 'pending_approval',
            message: `Task ${normalizedTask.title} requires approval before execution.`,
            category: normalizedTask.category
          }
        };
      }

      const approvalRequest = await this.approvalService.createApprovalRequest({
        projectId: normalizedTask.projectId,
        actionType: APPROVAL_ACTION_TYPES[normalizedTask.category],
        requestedByRole: normalizedTask.assignedRole || 'editor',
        requiredPermission: 'approve_outreach',
        title: `Approval required: ${normalizedTask.title}`,
        description: normalizedTask.description,
        payload: {
          taskId: normalizedTask.id,
          projectId: normalizedTask.projectId,
          category: normalizedTask.category,
          workflowId: normalizedTask.workflowId
        }
      });

      await this.markWaitingApproval(normalizedTask.id);

      return {
        success: true,
        pendingApproval: true,
        task: await this.repository.findById(normalizedTask.id),
        approvalRequest: approvalRequest.request,
        worker: null,
        result: {
          status: 'pending_approval',
          message: `Task ${normalizedTask.title} requires approval before execution.`,
          category: normalizedTask.category
        }
      };
    }

    const result = registry.dispatch(normalizedTask, context);
    const updatedTask = await this.repository.updateStatus(normalizedTask.id, 'completed');

    return {
      success: true,
      pendingApproval: false,
      task: updatedTask,
      worker: result.worker,
      result: result.result
    };
  }
}
