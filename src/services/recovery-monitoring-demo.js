import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TaskRepository } from '../data/task-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { ExecutionRepository } from '../data/execution-repository.js';
import { TaskService } from './task-service.js';
import { ApprovalService } from './approval-service.js';
import { AccessControlService } from './access-control-service.js';
import { TaskExecutionService } from './task-execution-service.js';
import { ExecutionTrackingService } from './execution-tracking-service.js';
import { ExecutionMonitoringService } from './execution-monitoring-service.js';
import { RetryPolicyService } from './retry-policy-service.js';
import { RecoveryService } from './recovery-service.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { BaseWorker } from '../workers/base-worker.js';

class FailingWorker extends BaseWorker {
  constructor() {
    super({ workerName: 'FailingWorker', supportedTaskCategories: ['monitoring'] });
  }

  execute() {
    throw new Error('Deterministic worker failure.');
  }
}

class MonitoringWorker extends BaseWorker {
  constructor() {
    super({ workerName: 'MonitoringWorker', supportedTaskCategories: ['monitoring'] });
  }

  execute(task, context = {}) {
    this.validate(task);
    return {
      workerName: this.workerName,
      taskId: task.id,
      category: task.category,
      status: 'completed',
      message: 'MonitoringWorker simulated execution',
      context
    };
  }
}

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-recovery-monitoring-'));
  try {
    const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
    const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
    const executionRepository = new ExecutionRepository({ filePath: path.join(tempDir, 'execution-records.csv') });
    const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
    const taskService = new TaskService({ repository: taskRepository, approvalService });
    const trackingService = new ExecutionTrackingService({ repository: executionRepository });
    const retryPolicyService = new RetryPolicyService();

    const registry = new WorkerRegistry();
    registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));
    registry.register(new BaseWorker({ workerName: 'ReportingWorker', supportedTaskCategories: ['reporting'] }));
    registry.register(new MonitoringWorker());
    registry.register(new FailingWorker());

    const executionService = new TaskExecutionService({ taskService, approvalService, registry, trackingService });
    const recoveryService = new RecoveryService({ taskService, approvalService, executionService, trackingService, retryPolicyService });
    const monitoringService = new ExecutionMonitoringService({ trackingService, taskService, recoveryService });

    const projectId = 'project-recovery-monitoring';

    const successful = await taskService.createTask({ projectId, workflowId: 'wf-recovery-monitoring', title: 'Successful task', description: 'Task successfully executed', category: 'reporting', priority: 'low', assignedRole: 'manager', estimatedHours: 1, dueDate: '', dependencies: [], sourceAgent: 'reporting' });
    const retryable = await taskService.createTask({ projectId, workflowId: 'wf-recovery-monitoring', title: 'Retryable failed task', description: 'Task should be retryable after one failure', category: 'monitoring', priority: 'medium', assignedRole: 'manager', estimatedHours: 1, dueDate: '', dependencies: [], sourceAgent: 'monitoring' });
    const exhausted = await taskService.createTask({ projectId, workflowId: 'wf-recovery-monitoring', title: 'Retry exhausted task', description: 'Task should be exhausted after multiple failed attempts', category: 'monitoring', priority: 'medium', assignedRole: 'manager', estimatedHours: 1, dueDate: '', dependencies: [], sourceAgent: 'monitoring' });
    const pendingApproval = await taskService.createTask({ projectId, workflowId: 'wf-recovery-monitoring', title: 'Approval pending task', description: 'Sensitive task awaiting approval', category: 'outreach', priority: 'high', assignedRole: 'manager', estimatedHours: 2, dueDate: '', dependencies: [], sourceAgent: 'qualification' });
    const rejected = await taskService.createTask({ projectId, workflowId: 'wf-recovery-monitoring', title: 'Rejected task', description: 'Task rejected by approval', category: 'guest_post', priority: 'high', assignedRole: 'manager', estimatedHours: 2, dueDate: '', dependencies: [], sourceAgent: 'qualification' });
    const intervention = await taskService.createTask({ projectId, workflowId: 'wf-recovery-monitoring', title: 'Manual intervention task', description: 'Task has no worker and needs a manual intervention decision', category: 'planning', priority: 'medium', assignedRole: 'manager', estimatedHours: 1, dueDate: '', dependencies: [], sourceAgent: 'monitoring' });

    await executionService.executeTask(successful.task.id, { runId: 'recovery-success' });

    const failureRegistry = new WorkerRegistry();
    failureRegistry.register(new FailingWorker());
    const failureExecutionService = new TaskExecutionService({ taskService, approvalService, registry: failureRegistry, trackingService });
    await failureExecutionService.executeTask(retryable.task.id, { runId: 'recovery-fail-once' });
    await failureExecutionService.executeTask(exhausted.task.id, { runId: 'recovery-fail-1' });
    await failureExecutionService.executeTask(exhausted.task.id, { runId: 'recovery-fail-2' });
    await failureExecutionService.executeTask(exhausted.task.id, { runId: 'recovery-fail-3' });

    await taskService.markWaitingApproval(pendingApproval.task.id);
    await approvalService.createApprovalRequest({
      projectId: pendingApproval.task.projectId,
      actionType: 'outreach_email',
      requestedByRole: 'manager',
      requiredPermission: 'approve_outreach',
      title: `Approval required: ${pendingApproval.task.title}`,
      description: pendingApproval.task.description,
      payload: { taskId: pendingApproval.task.id, projectId: pendingApproval.task.projectId, category: pendingApproval.task.category }
    });
    await executionService.executeTask(pendingApproval.task.id, { runId: 'recovery-pending' });

    await taskService.markWaitingApproval(rejected.task.id);
    const rejectedRequest = await approvalService.createApprovalRequest({
      projectId: rejected.task.projectId,
      actionType: 'guest_post_submission',
      requestedByRole: 'manager',
      requiredPermission: 'approve_outreach',
      title: `Approval required: ${rejected.task.title}`,
      description: rejected.task.description,
      payload: { taskId: rejected.task.id, projectId: rejected.task.projectId, category: rejected.task.category }
    });
    await approvalService.rejectRequest(rejectedRequest.request.id, { role: 'owner', decisionNote: 'Rejected in recovery monitoring demo.' });
    await executionService.executeTask(rejected.task.id, { runId: 'recovery-rejected' });

    const noWorkerExecution = await executionService.executeTask(intervention.task.id, { runId: 'recovery-no-worker' });

    const recoverySummary = await monitoringService.getRecoverySummary(projectId);
    const recoverableTasks = await monitoringService.getRecoverableExecutions(projectId);
    const retryExhaustedTasks = await monitoringService.getRetryExhaustedTasks(projectId);
    const waitingApprovalTasks = await monitoringService.getWaitingApprovalTasks(projectId);
    const manualInterventionTasks = await monitoringService.getManualInterventionTasks(projectId);

    console.log(JSON.stringify({
      recoverySummary,
      recoverableTasks,
      retryExhaustedTasks,
      waitingApprovalTasks,
      manualInterventionTasks,
      warnings: [],
      errors: []
    }, null, 2));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('Recovery monitoring demo failed:', error.message);
  process.exitCode = 1;
});
