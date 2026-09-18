import { technicalSeoConfig } from '../config/technical-seo.config.js';
import { ProjectPageRepository } from '../data/seo-intelligence-repositories.js';
import { TechnicalCrawlRunRepository, TechnicalPageSnapshotRepository, TechnicalSeoIssueRepository, ProjectInternalLinkRepository } from '../data/technical-seo-repositories.js';
import { createCrawlScope, createTechnicalPageSnapshot } from '../models/technical-seo.js';
import { MockPageFetchProvider, PageFetchProviderRegistry } from '../technical-seo/page-fetch-provider.js';
import { SimpleHtmlParser } from '../technical-seo/html-parser.js';
import { CanonicalAnalysisService, HeadingAnalysisService, IndexabilityService, MetadataAnalysisService, analyzeImages, analyzeLinks } from '../technical-seo/analysis-services.js';
import { TechnicalSeoRuleRegistry } from '../technical-seo/rules.js';
import { normalizeDomain, validateUrlSafety } from '../technical-seo/url-utils.js';
import { createAuditEventFromContext } from './audit-event-factory.js';

export class TechnicalSeoService {
  constructor({ repositories = {}, pageFetchRegistry, htmlParser, ruleRegistry, auditService, domainEventService, projectRepository, config = technicalSeoConfig } = {}) {
    this.snapshotRepository = repositories.snapshotRepository || repositories.technicalPageSnapshots || new TechnicalPageSnapshotRepository();
    this.issueRepository = repositories.issueRepository || repositories.technicalSeoIssues || new TechnicalSeoIssueRepository();
    this.crawlRunRepository = repositories.crawlRunRepository || repositories.technicalCrawlRuns || new TechnicalCrawlRunRepository();
    this.internalLinkRepository = repositories.internalLinkRepository || repositories.projectInternalLinks || new ProjectInternalLinkRepository();
    this.pageRepository = repositories.pageRepository || repositories.projectPages || new ProjectPageRepository();
    this.projectRepository = projectRepository || repositories.projectRepository || repositories.projects || null;
    this.pageFetchRegistry = pageFetchRegistry || new PageFetchProviderRegistry({ providers: [new MockPageFetchProvider()] });
    this.htmlParser = htmlParser || new SimpleHtmlParser();
    this.ruleRegistry = ruleRegistry || new TechnicalSeoRuleRegistry({ rules: undefined });
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
    this.config = config;
    this.indexabilityService = new IndexabilityService();
    this.canonicalService = new CanonicalAnalysisService();
    this.headingService = new HeadingAnalysisService();
    this.metadataService = new MetadataAnalysisService({ config });
  }

  async fetchProjectPage(projectPageId, context = {}, options = {}) {
    const page = await this.getScopedPage(projectPageId, context);
    const request = {
      url: page.url,
      timeoutMs: options.timeoutMs || this.config.fetchTimeoutMs,
      userAgent: options.userAgent || this.config.defaultUserAgent,
      followRedirects: options.followRedirects !== false,
      maxRedirects: options.maxRedirects || this.config.maxRedirectChain,
      maxBodyBytes: options.maxBodyBytes || this.config.maxBodyBytes
    };
    const safety = validateUrlSafety(request.url);
    if (!safety.safe) throw new Error(`Unsafe fetch target blocked: ${safety.reason}`);
    const result = await this.pageFetchRegistry.fetch(request, options.providerName);
    const snapshot = await this.recordSnapshot({ page, fetchResult: result, context, crawlRunId: options.crawlRunId || '' });
    const issues = await this.detectIssues(snapshot, context, { crawlRunId: options.crawlRunId || '' });
    await this.recordInternalLinks(snapshot);
    await this.audit(context, 'technical_page_fetched', 'technical_seo', { type: 'project_page', id: projectPageId }, 'Page fetched', { snapshotId: snapshot.id, issues: issues.length });
    return { success: true, page, snapshot, issues, discoveryCandidates: this.discoveryCandidates(snapshot) };
  }

