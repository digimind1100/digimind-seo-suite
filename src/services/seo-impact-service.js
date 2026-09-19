import { JobProcessor } from '../jobs/job-processor.js';
import { ContentAnalysisSnapshotRepository, ContentItemRepository } from '../data/content-seo-repositories.js';
import { SeoChangeRepository, SeoChangeSetRepository, SeoImpactObservationRepository } from '../data/seo-impact-repositories.js';
import { ProjectPageRepository, SeoKeywordRepository, SerpSnapshotRepository } from '../data/seo-intelligence-repositories.js';
import { SearchPerformanceRecordRepository } from '../data/search-performance-repositories.js';
import { TechnicalPageSnapshotRepository, TechnicalSeoIssueRepository } from '../data/technical-seo-repositories.js';
import { seoImpactConfig } from '../config/seo-impact.config.js';
import { aggregatePerformanceRecords } from '../models/search-performance.js';
import { createAuditEventFromContext } from './audit-event-factory.js';
import {
  comparePosition,
  compareSafe,
  createSeoChange,
  createSeoChangeSet,
  createSeoImpactObservation
} from '../models/seo-impact.js';

const DEFAULT_LIMIT = 25;

export class SeoImpactTrackingService {
  constructor({ repositories = {}, auditService, domainEventService, taskService, clock, config = seoImpactConfig } = {}) {
    this.changeRepository = repositories.changeRepository || repositories.seoChanges || new SeoChangeRepository();
    this.changeSetRepository = repositories.changeSetRepository || repositories.seoChangeSets || new SeoChangeSetRepository();
    this.observationRepository = repositories.observationRepository || repositories.seoImpactObservations || new SeoImpactObservationRepository();
    this.pageRepository = repositories.pageRepository || repositories.projectPages || new ProjectPageRepository();
    this.contentItemRepository = repositories.contentItemRepository || repositories.contentItems || new ContentItemRepository();
    this.keywordRepository = repositories.keywordRepository || repositories.seoKeywords || new SeoKeywordRepository();
    this.technicalIssueRepository = repositories.technicalIssueRepository || repositories.technicalSeoIssues || new TechnicalSeoIssueRepository();
    this.technicalSnapshotRepository = repositories.technicalSnapshotRepository || repositories.technicalPageSnapshots || new TechnicalPageSnapshotRepository();
    this.contentAnalysisRepository = repositories.contentAnalysisRepository || repositories.contentAnalysisSnapshots || new ContentAnalysisSnapshotRepository();
    this.performanceRecordRepository = repositories.performanceRecordRepository || repositories.searchPerformanceRecords || new SearchPerformanceRecordRepository();
    this.serpSnapshotRepository = repositories.serpSnapshotRepository || repositories.serpSnapshots || new SerpSnapshotRepository();
    this.taskService = taskService || null;
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
    this.clock = clock || { isoNow: () => new Date().toISOString(), now: () => new Date() };
    this.config = { ...seoImpactConfig, ...config };
    this.windowService = new ObservationWindowService({ clock: this.clock, config: this.config });
    this.baselineSelectionService = new BaselineSelectionService({ repositories: this.repositories(), windowService: this.windowService, clock: this.clock, config: this.config });
    this.performanceComparisonService = new PerformanceComparisonService({ recordRepository: this.performanceRecordRepository, config: this.config });
    this.stateComparisonService = new SeoStateComparisonService({ technicalSnapshotRepository: this.technicalSnapshotRepository, contentAnalysisRepository: this.contentAnalysisRepository });
    this.overlapService = new OverlappingChangeDetectionService({ changeRepository: this.changeRepository });
    this.timelineService = new SeoChangeTimelineService({ repositories: this.repositories() });
  }

  repositories() {
    return {
      seoChanges: this.changeRepository,
      seoChangeSets: this.changeSetRepository,
      seoImpactObservations: this.observationRepository,
      projectPages: this.pageRepository,
      contentItems: this.contentItemRepository,
      seoKeywords: this.keywordRepository,
      technicalSeoIssues: this.technicalIssueRepository,
      technicalPageSnapshots: this.technicalSnapshotRepository,
      contentAnalysisSnapshots: this.contentAnalysisRepository,
      searchPerformanceRecords: this.performanceRecordRepository,
      serpSnapshots: this.serpSnapshotRepository
    };
  }

