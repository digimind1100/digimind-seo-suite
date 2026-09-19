import { JobProcessor } from '../jobs/job-processor.js';
import { SearchPerformanceSourceRepository, PerformanceSyncRunRepository, SearchPerformanceRecordRepository, SearchPerformanceSignalRepository } from '../data/search-performance-repositories.js';
import { ProjectPageRepository, SeoKeywordRepository } from '../data/seo-intelligence-repositories.js';
import { ContentItemRepository } from '../data/content-seo-repositories.js';
import { MockSearchPerformanceProvider } from '../search-performance/mock-search-performance-provider.js';
import { SearchPerformanceProviderRegistry } from '../search-performance/search-performance-provider-registry.js';
import { performanceMonitoringConfig } from '../config/performance-monitoring.config.js';
import { createAuditEventFromContext } from './audit-event-factory.js';
import {
  aggregatePerformanceRecords,
  compareMetric,
  createPerformanceSyncRun,
  createSearchPerformanceRecord,
  createSearchPerformanceSignal,
  createSearchPerformanceSource,
  normalizePerformanceQuery,
  performanceFreshness,
  positionChange
} from '../models/search-performance.js';

export class SearchPerformanceIngestionService {
  constructor({ repositories = {}, providerRegistry, auditService, domainEventService, taskService, clock, config = performanceMonitoringConfig } = {}) {
    this.sourceRepository = repositories.sourceRepository || repositories.searchPerformanceSources || new SearchPerformanceSourceRepository();
    this.syncRunRepository = repositories.syncRunRepository || repositories.performanceSyncRuns || new PerformanceSyncRunRepository();
    this.recordRepository = repositories.recordRepository || repositories.searchPerformanceRecords || new SearchPerformanceRecordRepository();
    this.signalRepository = repositories.signalRepository || repositories.searchPerformanceSignals || new SearchPerformanceSignalRepository();
    this.keywordRepository = repositories.keywordRepository || repositories.seoKeywords || new SeoKeywordRepository();
    this.pageRepository = repositories.pageRepository || repositories.projectPages || new ProjectPageRepository();
    this.contentItemRepository = repositories.contentItemRepository || repositories.contentItems || new ContentItemRepository();
    this.providerRegistry = providerRegistry || new SearchPerformanceProviderRegistry({ providers: [new MockSearchPerformanceProvider()] });
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
    this.taskService = taskService || null;
    this.clock = clock || { isoNow: () => new Date().toISOString(), now: () => new Date() };
    this.config = config;
    this.queryMatchingService = new SearchQueryMatchingService({ keywordRepository: this.keywordRepository });
    this.pageMatchingService = new PerformancePageMatchingService({ pageRepository: this.pageRepository, contentItemRepository: this.contentItemRepository });
    this.analyticsService = new SearchPerformanceAnalyticsService({ repositories: { recordRepository: this.recordRepository, sourceRepository: this.sourceRepository, syncRunRepository: this.syncRunRepository, signalRepository: this.signalRepository, keywordRepository: this.keywordRepository, pageRepository: this.pageRepository, contentItemRepository: this.contentItemRepository }, config, clock: this.clock });
    this.signalDetectionService = new SearchPerformanceSignalDetectionService({ analyticsService: this.analyticsService, signalRepository: this.signalRepository, queryMatchingService: this.queryMatchingService, pageMatchingService: this.pageMatchingService, config });
  }

  async createSource(input, context = {}) {
    const source = await this.sourceRepository.create(createSearchPerformanceSource(this.scoped(input, context)));
    await this.audit(context, 'performance_source_created', 'search_performance_source', source.id);
    return { success: true, source };
  }

