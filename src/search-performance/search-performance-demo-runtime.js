import path from 'node:path';
import { JobRepository } from '../data/job-repository.js';
import { PerformanceSyncRunRepository, SearchPerformanceRecordRepository, SearchPerformanceSignalRepository, SearchPerformanceSourceRepository } from '../data/search-performance-repositories.js';
import { MockDatabaseStorageProvider } from '../storage/mock-database-storage-provider.js';
import { JobService } from '../services/job-service.js';
import { SearchPerformanceIngestionService } from '../services/search-performance-service.js';
import { MockSearchPerformanceProvider } from './mock-search-performance-provider.js';
import { SearchPerformanceProviderRegistry } from './search-performance-provider-registry.js';
import { contentSeoContext, createContentSeoDemoRuntime, seedContentSeo } from '../content-seo/content-seo-demo-runtime.js';

export const performanceContext = contentSeoContext;

export async function createSearchPerformanceDemoRuntime(name, { provider = 'csv', records = performanceFixtureRecords(), failProvider = false } = {}) {
  const base = await createContentSeoDemoRuntime(name, { provider });
  const perfRepos = provider === 'mock-database' ? memoryPerformanceRepositories() : csvPerformanceRepositories(base.dir);
  const repositories = { ...base.repositories, ...perfRepos };
  const jobService = new JobService({ repository: repositories.jobs, auditService: base.auditService, domainEventService: base.domainEventService });
  const providerRegistry = new SearchPerformanceProviderRegistry({ providers: [new MockSearchPerformanceProvider({ records, fail: failProvider, pageSize: 2 })] });
  const searchPerformanceService = new SearchPerformanceIngestionService({
    repositories: {
      sourceRepository: repositories.searchPerformanceSources,
      syncRunRepository: repositories.performanceSyncRuns,
      recordRepository: repositories.searchPerformanceRecords,
      signalRepository: repositories.searchPerformanceSignals,
      keywordRepository: repositories.seoKeywords,
      pageRepository: repositories.projectPages,
      contentItemRepository: repositories.contentItems
    },
    providerRegistry,
    auditService: base.auditService,
    domainEventService: base.domainEventService,
    taskService: base.taskService,
    clock: base.clock
  });
  return { ...base, repositories, jobService, providerRegistry, searchPerformanceService };
}

export function csvPerformanceRepositories(dir) {
  return {
    jobs: new JobRepository({ filePath: path.join(dir, 'jobs.csv') }),
    searchPerformanceSources: new SearchPerformanceSourceRepository({ filePath: path.join(dir, 'search-performance-sources.csv') }),
    performanceSyncRuns: new PerformanceSyncRunRepository({ filePath: path.join(dir, 'performance-sync-runs.csv') }),
    searchPerformanceRecords: new SearchPerformanceRecordRepository({ filePath: path.join(dir, 'search-performance-records.csv') }),
    searchPerformanceSignals: new SearchPerformanceSignalRepository({ filePath: path.join(dir, 'search-performance-signals.csv') })
  };
}

export function memoryPerformanceRepositories() {
  const provider = new MockDatabaseStorageProvider();
  return {
    jobs: provider.getRepository('jobs'),
    searchPerformanceSources: provider.getRepository('searchPerformanceSources'),
    performanceSyncRuns: provider.getRepository('performanceSyncRuns'),
    searchPerformanceRecords: provider.getRepository('searchPerformanceRecords'),
    searchPerformanceSignals: provider.getRepository('searchPerformanceSignals')
  };
}

export async function seedSearchPerformance(runtime, { sync = true } = {}) {
  const seeded = await seedContentSeo(runtime);
  const keywordP = (await runtime.seoIntelligenceService.addKeyword({ id: 'keyword-performance-cv-pk', keyword: 'cv maker pakistan', marketId: seeded.market.id, status: 'candidate', intent: 'commercial', source: 'manual' }, performanceContext)).keyword;
  await runtime.seoIntelligenceService.trackKeyword(keywordP.id, performanceContext);
  const source = (await runtime.searchPerformanceService.createSource({ id: 'perf-source-a', provider: 'mock', externalPropertyId: 'sc-domain:example.com', propertyType: 'domain' }, performanceContext)).source;
  const result = sync ? await runtime.searchPerformanceService.syncSource(source.id, performanceContext, { periodStart: '2026-08-01', periodEnd: '2026-09-09', fetchAllPages: true, rowLimit: 2 }) : null;
  return { ...seeded, keywordP, source, syncResult: result };
}

export function performanceFixtureRecords() {
  return [
    { date: '2026-08-30', query: 'CV Maker Pakistan', pageUrl: 'https://example.com/cv-maker', country: 'PK', device: 'desktop', searchAppearance: 'web', searchType: 'web', clicks: 20, impressions: 200, averagePosition: 18 },
    { date: '2026-08-31', query: 'CV Maker Pakistan', pageUrl: 'https://example.com/cv-maker', country: 'PK', device: 'desktop', searchAppearance: 'web', searchType: 'web', clicks: 20, impressions: 200, averagePosition: 17 },
    { date: '2026-09-01', query: '  cv   maker pakistan ', pageUrl: 'https://example.com/cv-maker/', country: 'PK', device: 'desktop', searchAppearance: 'web', searchType: 'web', clicks: 10, impressions: 220, averagePosition: 11 },
    { date: '2026-09-02', query: 'CV Maker Pakistan', pageUrl: 'https://example.com/cv-maker', country: 'PK', device: 'mobile', searchAppearance: 'web', searchType: 'web', clicks: 8, impressions: 160, averagePosition: 10 },
    { date: '2026-09-03', query: 'Resume Builder', pageUrl: 'https://example.com/cv-maker', country: 'US', device: 'mobile', searchAppearance: 'web', searchType: 'web', clicks: 2, impressions: 100, averagePosition: 14 },
    { date: '2026-09-03', query: 'Cover Letter Format', pageUrl: 'https://example.com/cv-maker', country: 'US', device: 'mobile', searchAppearance: 'web', searchType: 'web', clicks: 0, impressions: 80, averagePosition: 15 },
    { date: '2026-09-04', query: 'new cv template', pageUrl: 'https://example.com/cv-maker', country: 'US', device: 'desktop', searchAppearance: 'web', searchType: 'web', clicks: 6, impressions: 70, averagePosition: 9 }
  ];
}

export function countInvalidNumbers(value) {
  const text = JSON.stringify(value);
  return (text.match(/NaN|Infinity/g) || []).length;
}