  async createChangeSet(input = {}, context = {}) {
    const scoped = this.scoped(input, context);
    const changeSet = await this.changeSetRepository.create(createSeoChangeSet(scoped));
    await this.audit(context, 'seo_change_set_created', 'seo_change_set', changeSet.id);
    return { success: true, changeSet };
  }

  async recordChange(input = {}, context = {}) {
    const scoped = this.scoped(input, context);
    if (scoped.changeSetId) await this.requireChangeSet(scoped.changeSetId, context);
    await this.validateAffectedEntities(scoped.affectedEntities || [], context);
    const change = await this.changeRepository.create(createSeoChange(scoped));
    if (change.revertedChangeId) {
      const reverted = await this.requireChange(change.revertedChangeId, context);
      await this.changeRepository.linkRevertedBy(reverted.id, change.id);
    }
    await this.audit(context, change.status === 'applied' ? 'seo_change_applied' : 'seo_change_recorded', 'seo_change', change.id, { changeType: change.changeType });
    if (change.status === 'applied') await this.event(context, 'seo_change_applied', 'seo_change', change.id, { changeType: change.changeType });
    return { success: true, change };
  }

  async updateChangeStatus(changeId, status, context = {}) {
    const change = await this.requireChange(changeId, context);
    const updated = await this.changeRepository.updateStatus(change.id, status, status === 'applied' ? { appliedAt: change.appliedAt || this.isoNow() } : {});
    const action = status === 'reverted' ? 'seo_change_reverted' : status === 'applied' ? 'seo_change_applied' : 'seo_change_status_changed';
    await this.audit(context, action, 'seo_change', change.id, { status });
    if (status === 'applied' || status === 'reverted') await this.event(context, action, 'seo_change', change.id, { status });
    return { success: true, change: updated };
  }

  async evaluateImpact(changeId, context = {}, options = {}) {
    const change = await this.requireChange(changeId, context);
    const target = resolveObservationTarget(change, options);
    if (!target) throw new Error('No affected entity available for impact observation.');
    const windows = this.windowService.resolve(change, options);
    const maturity = await this.windowService.evaluateMaturity(context, windows, this.performanceRecordRepository, options);
    const baseline = await this.baselineSelectionService.select(change, context, { ...options, ...target, windows });
    const performance = await this.performanceComparisonService.compare(context, { ...target, windows });
    const state = await this.stateComparisonService.compare(context, { ...target, windows });
    const overlaps = await this.overlapService.detect(change, context, { ...target, windows });
    const comparison = {
      performance: performance.comparison,
      technical: state.technicalComparison,
      content: state.contentComparison
    };
    const evidenceStatus = determineEvidenceStatus({ baseline, maturity, performance, state });
    const status = !maturity.complete ? 'waiting_for_data' : evidenceStatus === 'missing' ? 'waiting_for_data' : evidenceStatus === 'partial' ? 'completed_with_partial_evidence' : 'completed';
    const impactDirection = status.startsWith('completed') ? determineImpactDirection(performance.comparison) : 'unknown';
    const temporalAssociation = status.startsWith('completed') ? determineTemporalAssociation(performance.comparison) : 'unknown';
    const observation = await this.observationRepository.create(createSeoImpactObservation({
      organizationId: context.organizationId,
      projectId: context.projectId,
      changeId: change.id,
      changeSetId: change.changeSetId,
      affectedEntityType: target.affectedEntityType,
      affectedEntityId: target.affectedEntityId,
      baselineWindow: windows.baselineWindow,
      observationWindow: { ...windows.observationWindow, status: maturity.status, dataAvailableThrough: maturity.dataAvailableThrough, partial: maturity.partial, complete: maturity.complete },
      beforeEvidence: { baseline, performance: performance.beforeEvidence, technical: state.beforeTechnicalEvidence, content: state.beforeContentEvidence, serp: baseline.serpEvidence },
      afterEvidence: { performance: performance.afterEvidence, technical: state.afterTechnicalEvidence, content: state.afterContentEvidence },
      comparison,
      impactDirection,
      evidenceStatus,
      evidenceCompleteness: { performance: performance.completeness, baseline: baseline.completeness, maturity },
      temporalAssociation,
      overlappingChangeIds: overlaps.overlappingChangeIds,
      overlappingChangeCount: overlaps.overlappingChangeCount,
      causalAttribution: 'not_established',
      status,
      observedAt: this.isoNow(),
      completedAt: status.startsWith('completed') ? this.isoNow() : null,
      metadata: { noCausalClaims: true, confidencePercentageInvented: false, evidenceSources: baseline.evidenceSources }
    }));
    if (status.startsWith('completed')) {
      await this.changeRepository.updateStatus(change.id, 'observation_complete').catch(() => null);
      await this.audit(context, 'impact_observation_completed', 'seo_impact_observation', observation.id, { impactDirection, overlappingChangeCount: overlaps.overlappingChangeCount });
      await this.event(context, 'impact_observation_completed', 'seo_impact_observation', observation.id, { impactDirection, causalAttribution: observation.causalAttribution });
    } else {
      await this.audit(context, 'impact_observation_created', 'seo_impact_observation', observation.id, { evidenceStatus });
    }
    return { success: true, change, observation, baseline, maturity, overlaps, duplicateObservation: false };
  }

