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

class FailingWorker extends BaseWorker {
  constructor() {
    super({ workerName: 'FailingWorker', supportedTaskCategories: ['monitoring'] });
  }

  execute(task, context = {}) {
    this.validate(task);
    this.executionCount += 1;
    throw new Error('Deterministic worker failure for monitoring test.');
  }
}

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-execution-tracking-demo-'));
  try {
    const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
    const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
    const executionRepository = new ExecutionRepository({ filePath: path.join(tempDir, 'execution-records.csv') });
    const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
    const taskService = new TaskService({ repository: taskRepository, approvalService });
    const trackingService = new ExecutionTrackingService({ repository: executionRepository });
    const monitoringService = new ExecutionMonitoringService({ trackingService });

    const registry = new WorkerRegistry();
    registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));
    registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
    registry.register(new BaseWorker({ workerName: 'DirectoryWorker', supportedTaskCategories: ['directory_submission'] }));
    registry.register(new BaseWorker({ workerName: 'ReportingWorker', supportedTaskCategories: ['reporting'] }));
    registry.register(new FailingWorker());

    const executionService = new TaskExecutionService({ taskService, approvalService, registry, trackingService });

    const approvedTask = await taskService.createTask({
      projectId: 'project-execution-tracking',
      workflowId: 'workflow-execution-tracking',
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
    const approvedApproval = await approvalService.createApprovalRequest({
      projectId: approvedTask.task.projectId,
      actionType: 'guest_post_submission',
      requestedByRole: 'manager',
      requiredPermission: 'approve_outreach',
      title: `Approval required: ${approvedTask.task.title}`,
      description: approvedTask.task.description,
      payload: { taskId: approvedTask.task.id, projectId: approvedTask.task.projectId, category: approvedTask.task.category }
    });
    await approvalService.approveRequest(approvedApproval.request.id, { role: 'owner' });

    const pendingTask = await taskService.createTask({
      projectId: 'project-execution-tracking',
      workflowId: 'workflow-execution-tracking',
      title: 'Request resource page inclusion',
      description: 'Resource page outreach still awaiting approval.',
      category: 'outreach',
      priority: 'medium',
      assignedRole: 'manager',
      estimatedHours: 2,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'qualification'
    });
    await taskService.markWaitingApproval(pendingTask.task.id);
    await approvalService.createApprovalRequest({
      projectId: pendingTask.task.projectId,
      actionType: 'outreach_email',
      requestedByRole: 'manager',
      requiredPermission: 'approve_outreach',
      title: `Approval required: ${pendingTask.task.title}`,
      description: pendingTask.task.description,
      payload: { taskId: pendingTask.task.id, projectId: pendingTask.task.projectId, category: pendingTask.task.category }
    });

    const rejectedTask = await taskService.createTask({
      projectId: 'project-execution-tracking',
      workflowId: 'workflow-execution-tracking',
      title: 'Prepare directory submission',
      description: 'Directory submission was rejected.',
      category: 'directory_submission',
      priority: 'medium',
      assignedRole: 'manager',
      estimatedHours: 2,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'qualification'
    });
    await taskService.markWaitingApproval(rejectedTask.task.id);
    const rejectedApproval = await approvalService.createApprovalRequest({
      projectId: rejectedTask.task.projectId,
      actionType: 'directory_submission',
      requestedByRole: 'manager',
      requiredPermission: 'approve_outreach',
      title: `Approval required: ${rejectedTask.task.title}`,
      description: rejectedTask.task.description,
      payload: { taskId: rejectedTask.task.id, projectId: rejectedTask.task.projectId, category: rejectedTask.task.category }
    });
    await approvalService.rejectRequest(rejectedApproval.request.id, { role: 'owner', decisionNote: 'Rejected in demo.' });

    const reportingTask = await taskService.createTask({
      projectId: 'project-execution-tracking',
      workflowId: 'workflow-execution-tracking',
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

    const failureTask = await taskService.createTask({
      projectId: 'project-execution-tracking',
      workflowId: 'workflow-execution-tracking',
      title: 'Fail monitored task',
      description: 'A deterministic failing worker should record a failed execution.',
      category: 'monitoring',
      priority: 'medium',
      assignedRole: 'manager',
      estimatedHours: 1,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'monitoring'
    });

    const approvedResult = await executionService.executeTask(approvedTask.task.id, { runId: 'tracking-approved' });
    const pendingResult = await executionService.executeTask(pendingTask.task.id, { runId: 'tracking-pending' });
    const rejectedResult = await executionService.executeTask(rejectedTask.task.id, { runId: 'tracking-rejected' });
    const reportingResult = await executionService.executeTask(reportingTask.task.id, { runId: 'tracking-reporting' });
    const failedResult = await executionService.executeTask(failureTask.task.id, { runId: 'tracking-failure' });

    const retryRegistry = new WorkerRegistry();
    retryRegistry.register(new BaseWorker({ workerName: 'MonitoringWorker', supportedTaskCategories: ['monitoring'] }));
    const retryExecutionService = new TaskExecutionService({ taskService, approvalService, registry: retryRegistry, trackingService });
    const retryResult = await retryExecutionService.executeTask(failureTask.task.id, { runId: 'tracking-retry' });

    const projectExecutions = await trackingService.listProjectExecutions('project-execution-tracking');
    const taskHealth = [];
    for (const task of [approvedTask.task, pendingTask.task, rejectedTask.task, reportingTask.task, failureTask.task]) {
      taskHealth.push(await monitoringService.getTaskHealth(task.id));
    }

    const projectHealth = await monitoringService.getProjectHealth('project-execution-tracking');
    const retryableExecutions = await monitoringService.getRetryableExecutions('project-execution-tracking');
    const timeline = await monitoringService.getExecutionTimeline('project-execution-tracking');

    console.log(JSON.stringify({
      executions: projectExecutions,
      taskHealth,
      projectHealth,
      retryableExecutions,
      timeline,
      summary: {
        executed: projectExecutions.filter((record) => record.executionStatus === 'executed').length,
        failed: projectExecutions.filter((record) => record.executionStatus === 'failed').length,
        blocked: projectExecutions.filter((record) => record.executionStatus === 'blocked').length,
        retryable: projectExecutions.filter((record) => record.retryable).length,
        totalRecords: projectExecutions.length
      },
      warnings: [],
      errors: []
    }, null, 2));

    console.log(JSON.stringify({
      scenarioResults: {
        approved: approvedResult,
        pending: pendingResult,
        rejected: rejectedResult,
        reporting: reportingResult,
        failed: failedResult,
        retry: retryResult
      }
    }, null, 2));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('Execution tracking demo failed:', error.message);
  process.exitCode = 1;
});
