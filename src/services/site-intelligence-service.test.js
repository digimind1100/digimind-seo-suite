import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DiscoveredUrlRepository, RobotsSnapshotRepository, SiteCrawlRunRepository, SiteDiscoveryRunRepository, SitemapSourceRepository } from '../data/site-intelligence-repositories.js';
import { ProjectInternalLinkRepository, TechnicalCrawlRunRepository, TechnicalPageSnapshotRepository, TechnicalSeoIssueRepository } from '../data/technical-seo-repositories.js';
import { ProjectPageRepository } from '../data/seo-intelligence-repositories.js';
import { MockPageFetchProvider, PageFetchProviderRegistry } from '../technical-seo/page-fetch-provider.js';
import { TechnicalSeoService } from './technical-seo-service.js';
import { SiteIntelligenceService } from './site-intelligence-service.js';
import { RobotsPolicyService } from '../site-intelligence/robots-policy-service.js';
import { UrlNormalizationService } from '../site-intelligence/url-normalization-service.js';
import { CrawlFrontier } from '../site-intelligence/crawl-frontier.js';
import { IndexabilityAssessmentService } from '../site-intelligence/assessment-services.js';

const context = { organizationId: 'org-site', projectId: 'project-site', userId: 'user-site' };
const scope = { organizationId: context.organizationId, projectId: context.projectId };

test('URL normalization is deterministic and rejects unsupported protocols without stripping query identity', () => {
  const service = new UrlNormalizationService();
  const result = service.normalize('HTTPS://Example.COM:443//A/?b=2&a=1#frag');
  assert.equal(result.ok, true);
  assert.equal(result.normalizedUrl, 'https://example.com/A/?a=1&b=2');
  assert.equal(service.normalize('javascript:alert(1)').reason, 'unsupported_protocol');
  assert.equal(service.normalize('https://example.com/?id=1').normalizedUrl !== service.normalize('https://example.com/?id=2').normalizedUrl, true);
});

test('discovery preserves provenance, dedupes normalized URLs, respects bounds, and does not create ProjectPage records', async () => {
  const { service, repositories } = await makeService();
  const result = await service.runDiscovery({
    seedUrls: ['https://example.com/', 'https://EXAMPLE.com:443/#top', 'https://external.test/page'],
    limits: { maxUrls: 3, allowedHosts: ['example.com'] },
    sitemapUrls: ['https://example.com/sitemap.xml'],
    sitemapContentByUrl: {
      'https://example.com/sitemap.xml': '<urlset><url><loc>https://example.com/</loc><lastmod>2026-09-01</lastmod></url></urlset>'
    }
  }, context);
  const urls = await repositories.discoveredUrlRepository.list(scope);
  const home = urls.find((item) => item.normalizedUrl === 'https://example.com/');
  assert.equal(result.run.status, 'completed');
  assert.equal(result.run.acceptedCount <= 3, true);
  assert.equal(urls.filter((item) => item.normalizedUrl === 'https://example.com/').length, 1);
  assert.equal(home.discoverySources.some((source) => source.type === 'configured_seed'), true);
  assert.equal(home.discoverySources.some((source) => source.type === 'sitemap'), true);
  assert.equal(urls.some((item) => item.scopeStatus === 'external'), true);
  assert.equal((await repositories.pageRepository.list(scope)).length, 0);
});

test('sitemap index processing handles child sitemaps, provenance, loops, external URLs, and idempotency', async () => {
  const { service, repositories } = await makeService();
  const input = {
    seedUrls: ['https://example.com/'],
    sitemapUrls: ['https://example.com/index.xml'],
    sitemapContentByUrl: {
      'https://example.com/index.xml': '<sitemapindex><sitemap><loc>https://example.com/child.xml</loc></sitemap><sitemap><loc>https://example.com/index.xml</loc></sitemap></sitemapindex>',
      'https://example.com/child.xml': '<urlset><url><loc>https://example.com/noindex</loc><lastmod>2026-09-01</lastmod></url><url><loc>https://other.test/x</loc></url><url><loc>not a url</loc></url></urlset>'
    }
  };
  await service.runDiscovery(input, context);
  await service.runDiscovery(input, context);
  const sitemaps = await repositories.sitemapSourceRepository.list(scope);
  const urls = await repositories.discoveredUrlRepository.list(scope);
  assert.equal(sitemaps.some((item) => item.type === 'sitemap_index'), true);
  assert.equal(sitemaps.some((item) => item.parentSitemapId), true);
  assert.equal(urls.filter((item) => item.normalizedUrl === 'https://example.com/noindex').length, 1);
  assert.equal(urls.some((item) => item.scopeStatus === 'external'), true);
  assert.equal(urls.find((item) => item.normalizedUrl === 'https://example.com/noindex').metadata.lastmod, '2026-09-01');
});

