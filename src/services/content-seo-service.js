import {
  ContentAnalysisSnapshotRepository,
  ContentBriefRepository,
  ContentItemRepository,
  ContentOpportunityRepository
} from '../data/content-seo-repositories.js';
import { ProjectPageRepository, SeoCompetitorRepository, SeoKeywordRepository, SerpSnapshotRepository, SearchMarketRepository } from '../data/seo-intelligence-repositories.js';
import { ProjectInternalLinkRepository, TechnicalPageSnapshotRepository, TechnicalSeoIssueRepository } from '../data/technical-seo-repositories.js';
import {
  calculateReviewState,
  createContentAnalysisSnapshot,
  createContentBrief,
  createContentItem,
  createContentOpportunity,
  createContentSeoSignals
} from '../models/content-seo.js';
import { normalizeKeyword } from '../models/seo-intelligence.js';
import { createAuditEventFromContext } from './audit-event-factory.js';
import { JobProcessor } from '../jobs/job-processor.js';

const ACTIVE_CONTENT_STATUSES = ['planned', 'draft', 'published', 'updating'];
const DEFAULT_LIMIT = 25;

export class ContentInventoryService {
  constructor({ repositories = {}, auditService, domainEventService, taskService, clock, config = {} } = {}) {
    this.contentItemRepository = repositories.contentItemRepository || repositories.contentItems || new ContentItemRepository();
    this.analysisRepository = repositories.analysisRepository || repositories.contentAnalysisSnapshots || new ContentAnalysisSnapshotRepository();
    this.opportunityRepository = repositories.opportunityRepository || repositories.contentOpportunities || new ContentOpportunityRepository();
    this.briefRepository = repositories.briefRepository || repositories.contentBriefs || new ContentBriefRepository();
    this.keywordRepository = repositories.keywordRepository || repositories.seoKeywords || new SeoKeywordRepository();
    this.pageRepository = repositories.pageRepository || repositories.projectPages || new ProjectPageRepository();
    this.serpSnapshotRepository = repositories.serpSnapshotRepository || repositories.serpSnapshots || new SerpSnapshotRepository();
    this.marketRepository = repositories.marketRepository || repositories.searchMarkets || new SearchMarketRepository();
    this.competitorRepository = repositories.competitorRepository || repositories.seoCompetitors || new SeoCompetitorRepository();
    this.technicalSnapshotRepository = repositories.technicalSnapshotRepository || repositories.technicalPageSnapshots || new TechnicalPageSnapshotRepository();
    this.technicalIssueRepository = repositories.technicalIssueRepository || repositories.technicalSeoIssues || new TechnicalSeoIssueRepository();
    this.internalLinkRepository = repositories.internalLinkRepository || repositories.projectInternalLinks || new ProjectInternalLinkRepository();
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
    this.taskService = taskService || null;
    this.clock = clock || { isoNow: () => new Date().toISOString(), now: () => new Date() };
    this.config = { reviewDueDays: 180, staleDays: 365, listLimit: 50, ...config };
    this.keywordUsageService = new KeywordUsageAnalysisService({ keywordRepository: this.keywordRepository });
    this.alignmentService = new KeywordContentAlignmentService({ keywordRepository: this.keywordRepository, pageRepository: this.pageRepository, contentItemRepository: this.contentItemRepository, analysisRepository: this.analysisRepository, clock: this.clock, config: this.config });
    this.opportunityDetectionService = new ContentOpportunityDetectionService({
      repositories: {
        contentItemRepository: this.contentItemRepository,
        analysisRepository: this.analysisRepository,
        opportunityRepository: this.opportunityRepository,
        keywordRepository: this.keywordRepository,
        pageRepository: this.pageRepository,
        serpSnapshotRepository: this.serpSnapshotRepository,
        competitorRepository: this.competitorRepository
      },
      config: this.config,
      clock: this.clock
    });
    this.briefService = new ContentBriefService({
      repositories: {
        briefRepository: this.briefRepository,
        keywordRepository: this.keywordRepository,
        marketRepository: this.marketRepository,
        serpSnapshotRepository: this.serpSnapshotRepository,
        competitorRepository: this.competitorRepository,
        contentItemRepository: this.contentItemRepository,
        pageRepository: this.pageRepository
      },
      auditService: this.auditService,
      domainEventService: this.domainEventService
    });
  }

  async createContentItem(input, context = {}) {
    const scoped = this.scoped(input, context);
    if (scoped.projectPageId) await this.requirePage(scoped.projectPageId, context);
    if (scoped.primaryKeywordId) await this.requireKeyword(scoped.primaryKeywordId, context);
    for (const id of scoped.secondaryKeywordIds || []) await this.requireKeyword(id, context);
    const primary = scoped.primaryKeywordId ? await this.keywordRepository.findById(scoped.primaryKeywordId) : null;
    const item = await this.contentItemRepository.create(createContentItem({ ...scoped, searchIntent: scoped.searchIntent || primary?.intent || 'unknown' }));
    await this.audit(context, 'content_item_created', 'content', 'content_item', item.id);
    return { success: true, contentItem: item };
  }

