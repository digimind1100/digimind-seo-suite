import assert from 'node:assert/strict';
import test from 'node:test';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { KeywordMetricsRefreshProcessor } from '../jobs/keyword-metrics-refresh-processor.js';
import { SerpRefreshProcessor } from '../jobs/serp-refresh-processor.js';
import { createJobModel } from '../models/job.js';
import {
  createKeywordMetricsSnapshot,
  createProjectPage,
  createSearchMarket,
  createSeoCompetitor,
  createSeoKeyword,
  createSerpSnapshot,
  deriveTrackedCompetitorResults,
  detectProjectPosition,
  freshnessStatus,
  normalizeDomain,
  normalizeKeyword,
  normalizeSerpResults,
  normalizeUrl
} from '../models/seo-intelligence.js';
import { MONGO_INDEX_DEFINITIONS } from '../storage/mongo-index-manager.js';
import { MockSearchProvider } from '../search/mock-search-provider.js';
import { SearchProviderRegistry } from '../search/search-provider-registry.js';
import { MockSeoMetricsProvider } from '../seo/mock-seo-metrics-provider.js';
import { SeoMetricsProviderRegistry } from '../seo/seo-metrics-provider-registry.js';
import { KeywordNormalizationService } from './keyword-normalization-service.js';
import { createSeoDemoRuntime, mockSerpResults, seedSeoIntelligence, seoContext } from '../seo/seo-intelligence-demo-runtime.js';

test('SearchMarket, SeoKeyword, ProjectPage, and SeoCompetitor validate and normalize deterministic identity fields', () => {
  const market = createSearchMarket({ organizationId: 'org', projectId: 'project', countryCode: 'pk', languageCode: 'EN', searchEngine: 'google', device: 'mobile' });
  const keyword = createSeoKeyword({ organizationId: 'org', projectId: 'project', keyword: ' CV   Maker ', marketId: market.id, intent: 'commercial', source: 'manual' });
  const page = createProjectPage({ organizationId: 'org', projectId: 'project', url: 'HTTPS://Example.COM/path/#frag', pageType: 'landing_page' });
  const competitor = createSeoCompetitor({ organizationId: 'org', projectId: 'project', domain: 'https://www.example.com/landing', competitorType: 'organic' });

  assert.equal(market.countryCode, 'PK');
  assert.equal(new KeywordNormalizationService().normalize(' CV   Maker '), 'cv maker');
  assert.equal(keyword.normalizedKeyword, 'cv maker');
  assert.equal(page.normalizedUrl, 'https://example.com/path');
  assert.equal(competitor.normalizedDomain, 'example.com');
  assert.equal(normalizeDomain('www.example.com/'), 'example.com');
  assert.equal(normalizeUrl('example.com/a/?b=2&a=1#x'), 'https://example.com/a?a=1&b=2');
});

test('SEO repositories prevent keyword/page/competitor duplicates and preserve scoped snapshots', async () => {
  const runtime = await createSeoDemoRuntime('seo-repository-test');
  const market = (await runtime.seoIntelligenceService.createSearchMarket({ id: 'market-test', countryCode: 'US', languageCode: 'en' }, seoContext)).market;
  await runtime.seoIntelligenceService.addKeyword({ id: 'keyword-test', keyword: 'CV Maker', marketId: market.id }, seoContext);
  await assert.rejects(() => runtime.seoIntelligenceService.addKeyword({ keyword: ' cv   maker ', marketId: market.id }, seoContext), /Duplicate/);
  await runtime.seoIntelligenceService.addProjectPage({ id: 'page-test', url: 'https://example.com/cv' }, seoContext);
  await assert.rejects(() => runtime.seoIntelligenceService.addProjectPage({ url: 'https://EXAMPLE.com/cv/' }, seoContext), /Duplicate/);
  await runtime.seoIntelligenceService.addCompetitor({ id: 'competitor-test', domain: 'https://www.competitor.com/path' }, seoContext);
  await assert.rejects(() => runtime.seoIntelligenceService.addCompetitor({ domain: 'competitor.com' }, seoContext), /Duplicate/);

  const serp = await runtime.seoIntelligenceService.recordSerpSnapshot({ id: 'serp-test', keywordId: 'keyword-test', marketId: market.id, results: mockSerpResults(), provider: 'mock' }, seoContext);
  const metrics = await runtime.seoIntelligenceService.recordKeywordMetrics({ id: 'metrics-test', keywordId: 'keyword-test', marketId: market.id, provider: 'mock', searchVolume: 100, metadata: { provenance: 'mock/test data' } }, seoContext);
  assert.equal(typeof runtime.repositories.serpSnapshots.update, 'undefined');
  assert.equal(typeof runtime.repositories.keywordMetrics.update, 'undefined');
  assert.equal((await runtime.repositories.serpSnapshots.getLatestForKeyword('keyword-test')).id, serp.snapshot.id);
  assert.equal((await runtime.repositories.keywordMetrics.getLatestForKeyword('keyword-test')).metadata.provenance, metrics.snapshot.metadata.provenance);
});

