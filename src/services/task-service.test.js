import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskRepository } from '../data/task-repository.js';
import { TaskService } from './task-service.js';

test('task service validates, prevents duplicates, filters, updates status and calculates completion percentage', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-tasks-'));
  const repository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
  const service = new TaskService({ repository });

  const created = await service.createTask({
    projectId: 'project-1',
    workflowId: 'workflow-1',
    title: 'Audit metadata',
    description: 'Review title and meta description structure.',
    category: 'optimization',
    priority: 'high',
    assignedRole: 'editor',
    estimatedHours: 2,
    dueDate: '2026-07-10',
    dependencies: [],
    sourceAgent: 'planner'
  });

  assert.equal(created.success, true);
  assert.equal(created.task.status, 'pending');

  await assert.rejects(
    () => service.createTask({
      projectId: 'project-1',
      workflowId: 'workflow-1',
      title: 'Audit metadata',
      description: 'Duplicate task should be blocked.',
      category: 'optimization',
      priority: 'high',
      assignedRole: 'editor',
      estimatedHours: 2,
      dueDate: '2026-07-10',
      dependencies: [],
      sourceAgent: 'planner'
    }),
    /duplicate/i
  );

  const createdSecond = await service.createTask({
    projectId: 'project-1',
    workflowId: 'workflow-1',
    title: 'Draft content outline',
    description: 'Create content outline for the strategy.',
    category: 'content',
    priority: 'medium',
    assignedRole: 'editor',
    estimatedHours: 4,
    dueDate: '2026-07-12',
    dependencies: ['task-1'],
    sourceAgent: 'planner'
  });

  const filteredByStatus = await service.listTasks({ status: 'pending' });
  assert.equal(filteredByStatus.count, 2);

  const filteredByCategory = await service.listTasks({ category: 'content' });
  assert.equal(filteredByCategory.count, 1);

  const updated = await service.updateStatus(createdSecond.task.id, 'in_progress');
  assert.equal(updated.success, true);
  assert.equal(updated.task.status, 'in_progress');

  const completion = await service.calculateCompletionPercentage('project-1');
  assert.equal(completion.percentage, 0);

  await service.updateStatus(created.task.id, 'completed');
  const completionAfter = await service.calculateCompletionPercentage('project-1');
  assert.equal(completionAfter.percentage, 50);

  await rm(tempDir, { recursive: true, force: true });
});
