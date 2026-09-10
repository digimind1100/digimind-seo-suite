import { MockDatabaseStorageProvider } from '../storage/mock-database-storage-provider.js';
import { analyticsContext, createAnalyticsDemoRuntime, hasInvalidNumbers, seedAnalyticsFixture } from './analytics-demo-runtime.js';

function memoryRepositories() {
  const provider = new MockDatabaseStorageProvider();
  return {
    organizations: provider.getRepository('organizations'),
    users: provider.getRepository('users'),
    memberships: provider.getRepository('memberships'),
    projects: provider.getRepository('projects'),
    prospects: provider.getRepository('prospects'),
    tasks: provider.getRepository('tasks'),
    approvals: provider.getRepository('approvals'),
    executions: provider.getRepository('executions'),
    operationalRuns: provider.getRepository('operationalRuns'),
    auditEvents: provider.getRepository('auditEvents'),
    jobs: provider.getRepository('jobs'),
    domainEvents: provider.getRepository('domainEvents'),
    notifications: provider.getRepository('notifications'),
    notificationPreferences: provider.getRepository('notificationPreferences'),
    reportSnapshots: provider.getRepository('reportSnapshots')
  };
}

const csv = await createAnalyticsDemoRuntime('analytics-storage-parity-csv');
const memoryRepos = memoryRepositories();
await seedAnalyticsFixture(memoryRepos);
const memory = await createAnalyticsDemoRuntime('analytics-storage-parity-memory', { repositories: memoryRepos, seed: false });
const csvMetrics = await csv.analyticsService.getProjectOverview(analyticsContext, {});
const memoryMetrics = await memory.analyticsService.getProjectOverview(analyticsContext, {});
const differences = ['prospects', 'tasks', 'approvals', 'jobs', 'executions', 'workflows', 'notifications'].filter((key) => JSON.stringify(csvMetrics[key]) !== JSON.stringify(memoryMetrics[key]));
const result = {
  providerParity: differences.length === 0,
  metricDifferences: differences.length,
  crossTenantLeaks: csvMetrics.prospects.total === 4 && memoryMetrics.prospects.total === 4 ? 0 : 1,
  nanValues: hasInvalidNumbers({ csvMetrics, memoryMetrics }) ? 1 : 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.providerParity || result.metricDifferences || result.crossTenantLeaks || result.nanValues) process.exitCode = 1;