  async syncSource(sourceId, context = {}, request = {}) {
    const source = await this.requireSource(sourceId, context);
    const periodStart = request.periodStart || dateDaysAgo(28, this.clock.now());
    const periodEnd = request.periodEnd || dateDaysAgo(1, this.clock.now());
    const startedAt = this.clock.isoNow ? this.clock.isoNow() : new Date().toISOString();
    const run = await this.syncRunRepository.create(createPerformanceSyncRun({ organizationId: context.organizationId, projectId: context.projectId, sourceId: source.id, periodStart, periodEnd, status: 'running', provider: source.provider, requestedDimensions: request.dimensions || [], startedAt, metadata: { searchType: request.searchType || 'web' } }));
    await this.sourceRepository.updateSyncState(source.id, { lastAttemptedSyncAt: startedAt });
    await this.audit(context, 'performance_sync_started', 'search_performance_sync', run.id);
    try {
      let pageToken = request.pageToken || '';
      const allRecords = [];
      let partial = false;
      let truncated = false;
      do {
        const providerResult = await this.providerRegistry.fetch({ ...context, sourceId: source.id, syncRunId: run.id, periodStart, periodEnd, dimensions: request.dimensions || [], rowLimit: request.rowLimit, pageToken, searchType: request.searchType || 'web', partial: request.partial, failProvider: request.failProvider }, source.provider);
        allRecords.push(...providerResult.records.map((record) => createSearchPerformanceRecord({ ...record, organizationId: context.organizationId, projectId: context.projectId, sourceId: source.id, syncRunId: run.id, provider: source.provider })));
        partial ||= providerResult.partial;
        truncated ||= Boolean(providerResult.truncated && !request.fetchAllPages);
        pageToken = providerResult.nextPageToken || '';
      } while (pageToken && request.fetchAllPages);
      const created = await this.recordRepository.createMany(allRecords);
      const completed = await this.syncRunRepository.complete(run.id, { recordCount: created.length, partial, truncated });
      await this.sourceRepository.updateSyncState(source.id, { lastSuccessfulSyncAt: completed.completedAt, status: 'active' });
      await this.audit(context, 'performance_sync_completed', 'search_performance_sync', run.id, { recordCount: created.length });
      await this.event(context, 'search_performance_sync_completed', 'search_performance_sync', run.id, { sourceId: source.id, recordCount: created.length });
      await this.signalDetectionService.detectAndPersist(context, { periodStart, periodEnd });
      return { success: true, source, syncRun: completed, records: created };
    } catch (error) {
      const failed = await this.syncRunRepository.fail(run.id, sanitizeError(error));
      await this.sourceRepository.updateSyncState(source.id, { status: 'error' });
      await this.audit(context, 'performance_sync_failed', 'search_performance_sync', run.id, { errorSummary: failed.errorSummary });
      await this.event(context, 'search_performance_sync_failed', 'search_performance_sync', run.id, { sourceId: source.id, errorSummary: failed.errorSummary });
      return { success: false, source, syncRun: failed, error: failed.errorSummary };
    }
  }

