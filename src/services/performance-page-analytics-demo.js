import { createSearchPerformanceDemoRuntime, performanceContext, seedSearchPerformance } from '../search-performance/search-performance-demo-runtime.js';

const runtime = await createSearchPerformanceDemoRuntime('performance-page-demo');
const seeded = await seedSearchPerformance(runtime);
const pages = await runtime.searchPerformanceService.getPagePerformance(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09', limit: 10 });
const page = pages.find((item) => item.projectPageId === seeded.page.id);
const result = {
  pageMatched: Boolean(page),
  multipleQueriesAggregated: page.queryCount >= 3,
  projectPageLinked: page.projectPageId === seeded.page.id,
  contentItemLinked: page.contentItemId === seeded.mapped.id,
  metricsCorrect: page.clicks === 26 && page.impressions === 630,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.pageMatched || !result.contentItemLinked || !result.metricsCorrect) process.exitCode = 1;
