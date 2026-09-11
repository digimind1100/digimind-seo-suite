import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { DomainEventRepository } from '../data/domain-event-repository.js';
import { JobRepository } from '../data/job-repository.js';
import { OrganizationRepository } from '../data/organization-repository.js';
import { ProjectRepository } from '../data/project-repository.js';
import {
  KeywordMetricsRepository,
  ProjectPageRepository,
  SearchMarketRepository,
  SeoCompetitorRepository,
  SeoKeywordRepository,
  SerpSnapshotRepository
} from '../data/seo-intelligence-repositories.js';
import { TaskRepository } from '../data/task-repository.js';
import { MockDatabaseStorageProvider } from '../storage/mock-database-storage-provider.js';
import { AuditService } from '../services/audit-service.js';
import { DomainEventService } from '../services/domain-event-service.js';
import { SeoIntelligenceService } from '../services/seo-intelligence-service.js';
import { LegacyCompetitorImportService } from '../services/legacy-competitor-import-service.js';
import { FixedClock } from '../time/clock.js';

export const seoContext = { organizationId: 'seo-org-a', projectId: 'seo-project-a', userId: 'seo-owner-a', role: 'owner' };

export async function createSeoDemoRuntime(name, { provider = 'csv', seed = true } = {}) {
  const dir = path.join(os.tmpdir(), `digimind-${name}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const repositories = provider === 'mock-database' ? memoryRepositories() : csvRepositories(dir);
  const clock = new FixedClock('2026-09-10T12:00:00.000Z');
  const auditService = new AuditService({ repository: repositories.auditEvents });
  const domainEventService = new DomainEventService({ repository: repositories.domainEvents, clock });
  const seoIntelligenceService = new SeoIntelligenceService({ repositories, projectRepository: repositories.projects, auditService, domainEventService, clock });
  const legacyCompetitorImportService = new LegacyCompetitorImportService({ projectRepository: repositories.projects, competitorRepository: repositories.seoCompetitors });
  if (seed) await seedSeoFixture(repositories);
  return { dir, repositories, clock, auditService, domainEventService, seoIntelligenceService, legacyCompetitorImportService };
}

export function csvRepositories(dir) {
  return {
    organizations: new OrganizationRepository({ filePath: path.join(dir, 'organizations.csv') }),
    projects: new ProjectRepository({ filePath: path.join(dir, 'projects.csv') }),
    auditEvents: new AuditEventRepository({ filePath: path.join(dir, 'audit-events.csv') }),
    domainEvents: new DomainEventRepository({ filePath: path.join(dir, 'domain-events.csv') }),
    jobs: new JobRepository({ filePath: path.join(dir, 'jobs.csv') }),
    tasks: new TaskRepository({ filePath: path.join(dir, 'tasks.csv') }),
    searchMarkets: new SearchMarketRepository({ filePath: path.join(dir, 'search-markets.csv') }),
    seoKeywords: new SeoKeywordRepository({ filePath: path.join(dir, 'seo-keywords.csv') }),
    projectPages: new ProjectPageRepository({ filePath: path.join(dir, 'project-pages.csv') }),
    seoCompetitors: new SeoCompetitorRepository({ filePath: path.join(dir, 'seo-competitors.csv') }),
    serpSnapshots: new SerpSnapshotRepository({ filePath: path.join(dir, 'serp-snapshots.csv') }),
    keywordMetrics: new KeywordMetricsRepository({ filePath: path.join(dir, 'keyword-metrics.csv') })
  };
}

export function memoryRepositories() {
  const provider = new MockDatabaseStorageProvider();
  return {
    organizations: provider.getRepository('organizations'),
    projects: provider.getRepository('projects'),
    auditEvents: provider.getRepository('auditEvents'),
    domainEvents: provider.getRepository('domainEvents'),
    jobs: provider.getRepository('jobs'),
    tasks: provider.getRepository('tasks'),
    searchMarkets: provider.getRepository('searchMarkets'),
    seoKeywords: provider.getRepository('seoKeywords'),
    projectPages: provider.getRepository('projectPages'),
    seoCompetitors: provider.getRepository('seoCompetitors'),
    serpSnapshots: provider.getRepository('serpSnapshots'),
    keywordMetrics: provider.getRepository('keywordMetrics')
  };
}

export async function seedSeoFixture(repositories) {
  await repositories.organizations.create({ id: 'seo-org-a', name: 'SEO Org A', slug: 'seo-org-a', status: 'active' });
  await repositories.organizations.create({ id: 'seo-org-b', name: 'SEO Org B', slug: 'seo-org-b', status: 'active' });
  await repositories.projects.createProject({ id: 'seo-project-a', organizationId: 'seo-org-a', projectName: 'SEO Project A', domain: 'example.com', competitors: ['https://www.competitor.com/path', 'competitor.com'] });
  await repositories.projects.createProject({ id: 'seo-project-b', organizationId: 'seo-org-b', projectName: 'SEO Project B', domain: 'other.example' });
}

export async function seedSeoIntelligence(service, context = seoContext) {
  const market = (await service.createSearchMarket({ id: 'market-a', countryCode: 'US', languageCode: 'en', searchEngine: 'google', device: 'desktop', isPrimary: true }, context)).market;
  const keywordA = (await service.addKeyword({ id: 'keyword-a', keyword: 'CV Maker', marketId: market.id, status: 'candidate', intent: 'commercial', source: 'manual' }, context)).keyword;
  const keywordB = (await service.addKeyword({ id: 'keyword-b', keyword: 'Resume Builder', marketId: market.id, status: 'candidate', intent: 'transactional', source: 'planner' }, context)).keyword;
  await service.trackKeyword(keywordA.id, context);
  await service.trackKeyword(keywordB.id, context);
  const page = (await service.addProjectPage({ id: 'page-a', url: 'https://EXAMPLE.com/cv-maker/#section', pageType: 'landing_page', title: 'CV Maker' }, context)).page;
  await service.assignKeywordToPage(keywordA.id, page.id, context);
  const competitor = (await service.addCompetitor({ id: 'competitor-a', domain: 'https://www.competitor.com/path', competitorType: 'organic', source: 'manual' }, context)).competitor;
  await service.trackCompetitor(competitor.id, context);
  const serp = (await service.recordSerpSnapshot({ id: 'serp-a', keywordId: keywordA.id, marketId: market.id, provider: 'mock', results: mockSerpResults() }, context)).snapshot;
  const metrics = (await service.recordKeywordMetrics({ id: 'metrics-a', keywordId: keywordA.id, marketId: market.id, provider: 'mock', searchVolume: 1200, competition: 0.4, competitionIndex: 40, cpc: 1.2, metadata: { provenance: 'mock/test data' } }, context)).snapshot;
  return { market, keywordA, keywordB, page, competitor, serp, metrics };
}

export function mockSerpResults() {
  return [
    { position: 1, title: 'Competitor CV tool', url: 'https://www.competitor.com/cv', snippet: 'Tracked competitor.' },
    { position: 2, title: 'Project CV maker', url: 'https://example.com/cv-maker', snippet: 'Project domain.' },
    { position: 3, title: 'Other result', url: 'https://other-result.example/cv', snippet: 'Other.' }
  ];
}
