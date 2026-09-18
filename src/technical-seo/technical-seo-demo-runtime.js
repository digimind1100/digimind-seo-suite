import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { DomainEventRepository } from '../data/domain-event-repository.js';
import { JobRepository } from '../data/job-repository.js';
import { ProjectRepository } from '../data/project-repository.js';
import { ProjectPageRepository } from '../data/seo-intelligence-repositories.js';
import { ProjectInternalLinkRepository, TechnicalCrawlRunRepository, TechnicalPageSnapshotRepository, TechnicalSeoIssueRepository } from '../data/technical-seo-repositories.js';
import { AuditService } from '../services/audit-service.js';
import { DomainEventService } from '../services/domain-event-service.js';
import { JobService } from '../services/job-service.js';
import { TechnicalSeoService } from '../services/technical-seo-service.js';
import { MockDatabaseStorageProvider } from '../storage/mock-database-storage-provider.js';
import { MockPageFetchProvider, PageFetchProviderRegistry } from './page-fetch-provider.js';

export const technicalSeoContext = { organizationId: 'tech-org-a', projectId: 'tech-project-a', userId: 'tech-user-a', role: 'owner' };
export const otherTechnicalSeoContext = { organizationId: 'tech-org-b', projectId: 'tech-project-b', userId: 'tech-user-b', role: 'owner' };

