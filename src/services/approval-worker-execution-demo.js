import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TaskRepository } from '../data/task-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { TaskService } from './task-service.js';
import { ApprovalService } from './approval-service.js';
import { AccessControlService } from './access-control-service.js';
import { TaskExecutionService } from './task-execution-service.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { BaseWorker } from '../workers/base-worker.js';

async function createTask(taskService, payload) {
  return taskService.createTask(payload);
}

async function ensureApproval(taskService, approvalService, task, status) {
  const request = await approvalService.createApprovalRequest({
    projectId: task.projectId,
    actionType: task.category === 'guest_post' ? 'guest_post_submission' : task.category === 'directory_submission' ? 'directory_submission' : 'outreach_email',
    requestedByRole: task.assignedRole,
    requiredPermission: 'approve_outreach',
    title: `Approval required: ${task.title}`,
    description: task.description,
    payload: { taskId: task.id, projectId: task.projectId, category: task.category, workflowId: task.workflowId }
  });

  if (status === 'approved') {
    await approvalService.approveRequest(request.request.id, { role: 'owner' });
  }

  if (status === 'rejected') {
    await approvalService.rejectRequest(request.request.id, { role: 'owner', decisionNote: 'Rejected in demo.' });
  }

  return request.request;
}

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-approval-worker-execution-'));
  try {
    const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
    const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
    const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
    const taskService = new TaskService({ repository: taskRepository, approvalService });
    const registry = new WorkerRegistry();

    registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));
    registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
    registry.register(new BaseWorker({ workerName: 'DirectoryWorker', supportedTaskCategories: ['directory_submission'] }));
    registry.register(new BaseWorker({ workerName: 'ReportingWorker', supportedTaskCategories: ['reporting'] }));

    const executionService = new TaskExecutionService({ taskService, approvalService, registry });

    const approvedTask = await createTask(taskService, {
      projectId: 'project-execution-demo',
      workflowId: 'workflow-approval-execution',
      title: 'Prepare guest post outreach',
      description: 'Guest post opportunity approved for execution.',
      category: 'guest_post',
      priority: 'high',
      assignedRole: 'manager',
      estimatedHours: 2,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'qualification'
    });
    await taskService.markWaitingApproval(approvedTask.task.id);
    await ensureApproval(taskService, approvalService, approvedTask.task, 'approved');

    const pendingTask = await createTask(taskService, {
      projectId: 'project-execution-demo',
      workflowId: 'workflow-approval-execution',
      title: 'Request resource page inclusion',
      description: 'Resource page outreach still awaiting human approval.',
      category: 'outreach',
      priority: 'medium',
      assignedRole: 'manager',
      estimatedHours: 2,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'qualification'
    });
    await taskService.markWaitingApproval(pendingTask.task.id);
    await ensureApproval(taskService, approvalService, pendingTask.task, 'pending');

    const rejectedTask = await createTask(taskService, {
      projectId: 'project-execution-demo',
      workflowId: 'workflow-approval-execution',
      title: 'Prepare directory submission',
      description: 'Directory submission was rejected by approval.',
      category: 'directory_submission',
      priority: 'medium',
      assignedRole: 'manager',
      estimatedHours: 2,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'qualification'
    });
    await taskService.markWaitingApproval(rejectedTask.task.id);
    await ensureApproval(taskService, approvalService, rejectedTask.task, 'rejected');

    const nonSensitiveTask = await createTask(taskService, {
      projectId: 'project-execution-demo',
      workflowId: 'workflow-approval-execution',
      title: 'Generate reporting summary',
      description: 'Produce an internal reporting snapshot.',
      category: 'reporting',
      priority: 'low',
      assignedRole: 'manager',
      estimatedHours: 1,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'reporting'
    });

    const approvedResult = await executionService.executeTask(approvedTask.task.id, { runId: 'approved-demo' });
    const pendingResult = await executionService.executeTask(pendingTask.task.id, { runId: 'pending-demo' });
    const rejectedResult = await executionService.executeTask(rejectedTask.task.id, { runId: 'rejected-demo' });
    const nonSensitiveResult = await executionService.executeTask(nonSensitiveTask.task.id, { runId: 'non-sensitive-demo' });
    const reExecutionResult = await executionService.executeTask(approvedTask.task.id, { runId: 're-execute-demo' });

    const tasks = await taskService.listTasks();
    const approvalRequests = await approvalService.listApprovalRequests();

    const summary = {
      executed: [approvedResult, nonSensitiveResult].filter((result) => result.executionStatus === 'executed').length,
      blocked: [pendingResult, rejectedResult, reExecutionResult].filter((result) => result.executionStatus === 'blocked').length,
      failed: 0,
      completedTasks: tasks.tasks.filter((task) => task.status === 'completed').length,
      cancelledTasks: tasks.tasks.filter((task) => task.status === 'cancelled').length,
      waitingApprovalTasks: tasks.tasks.filter((task) => task.status === 'waiting_approval').length
    };

    console.log(JSON.stringify({
      scenarios: {
        approved: approvedResult,
        pending: pendingResult,
        rejected: rejectedResult,
        nonSensitive: nonSensitiveResult,
        reExecution: reExecutionResult
      },
      summary,
      workerExecutions: [approvedResult, nonSensitiveResult].filter((result) => result.workerName).map((result) => ({
        taskId: result.taskId,
        workerName: result.workerName,
        category: result.category,
        executionStatus: result.executionStatus
      })),
      warnings: [],
      errors: []
    }, null, 2));

    console.log(JSON.stringify({
      approvalRequestCount: approvalRequests.count,
      taskIds: tasks.tasks.map((task) => ({ id: task.id, status: task.status, category: task.category }))
    }, null, 2));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('Approval worker execution demo failed:', error.message);
  process.exitCode = 1;
});
