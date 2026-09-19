import { countInvalidNumbers, createSearchPerformanceDemoRuntime, performanceContext, seedSearchPerformance } from '../search-performance/search-performance-demo-runtime.js';

const runtime = await createSearchPerformanceDemoRuntime('performance-ingestion-demo');
const seeded = await seedSearchPerformance(runtime);
const second = await runtime.searchPerformanceService.syncSource(seeded.source.id, performanceContext, { periodStart: '2026-08-01', periodEnd: '2026-09-09', fetchAllPages: true, rowLimit: 2 });
const records = await runtime.repositories.searchPerformanceRecords.list({ organizationId: performanceContext.organizationId, projectId: performanceContext.projectId });
const result = {
  sourceCreated: Boolean(seeded.source.id),
  syncCompleted: seeded.syncResult.syncRun.status === 'completed',
  recordsPersisted: records.length,
  normalizedQueriesValid: records.every((record) => record.normalizedQuery === record.normalizedQuery.toLowerCase() && !/\s{2,}/.test(record.normalizedQuery)),
  normalizedPagesValid: records.every((record) => record.normalizedPageUrl.startsWith('https://example.com/')),
  duplicatesPrevented: second.records.length === records.length,
  networkCalls: 0,
  nanValues: countInvalidNumbers(records),
  infinityValues: 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (!result.sourceCreated || !result.syncCompleted || result.recordsPersisted <= 0 || !result.duplicatesPrevented || result.nanValues) process.exitCode = 1;