  async listSyncRuns(context = {}, filters = {}) { return paginate(await this.syncRunRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters, this.config); }
  async listSignals(context = {}, filters = {}) { return paginate(await this.signalRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters, this.config); }
  async acceptSignal(signalId, context = {}) { return this.updateSignal(signalId, 'accepted', context, 'performance_signal_accepted'); }
  async dismissSignal(signalId, context = {}) { return this.updateSignal(signalId, 'dismissed', context, 'performance_signal_dismissed'); }
  async convertSignalToTask(signalId, context = {}) {
    if (!this.taskService) throw new Error('Task service is not configured.');
    const signal = await this.requireSignal(signalId, context);
    const category = signal.signalType === 'untracked_query_opportunity' ? 'planning' : 'optimization';
    const title = `Search performance ${signal.signalType.replace(/_/g, ' ')}: ${signal.query || signal.keywordId || signal.projectPageId || signal.id}`;
    const existing = await this.taskService.repository.findByProjectAndTitle(context.projectId, title, `search-performance-signal:${signal.id}`);
    if (existing) return { success: true, signal, task: existing, duplicateTask: true };
    const created = await this.taskService.createTask({ organizationId: context.organizationId, projectId: context.projectId, workflowId: `search-performance-signal:${signal.id}`, title, description: `Review search performance signal ${signal.signalType}.`, category, priority: signal.priority === 'normal' ? 'medium' : signal.priority === 'critical' ? 'urgent' : signal.priority, assignedRole: 'editor', estimatedHours: 1, sourceAgent: 'search_performance_monitoring' });
    const updated = await this.signalRepository.updateStatus(signal.id, 'converted_to_task', { metadata: { ...signal.metadata, taskId: created.task.id } });
    await this.audit(context, 'performance_signal_converted_to_task', 'search_performance_signal', signal.id, { taskId: created.task.id });
    return { success: true, signal: updated, task: created.task, duplicateTask: false };
  }
  async updateSignal(signalId, status, context, action) {
    const signal = await this.requireSignal(signalId, context);
    const updated = await this.signalRepository.updateStatus(signal.id, status);
    await this.audit(context, action, 'search_performance_signal', signal.id);
    return { success: true, signal: updated };
  }
  async getProjectPerformance(context = {}, filters = {}) { return this.analyticsService.getProjectPerformance(context, filters); }
  async getQueryPerformance(context = {}, filters = {}) { return this.analyticsService.getQueryPerformance(context, filters); }
  async getPagePerformance(context = {}, filters = {}) { return this.analyticsService.getPagePerformance(context, filters); }
  scoped(input, context) {
    if (!context.system && input.organizationId && context.organizationId && input.organizationId !== context.organizationId) throw new Error('Cross-tenant search performance access denied.');
    if (!context.system && input.projectId && context.projectId && input.projectId !== context.projectId) throw new Error('Cross-project search performance access denied.');
    return { ...input, organizationId: context.organizationId || input.organizationId, projectId: context.projectId || input.projectId };
  }
  async requireSource(id, context) {
    const source = await this.sourceRepository.findById(id);
    if (!source || source.organizationId !== context.organizationId || source.projectId !== context.projectId) throw new Error('Search performance source not found.');
    return source;
  }
  async requireSignal(id, context) {
    const signal = await this.signalRepository.findById(id);
    if (!signal || signal.organizationId !== context.organizationId || signal.projectId !== context.projectId) throw new Error('Search performance signal not found.');
    return signal;
  }
  async audit(context, action, targetType, targetId, metadata = {}) {
    if (!this.auditService) return null;
    return this.auditService.record(createAuditEventFromContext({ context, action, category: 'project', target: { type: targetType, id: targetId }, outcome: 'success', summary: action.replace(/_/g, ' '), metadata }));
  }
  async event(context, eventType, sourceType, sourceId, payload = {}) {
    if (!this.domainEventService) return null;
    return this.domainEventService.publish({ organizationId: context.organizationId, projectId: context.projectId, actorUserId: context.userId || '', eventType, category: 'system', sourceType, sourceId, payload });
  }
}

export class SearchQueryMatchingService {
  constructor({ keywordRepository } = {}) { this.keywordRepository = keywordRepository || new SeoKeywordRepository(); }
  async match(query, context = {}) {
    const normalized = normalizePerformanceQuery(query);
    const keywords = (await this.keywordRepository.list({ organizationId: context.organizationId, projectId: context.projectId })).filter((keyword) => ['tracked', 'targeted'].includes(keyword.status));
    const exact = keywords.filter((keyword) => keyword.keyword === query);
    if (exact.length === 1) return { matchType: 'exact_tracked_keyword', keyword: exact[0], keywordId: exact[0].id };
    const normalizedMatches = keywords.filter((keyword) => keyword.normalizedKeyword === normalized);
    if (normalizedMatches.length === 1) return { matchType: 'normalized_tracked_keyword', keyword: normalizedMatches[0], keywordId: normalizedMatches[0].id };
    if (normalizedMatches.length > 1) return { matchType: 'ambiguous', keyword: null, keywordId: '' };
    return { matchType: 'untracked_query', keyword: null, keywordId: '' };
  }
}

