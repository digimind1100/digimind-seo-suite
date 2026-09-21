import { siteIntelligenceConfig } from '../config/site-intelligence.config.js';
import { DiscoveredUrlRepository, RobotsSnapshotRepository, SiteCrawlRunRepository, SiteDiscoveryRunRepository, SitemapSourceRepository } from '../data/site-intelligence-repositories.js';
import { ProjectPageRepository } from '../data/seo-intelligence-repositories.js';
import { ProjectInternalLinkRepository, TechnicalPageSnapshotRepository, TechnicalSeoIssueRepository } from '../data/technical-seo-repositories.js';
import { CrawlabilityAssessmentService, IndexabilityAssessmentService } from '../site-intelligence/assessment-services.js';
import { CrawlFrontier } from '../site-intelligence/crawl-frontier.js';
import { RobotsPolicyService } from '../site-intelligence/robots-policy-service.js';
import { SitemapService } from '../site-intelligence/sitemap-service.js';
import { UrlNormalizationService } from '../site-intelligence/url-normalization-service.js';
import { validateUrlSafety } from '../technical-seo/url-utils.js';

export class SiteIntelligenceService {
  constructor({ repositories = {}, technicalSeoService, jobService, config = siteIntelligenceConfig } = {}) {
    this.discoveryRunRepository = repositories.discoveryRunRepository || repositories.siteDiscoveryRuns || new SiteDiscoveryRunRepository();
    this.discoveredUrlRepository = repositories.discoveredUrlRepository || repositories.discoveredUrls || new DiscoveredUrlRepository();
    this.sitemapSourceRepository = repositories.sitemapSourceRepository || repositories.sitemapSources || new SitemapSourceRepository();
    this.robotsSnapshotRepository = repositories.robotsSnapshotRepository || repositories.robotsSnapshots || new RobotsSnapshotRepository();
    this.crawlRunRepository = repositories.crawlRunRepository || repositories.siteCrawlRuns || new SiteCrawlRunRepository();
    this.pageRepository = repositories.pageRepository || repositories.projectPages || new ProjectPageRepository();
    this.snapshotRepository = repositories.snapshotRepository || repositories.technicalPageSnapshots || new TechnicalPageSnapshotRepository();
    this.issueRepository = repositories.issueRepository || repositories.technicalSeoIssues || new TechnicalSeoIssueRepository();
    this.internalLinkRepository = repositories.internalLinkRepository || repositories.projectInternalLinks || new ProjectInternalLinkRepository();
    this.technicalSeoService = technicalSeoService;
    this.jobService = jobService || null;
    this.config = config;
    this.urlNormalizer = new UrlNormalizationService({ config });
    this.robotsPolicyService = new RobotsPolicyService();
    this.sitemapService = new SitemapService({ config, urlNormalizer: this.urlNormalizer });
    this.crawlabilityService = new CrawlabilityAssessmentService();
    this.indexabilityService = new IndexabilityAssessmentService();
  }