export async function createTechnicalSeoDemoRuntime(name, { provider = 'csv', fixtures = {} } = {}) {
  const dir = path.join(os.tmpdir(), `digimind-${name}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const repositories = provider === 'mock-database' ? memoryRepositories() : csvRepositories(dir);
  const auditService = new AuditService({ repository: repositories.auditEvents });
  const domainEventService = new DomainEventService({ repository: repositories.domainEvents });
  const jobService = new JobService({ repository: repositories.jobs, auditService, projectService: { findProjectById: (id) => repositories.projects.findById(id) }, domainEventService });
  await seedProjectsAndPages(repositories);
  const technicalSeoService = new TechnicalSeoService({
    repositories: {
      snapshotRepository: repositories.technicalPageSnapshots,
      issueRepository: repositories.technicalSeoIssues,
      crawlRunRepository: repositories.technicalCrawlRuns,
      internalLinkRepository: repositories.projectInternalLinks,
      pageRepository: repositories.projectPages
    },
    projectRepository: repositories.projects,
    auditService,
    domainEventService,
    pageFetchRegistry: new PageFetchProviderRegistry({ providers: [new MockPageFetchProvider({ fixtures: { ...technicalFixtures(), ...fixtures } })] })
  });
  return { dir, repositories, auditService, domainEventService, jobService, technicalSeoService };
}

export function csvRepositories(dir) {
  return {
    projects: new ProjectRepository({ filePath: path.join(dir, 'projects.csv') }),
    projectPages: new ProjectPageRepository({ filePath: path.join(dir, 'project-pages.csv') }),
    auditEvents: new AuditEventRepository({ filePath: path.join(dir, 'audit-events.csv') }),
    domainEvents: new DomainEventRepository({ filePath: path.join(dir, 'domain-events.csv') }),
    jobs: new JobRepository({ filePath: path.join(dir, 'jobs.csv') }),
    technicalPageSnapshots: new TechnicalPageSnapshotRepository({ filePath: path.join(dir, 'technical-page-snapshots.csv') }),
    technicalSeoIssues: new TechnicalSeoIssueRepository({ filePath: path.join(dir, 'technical-seo-issues.csv') }),
    technicalCrawlRuns: new TechnicalCrawlRunRepository({ filePath: path.join(dir, 'technical-crawl-runs.csv') }),
    projectInternalLinks: new ProjectInternalLinkRepository({ filePath: path.join(dir, 'project-internal-links.csv') })
  };
}

export function memoryRepositories() {
  const provider = new MockDatabaseStorageProvider();
  return {
    projects: provider.getRepository('projects'),
    projectPages: provider.getRepository('projectPages'),
    auditEvents: provider.getRepository('auditEvents'),
    domainEvents: provider.getRepository('domainEvents'),
    jobs: provider.getRepository('jobs'),
    technicalPageSnapshots: provider.getRepository('technicalPageSnapshots'),
    technicalSeoIssues: provider.getRepository('technicalSeoIssues'),
    technicalCrawlRuns: provider.getRepository('technicalCrawlRuns'),
    projectInternalLinks: provider.getRepository('projectInternalLinks')
  };
}

export async function seedProjectsAndPages(repositories) {
  await repositories.projects.createProject({ id: 'tech-project-a', organizationId: 'tech-org-a', projectName: 'Tech A', domain: 'example.com', websiteUrl: 'https://example.com/' });
  await repositories.projects.createProject({ id: 'tech-project-b', organizationId: 'tech-org-b', projectName: 'Tech B', domain: 'other.example', websiteUrl: 'https://other.example/' });
  const pages = [
    ['page-good', 'https://example.com/'],
    ['page-missing-title', 'https://example.com/missing-title'],
    ['page-missing-meta', 'https://example.com/missing-meta'],
    ['page-multiple-h1', 'https://example.com/multiple-h1'],
    ['page-no-canonical', 'https://example.com/no-canonical'],
    ['page-noindex', 'https://example.com/noindex'],
    ['page-404', 'https://example.com/not-found'],
    ['page-500', 'https://example.com/server-error'],
    ['page-http', 'http://example.com/http'],
    ['page-missing-alt', 'https://example.com/missing-alt'],
    ['page-other', 'https://other.example/']
  ];
  for (const [id, url] of pages) {
    const organizationId = id === 'page-other' ? 'tech-org-b' : 'tech-org-a';
    const projectId = id === 'page-other' ? 'tech-project-b' : 'tech-project-a';
    await repositories.projectPages.create({ id, organizationId, projectId, url, pageType: 'other' });
  }
}

export function technicalFixtures() {
  const baseHead = '<meta name="description" content="A deterministic description long enough for configured technical SEO thresholds."><link rel="canonical" href="https://example.com/"><meta name="robots" content="index,follow">';
  return {
    'https://example.com/': { body: `<!doctype html><html lang="en"><head><title>Example Home Title</title>${baseHead}<meta name="viewport" content="width=device-width"></head><body><h1>Example Home</h1><a href="/about">About</a><a href="https://external.example/path">External</a><img src="/hero.png" alt="Hero image"></body></html>` },
    'https://example.com/missing-title': { body: `<html lang="en"><head>${baseHead}</head><body><h1>Missing title</h1></body></html>` },
    'https://example.com/missing-meta': { body: '<html lang="en"><head><title>Good Metadata Title</title><link rel="canonical" href="https://example.com/missing-meta"></head><body><h1>Missing meta</h1></body></html>' },
    'https://example.com/multiple-h1': { body: `<html lang="en"><head><title>Multiple H1 Title</title>${baseHead}</head><body><h1>One</h1><h1>Two</h1></body></html>` },
    'https://example.com/no-canonical': { body: '<html lang="en"><head><title>No Canonical Title</title><meta name="description" content="A deterministic description long enough for configured thresholds."></head><body><h1>No canonical</h1></body></html>' },
    'https://example.com/noindex': { body: '<html lang="en"><head><title>Noindex Page Title</title><meta name="description" content="A deterministic description long enough for configured thresholds."><link rel="canonical" href="https://example.com/noindex"><meta name="robots" content="noindex,nofollow"></head><body><h1>Noindex</h1></body></html>' },
    'https://example.com/not-found': { statusCode: 404, body: '<html lang="en"><head><title>Not Found Title</title></head><body><h1>Missing</h1></body></html>' },
    'https://example.com/server-error': { statusCode: 500, body: '<html lang="en"><head><title>Server Error Title</title></head><body><h1>Error</h1></body></html>' },
    'http://example.com/http': { body: '<html lang="en"><head><title>HTTP Page Title</title><meta name="description" content="A deterministic description long enough for configured thresholds."><link rel="canonical" href="http://example.com/http"></head><body><h1>HTTP</h1></body></html>' },
    'https://example.com/missing-alt': { body: `<html lang="en"><head><title>Missing Alt Title</title>${baseHead}</head><body><h1>Image</h1><img src="/missing.png"></body></html>` },
    'https://other.example/': { body: '<html lang="en"><head><title>Other Org Title</title></head><body><h1>Other</h1></body></html>' },
    'https://example.com/redirect-private': { redirectChain: [{ from: 'https://example.com/redirect-private', to: 'http://127.0.0.1/private', statusCode: 302 }], finalUrl: 'http://127.0.0.1/private', body: '' },
    'https://example.com/large': { body: 'x'.repeat(1000), headers: { 'content-type': 'text/html' } }
  };
}
