import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { CsvStorageProvider } from './csv-storage-provider.js';
import { MockDatabaseStorageProvider } from './mock-database-storage-provider.js';

async function runProvider(provider) {
  const organizations = provider.getRepository('organizations');
  const users = provider.getRepository('users');
  const memberships = provider.getRepository('organizationMemberships');
  const projects = provider.getRepository('projects');
  const tasks = provider.getRepository('tasks');

  await organizations.create({ id: 'parity-org-a', name: 'Parity Org A', slug: 'parity-org-a', status: 'active' });
  await organizations.create({ id: 'parity-org-b', name: 'Parity Org B', slug: 'parity-org-b', status: 'active' });
  await users.create({ id: 'parity-user-a', email: 'parity-a@example.com', displayName: 'Parity A', status: 'active' });
  await memberships.create({ id: 'parity-membership-a', organizationId: 'parity-org-a', userId: 'parity-user-a', role: 'owner', status: 'active' });
  await projects.createProject({ id: 'parity-project-a', organizationId: 'parity-org-a', organizationName: 'Parity Org A', projectName: 'Parity A', domain: 'parity-a.example', websiteUrl: 'https://parity-a.example', industry: 'SEO', language: 'en', targetCountry: 'US', competitors: [], goals: null });
  await projects.createProject({ id: 'parity-project-b', organizationId: 'parity-org-b', organizationName: 'Parity Org B', projectName: 'Parity B', domain: 'parity-b.example', websiteUrl: 'https://parity-b.example', industry: 'SEO', language: 'en', targetCountry: 'US', competitors: [], goals: null });
  await tasks.createTask({ id: 'parity-task-a', organizationId: 'parity-org-a', projectId: 'parity-project-a', workflowId: 'parity-workflow', title: 'Parity task', description: 'Parity task', category: 'planning', priority: 'medium', assignedRole: 'owner', estimatedHours: 1, sourceAgent: 'demo', dependencies: [] });
  await tasks.createTask({ id: 'parity-task-b', organizationId: 'parity-org-b', projectId: 'parity-project-b', workflowId: 'parity-workflow', title: 'Parity task B', description: 'Parity task B', category: 'planning', priority: 'medium', assignedRole: 'owner', estimatedHours: 1, sourceAgent: 'demo', dependencies: [] });

  const scopedProjects = await projects.listProjects({ organizationId: 'parity-org-a' });
  const scopedTasks = await tasks.listTasks({ organizationId: 'parity-org-a', projectId: 'parity-project-a' });
  const leaks = scopedProjects.filter((project) => project.organizationId !== 'parity-org-a').length
    + scopedTasks.filter((task) => task.organizationId !== 'parity-org-a' || task.projectId !== 'parity-project-a').length;

  return {
    provider: provider.name,
    ids: {
      project: scopedProjects[0]?.id,
      task: scopedTasks[0]?.id
    },
    shapes: {
      projectCompetitorsArray: Array.isArray(scopedProjects[0]?.competitors),
      taskDependenciesArray: Array.isArray(scopedTasks[0]?.dependencies)
    },
    crossTenantLeaks: leaks
  };
}

const tempDir = path.join(os.tmpdir(), `digimind-parity-${Date.now()}`);
await rm(tempDir, { recursive: true, force: true });
await mkdir(tempDir, { recursive: true });

const warnings = [];
const errors = [];
const csv = new CsvStorageProvider({ dataDirectory: path.join(tempDir, 'csv') });
const mock = new MockDatabaseStorageProvider();
const results = [await runProvider(csv), await runProvider(mock)];
const providerParity = results.every((result) => result.ids.project === 'parity-project-a'
  && result.ids.task === 'parity-task-a'
  && result.shapes.projectCompetitorsArray
  && result.shapes.taskDependenciesArray);
const crossTenantLeaks = results.reduce((sum, result) => sum + result.crossTenantLeaks, 0);

if (!providerParity) errors.push('Provider parity failed.');
if (crossTenantLeaks > 0) errors.push('Cross-tenant scoped filtering leaked records.');

console.log(JSON.stringify({ providerParity, crossTenantLeaks, results, warnings, errors }, null, 2));
process.exitCode = errors.length > 0 || warnings.length > 0 ? 1 : 0;
