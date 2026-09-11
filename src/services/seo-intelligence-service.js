import { seoIntelligenceConfig } from '../config/seo-intelligence.config.js';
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
  normalizeSerpResults
} from '../models/seo-intelligence.js';
import {
  KeywordMetricsRepository,
  ProjectPageRepository,
  SearchMarketRepository,
  SeoCompetitorRepository,
  SeoKeywordRepository,
  SerpSnapshotRepository
} from '../data/seo-intelligence-repositories.js';
import { createAuditEventFromContext } from './audit-event-factory.js';

export class SeoIntelligenceService {
  constructor({ repositories = {}, projectRepository, auditService, domainEventService, clock, config = seoIntelligenceConfig } = {}) {
    this.searchMarketRepository = repositories.searchMarketRepository || repositories.searchMarkets || new SearchMarketRepository();
    this.keywordRepository = repositories.keywordRepository || repositories.seoKeywords || new SeoKeywordRepository();
    this.pageRepository = repositories.pageRepository || repositories.projectPages || new ProjectPageRepository();
    this.competitorRepository = repositories.competitorRepository || repositories.seoCompetitors || new SeoCompetitorRepository();
    this.serpSnapshotRepository = repositories.serpSnapshotRepository || repositories.serpSnapshots || new SerpSnapshotRepository();
    this.keywordMetricsRepository = repositories.keywordMetricsRepository || repositories.keywordMetrics || new KeywordMetricsRepository();
    this.projectRepository = projectRepository || repositories.projectRepository || repositories.projects || null;
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
    this.clock = clock || { isoNow: () => new Date().toISOString(), now: () => new Date() };
    this.config = config;
  }

  async createSearchMarket(input, context = {}) {
    const market = await this.searchMarketRepository.create(createSearchMarket(this.scoped(input, context)));
    await this.audit(context, 'search_market_created', 'market', market.id);
    return { success: true, market };
  }

  async addKeyword(input, context = {}) {
    await this.assertMarket(input.marketId, context);
    if (input.targetPageId) await this.requirePage(input.targetPageId, context);
    const keyword = await this.keywordRepository.create(createSeoKeyword({ ...this.scoped(input, context), normalizedKeyword: normalizeKeyword(input.keyword), priority: input.priority || this.config.defaultKeywordPriority }));
    await this.audit(context, 'keyword_added', 'keyword', keyword.id);
    return { success: true, keyword };
  }

  async trackKeyword(id, context = {}) {
    const keyword = await this.requireKeyword(id, context);
    const updated = await this.keywordRepository.updateStatus(keyword.id, 'tracked');
    await this.audit(context, 'keyword_tracking_started', 'keyword', keyword.id);
    await this.event(context, 'keyword_tracking_started', 'keyword', keyword.id, { keywordId: keyword.id });
    return { success: true, keyword: updated };
  }

  async pauseKeyword(id, context = {}) {
    const keyword = await this.requireKeyword(id, context);
    const updated = await this.keywordRepository.updateStatus(keyword.id, 'paused');
    await this.audit(context, 'keyword_paused', 'keyword', keyword.id);
    return { success: true, keyword: updated };
  }

  async addCompetitor(input, context = {}) {
    const competitor = await this.competitorRepository.create(createSeoCompetitor({ ...this.scoped(input, context), priority: input.priority || this.config.defaultCompetitorPriority }));
    await this.audit(context, 'competitor_added', 'competitor', competitor.id);
    return { success: true, competitor };
  }

  async trackCompetitor(id, context = {}) {
    const competitor = await this.requireCompetitor(id, context);
    const updated = await this.competitorRepository.updateStatus(competitor.id, 'tracked');
    await this.audit(context, 'competitor_tracking_started', 'competitor', competitor.id);
    await this.event(context, 'competitor_tracking_started', 'competitor', competitor.id, { competitorId: competitor.id });
    return { success: true, competitor: updated };
  }

  async pauseCompetitor(id, context = {}) {
    const competitor = await this.requireCompetitor(id, context);
    const updated = await this.competitorRepository.updateStatus(competitor.id, 'paused');
    await this.audit(context, 'competitor_paused', 'competitor', competitor.id);
    return { success: true, competitor: updated };
  }