  async importFromProjectPage(projectPageId, context = {}, input = {}) {
    const page = await this.requirePage(projectPageId, context);
    const result = await this.createContentItem({
      ...input,
      title: input.title || page.title || page.path || page.url,
      slug: input.slug || page.path?.replace(/^\/+/, '').replace(/\/+/g, '-') || '',
      projectPageId: page.id,
      contentType: input.contentType || pageTypeToContentType(page.pageType),
      status: input.status || 'published',
      primaryKeywordId: input.primaryKeywordId || page.primaryKeywordId,
      source: 'project_page'
    }, context);
    return { ...result, page };
  }

  async listContent(context = {}, filters = {}) {
    return paginate(await this.contentItemRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters);
  }

  async getContentItem(contentId, context = {}) {
    const contentItem = await this.requireContentItem(contentId, context);
    return { success: true, contentItem };
  }

  async mapToPage(contentId, projectPageId, context = {}) {
    const contentItem = await this.requireContentItem(contentId, context);
    const page = await this.requirePage(projectPageId, context);
    const activeMapped = (await this.contentItemRepository.list({ organizationId: context.organizationId, projectId: context.projectId, projectPageId }))
      .find((item) => item.id !== contentItem.id && item.status !== 'archived');
    if (activeMapped) throw new Error('Project page already has active content mapped.');
    const updated = await this.contentItemRepository.updatePage(contentItem.id, page.id);
    await this.audit(context, 'content_item_mapped', 'content', 'content_item', contentItem.id, { projectPageId: page.id });
    return { success: true, contentItem: updated, page };
  }

  async assignKeywords(contentId, { primaryKeywordId = '', secondaryKeywordIds = [] } = {}, context = {}) {
    const contentItem = await this.requireContentItem(contentId, context);
    const primary = primaryKeywordId ? await this.requireKeyword(primaryKeywordId, context) : null;
    for (const id of secondaryKeywordIds) await this.requireKeyword(id, context);
    const updated = await this.contentItemRepository.updateKeywords(contentItem.id, { primaryKeywordId, secondaryKeywordIds, searchIntent: primary?.intent || contentItem.searchIntent });
    await this.audit(context, 'content_keywords_changed', 'content', 'content_item', contentItem.id, { primaryKeywordId, secondaryKeywordIds });
    return { success: true, contentItem: updated };
  }

  async updateStatus(contentId, status, context = {}) {
    const contentItem = await this.requireContentItem(contentId, context);
    const updated = await this.contentItemRepository.updateStatus(contentItem.id, status);
    await this.audit(context, 'content_status_changed', 'content', 'content_item', contentItem.id, { status });
    return { success: true, contentItem: updated };
  }

  async getInventorySummary(context = {}) {
    return createContentInventorySummary(await this.contentItemRepository.list({ organizationId: context.organizationId, projectId: context.projectId }));
  }

  async analyzeContent(contentId, context = {}) {
    const contentItem = await this.requireContentItem(contentId, context);
    const page = contentItem.projectPageId ? await this.requirePage(contentItem.projectPageId, context) : null;
    const technicalSnapshot = page ? await this.technicalSnapshotRepository.getLatestForPage(page.id, { organizationId: context.organizationId, projectId: context.projectId }) : null;
    if (!technicalSnapshot) throw new Error('Technical page snapshot not found.');
    const keywords = await this.keywordsForContent(contentItem, context);
    const analysis = normalizeAnalysisFromTechnicalSnapshot(technicalSnapshot);
    analysis.keywordUsage = this.keywordUsageService.analyze({ analysis, contentItem, primaryKeyword: keywords.primaryKeyword, secondaryKeywords: keywords.secondaryKeywords });
    const snapshot = await this.analysisRepository.create(createContentAnalysisSnapshot({
      organizationId: context.organizationId,
      projectId: context.projectId,
      contentItemId: contentItem.id,
      projectPageId: page?.id || '',
      sourceSnapshotId: technicalSnapshot.id,
      analysis,
      metadata: { technicalSnapshotReused: true }
    }));
    await this.opportunityDetectionService.detectAndPersist(context);
    return { success: true, contentItem, page, snapshot, technicalSnapshotReused: true };
  }

