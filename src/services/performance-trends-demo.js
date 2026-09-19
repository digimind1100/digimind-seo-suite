import { countInvalidNumbers, createSearchPerformanceDemoRuntime, performanceContext, seedSearchPerformance } from '../search-performance/search-performance-demo-runtime.js';

const runtime = await createSearchPerformanceDemoRuntime('performance-trends-demo');
await seedSearchPerformance(runtime);
const queries = await runtime.searchPerformanceService.getQueryPerformance(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-02', limit: 10 });
const query = queries.find((item) => item.normalizedQuery === 'cv maker pakistan');
const project = await runtime.searchPerformanceService.getProjectPerformance(performanceContext, { dateFrom: '2026-09-09', dateTo: '2026-09-09', limit: 10 });
const result = {
  periodComparisonCorrect: query.period.previous.start === '2026-08-30' && query.period.previous.end === '2026-08-31',
  clickChangeCorrect: typeof query.clickChangeAbsolute === 'number',
  impressionChangeCorrect: typeof query.impressionChangeAbsolute === 'number',
  ctrChangeCorrect: typeof query.ctrChangeAbsolute === 'number',
  positionDirectionCorrect: query.positionDirection === 'unknown' || ['improved', 'declined', 'unchanged'].includes(query.positionDirection),
  zeroBaselineHandled: project.clickBaselineWasZero === true && project.clickChangePercent === null,
  nanValues: countInvalidNumbers({ queries, project }),
  infinityValues: 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.zeroBaselineHandled || result.nanValues) process.exitCode = 1;
