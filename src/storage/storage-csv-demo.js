import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { CsvStorageProvider } from './csv-storage-provider.js';
import { StorageHealthService } from './storage-health-service.js';
import { createExecutionRecordModel } from '../models/execution-record.js';
import { createOperationalRun } from '../models/operational-run.js';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-storage-csv-'));
try {
  const provider = new CsvStorageProvider({ dataDirectory: tempDir });
  await provider.connect();
  const project = await provider.getRepository('projects').createProject({ id: 'storage-project-1', organizationName: 'Storage Demo', projectName: 'Storage Demo Project', domain: 'storage.demo', websiteUrl: 'https://storage.demo', industry: 'SEO', language: 'English', targetCountry: 'US', status: 'active', goals: null });
  const prospect = await provider.getRepository('prospects').createProspect({ id: 'storage-prospect-1', projectId: project.id, domain: 'prospect.demo', category: 'resource_page' });
  const task = await provider.getRepository('tasks').createTask({ id: 'storage-task-1', projectId: project.id, workflowId: 'storage-workflow', title: 'Storage task', description: 'Storage task', category: 'planning', priority: 'low', status: 'pending', dependencies: [] });
  const approval = await provider.getRepository('approvals').create({ id: 'storage-approval-1', projectId: project.id, status: 'pending', payload: { taskId: task.id } });
  const execution = await provider.getRepository('executions').create(createExecutionRecordModel({ id: 'storage-execution-1', projectId: project.id, taskId: task.id, executionStatus: 'blocked', approvalStatus: 'pending', resultData: {} }));
  const run = await provider.getRepository('operationalRuns').create(createOperationalRun({ id: 'storage-run-1', projectId: project.id, status: 'pending' }));
  const health = await new StorageHealthService({ provider }).getHealth();
  const counts = { projects: (await provider.getRepository('projects').listProjects({ projectId: project.id })).length, prospects: (await provider.getRepository('prospects').listProspects({ projectId: project.id })).length, tasks: (await provider.getRepository('tasks').listTasks({ projectId: project.id })).length, approvals: (await provider.getRepository('approvals').list({ projectId: project.id })).length, executions: (await provider.getRepository('executions').list({ projectId: project.id })).length, operationalRuns: (await provider.getRepository('operationalRuns').list({ projectId: project.id })).length };
  const result = { provider: provider.name, health, ids: [project.id, prospect.id, task.id, approval.id, execution.id, run.id], counts, warnings: [], errors: [] };
  console.log(JSON.stringify(result, null, 2));
  if (Object.values(counts).some((count) => count !== 1)) process.exitCode = 1;
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