export class PerformancePageMatchingService {
  constructor({ pageRepository, contentItemRepository } = {}) { this.pageRepository = pageRepository || new ProjectPageRepository(); this.contentItemRepository = contentItemRepository || new ContentItemRepository(); }
  async match(normalizedPageUrl, context = {}) {
    if (!normalizedPageUrl) return { matchType: 'external_invalid', page: null, projectPageId: '', contentItem: null, contentItemId: '' };
    const pages = await this.pageRepository.list({ organizationId: context.organizationId, projectId: context.projectId });
    const matches = pages.filter((page) => page.normalizedUrl === normalizedPageUrl);
    if (matches.length > 1) return { matchType: 'ambiguous', page: null, projectPageId: '', contentItem: null, contentItemId: '' };
    if (matches.length === 0) return { matchType: 'unmatched', page: null, projectPageId: '', contentItem: null, contentItemId: '' };
    const contentItem = (await this.contentItemRepository.list({ organizationId: context.organizationId, projectId: context.projectId, projectPageId: matches[0].id }))[0] || null;
    return { matchType: 'matched', page: matches[0], projectPageId: matches[0].id, contentItem, contentItemId: contentItem?.id || '' };
  }
}

export class SearchPerformanceAnalyticsService {
  constructor({ repositories = {}, clock, config = performanceMonitoringConfig } = {}) {
    this.recordRepository = repositories.recordRepository || repositories.searchPerformanceRecords || new SearchPerformanceRecordRepository();
    this.sourceRepository = repositories.sourceRepository || repositories.searchPerformanceSources || new SearchPerformanceSourceRepository();
    this.syncRunRepository = repositories.syncRunRepository || repositories.performanceSyncRuns || new PerformanceSyncRunRepository();
    this.signalRepository = repositories.signalRepository || repositories.searchPerformanceSignals || new SearchPerformanceSignalRepository();
    this.keywordRepository = repositories.keywordRepository || repositories.seoKeywords || new SeoKeywordRepository();
    this.pageRepository = repositories.pageRepository || repositories.projectPages || new ProjectPageRepository();
    this.contentItemRepository = repositories.contentItemRepository || repositories.contentItems || new ContentItemRepository();
    this.clock = clock || { now: () => new Date() };
    this.config = config;
    this.queryMatcher = new SearchQueryMatchingService({ keywordRepository: this.keywordRepository });
    this.pageMatcher = new PerformancePageMatchingService({ pageRepository: this.pageRepository, contentItemRepository: this.contentItemRepository });
  }
  async getProjectPerformance(context = {}, filters = {}) {
    const period = resolvePeriod(filters, this.clock.now());
    const [current, previous, sources, syncs, signals] = await Promise.all([this.records(context, period), this.records(context, period.previous), this.sourceRepository.list({ organizationId: context.organizationId, projectId: context.projectId }), this.syncRunRepository.list({ organizationId: context.organizationId, projectId: context.projectId }), this.signalRepository.list({ organizationId: context.organizationId, projectId: context.projectId })]);
    const metrics = aggregatePerformanceRecords(current);
    const previousMetrics = aggregatePerformanceRecords(previous);
    const latestDate = current.map((record) => record.date).sort().at(-1) || null;
    const dataCompleteness = completeness(syncs, period, current);
    const queryModels = await this.getQueryPerformance(context, filters);
    const pageModels = await this.getPagePerformance(context, filters);
    return { projectId: context.projectId, period, ...metrics, previousPeriod: previousMetrics, ...comparisonFields(metrics, previousMetrics), rankingQueries: new Set(current.map((record) => record.normalizedQuery).filter(Boolean)).size, trackedKeywordsWithPerformance: queryModels.filter((item) => item.trackedKeywordId).length, untrackedQueries: queryModels.filter((item) => item.matchType === 'untracked_query').length, pagesWithSearchTraffic: new Set(current.map((record) => record.normalizedPageUrl).filter(Boolean)).size, topQueries: queryModels.slice(0, this.limit(filters)), topPages: pageModels.slice(0, this.limit(filters)), dataFreshness: performanceFreshness({ latestPerformanceDate: latestDate, lastSuccessfulSyncAt: sources[0]?.lastSuccessfulSyncAt }, { now: this.clock.now(), expectedDelayDays: this.config.expectedProviderDelayDays, staleAfterDays: this.config.staleAfterDays }), dataCompleteness, signals: { open: signals.filter((signal) => ['new', 'reviewing', 'accepted'].includes(signal.status)).length } };
  }
  async getQueryPerformance(context = {}, filters = {}) {
    const period = resolvePeriod(filters, this.clock.now());
    const grouped = groupBy(await this.records(context, period), 'normalizedQuery');
    const previousGrouped = groupBy(await this.records(context, period.previous), 'normalizedQuery');
    const models = [];
    for (const [normalizedQuery, records] of grouped.entries()) {
      const metrics = aggregatePerformanceRecords(records);
      const previousMetrics = aggregatePerformanceRecords(previousGrouped.get(normalizedQuery) || []);
      const match = await this.queryMatcher.match(records[0].query, context);
      models.push({ query: records[0].query, normalizedQuery, trackedKeywordId: match.keywordId, matchType: match.matchType, period, ...metrics, previousPeriod: previousMetrics, ...comparisonFields(metrics, previousMetrics), pages: topGrouped(records, 'normalizedPageUrl', 'pageUrl', this.limit(filters)) });
    }
    return models.sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, this.limit(filters));
  }
  async getPagePerformance(context = {}, filters = {}) {
    const period = resolvePeriod(filters, this.clock.now());
    const grouped = groupBy(await this.records(context, period), 'normalizedPageUrl');
    const previousGrouped = groupBy(await this.records(context, period.previous), 'normalizedPageUrl');
    const models = [];
    for (const [normalizedPageUrl, records] of grouped.entries()) {
      const metrics = aggregatePerformanceRecords(records);
      const previousMetrics = aggregatePerformanceRecords(previousGrouped.get(normalizedPageUrl) || []);
      const match = await this.pageMatcher.match(normalizedPageUrl, context);
      models.push({ projectPageId: match.projectPageId, contentItemId: match.contentItemId, pageUrl: records[0].pageUrl, period, ...metrics, queryCount: new Set(records.map((record) => record.normalizedQuery)).size, topQueries: topGrouped(records, 'normalizedQuery', 'query', this.limit(filters)), previousPeriod: previousMetrics, ...comparisonFields(metrics, previousMetrics) });
    }
    return models.sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, this.limit(filters));
  }
  async records(context, period) { return this.recordRepository.list({ organizationId: context.organizationId, projectId: context.projectId, dateFrom: period.start, dateTo: period.end }); }
  limit(filters = {}) { return Math.min(Math.max(Number(filters.limit || this.config.defaultLimit), 1), this.config.maxLimit); }
}

