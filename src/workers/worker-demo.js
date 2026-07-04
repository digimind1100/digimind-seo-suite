import { TaskRepository } from '../data/task-repository.js';
import { TaskService } from '../services/task-service.js';
import { PlanningWorker } from './planning-worker.js';
import { DiscoveryWorker } from './discovery-worker.js';
import { ReportingWorker } from './reporting-worker.js';
import { WorkerRegistry } from './worker-registry.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, rm } from 'node:fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runDemo() {
  const storageDir = path.join(__dirname, '../../data/demo-workers');
  await rm(storageDir, { recursive: true, force: true });
  await mkdir(storageDir, { recursive: true });

  const repository = new TaskRepository({ filePath: path.join(storageDir, 'tasks.csv') });
  const taskService = new TaskService({ repository });
  const registry = new WorkerRegistry();

  registry.register(new PlanningWorker());
  registry.register(new DiscoveryWorker());
  registry.register(new ReportingWorker());

  console.log('Generate Tasks');
  const tasks = [
    { projectId: 'project-1', workflowId: 'workflow-1', title: 'Draft keyword plan', description: 'Plan target keywords.', category: 'planning', priority: 'high', assignedRole: 'manager', estimatedHours: 2, dueDate: '2026-07-10', dependencies: [], sourceAgent: 'planner' },
    { projectId: 'project-1', workflowId: 'workflow-1', title: 'Compile discovery list', description: 'Prepare discovery opportunities.', category: 'discovery', priority: 'medium', assignedRole: 'editor', estimatedHours: 3, dueDate: '2026-07-11', dependencies: [], sourceAgent: 'discovery' },
    { projectId: 'project-1', workflowId: 'workflow-1', title: 'Create reporting summary', description: 'Prepare weekly reporting.', category: 'reporting', priority: 'low', assignedRole: 'manager', estimatedHours: 1, dueDate: '2026-07-12', dependencies: [], sourceAgent: 'reporting' }
  ];

  const createdTasks = await taskService.createTasks(tasks);
  console.log(`Created ${createdTasks.count} tasks.`);

  console.log('Find Worker');
  const planningWorker = registry.findWorkerByCategory('planning');
  console.log(`Found worker: ${planningWorker.workerName}`);

  console.log('Execute');
  const firstDispatch = await taskService.dispatchTask(createdTasks.tasks[0], registry, { runId: 'worker-demo' });
  const secondDispatch = await taskService.dispatchTask(createdTasks.tasks[1], registry, { runId: 'worker-demo' });
  const thirdDispatch = await taskService.dispatchTask(createdTasks.tasks[2], registry, { runId: 'worker-demo' });

  console.log('Return Result');
  console.log(JSON.stringify({
    first: firstDispatch.result,
    second: secondDispatch.result,
    third: thirdDispatch.result
  }, null, 2));

  console.log('Print Summary');
  console.log(`Dispatched tasks: ${[firstDispatch.task.id, secondDispatch.task.id, thirdDispatch.task.id].length}`);
  console.log(`Worker registry size: ${registry.listWorkers().length}`);
}

runDemo().catch((error) => {
  console.error('Worker demo failed:', error.message);
  process.exitCode = 1;
});
