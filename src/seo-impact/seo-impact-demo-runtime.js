import os from 'node:os';
import path from 'node:path';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { ContentAnalysisSnapshotRepository, ContentItemRepository } from '../data/content-seo-repositories.js';
import { DomainEventRepository } from '../data/domain-event-repository.js';
import { JobRepository } from '../data/job-repository.js';
import { SeoChangeRepository, SeoChangeSetRepository, SeoImpactObservationRepository } from '../data/seo-impact-repositories.js';
import { ProjectPageRepository, SearchMarketRepository, SeoKeywordRepository, SerpSnapshotRepository } from '../data/seo-intelligence-repositories.js';
import { SearchPerformanceRecordRepository } from '../data/search-performance-repositories.js';
import { TaskRepository } from '../data/task-repository.js';
import { TechnicalPageSnapshotRepository, TechnicalSeoIssueRepository } from '../data/technical-seo-repositories.js';
import { createContentAnalysisSnapshot, createContentItem } from '../models/content-seo.js';
import { createSearchPerformanceRecord } from '../models/search-performance.js';
import { createProjectPage, createSearchMarket, createSeoKeyword, createSerpSnapshot } from '../models/seo-intelligence.js';
import { createTechnicalPageSnapshot, createTechnicalSeoIssue } from '../models/technical-seo.js';
import { AuditService } from '../services/audit-service.js';
import { DomainEventService } from '../services/domain-event-service.js';
import { JobService } from '../services/job-service.js';
import { SeoImpactTrackingService } from '../services/seo-impact-service.js';
import { TaskService } from '../services/task-service.js';
import { MockDatabaseStorageProvider } from '../storage/mock-database-storage-provider.js';

export const impactContext = { organizationId: 'impact-org-a', projectId: 'impact-project-a', userId: 'impact-user-a', role: 'owner' };
export const otherImpactContext = { organizationId: 'impact-org-b', projectId: 'impact-project-b', userId: 'impact-user-b', role: 'owner' };

