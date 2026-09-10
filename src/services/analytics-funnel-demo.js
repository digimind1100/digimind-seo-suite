import { analyticsContext, createAnalyticsDemoRuntime, hasInvalidNumbers } from './analytics-demo-runtime.js';

const runtime = await createAnalyticsDemoRuntime('analytics-funnel-demo');
const funnel = await runtime.analyticsService.getSeoOperationsFunnel(analyticsContext, {});
const result = {
  funnelStagesCorrect: funnel.discovered === 4 && funnel.qualified === 1 && funnel.tasksCreated === 3 && funnel.approvalsRequested === 2 && funnel.approved === 1 && funnel.executed === 1 && funnel.completed === 1,
  conversionRatesValid: Object.values(funnel.conversionRates).every((value) => Number.isFinite(value) && value >= 0),
  nanValues: hasInvalidNumbers(funnel) ? 1 : 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.funnelStagesCorrect || !result.conversionRatesValid || result.nanValues) process.exitCode = 1;