  async recordSnapshot({ page, fetchResult, context = {}, crawlRunId = '' }) {
    const projectDomain = await this.projectDomain(context, page);
    const isHtml = /^text\/html\b/i.test(fetchResult.contentType || '') || String(fetchResult.body || '').trim().startsWith('<');
    const pageData = isHtml ? this.htmlParser.parse(fetchResult.body, { pageUrl: fetchResult.finalUrl || page.url, projectDomain }) : emptyPageData(fetchResult.body);
    const canonical = this.canonicalService.analyze({ finalUrl: fetchResult.finalUrl, pageData });
    const headings = this.headingService.analyze({ pageData });
    const statusClass = fetchResult.statusCode ? `${Math.floor(fetchResult.statusCode / 100)}xx` : 'unknown';
    const technicalSignals = {
      indexable: false,
      noindex: Boolean(pageData.robotsMeta?.noindex),
      nofollow: Boolean(pageData.robotsMeta?.nofollow),
      canonicalPresent: canonical.canonicalPresent,
      canonicalSelfReferencing: canonical.selfReferencing,
      canonicalExternal: canonical.canonicalExternal,
      canonicalMismatch: canonical.canonicalMismatch,
      redirected: (fetchResult.redirectChain || []).length > 0,
      isHtml,
      hasTitle: Boolean(pageData.title),
      hasMetaDescription: Boolean(pageData.metaDescription),
      hasH1: headings.hasH1,
      multipleH1: headings.multipleH1,
      hasRobotsMeta: Boolean(pageData.robotsMeta?.raw),
      hasViewport: Boolean(pageData.hasViewport),
      https: String(fetchResult.finalUrl || '').startsWith('https://'),
      statusClass
    };
    const indexability = this.indexabilityService.evaluate({ statusCode: fetchResult.statusCode, technicalSignals, pageData, redirectChain: fetchResult.redirectChain });
    technicalSignals.indexable = indexability.indexable;
    const snapshot = createTechnicalPageSnapshot({
      organizationId: context.organizationId || page.organizationId,
      projectId: context.projectId || page.projectId,
      projectPageId: page.id,
      requestedUrl: fetchResult.requestedUrl,
      finalUrl: fetchResult.finalUrl,
      fetchProvider: this.pageFetchRegistry.getDefault()?.providerName || 'unknown',
      statusCode: fetchResult.statusCode,
      contentType: fetchResult.contentType,
      redirectChain: fetchResult.redirectChain,
      pageData,
      technicalSignals,
      metadata: { fetch: fetchResult.metadata || {}, crawlRunId }
    });
    return this.snapshotRepository.create(snapshot);
  }

  async analyzeSnapshot(snapshot, context = {}) {
    const linkMetrics = analyzeLinks(snapshot, context.knownTargetStatuses || {});
    return {
      indexability: this.indexabilityService.evaluate(snapshot),
      metadata: this.metadataService.analyze(snapshot),
      canonical: this.canonicalService.analyze(snapshot),
      headings: this.headingService.analyze(snapshot),
      links: linkMetrics,
      images: analyzeImages(snapshot),
      structuredData: snapshot.pageData.structuredData || []
    };
  }

  async detectIssues(snapshot, context = {}, options = {}) {
    const analysis = await this.analyzeSnapshot(snapshot, context);
    const findings = this.ruleRegistry.evaluate(snapshot, { ...context, brokenInternalLinks: analysis.links.brokenInternalLinks });
    return this.issueRepository.createMany(findings.map((finding) => ({ ...finding, organizationId: snapshot.organizationId, projectId: snapshot.projectId, projectPageId: snapshot.projectPageId, snapshotId: snapshot.id, crawlRunId: options.crawlRunId || snapshot.metadata?.crawlRunId || '' })));
  }

  async getLatestPageAnalysis(projectPageId, context = {}, filters = {}) {
    const page = await this.getScopedPage(projectPageId, context);
    const latestSnapshot = await this.snapshotRepository.getLatestForPage(projectPageId, { organizationId: context.organizationId, projectId: context.projectId });
    if (!latestSnapshot) return { page, latestSnapshot: null, openIssues: [], indexability: { indexable: false, reasons: ['not_analyzed'] } };
    const analysis = await this.analyzeSnapshot(latestSnapshot, context);
    const openIssues = (await this.issueRepository.list({ organizationId: context.organizationId, projectId: context.projectId, projectPageId, status: 'open' })).slice(0, Math.min(Number(filters.limit || this.config.maxIssuesPerPageRead), 100));
    return { page, latestSnapshot, ...analysis, openIssues };
  }