export class SearchPerformanceSignalDetectionService {
  constructor({ analyticsService, signalRepository, queryMatchingService, pageMatchingService, config = performanceMonitoringConfig } = {}) {
    this.analyticsService = analyticsService || new SearchPerformanceAnalyticsService();
    this.signalRepository = signalRepository || new SearchPerformanceSignalRepository();
    this.queryMatchingService = queryMatchingService || new SearchQueryMatchingService();
    this.pageMatchingService = pageMatchingService || new PerformancePageMatchingService();
    this.config = config;
  }
  async detect(context = {}, filters = {}) {
    const [queries, pages] = await Promise.all([this.analyticsService.getQueryPerformance(context, filters), this.analyticsService.getPagePerformance(context, filters)]);
    const period = resolvePeriod(filters, new Date());
    const signals = [];
    for (const query of queries) {
      if (query.impressions >= this.config.signalMinimumImpressions && query.ctr <= this.config.ctrReviewMaxCtr) signals.push(signal(context, 'ctr_review_opportunity', query, { query: query.query, evidence: { clicks: query.clicks, impressions: query.impressions, ctr: query.ctr, context: { normalizedQuery: query.normalizedQuery } } }));
      if (query.impressions >= this.config.signalMinimumImpressions && query.averagePosition >= this.config.nearRankingMinPosition && query.averagePosition <= this.config.nearRankingMaxPosition) signals.push(signal(context, 'near_ranking_opportunity', query, { query: query.query, keywordId: query.trackedKeywordId, evidence: { averagePosition: query.averagePosition, impressions: query.impressions, context: { normalizedQuery: query.normalizedQuery } } }));
      if (query.impressions >= this.config.signalMinimumImpressions && query.matchType === 'untracked_query') signals.push(signal(context, 'untracked_query_opportunity', query, { query: query.query, evidence: { impressions: query.impressions, clicks: query.clicks, context: { normalizedQuery: query.normalizedQuery } } }));
      if (query.previousPeriod.impressions >= this.config.minimumComparisonSample && query.clickChangePercent != null && query.clickChangePercent <= -this.config.minimumPercentageChange) signals.push(signal(context, 'query_decline', query, { query: query.query, keywordId: query.trackedKeywordId, priority: 'high', evidence: { clicks: query.clicks, previousClicks: query.previousPeriod.clicks, clickChangePercent: query.clickChangePercent, context: { normalizedQuery: query.normalizedQuery, periodStart: period.start, periodEnd: period.end } } }));
      if (query.previousPeriod.impressions === 0 && query.impressions >= this.config.signalMinimumImpressions) signals.push(signal(context, 'new_query_detected', query, { query: query.query, evidence: { impressions: query.impressions, context: { normalizedQuery: query.normalizedQuery } } }));
    }
    for (const page of pages) if (page.previousPeriod.impressions === 0 && page.impressions >= this.config.signalMinimumImpressions) signals.push(signal(context, 'new_page_search_traffic', page, { projectPageId: page.projectPageId, contentItemId: page.contentItemId, evidence: { impressions: page.impressions, clicks: page.clicks, context: { projectPageId: page.projectPageId, pageUrl: page.pageUrl } } }));
    return signals.map((item) => ({ ...item, periodStart: period.start, periodEnd: period.end }));
  }
  async detectAndPersist(context = {}, filters = {}) { return { success: true, signals: await this.signalRepository.createMany(await this.detect(context, filters)) }; }
}

