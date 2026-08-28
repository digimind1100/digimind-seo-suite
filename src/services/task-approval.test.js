import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskRepository } from '../data/task-repository.js';
import { TaskService } from './task-service.js';
import { ApprovalService } from './approval-service.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { AccessControlService } from './access-control-service.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { PlanningWorker } from '../workers/planning-worker.js';
import { DiscoveryWorker } from '../workers/discovery-worker.js';
import { ReportingWorker } from '../workers/reporting-worker.js';
import { BaseWorker } from '../workers/base-worker.js';

async function createApprovalContext() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-task-approval-'));
  const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
  const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
  const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
  const taskService = new TaskService({ repository: taskRepository, approvalService });
  const registry = new WorkerRegistry();
  registry.register(new PlanningWorker());
  registry.register(new DiscoveryWorker());
  registry.register(new ReportingWorker());
  registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
  registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));

  return { tempDir, taskService, approvalService, registry };
}

function taskData(title, category) {
  return {
    projectId: 'project-1',
    workflowId: 'workflow-1',
    title,
    description: `Execute ${title}.`,
    category,
    priority: 'high',
    assignedRole: 'manager',
    estimatedHours: 2,
    dueDate: '2026-07-10',
    dependencies: [],
    sourceAgent: category
  };
}

test('task service blocks sensitive tasks and creates one approval request before worker execution', async () => {
  const { tempDir, taskService, approvalService, registry } = await createApprovalContext();

  const created = await taskService.createTask({
    ...taskData('Send outreach email', 'outreach')
  });

  const requiresApproval = taskService.requiresApproval(created.task);
  assert.equal(requiresApproval, true);

  const dispatchResult = await taskService.dispatchTask(created.task, registry, { runId: 'approval-test' });
  assert.equal(dispatchResult.success, true);
  assert.equal(dispatchResult.pendingApproval, true);
  assert.equal(dispatchResult.task.status, 'waiting_approval');
  assert.equal(dispatchResult.approvalRequest?.status, 'pending');

  const duplicateDispatch = await taskService.dispatchTask(created.task, registry, { runId: 'approval-test' });
  assert.equal(duplicateDispatch.pendingApproval, true);
  assert.equal((await approvalService.listApprovalRequests()).count, 1);

  await approvalService.approveRequest(dispatchResult.approvalRequest.id, { role: 'owner' });
  const approvedDispatch = await taskService.dispatchTask(created.task, registry, { runId: 'approval-test' });
  assert.equal(approvedDispatch.result.status, 'completed');
  assert.equal(approvedDispatch.task.status, 'completed');
  assert.equal(approvedDispatch.worker.workerName, 'OutreachWorker');

  await rm(tempDir, { recursive: true, force: true });
});

test('rejected sensitive tasks cannot execute', async () => {
  const { tempDir, taskService, approvalService, registry } = await createApprovalContext();
  const created = await taskService.createTask(taskData('Publish guest post', 'guest_post'));
  const pending = await taskService.dispatchTask(created.task, registry);

  await approvalService.rejectRequest(pending.approvalRequest.id, { role: 'owner', decisionNote: 'Rejected for review.' });
  const rejected = await taskService.dispatchTask(created.task, registry);

  assert.equal(rejected.success, false);
  assert.equal(rejected.blocked, true);
  assert.equal(rejected.result.status, 'rejected');
  assert.equal(rejected.worker, null);

  await rm(tempDir, { recursive: true, force: true });
});
