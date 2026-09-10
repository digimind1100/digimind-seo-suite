import { analyticsContext, createAnalyticsDemoRuntime, hasInvalidNumbers } from './analytics-demo-runtime.js';

const runtime = await createAnalyticsDemoRuntime('analytics-project-demo');
const metrics = await runtime.analyticsService.getProjectOverview(analyticsContext, {});
const result = {
  projectMetricsCorrect: metrics.prospects.total === 4 && metrics.tasks.total === 3 && metrics.approvals.total === 2 && metrics.jobs.total === 2 && metrics.executions.total === 2 && metrics.workflows.total === 2 && metrics.notifications.total === 1,
  ratesValid: metrics.funnel.conversionRates.discoveredToQualifiedRate >= 0,
  nanValues: hasInvalidNumbers(metrics) ? 1 : 0,
  crossTenantLeaks: metrics.prospects.total === 4 ? 0 : 1,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.projectMetricsCorrect || result.nanValues || result.crossTenantLeaks) process.exitCode = 1;
