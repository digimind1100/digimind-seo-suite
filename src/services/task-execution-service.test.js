import test from 'node:test';
import assert from 'node:assert/strict';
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
import { ExecutionRepository } from '../data/execution-repository.js';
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

async function createExecutionContext() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-task-execution-'));
  const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
  const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
  const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
  const taskService = new TaskService({ repository: taskRepository, approvalService });
  const executionRepository = new ExecutionRepository({ filePath: path.join(tempDir, 'execution-records.csv') });
  const trackingService = new ExecutionTrackingService({ repository: executionRepository });
  const registry = new WorkerRegistry();
  registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
  registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));
  registry.register(new BaseWorker({ workerName: 'DirectoryWorker', supportedTaskCategories: ['directory_submission'] }));
  registry.register(new BaseWorker({ workerName: 'ReportingWorker', supportedTaskCategories: ['reporting'] }));

  return { tempDir, taskService, approvalService, registry, trackingService };
}

test('blocked approval decisions do not consume worker attempt numbers and retry uses attempt 1 for first real worker dispatch', async () => {
  const { tempDir, taskService, approvalService, registry, trackingService } = await createExecutionContext();
  const executionService = new TaskExecutionService({ taskService, approvalService, registry, trackingService });

  const task = await taskService.createTask({
    projectId: 'project-attempt-order',
    workflowId: 'wf-attempt-order',
    title: 'Sensitive outreach task',
    description: 'Awaiting approval before worker dispatch.',
    category: 'outreach',
    priority: 'high',
    assignedRole: 'manager',
    estimatedHours: 2,
    dueDate: '',
    dependencies: [],
    sourceAgent: 'qualification'
  });
  await taskService.markWaitingApproval(task.task.id);
  await approvalService.createApprovalRequest({
    projectId: task.task.projectId,
    actionType: 'outreach_email',
    requestedByRole: 'manager',
    requiredPermission: 'approve_outreach',
    title: `Approval required: ${task.task.title}`,
    description: task.task.description,
    payload: { taskId: task.task.id, projectId: task.task.projectId, category: task.task.category }
  });

  const blocked = await executionService.executeTask(task.task.id, { runId: 'blocked-approval' });
  assert.equal(blocked.executionStatus, 'blocked');
  assert.equal(blocked.reason, 'approval_pending');

  const approvalRequest = await approvalService.findApprovalRequestByTaskId(task.task.id);
  await approvalService.approveRequest(approvalRequest.request.id, { role: 'owner' });

  const executed = await executionService.executeTask(task.task.id, { runId: 'approved-dispatch' });
  assert.equal(executed.executionStatus, 'executed');
  assert.equal(executed.workerName, 'OutreachWorker');

  const history = await trackingService.getExecutionHistory(task.task.id);
  const workerAttempts = history.filter((record) => record.workerName !== null);
  assert.equal(workerAttempts.length, 1);
  assert.equal(workerAttempts[0].attemptNumber, 1);
  assert.equal(workerAttempts[0].executionStatus, 'executed');

  const blockedRecord = history.find((record) => record.workerName === null);
  assert.ok(blockedRecord);
  assert.equal(blockedRecord.attemptNumber, 0);

  await rm(tempDir, { recursive: true, force: true });
});

test('a failed worker attempt stays as one record and the retry moves to attempt 2 without orphan started records', async () => {
  const { tempDir, taskService, approvalService, trackingService } = await createExecutionContext();
  const failingRegistry = new WorkerRegistry();
  failingRegistry.register(new FailingWorker());
  const firstExecutionService = new TaskExecutionService({ taskService, approvalService, registry: failingRegistry, trackingService });

  const task = await taskService.createTask({
    projectId: 'project-attempt-retry',
    workflowId: 'wf-attempt-retry',
    title: 'Monitoring retry task',
    description: 'A failed worker attempt should remain a single execution attempt.',
    category: 'monitoring',
    priority: 'medium',
    assignedRole: 'manager',
    estimatedHours: 1,
    dueDate: '',
    dependencies: [],
    sourceAgent: 'monitoring'
  });

  const firstAttempt = await firstExecutionService.executeTask(task.task.id, { runId: 'first-attempt' });
  assert.equal(firstAttempt.executionStatus, 'failed');
  assert.equal(firstAttempt.workerName, 'FailingWorker');

  const retryRegistry = new WorkerRegistry();
  retryRegistry.register(new MonitoringWorker());
  const retryExecutionService = new TaskExecutionService({ taskService, approvalService, registry: retryRegistry, trackingService });

  const secondAttempt = await retryExecutionService.executeTask(task.task.id, { runId: 'second-attempt' });
  assert.equal(secondAttempt.executionStatus, 'executed');
  assert.equal(secondAttempt.workerName, 'MonitoringWorker');

  const history = await trackingService.getExecutionHistory(task.task.id);
  assert.deepEqual(history.map((record) => ({ attemptNumber: record.attemptNumber, executionStatus: record.executionStatus })), [
    { attemptNumber: 1, executionStatus: 'failed' },
    { attemptNumber: 2, executionStatus: 'executed' }
  ]);
  assert.equal(history.filter((record) => record.executionStatus === 'started').length, 0);

  await rm(tempDir, { recursive: true, force: true });
});

