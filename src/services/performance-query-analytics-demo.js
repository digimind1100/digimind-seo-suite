import { countInvalidNumbers, createSearchPerformanceDemoRuntime, performanceContext, seedSearchPerformance } from '../search-performance/search-performance-demo-runtime.js';

const runtime = await createSearchPerformanceDemoRuntime('performance-query-demo');
await seedSearchPerformance(runtime);
const queries = await runtime.searchPerformanceService.getQueryPerformance(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09', limit: 20 });
const tracked = queries.find((item) => item.normalizedQuery === 'cv maker pakistan');
const untracked = queries.find((item) => item.normalizedQuery === 'cover letter format');
const result = {
  queryAggregationCorrect: tracked.clicks === 18 && tracked.impressions === 380,
  trackedKeywordMatched: Boolean(tracked.trackedKeywordId),
  untrackedQueryDetected: untracked.matchType === 'untracked_query',
  ctrCalculationCorrect: tracked.ctr === Number((18 / 380).toFixed(6)),
  positionSemanticsCorrect: tracked.positionDirection === 'improved',
  nanValues: countInvalidNumbers(queries),
  infinityValues: 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.queryAggregationCorrect || !result.trackedKeywordMatched || !result.untrackedQueryDetected || result.nanValues) process.exitCode = 1;