export class SearchPerformanceChangeDetectionService {
  detect(current = {}, previous = {}, config = performanceMonitoringConfig) {
    const changes = [];
    if (previous.impressions >= config.minimumComparisonSample) {
      const click = compareMetric(current.clicks, previous.clicks);
      if (click.percent != null && Math.abs(click.percent) >= config.minimumPercentageChange) changes.push({ changeType: click.absolute > 0 ? 'clicks_increased' : 'clicks_decreased', evidence: click });
      const impressions = compareMetric(current.impressions, previous.impressions);
      if (impressions.percent != null && Math.abs(impressions.percent) >= config.minimumPercentageChange) changes.push({ changeType: impressions.absolute > 0 ? 'impressions_increased' : 'impressions_decreased', evidence: impressions });
      const position = positionChange(current.averagePosition, previous.averagePosition);
      if (Math.abs(position.positionDelta || 0) >= config.minimumAbsolutePositionChange) changes.push({ changeType: position.positionDirection === 'improved' ? 'position_improved' : 'position_declined', evidence: position });
    }
    return changes;
  }
}

export class SearchPerformanceSyncProcessor extends JobProcessor {
  constructor({ ingestionService } = {}) { super({ processorName: 'search-performance-sync', supportedJobTypes: ['search_performance_sync'] }); this.ingestionService = ingestionService || new SearchPerformanceIngestionService(); }
  async process(job, context = {}) {
    const result = await this.ingestionService.syncSource(job.payload?.sourceId || job.sourceId, context, job.payload || {});
    return { success: result.success, syncRunId: result.syncRun?.id, recordsPersisted: result.records?.length || 0, networkCalls: 0 };
  }
}