  async addProjectPage(input, context = {}) {
    const page = await this.pageRepository.create(createProjectPage(this.scoped(input, context)));
    await this.audit(context, 'project_page_added', 'project_page', page.id);
    return { success: true, page };
  }

  async assignKeywordToPage(keywordId, pageId, context = {}) {
    const keyword = await this.requireKeyword(keywordId, context);
    const page = await this.requirePage(pageId, context);
    if (keyword.organizationId !== page.organizationId || keyword.projectId !== page.projectId) throw new Error('Keyword and page must belong to the same project.');
    const updatedKeyword = await this.keywordRepository.updateTargetPage(keyword.id, page.id);
    const updatedPage = await this.pageRepository.updatePrimaryKeyword(page.id, keyword.id);
    await this.audit(context, 'keyword_target_page_changed', 'keyword', keyword.id);
    return { success: true, keyword: updatedKeyword, page: updatedPage };
  }

  async recordSerpSnapshot(input, context = {}) {
    const keyword = await this.requireKeyword(input.keywordId, context);
    const market = await this.assertMarket(input.marketId || keyword.marketId, context);
    const project = await this.projectRepository?.findById?.(context.projectId);
    const results = normalizeSerpResults(input.results || []);
    const snapshot = await this.serpSnapshotRepository.create(createSerpSnapshot({
      ...this.scoped(input, context),
      marketId: market.id,
      query: input.query || keyword.keyword,
      results,
      projectPosition: input.projectPosition || detectProjectPosition(results, project?.domain || project?.websiteUrl || ''),
      provider: input.provider || 'system'
    }));
    await this.audit(context, 'serp_snapshot_recorded', 'serp_snapshot', snapshot.id);
    await this.event(context, 'serp_snapshot_recorded', 'serp_snapshot', snapshot.id, { keywordId: keyword.id });
    return { success: true, snapshot };
  }

  async recordKeywordMetrics(input, context = {}) {
    const keyword = await this.requireKeyword(input.keywordId, context);
    const market = await this.assertMarket(input.marketId || keyword.marketId, context);
    const snapshot = await this.keywordMetricsRepository.create(createKeywordMetricsSnapshot({ ...this.scoped(input, context), marketId: market.id, provider: input.provider || 'system' }));
    return { success: true, snapshot };
  }

  async getKeywordIntelligence(keywordId, context = {}) {
    const keyword = await this.requireKeyword(keywordId, context);
    const [market, targetPage, latestMetrics, latestSerp, competitors] = await Promise.all([
      this.searchMarketRepository.findById(keyword.marketId),
      keyword.targetPageId ? this.pageRepository.findById(keyword.targetPageId) : null,
      this.keywordMetricsRepository.getLatestForKeyword(keyword.id),
      this.serpSnapshotRepository.getLatestForKeyword(keyword.id),
      this.competitorRepository.list({ organizationId: context.organizationId, projectId: context.projectId })
    ]);
    const competitorsRanking = deriveTrackedCompetitorResults(latestSerp?.results || [], competitors).filter((result) => result.trackedCompetitor);
    return {
      keyword,
      market,
      intent: keyword.intent,
      status: keyword.status,
      priority: keyword.priority,
      targetPage,
      latestMetrics,
      latestSerp,
      currentPosition: latestSerp?.projectPosition || null,
      competitorsRanking,
      historySummary: {
        serpFreshness: freshnessStatus(latestSerp, { now: this.clock.now(), maxAgeHours: this.config.serpFreshnessHours }),
        metricsFreshness: freshnessStatus(latestMetrics, { now: this.clock.now(), maxAgeHours: this.config.keywordMetricsFreshnessHours })
      }
    };
  }