test('SERP normalization detects project position and tracked competitors without provider leakage', () => {
  const results = normalizeSerpResults(mockSerpResults());
  const position = detectProjectPosition(results, 'https://www.example.com');
  const competitors = deriveTrackedCompetitorResults(results, [{ normalizedDomain: 'competitor.com', status: 'tracked' }]);
  const snapshot = createSerpSnapshot({ organizationId: 'org', projectId: 'project', keywordId: 'keyword', marketId: 'market', query: 'cv maker', provider: 'mock', results, projectPosition: position });

  assert.equal(position, 2);
  assert.equal(competitors[0].trackedCompetitor, true);
  assert.equal(snapshot.results.some((result) => result.resultType === 'organic'), true);
  assert.equal(JSON.stringify(snapshot).includes('items'), false);
});

test('KeywordMetricsSnapshot preserves optional metrics and provenance without inventing missing values', () => {
  const snapshot = createKeywordMetricsSnapshot({ organizationId: 'org', projectId: 'project', keywordId: 'keyword', marketId: 'market', provider: 'mock', searchVolume: 10, metadata: { provenance: 'mock/test data' } });
  assert.equal(snapshot.keywordDifficulty, null);
  assert.equal(snapshot.competition, null);
  assert.equal(snapshot.metadata.provenance, 'mock/test data');
});

test('keyword/page validation blocks cross-project mapping and cannibalization foundation detects explicit conflicts', async () => {
  const runtime = await createSeoDemoRuntime('seo-mapping-test');
  const seeded = await seedSeoIntelligence(runtime.seoIntelligenceService);
  const pageB = (await runtime.seoIntelligenceService.addProjectPage({ id: 'page-b', url: 'https://example.com/another', primaryKeywordId: seeded.keywordA.id }, seoContext)).page;
  const context = await runtime.seoIntelligenceService.getProjectSeoContext(seoContext);

  assert.equal(context.cannibalization[0].keywordId, seeded.keywordA.id);
  assert.deepEqual(context.cannibalization[0].pageIds.sort(), [seeded.page.id, pageB.id].sort());
  await assert.rejects(() => runtime.seoIntelligenceService.assignKeywordToPage(seeded.keywordA.id, seeded.page.id, { organizationId: 'seo-org-b', projectId: 'seo-project-b' }), /Keyword not found/);
});

test('freshness helper reports fresh, stale, and missing deterministically', () => {
  assert.equal(freshnessStatus({ capturedAt: '2026-09-10T11:00:00.000Z' }, { now: '2026-09-10T12:00:00.000Z', maxAgeHours: 2 }), 'fresh');
  assert.equal(freshnessStatus({ capturedAt: '2026-09-09T00:00:00.000Z' }, { now: '2026-09-10T12:00:00.000Z', maxAgeHours: 2 }), 'stale');
  assert.equal(freshnessStatus(null, { now: '2026-09-10T12:00:00.000Z', maxAgeHours: 2 }), 'missing');
});

