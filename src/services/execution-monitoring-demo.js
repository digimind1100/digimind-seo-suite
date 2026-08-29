import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TaskRepository } from '../data/task-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { TaskService } from './task-service.js';
import { ApprovalService } from './approval-service.js';
import { AccessControlService } from './access-control-service.js';
import { TaskExecutionService } from './task-execution-service.js';
import { ExecutionTrackingService } from './execution-tracking-service.js';
import { ExecutionMonitoringService } from './execution-monitoring-service.js';
import { ExecutionRepository } from '../data/execution-repository.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { BaseWorker } from '../workers/base-worker.js';

async function seedProject(taskService, approvalService, executionService, projectId) {
  const tasks = [
    { projectId, workflowId: 'workflow-monitoring', title: 'Guest post success', description: 'Approved guest post task', category: 'guest_post', priority: 'high', assignedRole: 'manager', estimatedHours: 2, dueDate: '', dependencies: [], sourceAgent: 'qualification' },
    { projectId, workflowId: 'workflow-monitoring', title: 'Resource page pending', description: 'Pending outreach task', category: 'outreach', priority: 'medium', assignedRole: 'manager', estimatedHours: 2, dueDate: '', dependencies: [], sourceAgent: 'qualification' },
    { projectId, workflowId: 'workflow-monitoring', title: 'Directory reject', description: 'Rejected directory task', category: 'directory_submission', priority: 'medium', assignedRole: 'manager', estimatedHours: 2, dueDate: '', dependencies: [], sourceAgent: 'qualification' },
    { projectId, workflowId: 'workflow-monitoring', title: 'Reporting success', description: 'Successful reporting task', category: 'reporting', priority: 'low', assignedRole: 'manager', estimatedHours: 1, dueDate: '', dependencies: [], sourceAgent: 'reporting' }
  ];

  const created = [];
  for (const taskPayload of tasks) {
    const createdTask = await taskService.createTask(taskPayload);
    created.push(createdTask.task);
  }

  const approvedTask = created[0];
  await taskService.markWaitingApproval(approvedTask.id);
  const approvedApproval = await approvalService.createApprovalRequest({
    projectId: approvedTask.projectId,
    actionType: 'guest_post_submission',
    requestedByRole: 'manager',
    requiredPermission: 'approve_outreach',
    title: `Approval required: ${approvedTask.title}`,
    description: approvedTask.description,
    payload: { taskId: approvedTask.id, projectId: approvedTask.projectId, category: approvedTask.category }
  });
  await approvalService.approveRequest(approvedApproval.request.id, { role: 'owner' });

  const pendingTask = created[1];
  await taskService.markWaitingApproval(pendingTask.id);
  await approvalService.createApprovalRequest({
    projectId: pendingTask.projectId,
    actionType: 'outreach_email',
    requestedByRole: 'manager',
    requiredPermission: 'approve_outreach',
    title: `Approval required: ${pendingTask.title}`,
    description: pendingTask.description,
    payload: { taskId: pendingTask.id, projectId: pendingTask.projectId, category: pendingTask.category }
  });

  const rejectedTask = created[2];
  await taskService.markWaitingApproval(rejectedTask.id);
  const rejectedApproval = await approvalService.createApprovalRequest({
    projectId: rejectedTask.projectId,
    actionType: 'directory_submission',
    requestedByRole: 'manager',
    requiredPermission: 'approve_outreach',
    title: `Approval required: ${rejectedTask.title}`,
    description: rejectedTask.description,
    payload: { taskId: rejectedTask.id, projectId: rejectedTask.projectId, category: rejectedTask.category }
  });
  await approvalService.rejectRequest(rejectedApproval.request.id, { role: 'owner', decisionNote: 'Rejected in monitoring demo.' });

  const reportingTask = created[3];

  await executionService.executeTask(approvedTask.id, { runId: 'monitor-approved' });
  await executionService.executeTask(pendingTask.id, { runId: 'monitor-pending' });
  await executionService.executeTask(rejectedTask.id, { runId: 'monitor-rejected' });
  await executionService.executeTask(reportingTask.id, { runId: 'monitor-reporting' });

  return { created };
}

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-execution-monitoring-demo-'));
  try {
    const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
    const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
    const executionRepository = new ExecutionRepository({ filePath: path.join(tempDir, 'execution-records.csv') });
    const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
    const taskService = new TaskService({ repository: taskRepository, approvalService });
    const trackingService = new ExecutionTrackingService({ repository: executionRepository });
    const registry = new WorkerRegistry();
    registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));
    registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
    registry.register(new BaseWorker({ workerName: 'DirectoryWorker', supportedTaskCategories: ['directory_submission'] }));
    registry.register(new BaseWorker({ workerName: 'ReportingWorker', supportedTaskCategories: ['reporting'] }));

    const executionService = new TaskExecutionService({ taskService, approvalService, registry, trackingService });
    const monitoringService = new ExecutionMonitoringService({ trackingService });

    const projectId = 'project-monitoring-demo';
    await seedProject(taskService, approvalService, executionService, projectId);

    const taskHealth = [];
    const tasks = await taskService.listTasks();
    for (const task of tasks.tasks) {
      taskHealth.push(await monitoringService.getTaskHealth(task.id));
    }

    const projectHealth = await monitoringService.getProjectHealth(projectId);
    const failedExecutions = await monitoringService.getFailedExecutions(projectId);
    const blockedExecutions = await monitoringService.getBlockedExecutions(projectId);
    const retryableExecutions = await monitoringService.getRetryableExecutions(projectId);
    const timeline = await monitoringService.getExecutionTimeline(projectId);

    console.log(JSON.stringify({
      taskHealth,
      projectHealth,
      failedExecutions,
      blockedExecutions,
      retryableExecutions,
      timeline,
      summary: {
        executed: projectHealth.successfulExecutions,
        failed: projectHealth.failedExecutions,
        blocked: projectHealth.blockedExecutions,
        retryable: projectHealth.retryableExecutions,
        totalRecords: projectHealth.totalExecutionRecords
      },
      warnings: [],
      errors: []
    }, null, 2));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('Execution monitoring demo failed:', error.message);
  process.exitCode = 1;
});
