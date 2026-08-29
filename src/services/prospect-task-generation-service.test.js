import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { TaskRepository } from '../data/task-repository.js';
import { ApprovalService } from './approval-service.js';
import { TaskService } from './task-service.js';
import { ProspectTaskGenerationService } from './prospect-task-generation-service.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { BaseWorker } from '../workers/base-worker.js';

async function createContext() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-prospect-task-generation-'));
  const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
  const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
  const approvalService = new ApprovalService({ repository: approvalRepository });
  const taskService = new TaskService({ repository: taskRepository, approvalService });
  const registry = new WorkerRegistry();
  registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
  registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));
  registry.register(new BaseWorker({ workerName: 'DirectoryWorker', supportedTaskCategories: ['directory_submission'] }));
  return { tempDir, taskService, registry, approvalService };
}

test('ProspectTaskGenerationService maps qualified prospects to tasks and prevents duplicates', async () => {
  const { tempDir, taskService, registry, approvalService } = await createContext();

  try {
    const service = new ProspectTaskGenerationService({ taskService, approvalService, registry });

    const prospects = [
      {
        id: 'prospect-1',
        domain: 'seotoolsguide.com',
        websiteUrl: 'https://seotoolsguide.com/write-for-us',
        category: 'guest_post',
        source: 'DataForSeoSearchProvider',
        status: 'new',
        priority: 'medium',
        notes: 'Guest post opportunity',
        qualificationScore: 82,
        decision: 'qualified',
        projectId: 'project-1'
      },
      {
        id: 'prospect-2',
        domain: 'marketing-resource-hub.com',
        websiteUrl: 'https://marketing-resource-hub.com/seo-resources',
        category: 'resource_page',
        source: 'DataForSeoSearchProvider',
        status: 'new',
        priority: 'medium',
        notes: 'Resource page opportunity',
        qualificationScore: 77,
        decision: 'qualified',
        projectId: 'project-1'
      },
      {
        id: 'prospect-3',
        domain: 'seo-directory.example',
        websiteUrl: 'https://seo-directory.example',
        category: 'directory',
        source: 'DataForSeoSearchProvider',
        status: 'new',
        priority: 'medium',
        notes: 'Directory opportunity',
        qualificationScore: 64,
        decision: 'qualified',
        projectId: 'project-1'
      },
      {
        id: 'prospect-4',
        domain: 'reddit.com',
        websiteUrl: 'https://www.reddit.com/r/SEO/',
        category: 'community',
        source: 'DataForSeoSearchProvider',
        status: 'new',
        priority: 'low',
        notes: 'Community discussion',
        qualificationScore: 58,
        decision: 'review',
        projectId: 'project-1'
      },
      {
        id: 'prospect-1-duplicate',
        domain: 'seotoolsguide.com',
        websiteUrl: 'https://seotoolsguide.com/write-for-us',
        category: 'guest_post',
        source: 'DataForSeoSearchProvider',
        status: 'new',
        priority: 'medium',
        notes: 'Guest post opportunity',
        qualificationScore: 82,
        decision: 'qualified',
        projectId: 'project-1'
      }
    ];

    const result = await service.generateTasksFromProspects(prospects, { projectId: 'project-1', workflowId: 'workflow-qualification-tasks' });

    assert.equal(result.totalProspects, 5);
    assert.equal(result.tasksGenerated, 3);
    assert.equal(result.duplicates, 1);
    assert.equal(result.skipped, 1);
    assert.ok(result.taskIds.length === 3);
    assert.ok(result.taskIds.every(Boolean));
    assert.ok(result.warnings.some((warning) => warning.toLowerCase().includes('duplicate')) || result.duplicates > 0);

    const createdTasks = await taskService.listTasks();
    assert.equal(createdTasks.count, 3);
    assert.ok(createdTasks.tasks.some((task) => task.category === 'guest_post' && task.status === 'waiting_approval'));
    assert.ok(createdTasks.tasks.some((task) => task.category === 'outreach' && task.status === 'waiting_approval'));
    assert.ok(createdTasks.tasks.some((task) => task.category === 'directory_submission' && task.status === 'waiting_approval'));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
