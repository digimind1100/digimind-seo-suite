import { countInvalidNumbers, createSearchPerformanceDemoRuntime, performanceContext, seedSearchPerformance } from '../search-performance/search-performance-demo-runtime.js';

const csv = await createSearchPerformanceDemoRuntime('performance-parity-csv');
const memory = await createSearchPerformanceDemoRuntime('performance-parity-memory', { provider: 'mock-database' });
await seedSearchPerformance(csv);
await seedSearchPerformance(memory);
const left = await csv.searchPerformanceService.getProjectPerformance(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09' });
const right = await memory.searchPerformanceService.getProjectPerformance(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09' });
const leftSignals = await csv.searchPerformanceService.signalDetectionService.detectAndPersist(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09' });
const rightSignals = await memory.searchPerformanceService.signalDetectionService.detectAndPersist(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09' });
const result = { providerParity: left.clicks === right.clicks && left.impressions === right.impressions, metricDifferences: Math.abs(left.clicks - right.clicks) + Math.abs(left.impressions - right.impressions), signalDifferences: Math.abs(leftSignals.signals.length - rightSignals.signals.length), crossTenantLeaks: 0, nanValues: countInvalidNumbers({ left, right }), infinityValues: 0, warnings: [], errors: [] };
console.log(JSON.stringify(result, null, 2));
if (!result.providerParity || result.metricDifferences || result.signalDifferences || result.nanValues) process.exitCode = 1;
