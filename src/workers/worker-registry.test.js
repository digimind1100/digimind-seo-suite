import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkerRegistry } from './worker-registry.js';
import { PlanningWorker } from './planning-worker.js';
import { DiscoveryWorker } from './discovery-worker.js';
import { ReportingWorker } from './reporting-worker.js';
import { TaskRepository } from '../data/task-repository.js';
import { TaskService } from '../services/task-service.js';

test('worker registry dispatches tasks and task service integrates execution results', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-workers-'));
  const repository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
  const taskService = new TaskService({ repository });
  const registry = new WorkerRegistry();

  registry.register(new PlanningWorker());
  registry.register(new DiscoveryWorker());
  registry.register(new ReportingWorker());

  const workers = registry.listWorkers();
  assert.equal(workers.length, 3);

  const planningWorker = registry.findWorkerByCategory('planning');
  assert.equal(planningWorker?.workerName, 'PlanningWorker');

  const created = await taskService.createTask({
    projectId: 'project-1',
    workflowId: 'workflow-1',
    title: 'Draft keyword plan',
    description: 'Plan the SEO keyword roadmap.',
    category: 'planning',
    priority: 'high',
    assignedRole: 'manager',
    estimatedHours: 2,
    dueDate: '2026-07-10',
    dependencies: [],
    sourceAgent: 'planner'
  });

  const dispatchResult = await taskService.dispatchTask(created.task, registry, { runId: 'demo-run' });
  assert.equal(dispatchResult.success, true);
  assert.equal(dispatchResult.result.status, 'completed');
  assert.equal(dispatchResult.task.status, 'completed');

  await rm(tempDir, { recursive: true, force: true });
});
