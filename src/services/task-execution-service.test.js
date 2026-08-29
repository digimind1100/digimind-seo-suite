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
import { WorkerRegistry } from '../workers/worker-registry.js';
import { BaseWorker } from '../workers/base-worker.js';

async function createExecutionContext() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-task-execution-'));
  const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
  const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
  const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
  const taskService = new TaskService({ repository: taskRepository, approvalService });
  const registry = new WorkerRegistry();
  registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
  registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));
  registry.register(new BaseWorker({ workerName: 'DirectoryWorker', supportedTaskCategories: ['directory_submission'] }));
  registry.register(new BaseWorker({ workerName: 'ReportingWorker', supportedTaskCategories: ['reporting'] }));

  return { tempDir, taskService, approvalService, registry };
}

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