test('robots policy uses explicit user-agent, extracts sitemap declarations, and keeps robots separate from indexability', async () => {
  const { service } = await makeService();
  const content = 'User-agent: DigiMindBot\nDisallow: /private\nAllow: /private/allowed\nSitemap: https://example.com/sitemap.xml';
  const policy = new RobotsPolicyService();
  assert.equal(policy.evaluate({ content, userAgent: 'DigiMindBot/0.1', url: 'https://example.com/private/page' }).allowed, false);
  assert.equal(policy.evaluate({ content, userAgent: 'DigiMindBot/0.1', url: 'https://example.com/public' }).allowed, true);
  const { snapshot } = await service.recordRobots({ url: 'https://example.com/robots.txt', content, userAgent: 'DigiMindBot/0.1' }, context);
  assert.equal(snapshot.declaredSitemaps[0], 'https://example.com/sitemap.xml');
  assert.equal(snapshot.metadata.userAgent, 'DigiMindBot/0.1');
  assert.equal(Object.prototype.hasOwnProperty.call(snapshot, 'indexed'), false);
});

test('crawl frontier is deterministic, records depth, dedupes, and rejects out-of-scope expansion', () => {
  const frontier = new CrawlFrontier({ maxUrls: 3, maxDepth: 1, scopeCheck: (url) => new URL(url).hostname === 'example.com' });
  frontier.enqueue('https://example.com/b', { depth: 1 });
  frontier.enqueue('https://example.com/a', { depth: 1 });
  frontier.enqueue('https://example.com/a', { depth: 1 });
  frontier.enqueue('https://other.test/', { depth: 1 });
  assert.equal(frontier.next().url, 'https://example.com/a');
  assert.equal(frontier.next().url, 'https://example.com/b');
  assert.equal(frontier.rejected[0].reason, 'out_of_scope');
});

test('site crawl reuses PageFetchProvider and TechnicalPageSnapshot pipeline with budgets and no indexed claims', async () => {
  const { service, repositories } = await makeService({
    fixtures: {
      'https://example.com/': { body: '<html><head><title>Home</title><meta name="description" content="A long enough description for testing."><link rel="canonical" href="https://example.com/"><meta name="robots" content="index,follow"></head><body><h1>Home</h1><a href="/about">About</a><a href="https://outside.test/">Outside</a></body></html>' },
      'https://example.com/about': { body: '<html><head><title>About</title><meta name="robots" content="noindex"><link rel="canonical" href="https://example.com/about"></head><body><h1>About</h1></body></html>' }
    }
  });
  const result = await service.runCrawl({ seedUrls: ['https://example.com/'], crawlBudget: { maxUrls: 5, maxDepth: 1, allowedHosts: ['example.com'] } }, context);
  const snapshots = await repositories.snapshotRepository.list(scope);
  assert.equal(result.crawlRun.status, 'completed');
  assert.equal(snapshots.length, 2);
  assert.equal(result.crawlRun.maxDepthReached, 1);
  assert.equal(result.assessments.some((item) => item.indexability?.state === 'noindex'), true);
  assert.equal(result.assessments.some((item) => Object.prototype.hasOwnProperty.call(item.indexability || {}, 'indexed') && item.indexability.indexed === true), false);
  assert.equal((await repositories.discoveredUrlRepository.list(scope)).some((item) => item.scopeStatus === 'external'), false);
});

test('crawl safety rejects unsupported, private, robots-blocked, and unsafe redirect targets', async () => {
  const { service } = await makeService({
    fixtures: {
      'https://example.com/unsafe-redirect': { redirectChain: [{ from: 'https://example.com/unsafe-redirect', to: 'http://127.0.0.1/admin', statusCode: 302 }] }
    }
  });
  const result = await service.runCrawl({
    seedUrls: ['https://example.com/private', 'ftp://example.com/file', 'http://127.0.0.1/', 'https://example.com/unsafe-redirect'],
    robotsContent: 'User-agent: DigiMindBot\nDisallow: /private',
    crawlBudget: { maxUrls: 10, maxDepth: 0, allowedHosts: ['example.com', '127.0.0.1'] }
  }, context);
  const reasons = result.failures.map((item) => item.reason).join('|');
  assert.match(reasons, /robots_blocked|unsafe_scheme|loopback_ipv4|unsafe_redirect/);
  assert.equal(result.assessments.some((item) => item.crawlability?.state === 'blocked_by_robots'), true);
});

