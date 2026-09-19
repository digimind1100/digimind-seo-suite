import path from 'node:path';
import { ContentAnalysisSnapshotRepository, ContentBriefRepository, ContentItemRepository, ContentOpportunityRepository } from '../data/content-seo-repositories.js';
import { ProjectInternalLinkRepository, TechnicalPageSnapshotRepository, TechnicalSeoIssueRepository } from '../data/technical-seo-repositories.js';
import { TaskRepository } from '../data/task-repository.js';
import { MockDatabaseStorageProvider } from '../storage/mock-database-storage-provider.js';
import { TaskService } from '../services/task-service.js';
import { ContentInventoryService } from '../services/content-seo-service.js';
import { createSeoDemoRuntime, mockSerpResults, seedSeoIntelligence, seoContext } from '../seo/seo-intelligence-demo-runtime.js';
import { createTechnicalPageSnapshot } from '../models/technical-seo.js';

export const contentSeoContext = seoContext;

export async function createContentSeoDemoRuntime(name, { provider = 'csv' } = {}) {
  const seo = await createSeoDemoRuntime(name, { provider, seed: true });
  const contentRepositories = provider === 'mock-database' ? memoryContentRepositories() : csvContentRepositories(seo.dir);
  const repositories = { ...seo.repositories, ...contentRepositories };
  const taskService = new TaskService({ repository: repositories.tasks });
  const contentInventoryService = new ContentInventoryService({
    repositories: {
      contentItemRepository: repositories.contentItems,
      analysisRepository: repositories.contentAnalysisSnapshots,
      opportunityRepository: repositories.contentOpportunities,
      briefRepository: repositories.contentBriefs,
      keywordRepository: repositories.seoKeywords,
      pageRepository: repositories.projectPages,
      serpSnapshotRepository: repositories.serpSnapshots,
      marketRepository: repositories.searchMarkets,
      competitorRepository: repositories.seoCompetitors,
      technicalSnapshotRepository: repositories.technicalPageSnapshots,
      technicalIssueRepository: repositories.technicalSeoIssues,
      internalLinkRepository: repositories.projectInternalLinks
    },
    auditService: seo.auditService,
    domainEventService: seo.domainEventService,
    taskService,
    clock: seo.clock
  });
  return { ...seo, repositories, taskService, contentInventoryService };
}

export function csvContentRepositories(dir) {
  return {
    tasks: new TaskRepository({ filePath: path.join(dir, 'tasks.csv') }),
    contentItems: new ContentItemRepository({ filePath: path.join(dir, 'content-items.csv') }),
    contentAnalysisSnapshots: new ContentAnalysisSnapshotRepository({ filePath: path.join(dir, 'content-analysis-snapshots.csv') }),
    contentOpportunities: new ContentOpportunityRepository({ filePath: path.join(dir, 'content-opportunities.csv') }),
    contentBriefs: new ContentBriefRepository({ filePath: path.join(dir, 'content-briefs.csv') }),
    technicalPageSnapshots: new TechnicalPageSnapshotRepository({ filePath: path.join(dir, 'technical-page-snapshots.csv') }),
    technicalSeoIssues: new TechnicalSeoIssueRepository({ filePath: path.join(dir, 'technical-seo-issues.csv') }),
    projectInternalLinks: new ProjectInternalLinkRepository({ filePath: path.join(dir, 'project-internal-links.csv') })
  };
}

export function memoryContentRepositories() {
  const provider = new MockDatabaseStorageProvider();
  return {
    tasks: provider.getRepository('tasks'),
    contentItems: provider.getRepository('contentItems'),
    contentAnalysisSnapshots: provider.getRepository('contentAnalysisSnapshots'),
    contentOpportunities: provider.getRepository('contentOpportunities'),
    contentBriefs: provider.getRepository('contentBriefs'),
    technicalPageSnapshots: provider.getRepository('technicalPageSnapshots'),
    technicalSeoIssues: provider.getRepository('technicalSeoIssues'),
    projectInternalLinks: provider.getRepository('projectInternalLinks')
  };
}

