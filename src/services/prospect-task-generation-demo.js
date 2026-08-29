import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ProspectTaskGenerationService } from './prospect-task-generation-service.js';
import { TaskService } from './task-service.js';
import { ApprovalService } from './approval-service.js';
import { TaskRepository } from '../data/task-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { BaseWorker } from '../workers/base-worker.js';

const prospects = [
  {
    id: 'prospect-guest',
    domain: 'seotoolsguide.com',
    websiteUrl: 'https://seotoolsguide.com/write-for-us',
    category: 'guest_post',
    source: 'DataForSeoSearchProvider',
    status: 'new',
    priority: 'medium',
    notes: 'Strong write-for-us opportunity with matching guest-post intent.',
    qualificationScore: 82,
    decision: 'qualified',
    projectId: 'project-qualification-demo',
    score: 82
  },
  {
    id: 'prospect-resource',
    domain: 'marketing-resource-hub.com',
    websiteUrl: 'https://marketing-resource-hub.com/seo-resources',
    category: 'resource_page',
    source: 'DataForSeoSearchProvider',
    status: 'new',
    priority: 'medium',
    notes: 'Resource page opportunity for tool inclusion and brand visibility.',
    qualificationScore: 77,
    decision: 'qualified',
    projectId: 'project-qualification-demo',
    score: 77
  },
  {
    id: 'prospect-directory',
    domain: 'seo-directory.example',
    websiteUrl: 'https://seo-directory.example/listing/marketing-tools',
    category: 'directory',
    source: 'DataForSeoSearchProvider',
    status: 'new',
    priority: 'medium',
    notes: 'Relevant directory listing opportunity.',
    qualificationScore: 64,
    decision: 'qualified',
    projectId: 'project-qualification-demo',
    score: 64
  },
  {
    id: 'prospect-community',
    domain: 'reddit.com',
    websiteUrl: 'https://www.reddit.com/r/SEO/',
    category: 'community',
    source: 'DataForSeoSearchProvider',
    status: 'new',
    priority: 'low',
    notes: 'Community discussion requires manual review before action.',
    qualificationScore: 58,
    decision: 'review',
    projectId: 'project-qualification-demo',
    score: 58
  },
  {
    id: 'prospect-duplicate',
    domain: 'seotoolsguide.com',
    websiteUrl: 'https://seotoolsguide.com/write-for-us',
    category: 'guest_post',
    source: 'DataForSeoSearchProvider',
    status: 'new',
    priority: 'medium',
    notes: 'Duplicate guest-post opportunity created again by the discovery layer.',
    qualificationScore: 82,
    decision: 'qualified',
    projectId: 'project-qualification-demo',
    score: 82
  }
];

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-prospect-task-generation-demo-'));
  const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
  const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
  const taskService = new TaskService({ repository: taskRepository, approvalService: new ApprovalService({ repository: approvalRepository }) });
  const registry = new WorkerRegistry();
  registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
  registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));
  registry.register(new BaseWorker({ workerName: 'DirectoryWorker', supportedTaskCategories: ['directory_submission'] }));

  const generator = new ProspectTaskGenerationService({ taskService, approvalService: taskService.approvalService, registry });
  const result = await generator.generateTasksFromProspects(prospects, { projectId: 'project-qualification-demo', workflowId: 'workflow-qualification-demo' });

  console.log(JSON.stringify({
    prospectsReceived: prospects.length,
    generatedTasks: result.generatedTasks,
    tasksGenerated: result.tasksGenerated,
    totalTasks: result.totalTasks,
    skipped: result.skipped,
    duplicates: result.duplicates,
    taskIds: result.taskIds,
    warnings: result.warnings,
    errors: result.errors,
    categoryMapping: result.generatedTasks.map((task) => ({
      title: task.title,
      category: task.category,
      priority: task.priority,
      status: task.status,
      awaitingApproval: task.awaitingApproval,
      prospectDomain: task.prospectDomain
    }))
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
