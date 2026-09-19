import assert from 'node:assert/strict';
import test from 'node:test';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { createSearchPerformanceRecord, normalizePerformanceQuery, performanceFreshness, positionChange, safeCtr } from '../models/search-performance.js';
import { MONGO_INDEX_DEFINITIONS } from '../storage/mongo-index-manager.js';
import { SearchPerformanceProviderRegistry } from '../search-performance/search-performance-provider-registry.js';
import { MockSearchPerformanceProvider } from '../search-performance/mock-search-performance-provider.js';
import { SearchPerformanceChangeDetectionService, SearchPerformanceSyncProcessor } from './search-performance-service.js';
import { countInvalidNumbers, createSearchPerformanceDemoRuntime, performanceContext, seedSearchPerformance } from '../search-performance/search-performance-demo-runtime.js';

test('SearchPerformanceProvider contract and mock provider support pagination, partial data, and failure', async () => {
  const registry = new SearchPerformanceProviderRegistry({ providers: [new MockSearchPerformanceProvider({ pageSize: 1, partial: true })] });
  const result = await registry.fetch({ organizationId: 'org', projectId: 'project', sourceId: 'source', syncRunId: 'run', periodStart: '2026-09-01', periodEnd: '2026-09-03', rowLimit: 1 });
  assert.equal(result.records.length, 1);
  assert.equal(result.partial, true);
  assert.ok(result.nextPageToken);
  await assert.rejects(() => new SearchPerformanceProviderRegistry({ providers: [new MockSearchPerformanceProvider({ fail: true })] }).fetch({ organizationId: 'org', projectId: 'project', periodStart: '2026-09-01', periodEnd: '2026-09-03' }), /failure/);
});

test('SearchPerformanceRecord validates metrics, query normalization, URL normalization, and safe CTR', () => {
  const record = createSearchPerformanceRecord({ organizationId: 'org', projectId: 'project', sourceId: 'source', syncRunId: 'run', date: '2026-09-01', query: '  CV   Maker Pakistan ', pageUrl: 'HTTPS://Example.COM/cv-maker/', clicks: 1, impressions: 4, averagePosition: 9 });
  assert.equal(record.normalizedQuery, 'cv maker pakistan');
  assert.equal(normalizePerformanceQuery('  CV   Maker Pakistan '), 'cv maker pakistan');
  assert.equal(record.normalizedPageUrl, 'https://example.com/cv-maker');
  assert.equal(record.ctr, 0.25);
  assert.equal(safeCtr(0, 0), 0);
  assert.throws(() => createSearchPerformanceRecord({ organizationId: 'org', projectId: 'project', sourceId: 'source', syncRunId: 'run', date: '2026-09-01', clicks: -1 }), /Invalid clicks/);
  assert.throws(() => createSearchPerformanceRecord({ organizationId: 'org', projectId: 'project', sourceId: 'source', syncRunId: 'run', date: '2026-09-01', averagePosition: -1 }), /Missing search performance fields|Invalid average/);
});

test('ingestion creates sync runs, records observations idempotently, audits, and emits sync events', async () => {
  const runtime = await createSearchPerformanceDemoRuntime('performance-ingestion-test');
  const seeded = await seedSearchPerformance(runtime);
  const records = await runtime.repositories.searchPerformanceRecords.list({ organizationId: performanceContext.organizationId, projectId: performanceContext.projectId });
  const second = await runtime.searchPerformanceService.syncSource(seeded.source.id, performanceContext, { periodStart: '2026-08-30', periodEnd: '2026-09-09', fetchAllPages: true, rowLimit: 2 });
  assert.equal(seeded.syncResult.syncRun.status, 'completed');
  assert.equal(records.length, second.records.length);
  assert.equal(new Set(records.map((record) => record.observationKey)).size, records.length);
  assert.equal(countInvalidNumbers(records), 0);
  const events = await runtime.domainEventService.list({ organizationId: performanceContext.organizationId });
  assert.ok(events.events.some((event) => event.eventType === 'search_performance_sync_completed'));
});

test('sync failure marks run failed and does not leave false completion', async () => {
  const runtime = await createSearchPerformanceDemoRuntime('performance-failure-test', { failProvider: true });
  const seeded = await seedSearchPerformance(runtime, { sync: false });
  const result = await runtime.searchPerformanceService.syncSource(seeded.source.id, performanceContext, { periodStart: '2026-09-01', periodEnd: '2026-09-09' });
  assert.equal(result.success, false);
  assert.equal(result.syncRun.status, 'failed');
  assert.equal((await runtime.repositories.searchPerformanceRecords.count({ organizationId: performanceContext.organizationId, projectId: performanceContext.projectId })), 0);
});

test('query and page matching enforce same-project deterministic outcomes', async () => {
  const runtime = await createSearchPerformanceDemoRuntime('performance-matching-test');
  const seeded = await seedSearchPerformance(runtime);
  const queryMatch = await runtime.searchPerformanceService.queryMatchingService.match('CV Maker Pakistan', performanceContext);
  const untracked = await runtime.searchPerformanceService.queryMatchingService.match('best tool to make a cv', performanceContext);
  const pageMatch = await runtime.searchPerformanceService.pageMatchingService.match(seeded.page.normalizedUrl, performanceContext);
  const cross = await runtime.searchPerformanceService.pageMatchingService.match(seeded.page.normalizedUrl, { organizationId: 'seo-org-b', projectId: 'seo-project-b' });
  assert.equal(queryMatch.matchType, 'normalized_tracked_keyword');
  assert.equal(untracked.matchType, 'untracked_query');
  assert.equal(pageMatch.matchType, 'matched');
  assert.equal(pageMatch.contentItemId, seeded.mapped.id);
  assert.equal(cross.matchType, 'unmatched');
});