  async runDiscovery(input = {}, context = {}) {
    const limits = this.normalizedLimits(input.limits || {});
    const allowedHosts = limits.allowedHosts.length ? limits.allowedHosts : this.hostsFromSeeds(input.seedUrls || input.configuredSeeds || []);
    const run = await this.discoveryRunRepository.create({
      organizationId: context.organizationId,
      projectId: context.projectId,
      status: 'running',
      startedAt: new Date().toISOString(),
      sourceTypes: sourceTypesFor(input),
      limits: { ...limits, allowedHosts }
    });
    const stats = { discoveredCount: 0, acceptedCount: 0, rejectedCount: 0 };
    const warnings = [];
    const addUrl = async (url, { sourceType, sourceId = '', depth = 0, metadata = {}, projectPageId = '' } = {}) => {
      stats.discoveredCount += 1;
      if (stats.acceptedCount >= limits.maxUrls) { stats.rejectedCount += 1; warnings.push('max_urls_reached'); return null; }
      const normalized = this.urlNormalizer.normalize(url);
      if (!normalized.ok) { stats.rejectedCount += 1; return null; }
      const scopeStatus = this.urlNormalizer.isAllowedHost(normalized.normalizedUrl, allowedHosts) ? 'in_scope' : 'external';
      if (scopeStatus !== 'in_scope') stats.rejectedCount += 1;
      const record = await this.discoveredUrlRepository.create({
        organizationId: context.organizationId,
        projectId: context.projectId,
        normalizedUrl: normalized.normalizedUrl,
        originalUrl: url,
        host: normalized.host,
        path: normalized.path,
        minimumDepth: depth,
        scopeStatus,
        projectPageId,
        discoverySources: [{ type: sourceType, sourceId }],
        metadata: { ...metadata, discoveryRunId: run.id }
      });
      if (scopeStatus === 'in_scope') stats.acceptedCount += 1;
      return record;
    };
    for (const url of input.seedUrls || input.configuredSeeds || []) await addUrl(url, { sourceType: 'configured_seed' });
    const pages = input.projectPages || await this.pageRepository.list({ organizationId: context.organizationId, projectId: context.projectId });
    for (const page of pages) await addUrl(page.url, { sourceType: 'project_page', sourceId: page.id, projectPageId: page.id });
    for (const link of input.internalLinks || []) await addUrl(link.targetUrl || link.url, { sourceType: 'internal_link', sourceId: link.sourcePageId, depth: Number(link.depth || 1) });
    for (const record of input.searchPerformancePages || []) await addUrl(record.url || record.pageUrl || record.normalizedPageUrl, { sourceType: 'search_performance', sourceId: record.id });
    for (const result of input.serpEvidenceUrls || []) await addUrl(result.url || result, { sourceType: 'serp_evidence', sourceId: result.id || '' });
    for (const sitemapUrl of input.sitemapUrls || []) {
      const sitemapResult = await this.sitemapService.process({
        context,
        sitemapUrl,
        contentByUrl: input.sitemapContentByUrl || {},
        allowedHosts,
        repositories: this,
        runId: run.id
      });
      warnings.push(...sitemapResult.warnings);
    }
    const discovered = await this.discoveredUrlRepository.list({ organizationId: context.organizationId, projectId: context.projectId });
    const completed = await this.discoveryRunRepository.updateStatus(run.id, warnings.length ? 'completed_with_warnings' : 'completed', {
      completedAt: new Date().toISOString(),
      discoveredCount: stats.discoveredCount,
      acceptedCount: discovered.filter((item) => item.scopeStatus === 'in_scope').length,
      rejectedCount: stats.rejectedCount,
      coverageStatus: stats.acceptedCount >= limits.maxUrls ? 'limited' : 'partial',
      metadata: { warnings }
    });
    return { success: true, run: completed, discoveredUrls: discovered, warnings };
  }

  async recordRobots(input = {}, context = {}) {
    const snapshot = this.robotsPolicyService.snapshotFromFetch({
      organizationId: context.organizationId,
      projectId: context.projectId,
      url: input.url,
      statusCode: input.statusCode ?? 200,
      fetchStatus: input.fetchStatus || 'success',
      content: input.content || '',
      metadata: { userAgent: input.userAgent || this.config.defaultUserAgent }
    });
    const created = await this.robotsSnapshotRepository.create(snapshot);
    for (const sitemapUrl of created.declaredSitemaps) {
      await this.sitemapSourceRepository.create({ organizationId: context.organizationId, projectId: context.projectId, url: sitemapUrl, type: 'unknown', status: 'declared', discoveredFrom: 'robots', metadata: { robotsSnapshotId: created.id } });
    }
    return { success: true, snapshot: created };
  }