test('indexability states preserve crawlability/indexability/indexed distinctions and conflicting evidence', () => {
  const service = new IndexabilityAssessmentService();
  const base = { finalUrl: 'https://example.com/', technicalSignals: { isHtml: true }, pageData: { robotsMeta: {}, canonicalUrl: 'https://example.com/' } };
  assert.equal(service.evaluate({ snapshot: { ...base, statusCode: 200 } }).state, 'indexable');
  assert.equal(service.evaluate({ snapshot: { ...base, statusCode: 200, pageData: { robotsMeta: { noindex: true }, canonicalUrl: 'https://example.com/' } } }).state, 'noindex');
  assert.equal(service.evaluate({ snapshot: { ...base, statusCode: 200, pageData: { robotsMeta: {}, canonicalUrl: 'https://example.com/canonical' } } }).state, 'canonicalized_elsewhere');
  assert.equal(service.evaluate({ snapshot: { ...base, statusCode: 404 } }).state, 'not_found');
  assert.equal(service.evaluate({ snapshot: { ...base, statusCode: 410 } }).state, 'gone');
  assert.equal(service.evaluate({ snapshot: { ...base, statusCode: 500 } }).state, 'server_error');
  const blocked = service.evaluate({ crawlability: { state: 'blocked_by_robots' } });
  assert.equal(blocked.state, 'blocked_or_unverifiable');
  assert.equal(blocked.indexed, undefined);
});

test('tenant scoped reads prevent cross-project and cross-tenant leakage', async () => {
  const { service, repositories } = await makeService();
  await service.runDiscovery({ seedUrls: ['https://example.com/'] }, context);
  await service.runDiscovery({ seedUrls: ['https://other.test/'] }, { organizationId: 'org-other', projectId: 'project-other' });
  assert.equal((await repositories.discoveredUrlRepository.list(scope)).length, 1);
  assert.equal((await service.getSummary(context)).knownUrls, 1);
});

async function makeService({ fixtures } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'digimind-site-intel-'));
  const repositories = {
    discoveryRunRepository: new SiteDiscoveryRunRepository({ filePath: path.join(dir, 'site-discovery-runs.csv') }),
    discoveredUrlRepository: new DiscoveredUrlRepository({ filePath: path.join(dir, 'discovered-urls.csv') }),
    sitemapSourceRepository: new SitemapSourceRepository({ filePath: path.join(dir, 'sitemap-sources.csv') }),
    robotsSnapshotRepository: new RobotsSnapshotRepository({ filePath: path.join(dir, 'robots-snapshots.csv') }),
    crawlRunRepository: new SiteCrawlRunRepository({ filePath: path.join(dir, 'site-crawl-runs.csv') }),
    pageRepository: new ProjectPageRepository({ filePath: path.join(dir, 'project-pages.csv') }),
    snapshotRepository: new TechnicalPageSnapshotRepository({ filePath: path.join(dir, 'technical-page-snapshots.csv') }),
    issueRepository: new TechnicalSeoIssueRepository({ filePath: path.join(dir, 'technical-seo-issues.csv') }),
    technicalCrawlRunRepository: new TechnicalCrawlRunRepository({ filePath: path.join(dir, 'technical-crawl-runs.csv') }),
    internalLinkRepository: new ProjectInternalLinkRepository({ filePath: path.join(dir, 'project-internal-links.csv') })
  };
  const technicalSeoService = new TechnicalSeoService({
    repositories: {
      snapshotRepository: repositories.snapshotRepository,
      issueRepository: repositories.issueRepository,
      crawlRunRepository: repositories.technicalCrawlRunRepository,
      internalLinkRepository: repositories.internalLinkRepository,
      pageRepository: repositories.pageRepository
    },
    pageFetchRegistry: new PageFetchProviderRegistry({ providers: [new MockPageFetchProvider({ fixtures })] })
  });
  const service = new SiteIntelligenceService({ repositories, technicalSeoService });
  return { service, repositories };
}