  async getProjectImpactSummary(context = {}, filters = {}) {
    const period = periodFilters(filters);
    const [changes, observations] = await Promise.all([
      this.changeRepository.listWithinTimeRange({ organizationId: context.organizationId, projectId: context.projectId, dateFrom: period.dateFrom, dateTo: period.dateTo, limit: this.limit(filters) }),
      this.observationRepository.listWithinTimeRange({ organizationId: context.organizationId, projectId: context.projectId, dateFrom: period.dateFrom, dateTo: period.dateTo, limit: this.limit(filters) })
    ]);
    return {
      projectId: context.projectId,
      period,
      changeCount: changes.length,
      changeTypeCounts: countBy(changes, 'changeType'),
      impactObservationCount: observations.length,
      impactDirectionCounts: countBy(observations, 'impactDirection'),
      waitingForEvidenceCount: observations.filter((item) => item.status === 'waiting_for_data').length,
      partialEvidenceCount: observations.filter((item) => item.evidenceStatus === 'partial').length,
      overlappingChangeObservationCount: observations.filter((item) => item.overlappingChangeCount > 0).length,
      recentChanges: changes.slice(0, this.limit(filters)),
      recentObservations: observations.slice(0, this.limit(filters)),
      dataFreshness: { generatedAt: this.isoNow(), source: 'stored_evidence' }
    };
  }

  async getPageChangeHistory(projectPageId, context = {}, filters = {}) {
    await this.requirePage(projectPageId, context);
    const changes = await this.changeRepository.listForEntity({ organizationId: context.organizationId, projectId: context.projectId, entityType: 'project_page', entityId: projectPageId, limit: this.limit(filters) });
    const observations = await this.observationRepository.listForEntity({ organizationId: context.organizationId, projectId: context.projectId, entityType: 'project_page', entityId: projectPageId, limit: this.limit(filters) });
    return { projectId: context.projectId, projectPageId, changes, observations };
  }

  async getTimeline(context = {}, filters = {}) {
    return this.timelineService.build(context, { ...filters, limit: this.limit(filters) });
  }

  async listChanges(context = {}, filters = {}) { return paginate(await this.changeRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters, this.config); }
  async getChange(changeId, context = {}) { return this.requireChange(changeId, context); }
  async listObservations(context = {}, filters = {}) { return paginate(await this.observationRepository.list({ ...repoFilters(filters), organizationId: context.organizationId, projectId: context.projectId }), filters, this.config); }
  async getObservation(observationId, context = {}) {
    const observation = await this.observationRepository.findById(observationId);
    if (!observation || observation.organizationId !== context.organizationId || observation.projectId !== context.projectId) throw new Error('Impact observation not found.');
    return observation;
  }

  async validateAffectedEntities(entities = [], context = {}) {
    for (const entity of entities) {
      if (entity.entityType === 'project_page') await this.requirePage(entity.entityId, context);
      if (entity.entityType === 'content_item') await this.requireContent(entity.entityId, context);
      if (entity.entityType === 'seo_keyword') await this.requireKeyword(entity.entityId, context);
      if (entity.entityType === 'technical_seo_issue') await this.requireTechnicalIssue(entity.entityId, context);
      if (entity.entityType === 'task' && this.taskService?.repository) {
        const task = await this.taskService.repository.findById(entity.entityId);
        if (!task || task.organizationId !== context.organizationId || task.projectId !== context.projectId) throw new Error('Task not found.');
      }
    }
    return true;
  }