  async getContentItemIntelligence(contentId, context = {}) {
    const contentItem = await this.requireContentItem(contentId, context);
    const [page, latestAnalysis, openOpportunities, latestTechnicalAnalysis, keywords] = await Promise.all([
      contentItem.projectPageId ? this.pageRepository.findById(contentItem.projectPageId) : null,
      this.analysisRepository.getLatestForContent(contentItem.id, { organizationId: context.organizationId, projectId: context.projectId }),
      this.opportunityRepository.list({ organizationId: context.organizationId, projectId: context.projectId, contentItemId: contentItem.id, status: 'new' }),
      contentItem.projectPageId ? this.technicalSnapshotRepository.getLatestForPage(contentItem.projectPageId, { organizationId: context.organizationId, projectId: context.projectId }) : null,
      this.keywordsForContent(contentItem, context)
    ]);
    const reviewState = calculateReviewState(contentItem, latestAnalysis, { now: this.clock.now(), reviewDueDays: this.config.reviewDueDays, staleDays: this.config.staleDays });
    const usage = latestAnalysis?.analysis?.keywordUsage || this.keywordUsageService.analyze({ analysis: latestAnalysis?.analysis || {}, contentItem, primaryKeyword: keywords.primaryKeyword, secondaryKeywords: keywords.secondaryKeywords });
    return {
      contentItem,
      page,
      primaryKeyword: keywords.primaryKeyword,
      secondaryKeywords: keywords.secondaryKeywords,
      latestAnalysis,
      seoSignals: createContentSeoSignals({ contentItem, latestAnalysis, keywordUsage: usage, reviewState }),
      alignmentIssues: await this.alignmentService.contentIssues(contentItem, context, { latestAnalysis }),
      openOpportunities: openOpportunities.slice(0, DEFAULT_LIMIT),
      latestTechnicalAnalysis
    };
  }

  async getProjectContentSeoSummary(context = {}, filters = {}) {
    const [inventory, keywordAlignment, opportunities, briefs] = await Promise.all([
      this.getInventorySummary(context),
      this.alignmentService.analyzeProject(context),
      this.opportunityRepository.list({ organizationId: context.organizationId, projectId: context.projectId }),
      this.briefRepository.list({ organizationId: context.organizationId, projectId: context.projectId })
    ]);
    const open = opportunities.filter((item) => ['new', 'reviewing', 'accepted'].includes(item.status));
    return {
      projectId: context.projectId,
      inventory,
      keywordAlignment,
      opportunities: open.slice(0, Math.min(Number(filters.limit || this.config.listLimit), 100)),
      reviewStatus: keywordAlignment.reviewStatus || {},
      briefs: briefs.slice(0, Math.min(Number(filters.limit || this.config.listLimit), 100))
    };
  }

  async listOpportunities(context = {}, filters = {}) {
    return paginate(await this.opportunityRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters);
  }

  async acceptOpportunity(opportunityId, context = {}) {
    const opportunity = await this.requireOpportunity(opportunityId, context);
    const updated = await this.opportunityRepository.updateStatus(opportunity.id, 'accepted');
    await this.audit(context, 'content_opportunity_accepted', 'content', 'content_opportunity', opportunity.id);
    return { success: true, opportunity: updated };
  }

  async dismissOpportunity(opportunityId, context = {}, metadata = {}) {
    const opportunity = await this.requireOpportunity(opportunityId, context);
    const updated = await this.opportunityRepository.updateStatus(opportunity.id, 'dismissed', { metadata });
    await this.audit(context, 'content_opportunity_dismissed', 'content', 'content_opportunity', opportunity.id);
    return { success: true, opportunity: updated };
  }

  async convertOpportunityToTask(opportunityId, context = {}) {
    if (!this.taskService) throw new Error('Task service is not configured.');
    const opportunity = await this.requireOpportunity(opportunityId, context);
    const category = opportunityToTaskCategory(opportunity.opportunityType);
    const title = taskTitleForOpportunity(opportunity);
    const existing = await this.taskService.repository.findByProjectAndTitle(context.projectId, title, `content-opportunity:${opportunity.id}`);
    if (existing) return { success: true, opportunity, task: existing, duplicateTask: true };
    const created = await this.taskService.createTask({
      organizationId: context.organizationId,
      projectId: context.projectId,
      workflowId: `content-opportunity:${opportunity.id}`,
      title,
      description: `Review content opportunity ${opportunity.opportunityType}.`,
      category,
      priority: opportunity.priority === 'critical' ? 'urgent' : opportunity.priority === 'normal' ? 'medium' : opportunity.priority,
      assignedRole: 'editor',
      estimatedHours: 1,
      sourceAgent: 'content_seo_intelligence'
    });
    const updated = await this.opportunityRepository.updateStatus(opportunity.id, 'converted_to_task', { metadata: { ...opportunity.metadata, taskId: created.task.id } });
    await this.audit(context, 'content_opportunity_converted_to_task', 'content', 'content_opportunity', opportunity.id, { taskId: created.task.id });
    return { success: true, opportunity: updated, task: created.task, duplicateTask: false };
  }

  async listBriefs(context = {}, filters = {}) {
    return paginate(await this.briefRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters);
  }

