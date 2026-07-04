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

test('task service blocks sensitive tasks and creates approval requests before worker execution', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-task-approval-'));
  const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
  const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
  const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
  const taskService = new TaskService({ repository: taskRepository, approvalService });
  const registry = new WorkerRegistry();
  registry.register(new PlanningWorker());
  registry.register(new DiscoveryWorker());
  registry.register(new ReportingWorker());

  const created = await taskService.createTask({
    projectId: 'project-1',
    workflowId: 'workflow-1',
    title: 'Send outreach email',
    description: 'Reach out to a prospect.',
    category: 'outreach',
    priority: 'high',
    assignedRole: 'manager',
    estimatedHours: 2,
    dueDate: '2026-07-10',
    dependencies: [],
    sourceAgent: 'outreach'
  });

  const requiresApproval = taskService.requiresApproval(created.task);
  assert.equal(requiresApproval, true);

  const dispatchResult = await taskService.dispatchTask(created.task, registry, { runId: 'approval-test' });
  assert.equal(dispatchResult.success, true);
  assert.equal(dispatchResult.pendingApproval, true);
  assert.equal(dispatchResult.task.status, 'waiting_approval');
  assert.equal(dispatchResult.approvalRequest?.status, 'pending');

  await rm(tempDir, { recursive: true, force: true });
});