  scoped(input, context) {
    if (!context.system && input.organizationId && context.organizationId && input.organizationId !== context.organizationId) throw new Error('Cross-tenant SEO impact access denied.');
    if (!context.system && input.projectId && context.projectId && input.projectId !== context.projectId) throw new Error('Cross-project SEO impact access denied.');
    return { ...input, organizationId: context.organizationId || input.organizationId, projectId: context.projectId || input.projectId };
  }
  async requireChange(id, context) {
    const change = await this.changeRepository.findById(id);
    if (!change || change.organizationId !== context.organizationId || change.projectId !== context.projectId) throw new Error('SEO change not found.');
    return change;
  }
  async requireChangeSet(id, context) {
    const changeSet = await this.changeSetRepository.findById(id);
    if (!changeSet || changeSet.organizationId !== context.organizationId || changeSet.projectId !== context.projectId) throw new Error('SEO change set not found.');
    return changeSet;
  }
  async requirePage(id, context) {
    const page = await this.pageRepository.findById(id);
    if (!page || page.organizationId !== context.organizationId || page.projectId !== context.projectId) throw new Error('Project page not found.');
    return page;
  }
  async requireContent(id, context) {
    const item = await this.contentItemRepository.findById(id);
    if (!item || item.organizationId !== context.organizationId || item.projectId !== context.projectId) throw new Error('Content item not found.');
    return item;
  }
  async requireKeyword(id, context) {
    const keyword = await this.keywordRepository.findById(id);
    if (!keyword || keyword.organizationId !== context.organizationId || keyword.projectId !== context.projectId) throw new Error('Keyword not found.');
    return keyword;
  }
  async requireTechnicalIssue(id, context) {
    const issue = await this.technicalIssueRepository.findById(id);
    if (!issue || issue.organizationId !== context.organizationId || issue.projectId !== context.projectId) throw new Error('Technical SEO issue not found.');
    return issue;
  }
  async audit(context, action, targetType, targetId, metadata = {}) {
    if (!this.auditService) return null;
    return this.auditService.record(createAuditEventFromContext({ context, action, category: 'project', target: { type: targetType, id: targetId }, outcome: 'success', summary: action.replace(/_/g, ' '), metadata }));
  }
  async event(context, eventType, sourceType, sourceId, payload = {}) {
    if (!this.domainEventService) return null;
    return this.domainEventService.publish({ organizationId: context.organizationId, projectId: context.projectId, actorUserId: context.userId || '', eventType, category: 'system', sourceType, sourceId, payload });
  }
  isoNow() { return this.clock.isoNow ? this.clock.isoNow() : new Date().toISOString(); }
  limit(filters = {}) { return Math.min(Math.max(Number(filters.limit || this.config.defaultLimit || DEFAULT_LIMIT), 1), this.config.maxLimit || 100); }
}

export class ObservationWindowService {
  constructor({ clock, config = seoImpactConfig } = {}) { this.clock = clock || { now: () => new Date() }; this.config = config; }
  resolve(change, options = {}) {
    if (options.baselineStart && options.baselineEnd && options.observationStart && options.observationEnd) {
      validateWindow(options.baselineStart, options.baselineEnd, options.observationStart, options.observationEnd);
      return { baselineWindow: { baselineStart: options.baselineStart, baselineEnd: options.baselineEnd }, observationWindow: { observationStart: options.observationStart, observationEnd: options.observationEnd } };
    }
    const applied = new Date(`${(change.appliedAt || change.recordedAt).slice(0, 10)}T00:00:00.000Z`);
    const baselineEnd = isoDate(new Date(applied.getTime() - 86400000));
    const baselineStart = isoDate(new Date(applied.getTime() - (Number(this.config.baselineDays || 14) * 86400000)));
    const observationStart = isoDate(new Date(applied.getTime() + 86400000));
    const observationEnd = isoDate(new Date(applied.getTime() + (Number(this.config.observationDays || 14) * 86400000)));
    return { baselineWindow: { baselineStart, baselineEnd }, observationWindow: { observationStart, observationEnd } };
  }
  async evaluateMaturity(context, windows, performanceRecordRepository, options = {}) {
    const records = await performanceRecordRepository.list({ organizationId: context.organizationId, projectId: context.projectId, dateFrom: windows.observationWindow.observationStart, dateTo: windows.observationWindow.observationEnd });
    const delayedThrough = isoDate(new Date(new Date(this.clock.now ? this.clock.now() : new Date()).getTime() - (Number(options.providerDelayDays ?? this.config.providerDelayDays ?? 2) * 86400000)));
    const dataAvailableThrough = delayedThrough;
    const complete = dataAvailableThrough >= windows.observationWindow.observationEnd;
    return { status: complete ? 'complete' : records.length ? 'partial' : 'immature', dataAvailableThrough, partial: !complete && records.length > 0, complete, recordCount: records.length };
  }
}