  async createBrief(input, context = {}) {
    return this.briefService.createBrief(input, context);
  }

  async createDraftBrief(input, context = {}) {
    return this.briefService.buildDraftBrief(input, context);
  }

  async approveBrief(briefId, context = {}) {
    const brief = await this.requireBrief(briefId, context);
    const updated = await this.briefRepository.updateStatus(brief.id, 'approved');
    await this.audit(context, 'content_brief_approved', 'content', 'content_brief', brief.id);
    await this.event(context, 'content_brief_approved', 'content_brief', brief.id, { briefId: brief.id });
    return { success: true, brief: updated };
  }

  async rejectBrief(briefId, context = {}) {
    const brief = await this.requireBrief(briefId, context);
    const updated = await this.briefRepository.updateStatus(brief.id, 'rejected');
    await this.audit(context, 'content_brief_rejected', 'content', 'content_brief', brief.id);
    return { success: true, brief: updated };
  }

  async keywordsForContent(contentItem, context) {
    const primaryKeyword = contentItem.primaryKeywordId ? await this.requireKeyword(contentItem.primaryKeywordId, context) : null;
    const secondaryKeywords = [];
    for (const id of contentItem.secondaryKeywordIds || []) secondaryKeywords.push(await this.requireKeyword(id, context));
    return { primaryKeyword, secondaryKeywords };
  }

  scoped(input, context) {
    if (!context.system && input.organizationId && context.organizationId && input.organizationId !== context.organizationId) throw new Error('Cross-tenant content SEO access denied.');
    if (!context.system && input.projectId && context.projectId && input.projectId !== context.projectId) throw new Error('Cross-project content SEO access denied.');
    return { ...input, organizationId: context.organizationId || input.organizationId, projectId: context.projectId || input.projectId };
  }

  async requireContentItem(id, context) {
    const item = await this.contentItemRepository.findById(id);
    if (!item || item.organizationId !== context.organizationId || item.projectId !== context.projectId) throw new Error('Content item not found.');
    return item;
  }
  async requirePage(id, context) {
    const page = await this.pageRepository.findById(id);
    if (!page || page.organizationId !== context.organizationId || page.projectId !== context.projectId) throw new Error('Project page not found.');
    return page;
  }
  async requireKeyword(id, context) {
    const keyword = await this.keywordRepository.findById(id);
    if (!keyword || keyword.organizationId !== context.organizationId || keyword.projectId !== context.projectId) throw new Error('Keyword not found.');
    return keyword;
  }
  async requireOpportunity(id, context) {
    const opportunity = await this.opportunityRepository.findById(id);
    if (!opportunity || opportunity.organizationId !== context.organizationId || opportunity.projectId !== context.projectId) throw new Error('Content opportunity not found.');
    return opportunity;
  }
  async requireBrief(id, context) {
    const brief = await this.briefRepository.findById(id);
    if (!brief || brief.organizationId !== context.organizationId || brief.projectId !== context.projectId) throw new Error('Content brief not found.');
    return brief;
  }
  async audit(context, action, category, targetType, targetId, metadata = {}) {
    if (!this.auditService) return null;
    return this.auditService.record(createAuditEventFromContext({ context, action, category: category === 'content' ? 'project' : category, target: { type: targetType, id: targetId }, outcome: 'success', summary: action.replace(/_/g, ' '), metadata }));
  }
  async event(context, eventType, sourceType, sourceId, payload = {}) {
    if (!this.domainEventService) return null;
    return this.domainEventService.publish({ organizationId: context.organizationId, projectId: context.projectId, actorUserId: context.userId || '', eventType, category: 'system', sourceType, sourceId, payload });
  }
}

export class KeywordUsageAnalysisService {
  constructor({ keywordRepository } = {}) {
    this.keywordRepository = keywordRepository || new SeoKeywordRepository();
  }
  analyze({ analysis = {}, contentItem = {}, primaryKeyword = null, secondaryKeywords = [] } = {}) {
    const title = analysis.title || '';
    const headings = analysis.headings || [];
    const h1Text = headings.filter((heading) => Number(heading.level) === 1).map((heading) => heading.text).join(' ');
    const headingText = headings.map((heading) => heading.text).join(' ');
    const body = analysis.text || '';
    const primary = primaryKeyword ? keywordPresence(primaryKeyword.keyword, { title, h1Text, headingText, body }) : emptyPresence();
    return {
      primaryKeywordId: contentItem.primaryKeywordId || '',
      primary,
      secondary: secondaryKeywords.map((keyword) => ({ keywordId: keyword.id, ...keywordPresence(keyword.keyword, { title, h1Text, headingText, body }) }))
    };
  }
}