test('provider contracts and processors use mock providers and record snapshots without live calls', async () => {
  const runtime = await createSeoDemoRuntime('seo-processor-test');
  const seeded = await seedSeoIntelligence(runtime.seoIntelligenceService);
  const searchRegistry = new SearchProviderRegistry({ providers: [new MockSearchProvider()] });
  const metricsRegistry = new SeoMetricsProviderRegistry({ providers: [new MockSeoMetricsProvider()] });
  const processors = new JobProcessorRegistry({
    processors: [
      new SerpRefreshProcessor({ seoIntelligenceService: runtime.seoIntelligenceService, searchProviderRegistry: searchRegistry }),
      new KeywordMetricsRefreshProcessor({ seoIntelligenceService: runtime.seoIntelligenceService, metricsProviderRegistry: metricsRegistry })
    ]
  });

  assert.ok(processors.resolve(createJobModel({ organizationId: seoContext.organizationId, jobType: 'serp_snapshot_refresh', jobName: 'SERP refresh' })));
  assert.ok(processors.resolve(createJobModel({ organizationId: seoContext.organizationId, jobType: 'keyword_metrics_refresh', jobName: 'Metrics refresh' })));
  assert.equal((await processors.resolve(createJobModel({ organizationId: seoContext.organizationId, jobType: 'serp_snapshot_refresh', jobName: 'SERP refresh' })).process({ payload: { keywordId: seeded.keywordA.id } }, seoContext)).success, true);
  assert.equal((await processors.resolve(createJobModel({ organizationId: seoContext.organizationId, jobType: 'keyword_metrics_refresh', jobName: 'Metrics refresh' })).process({ payload: { keywordId: seeded.keywordA.id } }, seoContext)).success, true);
});

test('tenant isolation, audit integration, domain events, empty context, and legacy competitor dry-run behave safely', async () => {
  const runtime = await createSeoDemoRuntime('seo-security-test');
  const seeded = await seedSeoIntelligence(runtime.seoIntelligenceService);
  const otherContext = { organizationId: 'seo-org-b', projectId: 'seo-project-b', userId: 'other' };
  await assert.rejects(() => runtime.seoIntelligenceService.getKeywordIntelligence(seeded.keywordA.id, otherContext), /Keyword not found/);
  assert.equal((await runtime.auditService.list({ organizationId: seoContext.organizationId, limit: 100 })).events.some((event) => event.action === 'keyword_tracking_started'), true);
  assert.equal((await runtime.domainEventService.list({ organizationId: seoContext.organizationId })).events.some((event) => event.eventType === 'keyword_tracking_started'), true);
  const empty = await runtime.seoIntelligenceService.getProjectSeoContext({ organizationId: 'seo-org-b', projectId: 'seo-project-b' });
  assert.equal(empty.keywordSummary.total, 0);
  const dryRun = await runtime.legacyCompetitorImportService.dryRun(seoContext);
  assert.equal(dryRun.dryRun, true);
  assert.equal(dryRun.writesPerformed, 0);
  assert.equal(dryRun.duplicates, 2);
});

test('storage parity and Mongo migration metadata cover SEO intelligence collections', async () => {
  const csv = await createSeoDemoRuntime('seo-storage-test-csv');
  const memory = await createSeoDemoRuntime('seo-storage-test-memory', { provider: 'mock-database' });
  await seedSeoIntelligence(csv.seoIntelligenceService);
  await seedSeoIntelligence(memory.seoIntelligenceService);
  const left = await csv.seoIntelligenceService.getProjectSeoContext(seoContext);
  const right = await memory.seoIntelligenceService.getProjectSeoContext(seoContext);
  assert.deepEqual(left.keywordSummary, right.keywordSummary);
  for (const collectionName of ['search_markets', 'seo_keywords', 'project_pages', 'seo_competitors', 'serp_snapshots', 'keyword_metrics_snapshots']) {
    assert.ok(MONGO_INDEX_DEFINITIONS[collectionName]);
  }
});