  async runCrawl(input = {}, context = {}) {
    if (!this.technicalSeoService) throw new Error('Existing TechnicalSeoService is required for site crawl.');
    const budget = this.normalizedCrawlBudget(input.crawlBudget || {});
    const allowedHosts = budget.allowedHosts.length ? budget.allowedHosts : this.hostsFromSeeds(input.seedUrls || []);
    const run = await this.crawlRunRepository.create({
      organizationId: context.organizationId,
      projectId: context.projectId,
      discoveryRunId: input.discoveryRunId || '',
      status: 'running',
      startedAt: new Date().toISOString(),
      seedUrls: input.seedUrls || [],
      crawlBudget: { ...budget, allowedHosts }
    });
    const frontier = new CrawlFrontier({ maxUrls: budget.maxUrls, maxDepth: budget.maxDepth, scopeCheck: (url) => this.urlNormalizer.isAllowedHost(url, allowedHosts) });
    for (const seed of input.seedUrls || []) {
      const normalized = this.urlNormalizer.normalize(seed);
      if (normalized.ok) frontier.enqueue(normalized.normalizedUrl, { depth: 0, source: 'configured_seed' });
    }
    const robots = input.robotsContent ? this.robotsPolicyService.parse(input.robotsContent) : null;
    const snapshots = [];
    const failures = [];
    const assessments = [];
    let maxDepthReached = 0;
    while (frontier.size > 0) {
      const item = frontier.next();
      maxDepthReached = Math.max(maxDepthReached, item.depth);
      const safety = validateUrlSafety(item.url);
      const robotsDecision = robots ? this.robotsPolicyService.evaluate({ content: robots, userAgent: budget.userAgent, url: item.url }) : null;
      if (!safety.safe || robotsDecision?.allowed === false) {
        failures.push({ url: item.url, reason: safety.reason || 'robots_blocked' });
        assessments.push({ url: item.url, crawlability: this.crawlabilityService.evaluate({ url: item.url, safety, robots: robotsDecision, userAgent: budget.userAgent }) });
        continue;
      }
      const discovered = await this.discoveredUrlRepository.findByNormalizedUrl({ organizationId: context.organizationId, projectId: context.projectId, normalizedUrl: item.url });
      const page = { id: discovered?.projectPageId || `site-crawl-url-${hashish(item.url)}`, organizationId: context.organizationId, projectId: context.projectId, url: item.url };
      const request = { url: item.url, timeoutMs: budget.timeoutMs, userAgent: budget.userAgent, followRedirects: true, maxRedirects: budget.maxRedirects, maxBodyBytes: budget.maxResponseBytes };
      const fetchResult = await this.technicalSeoService.pageFetchRegistry.fetch(request, input.providerName);
      const crawlability = this.crawlabilityService.evaluate({ url: item.url, safety, robots: robotsDecision, fetchResult, userAgent: budget.userAgent });
      if (fetchResult.metadata?.error) {
        failures.push({ url: item.url, reason: fetchResult.metadata.error });
        assessments.push({ url: item.url, crawlability });
        continue;
      }
      const snapshot = await this.technicalSeoService.recordSnapshot({ page, fetchResult, context, crawlRunId: run.id });
      await this.technicalSeoService.detectIssues(snapshot, context, { crawlRunId: run.id });
      await this.technicalSeoService.recordInternalLinks(snapshot);
      const indexability = this.indexabilityService.evaluate({ snapshot, crawlability });
      snapshots.push(snapshot);
      assessments.push({ url: item.url, crawlability, indexability });
      for (const link of this.technicalSeoService.discoveryCandidates(snapshot)) {
        const normalized = this.urlNormalizer.normalize(link.normalizedUrl);
        if (!normalized.ok) continue;
        await this.discoveredUrlRepository.create({
          organizationId: context.organizationId,
          projectId: context.projectId,
          normalizedUrl: normalized.normalizedUrl,
          originalUrl: link.url || link.normalizedUrl,
          host: normalized.host,
          path: normalized.path,
          minimumDepth: item.depth + 1,
          scopeStatus: this.urlNormalizer.isAllowedHost(normalized.normalizedUrl, allowedHosts) ? 'in_scope' : 'external',
          discoverySources: [{ type: 'internal_link', sourceId: snapshot.id }],
          metadata: { crawlRunId: run.id }
        });
        frontier.enqueue(normalized.normalizedUrl, { depth: item.depth + 1, source: 'internal_link' });
      }
    }
    const completed = await this.crawlRunRepository.updateStatus(run.id, failures.length ? 'completed_with_warnings' : 'completed', {
      completedAt: new Date().toISOString(),
      queuedCount: frontier.queued.size,
      visitedCount: frontier.visited.size,
      successCount: snapshots.length,
      failureCount: failures.length,
      blockedCount: failures.filter((item) => item.reason === 'robots_blocked').length,
      maxDepthReached,
      coverageStatus: frontier.rejected.length ? 'limited' : 'partial',
      metadata: { failures, rejected: frontier.rejected, assessments }
    });
    return { success: true, crawlRun: completed, snapshots, failures, assessments };
  }

  async getSummary(context = {}, filters = {}) {
    const limit = boundedLimit(filters.limit, this.config.maxReadLimit);
    const scoped = { organizationId: context.organizationId, projectId: context.projectId };
    const [discovered, sitemaps, robots, crawls, snapshots] = await Promise.all([
      this.discoveredUrlRepository.list(scoped),
      this.sitemapSourceRepository.list(scoped),
      this.robotsSnapshotRepository.list(scoped),
      this.crawlRunRepository.list(scoped),
      this.snapshotRepository.list(scoped)
    ]);
    const latestSnapshots = new Map();
    for (const snapshot of snapshots) if (!latestSnapshots.has(snapshot.requestedUrl)) latestSnapshots.set(snapshot.requestedUrl, snapshot);
    return {
      projectId: context.projectId,
      knownUrls: discovered.length,
      urlsBySource: countSources(discovered),
      sitemapCoverage: this.sitemapCoverage(discovered, sitemaps, [...latestSnapshots.values()]),
      crawlability: distribution(crawls.flatMap((run) => run.metadata?.assessments || []).map((item) => item.crawlability?.state || 'unknown')),
      indexability: distribution(crawls.flatMap((run) => run.metadata?.assessments || []).map((item) => item.indexability?.state || 'unknown')),
      latestRobotsSnapshot: robots[0] || null,
      latestCrawl: crawls[0] || null,
      coverageCompleteness: { status: crawls[0]?.coverageStatus || 'unknown', incompleteCrawlIsCompleteSiteKnowledge: false },
      urls: discovered.slice(0, limit)
    };
  }