export class KeywordContentAlignmentService {
  constructor({ keywordRepository, pageRepository, contentItemRepository, analysisRepository, clock, config = {} } = {}) {
    this.keywordRepository = keywordRepository || new SeoKeywordRepository();
    this.pageRepository = pageRepository || new ProjectPageRepository();
    this.contentItemRepository = contentItemRepository || new ContentItemRepository();
    this.analysisRepository = analysisRepository || new ContentAnalysisSnapshotRepository();
    this.clock = clock || { now: () => new Date() };
    this.config = { reviewDueDays: 180, staleDays: 365, ...config };
  }
  async analyzeProject(context = {}) {
    const scope = { organizationId: context.organizationId, projectId: context.projectId };
    const [keywords, contentItems, pages] = await Promise.all([this.keywordRepository.list(scope), this.contentItemRepository.list(scope), this.pageRepository.list(scope)]);
    const activeContent = contentItems.filter((item) => ACTIVE_CONTENT_STATUSES.includes(item.status));
    const issues = {
      keywordWithoutTargetContent: keywords.filter((keyword) => keyword.status === 'tracked' && !activeContent.some((item) => item.primaryKeywordId === keyword.id)).map((keyword) => keyword.id),
      contentWithoutPrimaryKeyword: activeContent.filter((item) => !item.primaryKeywordId).map((item) => item.id),
      keywordTargetingMultipleContentItems: detectContentCannibalization(keywords, activeContent),
      contentMappedToWrongProject: activeContent.filter((item) => item.projectPageId && !pages.some((page) => page.id === item.projectPageId)).map((item) => item.id),
      keywordMappedToMissingPage: keywords.filter((keyword) => keyword.targetPageId && !pages.some((page) => page.id === keyword.targetPageId)).map((keyword) => keyword.id),
      primaryKeywordMissingFromImportantElements: []
    };
    const reviewStatus = await this.reviewStatus(activeContent);
    return { ...issues, reviewStatus };
  }
  async contentIssues(contentItem, context = {}, { latestAnalysis = null } = {}) {
    const issues = [];
    if (!contentItem.primaryKeywordId) issues.push('contentWithoutPrimaryKeyword');
    if (contentItem.projectPageId) {
      const page = await this.pageRepository.findById(contentItem.projectPageId);
      if (!page || page.organizationId !== context.organizationId || page.projectId !== context.projectId) issues.push('contentMappedToWrongProject');
    }
    const usage = latestAnalysis?.analysis?.keywordUsage?.primary;
    if (contentItem.primaryKeywordId && usage && (!usage.inTitle || !usage.inH1 || !usage.inText)) issues.push('primaryKeywordMissingFromImportantElements');
    return issues;
  }
  async reviewStatus(contentItems = []) {
    const status = { fresh: 0, review_due: 0, stale: 0, unknown: 0 };
    for (const item of contentItems) {
      const latest = await this.analysisRepository.getLatestForContent(item.id, { organizationId: item.organizationId, projectId: item.projectId });
      status[calculateReviewState(item, latest, { now: this.clock.now(), reviewDueDays: this.config.reviewDueDays, staleDays: this.config.staleDays })] += 1;
    }
    return status;
  }
}