export async function seedContentSeo(runtime, { withTechnicalSnapshot = true, withOpportunities = false } = {}) {
  const seeded = await seedSeoIntelligence(runtime.seoIntelligenceService, contentSeoContext);
  const mapped = (await runtime.contentInventoryService.importFromProjectPage(seeded.page.id, contentSeoContext, { id: 'content-a', title: 'CV Maker', status: 'published', publishedAt: '2026-01-01T00:00:00.000Z', lastReviewedAt: '2026-01-15T00:00:00.000Z' })).contentItem;
  const draft = (await runtime.contentInventoryService.createContentItem({ id: 'content-b', title: 'Resume Builder Guide', contentType: 'guide', status: 'planned', primaryKeywordId: seeded.keywordB.id, source: 'planner' }, contentSeoContext)).contentItem;
  if (withTechnicalSnapshot) await seedTechnicalSnapshot(runtime, seeded.page.id);
  if (withOpportunities) {
    const keywordC = (await runtime.seoIntelligenceService.addKeyword({ id: 'keyword-c', keyword: 'Cover Letter Builder', marketId: seeded.market.id, status: 'candidate', intent: 'commercial', source: 'planner' }, contentSeoContext)).keyword;
    await runtime.seoIntelligenceService.trackKeyword(keywordC.id, contentSeoContext);
    await runtime.contentInventoryService.createContentItem({ id: 'content-c', title: 'Unassigned Content', contentType: 'blog_post', status: 'published', publishedAt: '2025-01-01T00:00:00.000Z', source: 'manual' }, contentSeoContext);
    const pageB = (await runtime.seoIntelligenceService.addProjectPage({ id: 'page-cannibal', url: 'https://example.com/cv-maker-alt', pageType: 'landing_page', title: 'Alt CV Maker' }, contentSeoContext)).page;
    await runtime.contentInventoryService.createContentItem({ id: 'content-d', title: 'CV Maker Alternative', projectPageId: pageB.id, contentType: 'landing_page', status: 'published', primaryKeywordId: seeded.keywordA.id, publishedAt: '2025-01-01T00:00:00.000Z', source: 'manual' }, contentSeoContext);
  }
  return { ...seeded, mapped, draft };
}

export async function seedTechnicalSnapshot(runtime, projectPageId = 'page-a') {
  return runtime.repositories.technicalPageSnapshots.create(createTechnicalPageSnapshot({
    id: 'tech-content-a',
    organizationId: contentSeoContext.organizationId,
    projectId: contentSeoContext.projectId,
    projectPageId,
    requestedUrl: 'https://example.com/cv-maker',
    finalUrl: 'https://example.com/cv-maker',
    fetchProvider: 'fixture',
    statusCode: 200,
    contentType: 'text/html',
    pageData: {
      title: 'CV Maker for Professionals',
      headings: [{ level: 1, text: 'CV Maker' }, { level: 2, text: 'Build a CV fast' }],
      visibleText: 'CV Maker helps professionals build a CV fast. Resume Builder comparisons are included.',
      textLength: 86,
      wordCount: 13,
      links: [{ linkType: 'internal', href: '/resume', anchorText: 'Resume Builder' }, { linkType: 'external', href: 'https://external.example', anchorText: 'External' }],
      images: [{ src: '/image.png', alt: 'CV Maker screenshot' }]
    },
    technicalSignals: { indexable: true }
  }));
}

export function contentGapSerpResults() {
  return [
    { position: 1, title: 'Competitor CV tool', url: 'https://www.competitor.com/cv', snippet: 'Tracked competitor.' },
    { position: 2, title: 'Other CV guide', url: 'https://other-result.example/cv', snippet: 'Other.' },
    { position: 3, title: 'Another CV guide', url: 'https://another-result.example/cv', snippet: 'Another.' }
  ];
}