function signal(context, signalType, model, input = {}) { return createSearchPerformanceSignal({ organizationId: context.organizationId, projectId: context.projectId, signalType, priority: input.priority || 'normal', query: input.query || '', keywordId: input.keywordId || '', projectPageId: input.projectPageId || '', contentItemId: input.contentItemId || '', periodStart: model.period?.start || '', periodEnd: model.period?.end || '', evidence: input.evidence || {} }); }
function comparisonFields(metrics, previousMetrics) {
  const click = compareMetric(metrics.clicks, previousMetrics.clicks);
  const impression = compareMetric(metrics.impressions, previousMetrics.impressions);
  const ctr = compareMetric(metrics.ctr, previousMetrics.ctr);
  const position = positionChange(metrics.averagePosition, previousMetrics.averagePosition);
  return { clickChangeAbsolute: click.absolute, clickChangePercent: click.percent, clickBaselineWasZero: click.baselineWasZero, impressionChangeAbsolute: impression.absolute, impressionChangePercent: impression.percent, impressionBaselineWasZero: impression.baselineWasZero, ctrChangeAbsolute: ctr.absolute, ...position };
}
function resolvePeriod(filters = {}, now = new Date()) {
  if (filters.dateFrom && filters.dateTo) return withPrevious({ start: filters.dateFrom, end: filters.dateTo });
  const days = filters.period === '7d' ? 7 : filters.period === '90d' ? 90 : 28;
  return withPrevious({ start: dateDaysAgo(days, now), end: dateDaysAgo(1, now) });
}
function withPrevious(period) {
  const start = new Date(`${period.start}T00:00:00.000Z`);
  const end = new Date(`${period.end}T00:00:00.000Z`);
  const days = Math.round((end - start) / 86400000) + 1;
  const previousEnd = new Date(start.getTime() - 86400000);
  const previousStart = new Date(previousEnd.getTime() - ((days - 1) * 86400000));
  return { ...period, previous: { start: isoDate(previousStart), end: isoDate(previousEnd) } };
}
function dateDaysAgo(days, now = new Date()) { return isoDate(new Date(new Date(now).getTime() - (days * 86400000))); }
function isoDate(date) { return new Date(date).toISOString().slice(0, 10); }
function groupBy(items, field) { const map = new Map(); for (const item of items) { const key = item[field] || ''; if (!map.has(key)) map.set(key, []); map.get(key).push(item); } return map; }
function topGrouped(records, keyField, labelField, limit) { return [...groupBy(records, keyField).entries()].map(([key, items]) => ({ key, value: items[0][labelField], ...aggregatePerformanceRecords(items) })).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, limit); }
function completeness(syncs, period, records) { const relevant = syncs.filter((run) => run.periodStart <= period.end && run.periodEnd >= period.start && ['completed', 'completed_with_warnings'].includes(run.status)); return { requestedPeriod: { start: period.start, end: period.end }, availablePeriod: records.length ? { start: records.map((r) => r.date).sort()[0], end: records.map((r) => r.date).sort().at(-1) } : null, recordCount: records.length, partial: relevant.some((run) => run.partial), truncated: relevant.some((run) => run.truncated), missingData: relevant.length === 0 }; }
function repoFilters(filters = {}) { const { limit, offset, dateFrom, dateTo, period, ...rest } = filters; return rest; }
function paginate(items, filters = {}, config = performanceMonitoringConfig) { const limit = Math.min(Math.max(Number(filters.limit || config.defaultLimit), 1), config.maxLimit); const offset = Math.max(Number(filters.offset || 0), 0); return items.slice(offset, offset + limit); }
function sanitizeError(error) { return String(error?.message || 'Search performance sync failed.').replace(/token|secret|password|key/gi, '[redacted]'); }