export class ContentOpportunityDetectionService {
  constructor({ repositories = {}, clock, config = {} } = {}) {
    this.contentItemRepository = repositories.contentItemRepository || repositories.contentItems || new ContentItemRepository();
    this.analysisRepository = repositories.analysisRepository || repositories.contentAnalysisSnapshots || new ContentAnalysisSnapshotRepository();
    this.opportunityRepository = repositories.opportunityRepository || repositories.contentOpportunities || new ContentOpportunityRepository();
    this.keywordRepository = repositories.keywordRepository || repositories.seoKeywords || new SeoKeywordRepository();
    this.pageRepository = repositories.pageRepository || repositories.projectPages || new ProjectPageRepository();
    this.serpSnapshotRepository = repositories.serpSnapshotRepository || repositories.serpSnapshots || new SerpSnapshotRepository();
    this.competitorRepository = repositories.competitorRepository || repositories.seoCompetitors || new SeoCompetitorRepository();
    this.clock = clock || { now: () => new Date() };
    this.config = { reviewDueDays: 180, staleDays: 365, ...config };
  }
  async detect(context = {}) {
    const scope = { organizationId: context.organizationId, projectId: context.projectId };
    const [keywords, contentItems, pages, competitors] = await Promise.all([this.keywordRepository.list(scope), this.contentItemRepository.list(scope), this.pageRepository.list(scope), this.competitorRepository.list(scope)]);
    const activeContent = contentItems.filter((item) => ACTIVE_CONTENT_STATUSES.includes(item.status));
    const opportunities = [];
    for (const keyword of keywords.filter((item) => item.status === 'tracked')) {
      const targets = activeContent.filter((item) => item.primaryKeywordId === keyword.id);
      if (targets.length === 0) opportunities.push(opp(scope, 'keyword_without_page', { keywordId: keyword.id, priority: keyword.priority, evidence: { context: { keywordId: keyword.id }, reason: 'tracked_keyword_without_target_content' } }));
      if (keyword.targetPageId && !pages.some((page) => page.id === keyword.targetPageId)) opportunities.push(opp(scope, 'keyword_without_page', { keywordId: keyword.id, projectPageId: keyword.targetPageId, evidence: { context: { keywordId: keyword.id, targetPageId: keyword.targetPageId }, reason: 'keyword_mapped_to_missing_page' } }));
      const latestSerp = await this.serpSnapshotRepository.getLatestForKeyword(keyword.id);
      if (latestSerp && !latestSerp.projectPosition && targets.length === 0) {
        opportunities.push(opp(scope, 'serp_content_gap', { keywordId: keyword.id, evidence: { context: { keywordId: keyword.id, serpSnapshotId: latestSerp.id }, projectPosition: latestSerp.projectPosition, reason: 'tracked_keyword_has_serp_evidence_without_project_ranking_or_content' } }));
        const trackedDomains = new Set(competitors.filter((competitor) => competitor.status === 'tracked').map((competitor) => competitor.normalizedDomain));
        const match = (latestSerp.results || []).find((result) => trackedDomains.has(result.domain));
        if (match) opportunities.push(opp(scope, 'competitor_content_gap', { keywordId: keyword.id, competitorId: competitors.find((competitor) => competitor.normalizedDomain === match.domain)?.id || '', evidence: { context: { keywordId: keyword.id, serpSnapshotId: latestSerp.id, domain: match.domain }, result: { position: match.position, domain: match.domain, title: match.title } } }));
      }
    }
    for (const item of activeContent) {
      if (!item.primaryKeywordId) opportunities.push(opp(scope, 'content_without_keyword', { contentItemId: item.id, projectPageId: item.projectPageId, evidence: { context: { contentItemId: item.id }, reason: 'active_content_without_primary_keyword' } }));
      const latest = await this.analysisRepository.getLatestForContent(item.id, scope);
      const reviewState = calculateReviewState(item, latest, { now: this.clock.now(), reviewDueDays: this.config.reviewDueDays, staleDays: this.config.staleDays });
      if (reviewState === 'review_due' || reviewState === 'stale') opportunities.push(opp(scope, 'content_refresh', { contentItemId: item.id, projectPageId: item.projectPageId, evidence: { context: { contentItemId: item.id, reviewState }, reviewState } }));
      const usage = latest?.analysis?.keywordUsage?.primary;
      if (item.primaryKeywordId && usage && (!usage.inTitle || !usage.inH1 || !usage.inText)) {
        opportunities.push(opp(scope, 'metadata_alignment', { keywordId: item.primaryKeywordId, contentItemId: item.id, projectPageId: item.projectPageId, evidence: { context: { contentItemId: item.id, keywordId: item.primaryKeywordId }, primaryKeywordInTitle: usage.inTitle, primaryKeywordInH1: usage.inH1, primaryKeywordInText: usage.inText } }));
      }
    }
    opportunities.push(...detectContentCannibalization(keywords, activeContent).map((conflict) => opp(scope, 'keyword_cannibalization', { keywordId: conflict.keywordId, evidence: { context: { keywordId: conflict.keywordId, contentItemIds: conflict.contentItemIds }, ...conflict } })));
    return opportunities;
  }
  async detectAndPersist(context = {}) {
    const opportunities = await this.detect(context);
    const created = await this.opportunityRepository.createMany(opportunities);
    return { success: true, opportunities: created };
  }
}