test('TaskExecutionService blocks pending, rejects unauthorized, executes approved and non-sensitive tasks, and prevents re-execution', async () => {
  const { tempDir, taskService, approvalService, registry } = await createExecutionContext();
  const executionService = new TaskExecutionService({ taskService, approvalService, registry });

  const approvedTask = await taskService.createTask({
    projectId: 'project-exec',
    workflowId: 'wf-exec',
    title: 'Approved guest post task',
    description: 'Guest post opportunity requiring approval.',
    category: 'guest_post',
    priority: 'high',
    assignedRole: 'manager',
    estimatedHours: 2,
    dueDate: '',
    dependencies: [],
    sourceAgent: 'qualification'
  });
  await taskService.markWaitingApproval(approvedTask.task.id);
  const approvedRequest = await approvalService.createApprovalRequest({
    projectId: approvedTask.task.projectId,
    actionType: 'guest_post_submission',
    requestedByRole: 'manager',
    requiredPermission: 'approve_outreach',
    title: `Approval required: ${approvedTask.task.title}`,
    description: approvedTask.task.description,
    payload: { taskId: approvedTask.task.id, projectId: approvedTask.task.projectId, category: approvedTask.task.category }
  });
  await approvalService.approveRequest(approvedRequest.request.id, { role: 'owner' });

  const approvedResult = await executionService.executeTask(approvedTask.task.id, { runId: 'approved-task' });
  assert.equal(approvedResult.executionStatus, 'executed');
  assert.equal(approvedResult.finalTaskStatus, 'completed');
  assert.equal(approvedResult.workerName, 'GuestPostWorker');

  const pendingTask = await taskService.createTask({
    projectId: 'project-exec',
    workflowId: 'wf-exec',
    title: 'Pending outreach task',
    description: 'Sensitive task still pending approval.',
    category: 'outreach',
    priority: 'high',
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

  const pendingResult = await executionService.executeTask(pendingTask.task.id, { runId: 'pending-task' });
  assert.equal(pendingResult.executionStatus, 'blocked');
  assert.equal(pendingResult.reason, 'approval_pending');
  assert.equal(pendingResult.finalTaskStatus, 'waiting_approval');

  const rejectedTask = await taskService.createTask({
    projectId: 'project-exec',
    workflowId: 'wf-exec',
    title: 'Rejected directory task',
    description: 'Sensitive task that is rejected.',
    category: 'directory_submission',
    priority: 'medium',
    assignedRole: 'manager',
    estimatedHours: 2,
    dueDate: '',
    dependencies: [],
    sourceAgent: 'qualification'
  });
  await taskService.markWaitingApproval(rejectedTask.task.id);
  const rejectedRequest = await approvalService.createApprovalRequest({
    projectId: rejectedTask.task.projectId,
    actionType: 'directory_submission',
    requestedByRole: 'manager',
    requiredPermission: 'approve_outreach',
    title: `Approval required: ${rejectedTask.task.title}`,
    description: rejectedTask.task.description,
    payload: { taskId: rejectedTask.task.id, projectId: rejectedTask.task.projectId, category: rejectedTask.task.category }
  });
  await approvalService.rejectRequest(rejectedRequest.request.id, { role: 'owner', decisionNote: 'Rejected for test.' });

  const rejectedResult = await executionService.executeTask(rejectedTask.task.id, { runId: 'rejected-task' });
  assert.equal(rejectedResult.executionStatus, 'blocked');
  assert.equal(rejectedResult.reason, 'approval_rejected');
  assert.equal(rejectedResult.finalTaskStatus, 'cancelled');

  const nonSensitiveTask = await taskService.createTask({
    projectId: 'project-exec',
    workflowId: 'wf-exec',
    title: 'Create reporting snapshot',
    description: 'Generate a local report.',
    category: 'reporting',
    priority: 'medium',
    assignedRole: 'manager',
    estimatedHours: 1,
    dueDate: '',
    dependencies: [],
    sourceAgent: 'reporting'
  });

  const nonSensitiveResult = await executionService.executeTask(nonSensitiveTask.task.id, { runId: 'non-sensitive-task' });
  assert.equal(nonSensitiveResult.executionStatus, 'executed');
  assert.equal(nonSensitiveResult.finalTaskStatus, 'completed');
  assert.equal(nonSensitiveResult.workerName, 'ReportingWorker');

  const reExecutionResult = await executionService.executeTask(approvedTask.task.id, { runId: 'reexecution' });
  assert.equal(reExecutionResult.executionStatus, 'blocked');
  assert.equal(reExecutionResult.reason, 'task_already_completed');

  await rm(tempDir, { recursive: true, force: true });
});
