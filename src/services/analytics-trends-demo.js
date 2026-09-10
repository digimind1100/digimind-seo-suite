import { createAnalyticsDemoRuntime, hasInvalidNumbers } from './analytics-demo-runtime.js';

const runtime = await createAnalyticsDemoRuntime('analytics-trends-demo', { seed: false });
await runtime.repositories.organizations.create({ id: 'analytics-org-a', name: 'Org', slug: 'trend-org', status: 'active' });
await runtime.repositories.projects.createProject({ id: 'analytics-project-a', organizationId: 'analytics-org-a', domain: 'trend.example', status: 'active' });
await runtime.repositories.tasks.createTask({ id: 'current-task', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', title: 'current', status: 'completed', createdAt: '2026-09-10T10:00:00.000Z', updatedAt: '2026-09-10T10:00:00.000Z' });
await runtime.repositories.tasks.createTask({ id: 'previous-task', organizationId: 'analytics-org-a', projectId: 'analytics-project-a', title: 'previous', status: 'completed', createdAt: '2026-09-09T10:00:00.000Z', updatedAt: '2026-09-09T10:00:00.000Z' });
const trend = await runtime.analyticsService.getTrend('tasks_completed', { system: true, organizationId: 'analytics-org-a', projectId: 'analytics-project-a' }, { period: 'today' });
const zero = await runtime.analyticsService.getTrend('failed_jobs', { system: true, organizationId: 'analytics-org-a', projectId: 'analytics-project-a' }, { period: 'today' });
const result = {
  trendCalculationsCorrect: trend.value === 1 && trend.previousValue === 1 && trend.direction === 'flat',
  zeroBaselineHandled: zero.percentageChange === 0 && zero.direction === 'flat',
  nanValues: hasInvalidNumbers({ trend, zero }) ? 1 : 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.trendCalculationsCorrect || !result.zeroBaselineHandled || result.nanValues) process.exitCode = 1;