export class BaselineSelectionService {
  constructor({ repositories = {}, config = seoImpactConfig } = {}) {
    this.performanceRecordRepository = repositories.searchPerformanceRecords || new SearchPerformanceRecordRepository();
    this.technicalSnapshotRepository = repositories.technicalPageSnapshots || new TechnicalPageSnapshotRepository();
    this.contentAnalysisRepository = repositories.contentAnalysisSnapshots || new ContentAnalysisSnapshotRepository();
    this.serpSnapshotRepository = repositories.serpSnapshots || new SerpSnapshotRepository();
    this.config = config;
  }
  async select(change, context = {}, options = {}) {
    const target = { affectedEntityType: options.affectedEntityType, affectedEntityId: options.affectedEntityId };
    const windows = options.windows;
    const performanceRecords = await recordsForTarget(this.performanceRecordRepository, context, target, windows.baselineWindow.baselineStart, windows.baselineWindow.baselineEnd);
    const technical = target.affectedEntityType === 'project_page' ? await latestBefore(this.technicalSnapshotRepository.listForPage(target.affectedEntityId, { organizationId: context.organizationId, projectId: context.projectId }), 'capturedAt', windows.baselineWindow.baselineEnd) : null;
    const content = target.affectedEntityType === 'content_item' ? await latestBefore(this.contentAnalysisRepository.listForContent(target.affectedEntityId, { organizationId: context.organizationId, projectId: context.projectId }), 'capturedAt', windows.baselineWindow.baselineEnd) : null;
    const serp = target.affectedEntityType === 'seo_keyword' ? await latestBefore(this.serpSnapshotRepository.listForKeyword(target.affectedEntityId, { organizationId: context.organizationId, projectId: context.projectId }), 'capturedAt', windows.baselineWindow.baselineEnd) : null;
    const sources = [
      performanceRecords.length ? 'search_performance' : '',
      technical ? 'technical_page_snapshot' : '',
      content ? 'content_analysis_snapshot' : '',
      serp ? 'serp_snapshot' : ''
    ].filter(Boolean);
    return {
      selected: sources.length > 0,
      partial: sources.length > 0 && performanceRecords.length === 0,
      reason: sources.length ? 'latest_eligible_evidence_before_change' : 'evidence_not_available',
      evidenceSources: sources,
      performanceRecordCount: performanceRecords.length,
      performanceMetrics: aggregatePerformanceRecords(performanceRecords),
      technicalSnapshotId: technical?.id || '',
      contentAnalysisSnapshotId: content?.id || '',
      serpEvidence: serp ? { snapshotId: serp.id, capturedAt: serp.capturedAt, projectPosition: serp.projectPosition } : {},
      completeness: { selectedSources: sources.length, performanceRows: performanceRecords.length, partial: sources.length > 0 && performanceRecords.length === 0 }
    };
  }
}

export class PerformanceComparisonService {
  constructor({ recordRepository, config = seoImpactConfig } = {}) { this.recordRepository = recordRepository || new SearchPerformanceRecordRepository(); this.config = config; }
  async compare(context = {}, { affectedEntityType, affectedEntityId, windows } = {}) {
    const target = { affectedEntityType, affectedEntityId };
    const beforeRecords = await recordsForTarget(this.recordRepository, context, target, windows.baselineWindow.baselineStart, windows.baselineWindow.baselineEnd);
    const afterRecords = await recordsForTarget(this.recordRepository, context, target, windows.observationWindow.observationStart, windows.observationWindow.observationEnd);
    const before = aggregatePerformanceRecords(beforeRecords);
    const after = aggregatePerformanceRecords(afterRecords);
    const comparison = {
      clicks: compareSafe(after.clicks, before.clicks),
      impressions: compareSafe(after.impressions, before.impressions),
      ctr: compareSafe(after.ctr, before.ctr),
      averagePosition: comparePosition(after.averagePosition, before.averagePosition)
    };
    return {
      beforeEvidence: { source: 'search_performance_records', recordCount: beforeRecords.length, metrics: before, recordIds: beforeRecords.map((record) => record.id).slice(0, 50) },
      afterEvidence: { source: 'search_performance_records', recordCount: afterRecords.length, metrics: after, recordIds: afterRecords.map((record) => record.id).slice(0, 50) },
      comparison,
      completeness: { beforeRows: beforeRecords.length, afterRows: afterRecords.length, partial: beforeRecords.length === 0 || afterRecords.length === 0 },
      evidenceAvailable: beforeRecords.length > 0 && afterRecords.length > 0
    };
  }
}