export async function createSeoImpactDemoRuntime(name = 'seo-impact-demo', { provider = 'csv' } = {}) {
  const dir = path.join(os.tmpdir(), `digimind-${name}-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
  const repositories = provider === 'mock-database' ? memoryRepositories() : csvRepositories(dir);
  const auditService = new AuditService({ repository: repositories.auditEvents });
  const domainEventService = new DomainEventService({ repository: repositories.domainEvents });
  const taskService = new TaskService({ repository: repositories.tasks });
  const jobService = new JobService({ repository: repositories.jobs, auditService, domainEventService });
  const seoImpactService = new SeoImpactTrackingService({
    repositories,
    auditService,
    domainEventService,
    taskService,
    clock: fixedClock()
  });
  return { dir, repositories, auditService, domainEventService, taskService, jobService, seoImpactService };
}

export function csvRepositories(dir) {
  return {
    auditEvents: new AuditEventRepository({ filePath: path.join(dir, 'audit-events.csv') }),
    domainEvents: new DomainEventRepository({ filePath: path.join(dir, 'domain-events.csv') }),
    jobs: new JobRepository({ filePath: path.join(dir, 'jobs.csv') }),
    tasks: new TaskRepository({ filePath: path.join(dir, 'tasks.csv') }),
    seoChanges: new SeoChangeRepository({ filePath: path.join(dir, 'seo-changes.csv') }),
    seoChangeSets: new SeoChangeSetRepository({ filePath: path.join(dir, 'seo-change-sets.csv') }),
    seoImpactObservations: new SeoImpactObservationRepository({ filePath: path.join(dir, 'seo-impact-observations.csv') }),
    searchMarkets: new SearchMarketRepository({ filePath: path.join(dir, 'search-markets.csv') }),
    seoKeywords: new SeoKeywordRepository({ filePath: path.join(dir, 'seo-keywords.csv') }),
    projectPages: new ProjectPageRepository({ filePath: path.join(dir, 'project-pages.csv') }),
    serpSnapshots: new SerpSnapshotRepository({ filePath: path.join(dir, 'serp-snapshots.csv') }),
    contentItems: new ContentItemRepository({ filePath: path.join(dir, 'content-items.csv') }),
    contentAnalysisSnapshots: new ContentAnalysisSnapshotRepository({ filePath: path.join(dir, 'content-analysis-snapshots.csv') }),
    technicalPageSnapshots: new TechnicalPageSnapshotRepository({ filePath: path.join(dir, 'technical-page-snapshots.csv') }),
    technicalSeoIssues: new TechnicalSeoIssueRepository({ filePath: path.join(dir, 'technical-seo-issues.csv') }),
    searchPerformanceRecords: new SearchPerformanceRecordRepository({ filePath: path.join(dir, 'search-performance-records.csv') })
  };
}

export function memoryRepositories() {
  const provider = new MockDatabaseStorageProvider();
  return {
    auditEvents: provider.getRepository('auditEvents'),
    domainEvents: provider.getRepository('domainEvents'),
    jobs: provider.getRepository('jobs'),
    tasks: provider.getRepository('tasks'),
    seoChanges: provider.getRepository('seoChanges'),
    seoChangeSets: provider.getRepository('seoChangeSets'),
    seoImpactObservations: provider.getRepository('seoImpactObservations'),
    searchMarkets: provider.getRepository('searchMarkets'),
    seoKeywords: provider.getRepository('seoKeywords'),
    projectPages: provider.getRepository('projectPages'),
    serpSnapshots: provider.getRepository('serpSnapshots'),
    contentItems: provider.getRepository('contentItems'),
    contentAnalysisSnapshots: provider.getRepository('contentAnalysisSnapshots'),
    technicalPageSnapshots: provider.getRepository('technicalPageSnapshots'),
    technicalSeoIssues: provider.getRepository('technicalSeoIssues'),
    searchPerformanceRecords: provider.getRepository('searchPerformanceRecords')
  };
}

export async function seedSeoImpact(runtime, { withChange = true, context = impactContext } = {}) {
  const scope = { organizationId: context.organizationId, projectId: context.projectId };
  const market = await runtime.repositories.searchMarkets.create(createSearchMarket({ ...scope, id: `${context.projectId}-market`, countryCode: 'US', languageCode: 'en', searchEngine: 'google', device: 'desktop', isPrimary: true }));
  const page = await runtime.repositories.projectPages.create(createProjectPage({ ...scope, id: `${context.projectId}-page-cv`, url: 'https://example.com/cv-maker', pageType: 'landing_page', title: 'CV Maker' }));
  const keyword = await runtime.repositories.seoKeywords.create(createSeoKeyword({ ...scope, id: `${context.projectId}-keyword-cv`, marketId: market.id, keyword: 'cv maker', status: 'tracked', targetPageId: page.id }));
  const content = await runtime.repositories.contentItems.create(createContentItem({ ...scope, id: `${context.projectId}-content-cv`, projectPageId: page.id, contentType: 'landing_page', title: 'CV Maker', slug: `${context.projectId}-cv-maker`, status: 'published', primaryKeywordId: keyword.id, source: 'project_page' }));
  await runtime.repositories.technicalPageSnapshots.create(technicalSnapshot(scope, page.id, 'tech-before', '2026-08-30T00:00:00.000Z', 'Old CV Maker Title', 'Old H1', 2));
  await runtime.repositories.technicalPageSnapshots.create(technicalSnapshot(scope, page.id, 'tech-after', '2026-09-12T00:00:00.000Z', 'Free CV Maker', 'Build a CV Online', 4));
  await runtime.repositories.contentAnalysisSnapshots.create(contentSnapshot(scope, content.id, page.id, 'content-before', '2026-08-30T00:00:00.000Z', 'Old CV Maker Title', 'Old H1', 800, 2));
  await runtime.repositories.contentAnalysisSnapshots.create(contentSnapshot(scope, content.id, page.id, 'content-after', '2026-09-12T00:00:00.000Z', 'Free CV Maker', 'Build a CV Online', 1100, 4));
  await runtime.repositories.serpSnapshots.create(createSerpSnapshot({ ...scope, id: `${context.projectId}-serp-before`, keywordId: keyword.id, marketId: market.id, query: 'cv maker', capturedAt: '2026-08-30T00:00:00.000Z', provider: 'mock', projectPosition: 18, results: [{ position: 1, url: 'https://competitor.example/cv', title: 'Competitor CV', domain: 'competitor.example' }] }));
  for (const record of performanceRecords(scope)) await runtime.repositories.searchPerformanceRecords.create(record);
  let changeSet = null;
  let change = null;
  if (withChange) {
    changeSet = (await runtime.seoImpactService.createChangeSet({ id: `${context.projectId}-change-set`, title: 'Refresh CV Maker landing page', sourceType: 'task', taskId: `${context.projectId}-task`, appliedAt: '2026-09-10T00:00:00.000Z' }, context)).changeSet;
    change = (await runtime.seoImpactService.recordChange({ id: `${context.projectId}-change-title`, changeSetId: changeSet.id, changeType: 'title_change', title: 'Update title tag', status: 'applied', appliedAt: '2026-09-10T00:00:00.000Z', initiatedBy: context.userId, performedBy: 'worker:content', sourceType: 'worker', taskId: `${context.projectId}-task`, approvalId: `${context.projectId}-approval`, executionRecordId: `${context.projectId}-execution`, affectedEntities: [{ entityType: 'project_page', entityId: page.id }, { entityType: 'content_item', entityId: content.id }, { entityType: 'seo_keyword', entityId: keyword.id }] }, context)).change;
  }
  return { market, page, keyword, content, changeSet, change };
}

function technicalSnapshot(scope, projectPageId, suffix, capturedAt, title, h1, internalLinks) {
  return createTechnicalPageSnapshot({ ...scope, id: `${scope.projectId}-${suffix}`, projectPageId, requestedUrl: 'https://example.com/cv-maker', finalUrl: 'https://example.com/cv-maker', capturedAt, fetchProvider: 'mock', statusCode: 200, contentType: 'text/html', redirectChain: [], pageData: { title, metaDescription: `${title} description`, canonicalUrl: 'https://example.com/cv-maker', headings: [{ level: 1, text: h1 }], links: Array.from({ length: internalLinks }, (_, index) => ({ href: `/internal-${index}`, linkType: 'internal' })) }, technicalSignals: { isHtml: true, indexable: true, canonicalPresent: true, redirected: false } });
}

function contentSnapshot(scope, contentItemId, projectPageId, suffix, capturedAt, title, h1, wordCount, internalLinks) {
  return createContentAnalysisSnapshot({ ...scope, id: `${scope.projectId}-${suffix}`, contentItemId, projectPageId, capturedAt, sourceSnapshotId: `${scope.projectId}-${suffix}-technical`, analysis: { title, headings: [{ level: 1, text: h1 }], wordCount, internalLinks, keywordUsage: { primary: { inTitle: true, inH1: true, inText: true } } } });
}

function performanceRecords(scope) {
  const rows = [
    ['2026-08-28', 10, 100, 18],
    ['2026-08-29', 12, 120, 17],
    ['2026-09-11', 18, 160, 12],
    ['2026-09-12', 22, 180, 11]
  ];
  return rows.map(([date, clicks, impressions, averagePosition], index) => createSearchPerformanceRecord({ ...scope, id: `${scope.projectId}-perf-${index}`, sourceId: 'mock-source', syncRunId: 'mock-sync', date, query: 'cv maker', pageUrl: 'https://example.com/cv-maker', country: 'US', device: 'desktop', clicks, impressions, averagePosition, provider: 'mock' }));
}

function fixedClock() {
  return { now: () => new Date('2026-09-30T00:00:00.000Z'), isoNow: () => '2026-09-30T00:00:00.000Z' };
}
