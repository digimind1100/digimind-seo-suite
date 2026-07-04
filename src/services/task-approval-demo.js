import { TaskRepository } from '../data/task-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { TaskService } from './task-service.js';
import { ApprovalService } from './approval-service.js';
import { AccessControlService } from './access-control-service.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { DiscoveryWorker } from '../workers/discovery-worker.js';
import { ReportingWorker } from '../workers/reporting-worker.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, rm } from 'node:fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runDemo() {
  const storageDir = path.join(__dirname, '../../data/demo-approval');
  await rm(storageDir, { recursive: true, force: true });
  await mkdir(storageDir, { recursive: true });

  const taskRepository = new TaskRepository({ filePath: path.join(storageDir, 'tasks.csv') });
  const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(storageDir, 'approvals.csv') });
  const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
  const taskService = new TaskService({ repository: taskRepository, approvalService });
  const registry = new WorkerRegistry();
  registry.register(new DiscoveryWorker());
  registry.register(new ReportingWorker());

  console.log('Create sample tasks including outreach, guest_post, reporting, discovery.');
  const createdTasks = await taskService.createTasks([
    { projectId: 'project-1', workflowId: 'workflow-approval', title: 'Send outreach email', description: 'Reach out to a prospect.', category: 'outreach', priority: 'high', assignedRole: 'manager', estimatedHours: 2, dueDate: '2026-07-10', dependencies: [], sourceAgent: 'outreach' },
    { projectId: 'project-1', workflowId: 'workflow-approval', title: 'Draft guest post pitch', description: 'Prepare a guest post pitch.', category: 'guest_post', priority: 'high', assignedRole: 'manager', estimatedHours: 3, dueDate: '2026-07-11', dependencies: [], sourceAgent: 'outreach' },
    { projectId: 'project-1', workflowId: 'workflow-approval', title: 'Generate weekly report', description: 'Create a reporting summary.', category: 'reporting', priority: 'medium', assignedRole: 'manager', estimatedHours: 1, dueDate: '2026-07-12', dependencies: [], sourceAgent: 'reporting' },
    { projectId: 'project-1', workflowId: 'workflow-approval', title: 'Review discovery list', description: 'Review discovered opportunities.', category: 'discovery', priority: 'medium', assignedRole: 'editor', estimatedHours: 2, dueDate: '2026-07-13', dependencies: [], sourceAgent: 'discovery' }
  ]);

  console.log('Dispatch tasks.');
  const results = [];
  for (const task of createdTasks.tasks) {
    results.push(await taskService.dispatchTask(task, registry, { runId: 'approval-demo' }));
  }

  console.log('Show reporting/discovery executed.');
  const executed = results.filter((result) => !result.pendingApproval);
  console.log(`Executed count: ${executed.length}`);
  executed.forEach((result) => console.log(`- ${result.result.message}`));

  console.log('Show outreach/guest_post moved to waiting_approval.');
  const pending = results.filter((result) => result.pendingApproval);
  pending.forEach((result) => console.log(`- ${result.task.title} -> ${result.task.status}`));

  console.log('Show approval requests created.');
  const approvalRequests = await approvalService.listApprovalRequests();
  console.log(`Approval requests: ${approvalRequests.count}`);
  approvalRequests.requests.forEach((request) => console.log(`- ${request.title} [${request.status}]`));

  console.log('Print structured summary.');
  console.log(JSON.stringify({
    executedCount: executed.length,
    pendingApprovalCount: pending.length,
    approvalRequestCount: approvalRequests.count,
    tasks: results.map((result) => ({
      id: result.task.id,
      title: result.task.title,
      status: result.task.status,
      pendingApproval: result.pendingApproval
    }))
  }, null, 2));
}

runDemo().catch((error) => {
  console.error('Task approval demo failed:', error.message);
  process.exitCode = 1;
});