  async getProjectTechnicalSummary(context = {}) {
    const filter = { organizationId: context.organizationId, projectId: context.projectId };
    const [pages, snapshots, issues, crawls] = await Promise.all([
      this.pageRepository.list(filter),
      this.snapshotRepository.list(filter),
      this.issueRepository.list({ ...filter, status: 'open' }),
      this.crawlRunRepository.list(filter)
    ]);
    const latestByPage = new Map();
    for (const snapshot of snapshots) if (!latestByPage.has(snapshot.projectPageId)) latestByPage.set(snapshot.projectPageId, snapshot);
    const latest = [...latestByPage.values()];
    const countIssue = (code) => issues.filter((issue) => issue.issueCode === code).length;
    return {
      projectId: context.projectId,
      latestCrawl: crawls[0] || null,
      pages: { total: pages.length, analyzed: latest.length, indexable: latest.filter((s) => s.technicalSignals.indexable).length, nonIndexable: latest.filter((s) => !s.technicalSignals.indexable).length },
      issues: { totalOpen: issues.length, critical: countByValue(issues, 'severity', 'critical'), error: countByValue(issues, 'severity', 'error'), warning: countByValue(issues, 'severity', 'warning'), info: countByValue(issues, 'severity', 'info'), byCategory: countBy(issues, 'category') },
      metadataIssues: countIssue('NO_TITLE') + countIssue('NO_META_DESCRIPTION'),
      canonicalIssues: countIssue('NO_CANONICAL') + countIssue('CANONICAL_EXTERNAL') + countIssue('CANONICAL_MISMATCH'),
      headingIssues: countIssue('NO_H1') + countIssue('MULTIPLE_H1'),
      statusIssues: countIssue('PAGE_4XX') + countIssue('PAGE_5XX'),
      linkIssues: countIssue('BROKEN_INTERNAL_LINK'),
      pagesAnalyzed: latest.length,
      indexablePages: latest.filter((s) => s.technicalSignals.indexable).length,
      nonIndexablePages: latest.filter((s) => !s.technicalSignals.indexable).length,
      pagesWithErrors: new Set(issues.filter((i) => ['error', 'critical'].includes(i.severity)).map((i) => i.projectPageId)).size,
      pagesWithWarnings: new Set(issues.filter((i) => i.severity === 'warning').map((i) => i.projectPageId)).size,
      openIssues: issues.length,
      criticalIssues: countByValue(issues, 'severity', 'critical'),
      errorIssues: countByValue(issues, 'severity', 'error'),
      warningIssues: countByValue(issues, 'severity', 'warning'),
      redirectedPages: latest.filter((s) => s.technicalSignals.redirected).length,
      missingTitles: countIssue('NO_TITLE'),
      missingMetaDescriptions: countIssue('NO_META_DESCRIPTION'),
      missingH1: countIssue('NO_H1'),
      multipleH1: countIssue('MULTIPLE_H1'),
      missingCanonicals: countIssue('NO_CANONICAL')
    };
  }

  async createCrawlRun(input = {}, context = {}) {
    const project = context.project || await this.projectRepository?.findById?.(context.projectId);
    const scope = createCrawlScope({ maxPages: this.config.maxPagesPerCrawl, maxDepth: this.config.defaultMaxDepth, allowedDomains: [normalizeDomain(project?.domain || project?.websiteUrl || '')], ...input.scope, organizationId: context.organizationId, projectId: context.projectId });
    const crawl = await this.crawlRunRepository.create({ organizationId: context.organizationId, projectId: context.projectId, status: 'pending', scope, createdByUserId: context.userId || input.createdByUserId || '', metadata: input.metadata || {} });
    await this.audit(context, 'technical_crawl_created', 'technical_seo', { type: 'technical_crawl', id: crawl.id }, 'Technical crawl created');
    return { success: true, crawl };
  }

