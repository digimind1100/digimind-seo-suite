import { TaskRepository } from '../data/task-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { TaskService } from './task-service.js';
import { ApprovalService } from './approval-service.js';
import { AccessControlService } from './access-control-service.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { DiscoveryWorker } from '../workers/discovery-worker.js';
import { ReportingWorker } from '../workers/reporting-worker.js';
import { BaseWorker } from '../workers/base-worker.js';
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
  registry.register(new BaseWorker({ workerName: 'OutreachWorker', supportedTaskCategories: ['outreach'] }));
  registry.register(new BaseWorker({ workerName: 'GuestPostWorker', supportedTaskCategories: ['guest_post'] }));

  console.log('Create sample tasks including discovery, reporting, outreach, and guest_post.');
  const createdTasks = await taskService.createTasks([
    { projectId: 'project-1', workflowId: 'workflow-approval', title: 'Review discovery list', description: 'Review discovered opportunities.', category: 'discovery', priority: 'medium', assignedRole: 'editor', estimatedHours: 2, dueDate: '2026-07-13', dependencies: [], sourceAgent: 'discovery' },
    { projectId: 'project-1', workflowId: 'workflow-approval', title: 'Generate weekly report', description: 'Create a reporting summary.', category: 'reporting', priority: 'medium', assignedRole: 'manager', estimatedHours: 1, dueDate: '2026-07-12', dependencies: [], sourceAgent: 'reporting' },
    { projectId: 'project-1', workflowId: 'workflow-approval', title: 'Send outreach email', description: 'Reach out to a prospect.', category: 'outreach', priority: 'high', assignedRole: 'manager', estimatedHours: 2, dueDate: '2026-07-10', dependencies: [], sourceAgent: 'outreach' },
    { projectId: 'project-1', workflowId: 'workflow-approval', title: 'Draft guest post pitch', description: 'Prepare a guest post pitch.', category: 'guest_post', priority: 'high', assignedRole: 'manager', estimatedHours: 3, dueDate: '2026-07-11', dependencies: [], sourceAgent: 'outreach' }
  ]);

  console.log('Dispatch tasks before approval.');
  const initialResults = [];
  for (const task of createdTasks.tasks) {
    initialResults.push(await taskService.dispatchTask(task, registry, { runId: 'approval-demo' }));
  }

  const approvalRequests = await approvalService.listApprovalRequests();
  const outreachResult = initialResults.find((result) => result.task.category === 'outreach');
  const guestPostResult = initialResults.find((result) => result.task.category === 'guest_post');
  const approvedRequest = await approvalService.approveRequest(outreachResult.approvalRequest.id, { role: 'owner', decisionNote: 'Approved for demo execution.' });
  const rejectedRequest = await approvalService.rejectRequest(guestPostResult.approvalRequest.id, { role: 'owner', decisionNote: 'Rejected for demo execution.' });
  const approvedExecution = await taskService.dispatchTask(outreachResult.task, registry, { runId: 'approval-demo-approved' });
  const rejectedExecution = await taskService.dispatchTask(guestPostResult.task, registry, { runId: 'approval-demo-rejected' });
  const finalResults = [...initialResults.filter((result) => !result.pendingApproval), approvedExecution, rejectedExecution];
  const finalTasks = await taskService.listTasks();
  const finalApprovals = await approvalService.listApprovalRequests();

  console.log(JSON.stringify({
    executedTasks: finalTasks.tasks.filter((task) => task.status === 'completed').map((task) => task.id),
    waitingApprovalTasks: finalTasks.tasks.filter((task) => task.status === 'waiting_approval').map((task) => task.id),
    approvedTasks: finalApprovals.requests.filter((request) => request.status === 'approved').map((request) => request.payload.taskId),
    rejectedTasks: finalApprovals.requests.filter((request) => request.status === 'rejected').map((request) => request.payload.taskId),
    workerResults: finalResults.filter((result) => result.worker).map((result) => result.result),
    approvalResults: {
      created: approvalRequests.requests,
      approved: approvedRequest.request,
      rejected: rejectedRequest.request
    },
    warnings: rejectedExecution.blocked ? [rejectedExecution.result.message] : [],
    errors: []
  }, null, 2));
}

runDemo().catch((error) => {
  console.error('Task approval demo failed:', error.message);
  process.exitCode = 1;
});