test('query/page/project read models aggregate metrics, recalculate CTR, weight position, and compare periods safely', async () => {
  const runtime = await createSearchPerformanceDemoRuntime('performance-analytics-test');
  await seedSearchPerformance(runtime);
  const queries = await runtime.searchPerformanceService.getQueryPerformance(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-02' });
  const query = queries.find((item) => item.normalizedQuery === 'cv maker pakistan');
  const pages = await runtime.searchPerformanceService.getPagePerformance(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09' });
  const project = await runtime.searchPerformanceService.getProjectPerformance(performanceContext, { dateFrom: '2026-09-09', dateTo: '2026-09-09' });
  assert.equal(query.clicks, 18);
  assert.equal(query.ctr, Number((18 / 380).toFixed(6)));
  assert.equal(query.positionDirection, 'improved');
  assert.ok(pages[0].topQueries.length <= 25);
  assert.equal(project.clickChangePercent, null);
  assert.equal(project.clickBaselineWasZero, true);
  assert.equal(countInvalidNumbers({ query, pages, project }), 0);
});

test('freshness, completeness, change detection, and position semantics are explicit', async () => {
  assert.equal(performanceFreshness({ latestPerformanceDate: '2026-09-08' }, { now: '2026-09-10T00:00:00.000Z', expectedDelayDays: 3 }), 'fresh');
  assert.equal(performanceFreshness({}, { now: '2026-09-10T00:00:00.000Z' }), 'unknown');
  assert.deepEqual(positionChange(11, 18), { positionDelta: -7, positionDirection: 'improved' });
  assert.deepEqual(positionChange(12, 7), { positionDelta: 5, positionDirection: 'declined' });
  const changes = new SearchPerformanceChangeDetectionService().detect({ clicks: 10, impressions: 100, averagePosition: 8 }, { clicks: 30, impressions: 100, averagePosition: 12 });
  assert.ok(changes.some((change) => change.changeType === 'clicks_decreased'));
  assert.ok(changes.some((change) => change.changeType === 'position_improved'));
});

test('performance signals dedupe, avoid causal claims, and convert to duplicate-safe tasks', async () => {
  const runtime = await createSearchPerformanceDemoRuntime('performance-signals-test');
  await seedSearchPerformance(runtime);
  const first = await runtime.searchPerformanceService.signalDetectionService.detectAndPersist(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09', limit: 20 });
  const second = await runtime.searchPerformanceService.signalDetectionService.detectAndPersist(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09', limit: 20 });
  assert.equal(first.signals.length, second.signals.length);
  assert.ok(first.signals.some((signal) => signal.signalType === 'untracked_query_opportunity'));
  assert.equal(JSON.stringify(first.signals).includes('caused'), false);
  await runtime.searchPerformanceService.acceptSignal(first.signals[0].id, performanceContext);
  const task = await runtime.searchPerformanceService.convertSignalToTask(first.signals[0].id, performanceContext);
  const duplicate = await runtime.searchPerformanceService.convertSignalToTask(first.signals[0].id, performanceContext);
  assert.ok(task.task.id);
  assert.equal(duplicate.duplicateTask, true);
});

test('job processor syncs performance with no network calls and canonical observation dedupe', async () => {
  const runtime = await createSearchPerformanceDemoRuntime('performance-job-test');
  const seeded = await seedSearchPerformance(runtime, { sync: false });
  const processor = new SearchPerformanceSyncProcessor({ ingestionService: runtime.searchPerformanceService });
  const registry = new JobProcessorRegistry({ processors: [processor] });
  const job = { jobType: 'search_performance_sync', payload: { sourceId: seeded.source.id, periodStart: '2026-08-30', periodEnd: '2026-09-09', fetchAllPages: true, rowLimit: 2 } };
  const first = await processor.process(job, performanceContext);
  const second = await processor.process(job, performanceContext);
  assert.ok(registry.resolve(job));
  assert.equal(first.networkCalls, 0);
  assert.equal((await runtime.repositories.searchPerformanceRecords.count({ organizationId: performanceContext.organizationId, projectId: performanceContext.projectId })), first.recordsPersisted);
  assert.equal(second.recordsPersisted, first.recordsPersisted);
});

test('tenant isolation, storage parity, Mongo foundation, and empty data are safe', async () => {
  const csv = await createSearchPerformanceDemoRuntime('performance-parity-test-csv');
  const memory = await createSearchPerformanceDemoRuntime('performance-parity-test-memory', { provider: 'mock-database' });
  const seeded = await seedSearchPerformance(csv);
  await seedSearchPerformance(memory);
  await assert.rejects(() => csv.searchPerformanceService.syncSource(seeded.source.id, { organizationId: 'seo-org-b', projectId: 'seo-project-b' }, { periodStart: '2026-09-01', periodEnd: '2026-09-09' }), /not found/);
  const left = await csv.searchPerformanceService.getProjectPerformance(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09' });
  const right = await memory.searchPerformanceService.getProjectPerformance(performanceContext, { dateFrom: '2026-09-01', dateTo: '2026-09-09' });
  const empty = await csv.searchPerformanceService.getProjectPerformance({ organizationId: 'seo-org-b', projectId: 'seo-project-b' }, { dateFrom: '2026-09-01', dateTo: '2026-09-09' });
  assert.equal(left.clicks, right.clicks);
  assert.equal(empty.clicks, 0);
  assert.equal(empty.dataCompleteness.missingData, true);
  for (const collectionName of ['search_performance_sources', 'performance_sync_runs', 'search_performance_records', 'search_performance_signals']) assert.ok(MONGO_INDEX_DEFINITIONS[collectionName]);
});