  async getProjectSeoContext(context = {}, filters = {}) {
    const scope = { organizationId: context.organizationId, projectId: context.projectId };
    const [project, markets, keywords, competitors, pages, serp, metrics] = await Promise.all([
      this.projectRepository?.findById?.(context.projectId),
      this.searchMarketRepository.list(scope),
      this.keywordRepository.list(scope),
      this.competitorRepository.list(scope),
      this.pageRepository.list(scope),
      this.serpSnapshotRepository.list(scope),
      this.keywordMetricsRepository.list(scope)
    ]);
    const limit = Math.min(Number(filters.limit || this.config.historyLimit), 100);
    return {
      project: project ? { id: project.id, organizationId: project.organizationId, domain: project.domain, projectName: project.projectName } : { id: context.projectId, organizationId: context.organizationId },
      primaryMarket: markets.find((market) => market.isPrimary) || markets[0] || null,
      markets: markets.slice(0, limit),
      trackedKeywords: keywords.filter((keyword) => keyword.status === 'tracked').slice(0, limit),
      competitors: competitors.filter((competitor) => competitor.status === 'tracked').slice(0, limit),
      pages: pages.filter((page) => page.status === 'active').slice(0, limit),
      keywordSummary: { total: keywords.length, tracked: keywords.filter((keyword) => keyword.status === 'tracked').length },
      serpSummary: { snapshots: serp.length, keywordsWithSerpData: new Set(serp.map((item) => item.keywordId)).size, keywordsWithMetrics: new Set(metrics.map((item) => item.keywordId)).size },
      cannibalization: this.detectCannibalization(keywords, pages)
    };
  }

  detectCannibalization(keywords, pages) {
    return keywords.filter((keyword) => keyword.status === 'tracked').flatMap((keyword) => {
      const pageIds = pages.filter((page) => page.status === 'active' && page.primaryKeywordId === keyword.id).map((page) => page.id);
      return pageIds.length > 1 ? [{ keywordId: keyword.id, pageIds, potentialConflict: true }] : [];
    });
  }

  async listMarkets(context, filters = {}) { return this.paginate(await this.searchMarketRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters); }
  async listKeywords(context, filters = {}) { return this.paginate(await this.keywordRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters); }
  async listCompetitors(context, filters = {}) { return this.paginate(await this.competitorRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters); }
  async listPages(context, filters = {}) { return this.paginate(await this.pageRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters); }

  paginate(items, filters = {}) {
    const limit = Math.min(Math.max(Number(filters.limit || 25), 1), 100);
    const offset = Math.max(Number(filters.offset || 0), 0);
    return items.slice(offset, offset + limit);
  }

  scoped(input, context) {
    if (!context.system && input.organizationId && context.organizationId && input.organizationId !== context.organizationId) throw new Error('Cross-tenant SEO intelligence access denied.');
    if (!context.system && input.projectId && context.projectId && input.projectId !== context.projectId) throw new Error('Cross-project SEO intelligence access denied.');
    return { ...input, organizationId: context.organizationId || input.organizationId, projectId: context.projectId || input.projectId };
  }

  async requireKeyword(id, context) {
    const keyword = await this.keywordRepository.findById(id);
    if (!keyword || keyword.organizationId !== context.organizationId || keyword.projectId !== context.projectId) throw new Error('Keyword not found.');
    return keyword;
  }
  async requirePage(id, context) {
    const page = await this.pageRepository.findById(id);
    if (!page || page.organizationId !== context.organizationId || page.projectId !== context.projectId) throw new Error('Project page not found.');
    return page;
  }
  async requireCompetitor(id, context) {
    const competitor = await this.competitorRepository.findById(id);
    if (!competitor || competitor.organizationId !== context.organizationId || competitor.projectId !== context.projectId) throw new Error('Competitor not found.');
    return competitor;
  }
  async assertMarket(id, context) {
    const market = await this.searchMarketRepository.findById(id);
    if (!market || market.organizationId !== context.organizationId || market.projectId !== context.projectId) throw new Error('Search market not found.');
    return market;
  }

  async audit(context, action, type, id) {
    if (!this.auditService) return;
    await this.auditService.record(createAuditEventFromContext({ context, action, category: 'project', target: { type, id }, outcome: 'success', summary: action.replace(/_/g, ' ') }));
  }
  async event(context, eventType, sourceType, sourceId, payload = {}) {
    if (!this.domainEventService) return;
    await this.domainEventService.publish({ organizationId: context.organizationId, projectId: context.projectId, eventType, category: 'system', sourceType, sourceId, actorUserId: context.userId || '', payload });
  }
}

function repoFilters(filters = {}) {
  const { limit, offset, ...rest } = filters;
  return rest;
}