export class SeoStateComparisonService {
  constructor({ technicalSnapshotRepository, contentAnalysisRepository } = {}) {
    this.technicalSnapshotRepository = technicalSnapshotRepository || new TechnicalPageSnapshotRepository();
    this.contentAnalysisRepository = contentAnalysisRepository || new ContentAnalysisSnapshotRepository();
  }
  async compare(context = {}, { affectedEntityType, affectedEntityId, windows } = {}) {
    let beforeTech = null; let afterTech = null; let beforeContent = null; let afterContent = null;
    if (affectedEntityType === 'project_page') {
      beforeTech = await latestBefore(this.technicalSnapshotRepository.listForPage(affectedEntityId, { organizationId: context.organizationId, projectId: context.projectId }), 'capturedAt', windows.baselineWindow.baselineEnd);
      afterTech = await firstWithin(this.technicalSnapshotRepository.listForPage(affectedEntityId, { organizationId: context.organizationId, projectId: context.projectId }), 'capturedAt', windows.observationWindow.observationStart, windows.observationWindow.observationEnd);
    }
    if (affectedEntityType === 'content_item') {
      beforeContent = await latestBefore(this.contentAnalysisRepository.listForContent(affectedEntityId, { organizationId: context.organizationId, projectId: context.projectId }), 'capturedAt', windows.baselineWindow.baselineEnd);
      afterContent = await firstWithin(this.contentAnalysisRepository.listForContent(affectedEntityId, { organizationId: context.organizationId, projectId: context.projectId }), 'capturedAt', windows.observationWindow.observationStart, windows.observationWindow.observationEnd);
    }
    return {
      beforeTechnicalEvidence: evidenceRef(beforeTech, 'technical_page_snapshot'),
      afterTechnicalEvidence: evidenceRef(afterTech, 'technical_page_snapshot'),
      technicalComparison: compareTechnicalSnapshots(beforeTech, afterTech),
      beforeContentEvidence: evidenceRef(beforeContent, 'content_analysis_snapshot'),
      afterContentEvidence: evidenceRef(afterContent, 'content_analysis_snapshot'),
      contentComparison: compareContentSnapshots(beforeContent, afterContent)
    };
  }
}

export class OverlappingChangeDetectionService {
  constructor({ changeRepository } = {}) { this.changeRepository = changeRepository || new SeoChangeRepository(); }
  async detect(change, context = {}, { affectedEntityType, affectedEntityId, windows } = {}) {
    const dateFrom = windows.baselineWindow.baselineStart;
    const dateTo = windows.observationWindow.observationEnd;
    const candidates = await this.changeRepository.listWithinTimeRange({ organizationId: context.organizationId, projectId: context.projectId, dateFrom, dateTo, limit: 100 });
    const overlaps = candidates.filter((item) => item.id !== change.id && item.affectedEntities.some((entity) => entity.entityType === affectedEntityType && entity.entityId === affectedEntityId));
    return { overlappingChangeIds: overlaps.map((item) => item.id), overlappingChangeCount: overlaps.length, confidencePercentageInvented: false };
  }
}

export class SeoChangeTimelineService {
  constructor({ repositories = {} } = {}) {
    this.changeRepository = repositories.seoChanges || new SeoChangeRepository();
    this.changeSetRepository = repositories.seoChangeSets || new SeoChangeSetRepository();
    this.observationRepository = repositories.seoImpactObservations || new SeoImpactObservationRepository();
  }
  async build(context = {}, filters = {}) {
    const [changes, changeSets, observations] = await Promise.all([
      this.changeRepository.listWithinTimeRange({ organizationId: context.organizationId, projectId: context.projectId, dateFrom: filters.dateFrom, dateTo: filters.dateTo, limit: filters.limit || DEFAULT_LIMIT }),
      this.changeSetRepository.listWithinTimeRange({ organizationId: context.organizationId, projectId: context.projectId, dateFrom: filters.dateFrom, dateTo: filters.dateTo, limit: filters.limit || DEFAULT_LIMIT }),
      this.observationRepository.listWithinTimeRange({ organizationId: context.organizationId, projectId: context.projectId, dateFrom: filters.dateFrom, dateTo: filters.dateTo, limit: filters.limit || DEFAULT_LIMIT })
    ]);
    const entries = [
      ...changeSets.map((item) => ({ id: `change-set:${item.id}`, eventType: 'change_set', occurredAt: item.appliedAt || item.createdAt, changeSetId: item.id, taskId: item.taskId, operationalRunId: item.operationalRunId, title: item.title })),
      ...changes.map((item) => ({ id: `change:${item.id}`, eventType: 'change', occurredAt: item.appliedAt || item.recordedAt, changeId: item.id, changeSetId: item.changeSetId, taskId: item.taskId, approvalId: item.approvalId, executionRecordId: item.executionRecordId, operationalRunId: item.operationalRunId, jobId: item.jobId, changeType: item.changeType, title: item.title })),
      ...observations.map((item) => ({ id: `observation:${item.id}`, eventType: 'impact_observation', occurredAt: item.observedAt || item.createdAt, observationId: item.id, changeId: item.changeId, changeSetId: item.changeSetId, impactDirection: item.impactDirection, causalAttribution: item.causalAttribution }))
    ].sort((a, b) => new Date(a.occurredAt) - new Date(b.occurredAt) || a.id.localeCompare(b.id));
    return { projectId: context.projectId, entries: entries.slice(0, Math.min(Number(filters.limit || DEFAULT_LIMIT), 100)), duplicateTimelineEntries: entries.length - new Set(entries.map((item) => item.id)).size };
  }
}