export class ContentBriefService {
  constructor({ repositories = {}, auditService, domainEventService } = {}) {
    this.briefRepository = repositories.briefRepository || repositories.contentBriefs || new ContentBriefRepository();
    this.keywordRepository = repositories.keywordRepository || repositories.seoKeywords || new SeoKeywordRepository();
    this.marketRepository = repositories.marketRepository || repositories.searchMarkets || new SearchMarketRepository();
    this.serpSnapshotRepository = repositories.serpSnapshotRepository || repositories.serpSnapshots || new SerpSnapshotRepository();
    this.competitorRepository = repositories.competitorRepository || repositories.seoCompetitors || new SeoCompetitorRepository();
    this.contentItemRepository = repositories.contentItemRepository || repositories.contentItems || new ContentItemRepository();
    this.pageRepository = repositories.pageRepository || repositories.projectPages || new ProjectPageRepository();
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
  }
  async buildDraftBrief(input = {}, context = {}) {
    const keyword = await this.requireKeyword(input.keywordId, context);
    const market = input.marketId ? await this.marketRepository.findById(input.marketId) : await this.marketRepository.findById(keyword.marketId);
    if (market && (market.organizationId !== context.organizationId || market.projectId !== context.projectId)) throw new Error('Search market not found.');
    if (input.contentItemId) {
      const content = await this.contentItemRepository.findById(input.contentItemId);
      if (!content || content.organizationId !== context.organizationId || content.projectId !== context.projectId) throw new Error('Content item not found.');
    }
    const latestSerp = await this.serpSnapshotRepository.getLatestForKeyword(keyword.id);
    const competitors = await this.competitorRepository.list({ organizationId: context.organizationId, projectId: context.projectId });
    const trackedDomains = new Set(competitors.filter((competitor) => competitor.status === 'tracked').map((competitor) => competitor.normalizedDomain));
    const serpEvidence = latestSerp ? {
      snapshotId: latestSerp.id,
      results: (latestSerp.results || []).slice(0, 10).map((result) => ({ position: result.position, title: result.title, domain: result.domain, trackedCompetitor: trackedDomains.has(result.domain) })),
      projectPosition: latestSerp.projectPosition
    } : { results: [] };
    const competitorEvidence = latestSerp ? serpEvidence.results.filter((result) => result.trackedCompetitor).map((result) => ({ position: result.position, domain: result.domain, title: result.title })) : [];
    const supportingKeywords = (await this.keywordRepository.list({ organizationId: context.organizationId, projectId: context.projectId, marketId: keyword.marketId }))
      .filter((item) => item.id !== keyword.id && item.intent === keyword.intent)
      .slice(0, 10)
      .map((item) => item.keyword);
    const recommendedSections = (latestSerp?.results || []).slice(0, 5).map((result) => result.title).filter(Boolean).map((title) => ({ title, source: 'serp_result_title' }));
    return this.createBrief({
      ...input,
      keywordId: keyword.id,
      marketId: market?.id || keyword.marketId,
      title: input.title || `${keyword.keyword} content brief`,
      objective: input.objective || `Create structured guidance for ${keyword.keyword}.`,
      searchIntent: keyword.intent,
      targetPageType: input.targetPageType || 'other',
      recommendedSections,
      supportingKeywords,
      competitorEvidence,
      serpEvidence,
      status: 'draft'
    }, context);
  }
  async createBrief(input, context = {}) {
    const keyword = await this.requireKeyword(input.keywordId, context);
    const brief = await this.briefRepository.create(createContentBrief({ ...input, organizationId: context.organizationId, projectId: context.projectId, searchIntent: input.searchIntent || keyword.intent, createdBy: input.createdBy || context.userId || '' }));
    if (this.auditService) await this.auditService.record(createAuditEventFromContext({ context, action: 'content_brief_created', category: 'project', target: { type: 'content_brief', id: brief.id }, outcome: 'success', summary: 'content brief created' }));
    return { success: true, brief };
  }
  async requireKeyword(id, context) {
    const keyword = await this.keywordRepository.findById(id);
    if (!keyword || keyword.organizationId !== context.organizationId || keyword.projectId !== context.projectId) throw new Error('Keyword not found.');
    return keyword;
  }
}

export class ContentAnalysisProcessor extends JobProcessor {
  constructor({ contentInventoryService } = {}) {
    super({ processorName: 'content-analysis', supportedJobTypes: ['content_analysis'] });
    this.contentInventoryService = contentInventoryService || new ContentInventoryService();
  }
  async process(job, context = {}) {
    const contentItemId = job.payload?.contentItemId || job.contentItemId;
    const result = await this.contentInventoryService.analyzeContent(contentItemId, context);
    return { success: true, contentAnalysisSnapshotId: result.snapshot.id, technicalSnapshotReused: result.technicalSnapshotReused, networkCalls: 0 };
  }
}

export class ContentOpportunityProcessor extends JobProcessor {
  constructor({ contentInventoryService } = {}) {
    super({ processorName: 'content-opportunity-scan', supportedJobTypes: ['content_opportunity_scan'] });
    this.contentInventoryService = contentInventoryService || new ContentInventoryService();
  }
  async process(job, context = {}) {
    const result = await this.contentInventoryService.opportunityDetectionService.detectAndPersist(context);
    return { success: true, opportunitiesDetected: result.opportunities.length, networkCalls: 0 };
  }
}

export function createContentInventorySummary(items = []) {
  const active = items.filter((item) => item.status !== 'archived');
  return {
    total: items.length,
    published: countWhere(items, 'status', 'published'),
    planned: countWhere(items, 'status', 'planned') + countWhere(items, 'status', 'idea'),
    drafts: countWhere(items, 'status', 'draft'),
    updating: countWhere(items, 'status', 'updating'),
    archived: countWhere(items, 'status', 'archived'),
    mappedToPages: items.filter((item) => Boolean(item.projectPageId)).length,
    withoutPages: active.filter((item) => !item.projectPageId).length,
    withPrimaryKeyword: items.filter((item) => Boolean(item.primaryKeywordId)).length,
    withoutPrimaryKeyword: active.filter((item) => !item.primaryKeywordId).length,
    byType: countBy(items, 'contentType'),
    byIntent: countBy(items, 'searchIntent')
  };
}