  async completeCrawlRun(crawlId, context = {}, summary = {}) {
    const crawl = await this.getScopedCrawlRun(crawlId, context);
    const status = summary.status || (summary.pagesFailed > 0 ? 'completed_with_warnings' : 'completed');
    const updated = await this.crawlRunRepository.updateStatus(crawl.id, status, { ...summary, completedAt: summary.completedAt || new Date().toISOString() });
    await this.audit(context, 'technical_crawl_completed', 'technical_seo', { type: 'technical_crawl', id: crawl.id }, 'Technical crawl completed');
    await this.publish(context, status === 'failed' ? 'technical_crawl_failed' : 'technical_crawl_completed', crawl.id, summary);
    return { success: true, crawl: updated };
  }

  async updateIssueStatus(issueId, status, context = {}, metadata = {}) {
    const issue = await this.issueRepository.findById(issueId);
    if (!issue || issue.organizationId !== context.organizationId || issue.projectId !== context.projectId) throw new Error('Technical SEO issue not found.');
    const updated = status === 'resolved' ? await this.issueRepository.resolve(issueId, { metadata }) : await this.issueRepository.updateStatus(issueId, status, { metadata });
    await this.audit(context, 'technical_issue_status_changed', 'technical_seo', { type: 'technical_seo_issue', id: issueId }, 'Technical issue status changed', { status });
    return { success: true, issue: updated };
  }

  async getScopedCrawlRun(crawlId, context = {}) {
    const crawl = await this.crawlRunRepository.findById(crawlId);
    if (!crawl || crawl.organizationId !== context.organizationId || crawl.projectId !== context.projectId) throw new Error('Technical crawl run not found.');
    return crawl;
  }

  async listCrawlRuns(context = {}, filters = {}) { return this.crawlRunRepository.list({ ...filters, organizationId: context.organizationId, projectId: context.projectId }); }
  async listIssues(context = {}, filters = {}) { return this.issueRepository.list({ ...filters, organizationId: context.organizationId, projectId: context.projectId }); }

  async getScopedPage(projectPageId, context = {}) {
    const page = await this.pageRepository.findById(projectPageId);
    if (!page || page.organizationId !== context.organizationId || page.projectId !== context.projectId) throw new Error('Project page not found.');
    return page;
  }

  discoveryCandidates(snapshot) {
    return (snapshot.pageData.links || []).filter((link) => link.linkType === 'internal').map((link) => ({ url: link.href, normalizedUrl: link.normalizedUrl, sourcePageId: snapshot.projectPageId, anchorText: link.anchorText, discoveredAt: snapshot.capturedAt }));
  }

  async recordInternalLinks(snapshot) {
    for (const candidate of this.discoveryCandidates(snapshot)) await this.internalLinkRepository.create({ organizationId: snapshot.organizationId, projectId: snapshot.projectId, sourcePageId: snapshot.projectPageId, targetUrl: candidate.normalizedUrl, anchorText: candidate.anchorText, discoveredAt: candidate.discoveredAt });
  }

  async projectDomain(context, page) {
    const project = context.project || await this.projectRepository?.findById?.(context.projectId || page.projectId);
    return normalizeDomain(project?.domain || project?.websiteUrl || page.url);
  }

  async audit(context, action, category, target, summary, metadata = {}) {
    if (!this.auditService) return null;
    return this.auditService.record(createAuditEventFromContext({ context, action, category, target, outcome: 'success', summary, metadata }));
  }

  async publish(context, eventType, sourceId, payload = {}) {
    if (!this.domainEventService) return null;
    return this.domainEventService.publish({ organizationId: context.organizationId, projectId: context.projectId, actorUserId: context.userId, eventType, category: 'technical_seo', sourceType: 'technical_crawl', sourceId, payload });
  }
}

function emptyPageData(body = '') { return { title: '', metaDescription: '', canonicalUrl: '', robotsMeta: {}, htmlLang: '', headings: [], links: [], images: [], structuredData: [], textLength: String(body || '').length, htmlLength: String(body || '').length }; }
function countBy(items, field) { return items.reduce((acc, item) => ({ ...acc, [item[field] || 'unknown']: (acc[item[field] || 'unknown'] || 0) + 1 }), {}); }
function countByValue(items, field, value) { return items.filter((item) => item[field] === value).length; }