export class SeoImpactObservationProcessor extends JobProcessor {
  constructor({ impactService } = {}) { super({ processorName: 'seo-impact-observation', supportedJobTypes: ['impact_observation_prepare', 'impact_observation_evaluate'] }); this.impactService = impactService || new SeoImpactTrackingService(); }
  async process(job, context = {}) {
    const result = await this.impactService.evaluateImpact(job.payload?.changeId || job.changeId, { ...context, organizationId: job.organizationId || context.organizationId, projectId: job.projectId || context.projectId, userId: job.createdByUserId || context.userId || '', system: context.system === true }, job.payload || {});
    return { success: true, observationId: result.observation.id, observationsCompleted: result.observation.status.startsWith('completed') ? 1 : 0, evidenceStatus: result.observation.evidenceStatus, causalAttribution: result.observation.causalAttribution, networkCalls: 0 };
  }
}

function resolveObservationTarget(change, options = {}) {
  if (options.affectedEntityType && options.affectedEntityId) return { affectedEntityType: options.affectedEntityType, affectedEntityId: options.affectedEntityId };
  const preferred = change.affectedEntities.find((entity) => ['project_page', 'content_item', 'seo_keyword'].includes(entity.entityType)) || change.affectedEntities[0];
  return preferred ? { affectedEntityType: preferred.entityType, affectedEntityId: preferred.entityId } : null;
}
async function recordsForTarget(repository, context, target, dateFrom, dateTo) {
  const base = { organizationId: context.organizationId, projectId: context.projectId, dateFrom, dateTo };
  const records = await repository.list(base);
  if (target.affectedEntityType === 'project_page') return records.filter((record) => record.projectPageId === target.affectedEntityId || record.metadata?.projectPageId === target.affectedEntityId || record.pageMatch?.projectPageId === target.affectedEntityId || record.projectPageId === undefined);
  if (target.affectedEntityType === 'seo_keyword') return records.filter((record) => record.keywordId === target.affectedEntityId || record.metadata?.keywordId === target.affectedEntityId || record.keywordId === undefined);
  return records;
}
async function latestBefore(itemsPromise, field, date) {
  const items = await itemsPromise;
  return items.filter((item) => (item[field] || '').slice(0, 10) <= date).sort((a, b) => new Date(b[field]) - new Date(a[field]))[0] || null;
}
async function firstWithin(itemsPromise, field, from, to) {
  const items = await itemsPromise;
  return items.filter((item) => (item[field] || '').slice(0, 10) >= from && (item[field] || '').slice(0, 10) <= to).sort((a, b) => new Date(a[field]) - new Date(b[field]))[0] || null;
}
function evidenceRef(item, source) { return item ? { source, id: item.id, capturedAt: item.capturedAt || item.createdAt } : {}; }
function compareTechnicalSnapshots(before, after) {
  if (!before || !after) return { available: false };
  const b = before.pageData || {}; const a = after.pageData || {};
  return {
    available: true,
    snapshotIds: { before: before.id, after: after.id },
    statusCode: { before: before.statusCode, after: after.statusCode, changed: before.statusCode !== after.statusCode },
    indexable: { before: before.technicalSignals?.indexable ?? null, after: after.technicalSignals?.indexable ?? null, changed: (before.technicalSignals?.indexable ?? null) !== (after.technicalSignals?.indexable ?? null) },
    canonical: { before: b.canonicalUrl || '', after: a.canonicalUrl || '', changed: (b.canonicalUrl || '') !== (a.canonicalUrl || '') },
    title: { before: b.title || '', after: a.title || '', changed: (b.title || '') !== (a.title || '') },
    metaDescription: { before: b.metaDescription || '', after: a.metaDescription || '', changed: (b.metaDescription || '') !== (a.metaDescription || '') },
    h1: { before: firstH1(b), after: firstH1(a), changed: firstH1(b) !== firstH1(a) },
    internalLinks: { before: linkCount(b, 'internal'), after: linkCount(a, 'internal'), delta: linkCount(a, 'internal') - linkCount(b, 'internal') }
  };
}
function compareContentSnapshots(before, after) {
  if (!before || !after) return { available: false };
  const b = before.analysis || {}; const a = after.analysis || {};
  return {
    available: true,
    snapshotIds: { before: before.id, after: after.id },
    title: { before: b.title || '', after: a.title || '', changed: (b.title || '') !== (a.title || '') },
    h1: { before: firstH1(b), after: firstH1(a), changed: firstH1(b) !== firstH1(a) },
    wordCount: { before: Number(b.wordCount || 0), after: Number(a.wordCount || 0), delta: Number(a.wordCount || 0) - Number(b.wordCount || 0) },
    internalLinks: { before: Number(b.internalLinks || 0), after: Number(a.internalLinks || 0), delta: Number(a.internalLinks || 0) - Number(b.internalLinks || 0) },
    primaryKeywordUsage: { before: b.keywordUsage?.primary || {}, after: a.keywordUsage?.primary || {} }
  };
}
function determineEvidenceStatus({ baseline, maturity, performance, state }) {
  if (maturity.status === 'immature') return 'immature';
  if (!baseline.selected && !performance.evidenceAvailable && !state.technicalComparison.available && !state.contentComparison.available) return 'missing';
  if (baseline.partial || performance.completeness.partial || maturity.partial) return 'partial';
  return 'available';
}
function determineImpactDirection(comparison = {}) {
  const directions = [];
  const clicks = comparison.clicks?.absolute || 0;
  const impressions = comparison.impressions?.absolute || 0;
  const position = comparison.averagePosition?.positionDirection;
  if (clicks > 0) directions.push('positive'); else if (clicks < 0) directions.push('negative');
  if (impressions > 0) directions.push('positive'); else if (impressions < 0) directions.push('negative');
  if (position === 'improved') directions.push('positive'); else if (position === 'declined') directions.push('negative');
  const unique = new Set(directions);
  if (!directions.length) return 'neutral';
  if (unique.size > 1) return 'mixed';
  return directions[0];
}
function determineTemporalAssociation(comparison = {}) {
  const hasMovement = Boolean((comparison.clicks?.absolute || 0) !== 0 || (comparison.impressions?.absolute || 0) !== 0 || (comparison.ctr?.absolute || 0) !== 0 || (comparison.averagePosition?.positionDelta || 0) !== 0);
  return hasMovement ? 'present' : 'absent';
}
function validateWindow(baselineStart, baselineEnd, observationStart, observationEnd) {
  if (!(baselineStart <= baselineEnd && baselineEnd < observationStart && observationStart <= observationEnd)) throw new Error('Invalid observation window.');
}
function isoDate(date) { return new Date(date).toISOString().slice(0, 10); }
function firstH1(data = {}) { return (data.headings || []).find((heading) => Number(heading.level) === 1)?.text || ''; }
function linkCount(data = {}, type) { return (data.links || []).filter((link) => link.linkType === type).length; }
function repoFilters(filters = {}) { const { limit, offset, dateFrom, dateTo, period, ...rest } = filters; return rest; }
function paginate(items, filters = {}, config = seoImpactConfig) { const limit = Math.min(Math.max(Number(filters.limit || config.defaultLimit || DEFAULT_LIMIT), 1), config.maxLimit || 100); const offset = Math.max(Number(filters.offset || 0), 0); return items.slice(offset, offset + limit); }
function countBy(items, field) { return items.reduce((acc, item) => ({ ...acc, [item[field] || 'unknown']: (acc[item[field] || 'unknown'] || 0) + 1 }), {}); }
function periodFilters(filters = {}) { return { dateFrom: filters.dateFrom || '', dateTo: filters.dateTo || '' }; }