export function detectContentCannibalization(keywords = [], contentItems = []) {
  return keywords.filter((keyword) => ['tracked', 'targeted'].includes(keyword.status)).flatMap((keyword) => {
    const targets = contentItems.filter((item) => item.primaryKeywordId === keyword.id && ['published', 'updating'].includes(item.status));
    return targets.length > 1 ? [{ keywordId: keyword.id, contentItemIds: targets.map((item) => item.id), projectPageIds: targets.map((item) => item.projectPageId).filter(Boolean), potentialConflict: true }] : [];
  });
}

export function normalizeAnalysisFromTechnicalSnapshot(snapshot) {
  const pageData = snapshot?.pageData || {};
  const headings = Array.isArray(pageData.headings) ? pageData.headings.map((heading) => ({ level: Number(heading.level), text: String(heading.text || '') })) : [];
  const links = Array.isArray(pageData.links) ? pageData.links : [];
  const images = Array.isArray(pageData.images) ? pageData.images : [];
  const text = pageData.visibleText || pageData.text || pageData.bodyText || '';
  return {
    title: pageData.title || '',
    titleLength: String(pageData.title || '').length,
    headings,
    text,
    textLength: Number(pageData.textLength || String(text).length || 0),
    wordCount: Number(pageData.wordCount || (String(text).trim() ? String(text).trim().split(/\s+/).length : 0)),
    paragraphs: Number(pageData.paragraphs || 0),
    internalLinks: links.filter((link) => link.linkType === 'internal').length,
    externalLinks: links.filter((link) => link.linkType === 'external').length,
    images: images.length,
    keywordUsage: {},
    structuralSignals: {
      h1Count: headings.filter((heading) => heading.level === 1).length,
      h2Count: headings.filter((heading) => heading.level === 2).length,
      h3Count: headings.filter((heading) => heading.level === 3).length,
      headingOrder: headings.map((heading) => heading.level),
      textLength: Number(pageData.textLength || String(text).length || 0),
      internalLinks: links.filter((link) => link.linkType === 'internal').length,
      externalLinks: links.filter((link) => link.linkType === 'external').length,
      imageCount: images.length
    }
  };
}

function keywordPresence(keyword, { title, h1Text, headingText, body }) {
  const normalized = normalizeKeyword(keyword);
  const count = (value) => {
    const text = normalizeKeyword(value);
    if (!normalized || !text) return 0;
    return text.split(normalized).length - 1;
  };
  const titleOccurrences = count(title);
  const h1Occurrences = count(h1Text);
  const headingOccurrences = count(headingText);
  const bodyOccurrences = count(body);
  return {
    occurrences: titleOccurrences + headingOccurrences + bodyOccurrences,
    titleOccurrences,
    h1Occurrences,
    headingOccurrences,
    bodyOccurrences,
    inTitle: titleOccurrences > 0,
    inH1: h1Occurrences > 0,
    inHeadings: headingOccurrences > 0,
    inText: bodyOccurrences > 0
  };
}
function emptyPresence() { return { occurrences: 0, titleOccurrences: 0, h1Occurrences: 0, headingOccurrences: 0, bodyOccurrences: 0, inTitle: false, inH1: false, inHeadings: false, inText: false }; }
function opp(scope, opportunityType, input = {}) { return createContentOpportunity({ ...scope, opportunityType, source: 'system', ...input, priority: input.priority || 'normal' }); }
function pageTypeToContentType(pageType) { return pageType === 'blog' ? 'blog_post' : ['homepage', 'landing_page', 'category', 'product', 'service'].includes(pageType) ? pageType : 'other'; }
function opportunityToTaskCategory(type) { return ['metadata_alignment', 'internal_link_opportunity'].includes(type) ? 'optimization' : 'content'; }
function taskTitleForOpportunity(opportunity) { return `Content ${opportunity.opportunityType.replace(/_/g, ' ')}: ${opportunity.keywordId || opportunity.contentItemId || opportunity.projectPageId || opportunity.id}`; }
function repoFilters(filters = {}) { const { limit, offset, ...rest } = filters; return rest; }
function paginate(items, filters = {}) { const limit = Math.min(Math.max(Number(filters.limit || DEFAULT_LIMIT), 1), 100); const offset = Math.max(Number(filters.offset || 0), 0); return items.slice(offset, offset + limit); }
function countWhere(items, field, value) { return items.filter((item) => item[field] === value).length; }
function countBy(items, field) { return items.reduce((acc, item) => ({ ...acc, [item[field] || 'unknown']: (acc[item[field] || 'unknown'] || 0) + 1 }), {}); }
