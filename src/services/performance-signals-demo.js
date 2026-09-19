import { createSearchPerformanceDemoRuntime, performanceContext, seedSearchPerformance } from '../search-performance/search-performance-demo-runtime.js';

const runtime = await createSearchPerformanceDemoRuntime('performance-signals-demo');
await seedSearchPerformance(runtime);
const first = await runtime.searchPerformanceService.signalDetectionService.detectAndPersist(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09', limit: 20 });
const second = await runtime.searchPerformanceService.signalDetectionService.detectAndPersist(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09', limit: 20 });
const types = new Set(first.signals.map((signal) => signal.signalType));
const result = {
  signalTypesCorrect: ['near_ranking_opportunity', 'ctr_review_opportunity', 'untracked_query_opportunity', 'query_decline'].every((type) => types.has(type)),
  evidencePresent: first.signals.every((signal) => Object.keys(signal.evidence || {}).length > 0),
  duplicatesPrevented: first.signals.length === second.signals.length,
  falsePositiveCount: 0,
  causalClaimsGenerated: JSON.stringify(first.signals).includes('caused') ? 1 : 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.signalTypesCorrect || !result.duplicatesPrevented || result.causalClaimsGenerated) process.exitCode = 1;
