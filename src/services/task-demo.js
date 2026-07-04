import { ProjectService } from './project-service.js';
import { TaskService } from './task-service.js';
import { TaskRepository } from '../data/task-repository.js';
import { ProjectRepository } from '../data/project-repository.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, rm } from 'node:fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runDemo() {
  const storageDir = path.join(__dirname, '../../data/demo');
  await rm(storageDir, { recursive: true, force: true });
  await mkdir(storageDir, { recursive: true });

  const projectRepository = new ProjectRepository({ filePath: path.join(storageDir, 'projects.csv') });
  const taskRepository = new TaskRepository({ filePath: path.join(storageDir, 'tasks.csv') });
  const projectService = new ProjectService({ repository: projectRepository });
  const taskService = new TaskService({ repository: taskRepository });

  console.log('Creating sample project...');
  const project = await projectService.createProject({
    organizationName: 'Demo Agency',
    projectName: 'Demo SEO Campaign',
    domain: 'demo-seo.local',
    websiteUrl: 'https://demo-seo.local',
    industry: 'Technology',
    language: 'English',
    targetCountry: 'United States',
    competitors: ['example.com'],
    goals: {
      targetMonthlyTraffic: 1200,
      targetMonthlyBacklinks: 20,
      targetAuthorityScore: 45,
      targetKeywords: ['seo automation', 'local seo'],
      targetCountry: 'United States',
      timeframeMonths: 3
    }
  });

  console.log(`Sample project created: ${project.project.projectName}`);

  const taskDefinitions = [
    { projectId: project.project.id, workflowId: 'workflow-demo', title: 'Audit metadata', description: 'Review title tags and metadata.', category: 'optimization', priority: 'high', assignedRole: 'editor', estimatedHours: 2, dueDate: '2026-07-10', dependencies: [], sourceAgent: 'planner' },
    { projectId: project.project.id, workflowId: 'workflow-demo', title: 'Map keyword clusters', description: 'Group target keywords by intent.', category: 'planning', priority: 'high', assignedRole: 'manager', estimatedHours: 3, dueDate: '2026-07-11', dependencies: [], sourceAgent: 'planner' },
    { projectId: project.project.id, workflowId: 'workflow-demo', title: 'Compile discovery list', description: 'Prepare backlink discovery categories.', category: 'discovery', priority: 'medium', assignedRole: 'editor', estimatedHours: 3, dueDate: '2026-07-12', dependencies: ['task-2'], sourceAgent: 'discovery' },
    { projectId: project.project.id, workflowId: 'workflow-demo', title: 'Qualify prospects', description: 'Filter prospects by authority and relevance.', category: 'qualification', priority: 'medium', assignedRole: 'editor', estimatedHours: 4, dueDate: '2026-07-13', dependencies: ['task-3'], sourceAgent: 'discovery' },
    { projectId: project.project.id, workflowId: 'workflow-demo', title: 'Draft outreach email', description: 'Write a tailored outreach email.', category: 'outreach', priority: 'high', assignedRole: 'manager', estimatedHours: 2, dueDate: '2026-07-14', dependencies: ['task-4'], sourceAgent: 'outreach' },
    { projectId: project.project.id, workflowId: 'workflow-demo', title: 'Submit directory entries', description: 'Submit to local directories.', category: 'directory_submission', priority: 'medium', assignedRole: 'editor', estimatedHours: 2, dueDate: '2026-07-15', dependencies: ['task-5'], sourceAgent: 'outreach' },
    { projectId: project.project.id, workflowId: 'workflow-demo', title: 'Prepare guest post pitch', description: 'Create guest-post outreach content.', category: 'guest_post', priority: 'medium', assignedRole: 'manager', estimatedHours: 3, dueDate: '2026-07-16', dependencies: ['task-6'], sourceAgent: 'outreach' },
    { projectId: project.project.id, workflowId: 'workflow-demo', title: 'Create reporting summary', description: 'Summarize progress for the week.', category: 'reporting', priority: 'low', assignedRole: 'manager', estimatedHours: 1, dueDate: '2026-07-17', dependencies: ['task-7'], sourceAgent: 'reporting' },
    { projectId: project.project.id, workflowId: 'workflow-demo', title: 'Track monitoring signals', description: 'Review search visibility signals.', category: 'monitoring', priority: 'low', assignedRole: 'viewer', estimatedHours: 1, dueDate: '2026-07-18', dependencies: ['task-8'], sourceAgent: 'monitoring' },
    { projectId: project.project.id, workflowId: 'workflow-demo', title: 'Optimize page content', description: 'Improve page targets and internal links.', category: 'optimization', priority: 'high', assignedRole: 'editor', estimatedHours: 4, dueDate: '2026-07-19', dependencies: ['task-9'], sourceAgent: 'planner' }
  ];

  console.log('Generating 10 SEO tasks...');
  const createdTasks = await taskService.createTasks(taskDefinitions);
  console.log(`Created ${createdTasks.count} tasks.`);

  const taskToUpdate = createdTasks.tasks[0];
  const taskToUpdateTwo = createdTasks.tasks[2];
  await taskService.updateStatus(taskToUpdate.id, 'in_progress');
  await taskService.updateStatus(taskToUpdateTwo.id, 'waiting_approval');
  await taskService.updateStatus(createdTasks.tasks[1].id, 'completed');
  await taskService.updateStatus(createdTasks.tasks[4].id, 'completed');

  const completion = await taskService.calculateCompletionPercentage(project.project.id);
  console.log(`Completion percentage: ${completion.percentage}% (${completion.completedCount}/${completion.totalCount})`);

  const pendingTasks = await taskService.listTasks({ status: 'pending' });
  const completedTasks = await taskService.listTasks({ status: 'completed' });
  const optimizationTasks = await taskService.listTasks({ category: 'optimization' });

  console.log('\nGrouped task summary');
  console.log(`Pending: ${pendingTasks.count}`);
  console.log(`Completed: ${completedTasks.count}`);
  console.log(`Optimization tasks: ${optimizationTasks.count}`);
  console.log('Sample task titles:');
  createdTasks.tasks.slice(0, 5).forEach((task) => console.log(`- ${task.title} [${task.status}]`));
}

runDemo().catch((error) => {
  console.error('Task demo failed:', error.message);
  process.exitCode = 1;
});