  sitemapCoverage(discovered = [], sitemaps = [], snapshots = []) {
    const sitemapUrls = discovered.filter((item) => item.discoverySources.some((source) => source.type === 'sitemap'));
    const byUrl = new Map(snapshots.map((snapshot) => [snapshot.requestedUrl, snapshot]));
    return {
      sitemapCount: sitemaps.length,
      declaredUrlCount: sitemapUrls.length,
      uniqueUrlCount: new Set(sitemapUrls.map((item) => item.normalizedUrl)).size,
      crawlableUrlCount: sitemapUrls.filter((item) => byUrl.has(item.normalizedUrl)).length,
      nonIndexableUrlCount: sitemapUrls.filter((item) => byUrl.get(item.normalizedUrl)?.pageData?.robotsMeta?.noindex).length,
      redirectUrlCount: sitemapUrls.filter((item) => byUrl.get(item.normalizedUrl)?.technicalSignals?.redirected).length,
      brokenUrlCount: sitemapUrls.filter((item) => [404, 410].includes(byUrl.get(item.normalizedUrl)?.statusCode)).length,
      externalUrlCount: sitemapUrls.filter((item) => item.scopeStatus === 'external').length,
      invalidUrlCount: 0,
      evidenceCompleteness: byUrl.size ? 'partial' : 'unknown',
      googleIndexCoverageClaims: 0
    };
  }

  async createJob(jobType, input = {}, context = {}) {
    if (!this.jobService) return { success: false, job: null };
    return this.jobService.createJob({ jobType, jobName: jobType, payload: input, idempotencyKey: `${jobType}:${context.organizationId}:${context.projectId}:${JSON.stringify(input)}` }, context);
  }

  normalizedLimits(input = {}) {
    return {
      maxUrls: clamp(input.maxUrls, 1, this.config.maxUrlsPerDiscoveryRun),
      maxDepth: clamp(input.maxDepth, 0, this.config.maxDepth),
      allowedHosts: arrayOfStrings(input.allowedHosts),
      allowedProtocols: arrayOfStrings(input.allowedProtocols).filter((item) => this.config.allowedProtocols.includes(item)).length ? arrayOfStrings(input.allowedProtocols).filter((item) => this.config.allowedProtocols.includes(item)) : this.config.allowedProtocols
    };
  }

  normalizedCrawlBudget(input = {}) {
    return {
      maxUrls: clamp(input.maxUrls || input.maxUrlsPerRun, 1, this.config.maxUrlsPerCrawlRun),
      maxDepth: clamp(input.maxDepth, 0, this.config.maxDepth),
      maxResponseBytes: clamp(input.maxResponseBytes, 1024, this.config.maxResponseBytes),
      timeoutMs: clamp(input.timeoutMs || input.timeout, 100, this.config.fetchTimeoutMs),
      maxRedirects: clamp(input.maxRedirects, 0, this.config.maxRedirects),
      allowedHosts: arrayOfStrings(input.allowedHosts),
      userAgent: input.userAgent || this.config.defaultUserAgent
    };
  }

  hostsFromSeeds(seedUrls = []) {
    return [...new Set(seedUrls.map((url) => this.urlNormalizer.normalize(url)).filter((item) => item.ok).map((item) => item.host))];
  }
}

function sourceTypesFor(input = {}) {
  const sources = [];
  if ((input.seedUrls || input.configuredSeeds || []).length) sources.push('configured_seed');
  if ((input.sitemapUrls || []).length) sources.push('sitemap');
  if ((input.internalLinks || []).length) sources.push('internal_link');
  sources.push('project_page');
  if ((input.searchPerformancePages || []).length) sources.push('search_performance');
  if ((input.serpEvidenceUrls || []).length) sources.push('serp_evidence');
  return [...new Set(sources)];
}
function clamp(value, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return max;
  return Math.min(max, Math.max(min, parsed));
}
function arrayOfStrings(value) { return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []; }
function boundedLimit(value, max) { return Math.min(max, Math.max(1, Number(value || 25))); }
function countSources(urls) {
  const counts = {};
  for (const url of urls) for (const source of url.discoverySources || []) counts[source.type] = (counts[source.type] || 0) + 1;
  return counts;
}
function distribution(values = []) { return values.reduce((acc, value) => ({ ...acc, [value]: (acc[value] || 0) + 1 }), {}); }
function hashish(value) {
  let hash = 0;
  for (const char of String(value)) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  return Math.abs(hash).toString(16);
}
