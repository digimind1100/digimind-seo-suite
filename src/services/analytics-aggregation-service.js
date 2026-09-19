import { reportingConfig } from '../config/reporting.config.js';
import { bucketTimeSeries, calculateRate, createKpi, normalizeAnalyticsFilter, previousRange } from '../models/analytics.js';
import { SystemClock } from '../time/clock.js';

export class AnalyticsAggregationService {
  constructor({ repositories = {}, clock, config = reportingConfig } = {}) {
    this.repositories = repositories;
    this.clock = clock || new SystemClock();
    this.config = config;
  }

  async getProjectOverview(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const [prospectAnalytics, taskAnalytics, approvalAnalytics, jobAnalytics, executionAnalytics, workflowAnalytics, notificationAnalytics, activityAnalytics] = await Promise.all([
      this.getProspectAnalytics(context, scope),
      this.getTaskAnalytics(context, scope),
      this.getApprovalAnalytics(context, scope),
      this.getJobAnalytics(context, scope),
      this.getExecutionAnalytics(context, scope),
      this.getWorkflowAnalytics(context, scope),
      this.getNotificationAnalytics(context, scope),
      this.getActivityAnalytics(context, { ...scope, limit: this.config.defaultActivityLimit })
    ]);
    const seoIntelligence = await this.getSeoIntelligenceSummary(context, scope);
    const technicalSeo = await this.getTechnicalSeoSummary(context, scope);
    const contentSeo = await this.getContentSeoSummary(context, scope);
    const searchPerformance = await this.getSearchPerformanceSummary(context, scope);
    const seoImpact = await this.getSeoImpactSummary(context, scope);
    const continuousLearning = await this.getContinuousLearningSummary(context, scope);
    const period = prospectAnalytics.period;
    return {
      projectId: scope.projectId,
      organizationId: scope.organizationId,
      period,
      prospects: pick(prospectAnalytics, ['totalProspects', 'new', 'qualified', 'review', 'rejected'], { totalProspects: 'total' }),
      tasks: pick(taskAnalytics, ['totalTasks', 'pending', 'ready', 'inProgress', 'waitingApproval', 'completedTasks', 'cancelledCount'], { totalTasks: 'total', completedTasks: 'completed', cancelledCount: 'cancelled' }),
      approvals: pick(approvalAnalytics, ['total', 'pending', 'approved', 'rejected', 'cancelled']),
      jobs: pick(jobAnalytics, ['totalJobs', 'scheduled', 'ready', 'running', 'waitingRetryJobs', 'completedJobs', 'failedJobs', 'cancelledJobs'], { totalJobs: 'total', waitingRetryJobs: 'waitingRetry', completedJobs: 'completed', failedJobs: 'failed', cancelledJobs: 'cancelled' }),
      executions: pick(executionAnalytics, ['totalExecutions', 'successfulExecutions', 'failedExecutions', 'blockedExecutions', 'cancelled'], { totalExecutions: 'total', successfulExecutions: 'executed', failedExecutions: 'failed', blockedExecutions: 'blocked' }),
      workflows: pick(workflowAnalytics, ['totalRuns', 'running', 'waitingApproval', 'completed', 'completedWithWarnings', 'failed', 'cancelled'], { totalRuns: 'total' }),
      notifications: pick(notificationAnalytics, ['total', 'unread', 'delivered', 'failed']),
      funnel: await this.getSeoOperationsFunnel(context, scope),
      seoIntelligence,
      technicalSeo,
      contentSeo,
      searchPerformance,
      seoImpact,
      continuousLearning,
      operationalHealth: await this.getOperationalHealth(context, scope),
      recentActivity: activityAnalytics.recentCriticalEvents
    };
  }

  async getOrganizationOverview(context = {}, filters = {}) {
    const scope = this.scopedOrganizationFilter(context, filters);
    const period = normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period;
    const projects = await this.list('projects', scope, 'createdAt');
    const [prospects, tasks, approvals, jobs, runs, notifications, activity] = await Promise.all([
      this.list('prospects', scope, 'createdAt'),
      this.list('tasks', scope, 'createdAt'),
      this.list('approvals', scope, 'createdAt'),
      this.list('jobs', scope, 'createdAt'),
      this.list('operationalRuns', scope, 'createdAt'),
      this.list('notifications', scope, 'createdAt'),
      this.getActivityAnalytics(context, { ...scope, limit: this.config.defaultActivityLimit })
    ]);
    return {
      organizationId: scope.organizationId,
      period,
      projectSummary: { projectCount: projects.length, activeProjects: countWhere(projects, 'status', 'active') },
      projectCount: projects.length,
      activeProjects: countWhere(projects, 'status', 'active'),
      prospectCount: prospects.length,
      taskCount: tasks.length,
      pendingApprovals: countWhere(approvals, 'status', 'pending'),
      activeJobs: jobs.filter((job) => !['completed', 'failed', 'cancelled'].includes(job.status)).length,
      failedJobs: countWhere(jobs, 'status', 'failed'),
      workflowRuns: runs.length,
      unreadNotifications: countWhere(notifications, 'readStatus', 'unread'),
      kpis: [
        createKpi({ key: 'projects', label: 'Projects', value: projects.length, period }),
        createKpi({ key: 'tasks', label: 'Tasks', value: tasks.length, period }),
        createKpi({ key: 'failed_jobs', label: 'Failed jobs', value: countWhere(jobs, 'status', 'failed'), period })
      ],
      operationalHealth: await this.getOperationalHealth(context, scope),
      pendingApprovalsList: approvals.filter((approval) => approval.status === 'pending').slice(0, this.config.defaultTopItemsLimit).map((approval) => ({ id: approval.id, projectId: approval.projectId, status: approval.status })),
      failedJobsList: jobs.filter((job) => job.status === 'failed').slice(0, this.config.defaultTopItemsLimit).map((job) => ({ id: job.id, projectId: job.projectId, jobType: job.jobType, status: job.status })),
      recentActivity: activity.recentCriticalEvents
    };
  }

  async getSeoOperationsFunnel(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const [prospects, tasks, approvals, executions] = await Promise.all([
      this.list('prospects', scope, 'createdAt'),
      this.list('tasks', scope, 'createdAt'),
      this.list('approvals', scope, 'createdAt'),
      this.list('executions', scope, 'createdAt')
    ]);
    const discovered = prospects.length;
    const qualified = prospects.filter((item) => ['qualified', 'shortlisted', 'approved', 'live'].includes(item.status)).length;
    const tasksCreated = tasks.length;
    const approvalsRequested = approvals.length;
    const approved = countWhere(approvals, 'status', 'approved');
    const executed = countWhere(executions, 'executionStatus', 'executed');
    const completed = countWhere(tasks, 'status', 'completed');
    return {
      period: normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period,
      discovered, qualified, tasksCreated, approvalsRequested, approved, executed, completed,
      conversionRates: {
        discoveredToQualifiedRate: calculateRate(qualified, discovered),
        qualifiedToTaskRate: calculateRate(tasksCreated, qualified),
        approvalRate: calculateRate(approved, approvalsRequested),
        executionCompletionRate: calculateRate(completed, executed)
      }
    };
  }

  async getTaskAnalytics(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const tasks = await this.list('tasks', scope, 'createdAt');
    const completedTasks = countWhere(tasks, 'status', 'completed');
    return {
      period: normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period,
      totalTasks: tasks.length,
      pending: countWhere(tasks, 'status', 'pending'),
      ready: countWhere(tasks, 'status', 'ready'),
      inProgress: countWhere(tasks, 'status', 'in_progress'),
      waitingApproval: countWhere(tasks, 'status', 'waiting_approval'),
      completedTasks,
      cancelledCount: countWhere(tasks, 'status', 'cancelled'),
      completionRate: calculateRate(completedTasks, tasks.length),
      averageCompletionTimeMs: averageDuration(tasks.filter((task) => task.status === 'completed')),
      byCategory: countBy(tasks, 'category'),
      byPriority: countBy(tasks, 'priority'),
      byStatus: countBy(tasks, 'status'),
      completedTimeSeries: bucketTimeSeries(tasks.filter((task) => task.status === 'completed'), { dateField: 'updatedAt', bucket: filters.bucket || this.config.timeSeriesDefaultBucket })
    };
  }

  async getApprovalAnalytics(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const approvals = await this.list('approvals', scope, 'createdAt');
    const approved = countWhere(approvals, 'status', 'approved');
    const rejected = countWhere(approvals, 'status', 'rejected');
    const now = this.clock.now();
    return {
      period: normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period,
      total: approvals.length,
      pending: countWhere(approvals, 'status', 'pending'),
      approved,
      rejected,
      cancelled: countWhere(approvals, 'status', 'cancelled'),
      approvalRate: calculateRate(approved, approved + rejected),
      rejectionRate: calculateRate(rejected, approved + rejected),
      averageDecisionTimeMs: average(approvals.filter((approval) => approval.status !== 'pending').map((approval) => elapsed(approval.createdAt, approval.updatedAt))),
      byActionType: countBy(approvals, 'actionType'),
      pendingOlderThan24Hours: approvals.filter((approval) => approval.status === 'pending' && now - new Date(approval.createdAt) > 86400000).length,
      pendingOlderThan72Hours: approvals.filter((approval) => approval.status === 'pending' && now - new Date(approval.createdAt) > 259200000).length
    };
  }

  async getJobAnalytics(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const jobs = await this.list('jobs', scope, 'createdAt');
    const completedJobs = countWhere(jobs, 'status', 'completed');
    const failedJobs = countWhere(jobs, 'status', 'failed');
    return {
      period: normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period,
      totalJobs: jobs.length,
      scheduled: countWhere(jobs, 'status', 'scheduled'),
      ready: countWhere(jobs, 'status', 'ready'),
      running: countWhere(jobs, 'status', 'running'),
      completedJobs,
      failedJobs,
      waitingRetryJobs: countWhere(jobs, 'status', 'waiting_retry'),
      cancelledJobs: countWhere(jobs, 'status', 'cancelled'),
      successRate: calculateRate(completedJobs, completedJobs + failedJobs),
      failureRate: calculateRate(failedJobs, completedJobs + failedJobs),
      averageAttempts: average(jobs.map((job) => Number(job.attemptNumber || 0))),
      averageDurationMs: average(jobs.filter((job) => job.startedAt && job.completedAt).map((job) => elapsed(job.startedAt, job.completedAt))),
      retryCount: jobs.reduce((sum, job) => sum + Number(job.attemptNumber || 0), 0),
      staleClaimsDetected: jobs.filter((job) => job.claim?.claimExpiresAt && new Date(job.claim.claimExpiresAt) < this.clock.now()).length,
      byJobType: countBy(jobs, 'jobType'),
      byPriority: countBy(jobs, 'priority'),
      byStatus: countBy(jobs, 'status')
    };
  }

  async getExecutionAnalytics(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const executions = await this.list('executions', scope, 'createdAt');
    const successfulExecutions = countWhere(executions, 'executionStatus', 'executed');
    const failedExecutions = countWhere(executions, 'executionStatus', 'failed');
    return {
      period: normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period,
      totalExecutions: executions.length,
      successfulExecutions,
      failedExecutions,
      blockedExecutions: countWhere(executions, 'executionStatus', 'blocked'),
      cancelled: countWhere(executions, 'executionStatus', 'cancelled'),
      successRate: calculateRate(successfulExecutions, successfulExecutions + failedExecutions),
      averageDurationMs: average(executions.map((record) => Number(record.durationMs || 0)).filter(Boolean)),
      retryableFailures: executions.filter((record) => record.executionStatus === 'failed' && record.retryable).length,
      manualInterventionRequired: executions.filter((record) => record.manualInterventionRequired === true).length,
      byWorker: countBy(executions, 'workerName'),
      byTaskCategory: countBy(executions, 'taskCategory'),
      byStatus: countBy(executions, 'executionStatus')
    };
  }

  async getWorkflowAnalytics(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const runs = await this.list('operationalRuns', scope, 'createdAt');
    const completed = countWhere(runs, 'status', 'completed');
    const completedWithWarnings = countWhere(runs, 'status', 'completed_with_warnings');
    const failed = countWhere(runs, 'status', 'failed');
    return {
      period: normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period,
      totalRuns: runs.length,
      completed,
      completedWithWarnings,
      failed,
      waitingApproval: countWhere(runs, 'status', 'waiting_approval'),
      cancelled: countWhere(runs, 'status', 'cancelled'),
      running: countWhere(runs, 'status', 'running'),
      successRate: calculateRate(completed + completedWithWarnings, completed + completedWithWarnings + failed),
      averageRunDurationMs: average(runs.map((run) => Number(run.durationMs || 0)).filter(Boolean)),
      byRunType: countBy(runs, 'runType'),
      byStatus: countBy(runs, 'status')
    };
  }

  async getProspectAnalytics(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const prospects = await this.list('prospects', scope, 'createdAt');
    const qualified = prospects.filter((item) => ['qualified', 'shortlisted', 'approved', 'live'].includes(item.status)).length;
    return {
      period: normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period,
      totalProspects: prospects.length,
      new: countWhere(prospects, 'status', 'new'),
      qualified,
      review: countWhere(prospects, 'status', 'review'),
      rejected: countWhere(prospects, 'status', 'rejected'),
      qualificationRate: calculateRate(qualified, prospects.length),
      averagePriorityScore: average(prospects.map((item) => Number(item.priorityScore || item.score || 0)).filter(Boolean)),
      byCategory: countBy(prospects, 'category'),
      bySource: countBy(prospects, 'source'),
      byStatus: countBy(prospects, 'status'),
      topProspects: prospects.slice(0, this.config.defaultTopItemsLimit).map((item) => ({ id: item.id, domain: item.domain, status: item.status, priority: item.priority }))
    };
  }

  async getNotificationAnalytics(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const notifications = await this.list('notifications', scope, 'createdAt');
    const delivered = countWhere(notifications, 'deliveryStatus', 'delivered');
    const failed = countWhere(notifications, 'deliveryStatus', 'failed');
    return {
      period: normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period,
      total: notifications.length,
      unread: countWhere(notifications, 'readStatus', 'unread'),
      delivered,
      failed,
      suppressed: countWhere(notifications, 'deliveryStatus', 'suppressed'),
      deliveryRate: calculateRate(delivered, notifications.length),
      failureRate: calculateRate(failed, notifications.length),
      byChannel: countBy(notifications, 'channel'),
      byEventType: countBy(notifications, 'eventType')
    };
  }

  async getActivityAnalytics(context = {}, filters = {}) {
    const scope = this.scopedOrganizationFilter(context, filters);
    const events = await this.list('auditEvents', scope, 'createdAt');
    const limit = Math.min(Number(filters.limit || this.config.defaultActivityLimit), 100);
    return {
      period: normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period,
      totalEvents: events.length,
      byCategory: countBy(events, 'category'),
      byAction: countBy(events, 'action'),
      byOutcome: countBy(events, 'outcome'),
      securityEvents: countWhere(events, 'category', 'security'),
      accessDeniedEvents: events.filter((event) => ['permission_denied', 'access_denied'].includes(event.action)).length,
      crossTenantBlockedEvents: countWhere(events, 'action', 'cross_tenant_access_blocked'),
      recentCriticalEvents: events.filter((event) => event.category === 'security' || event.outcome === 'failure' || event.outcome === 'denied').slice(-limit).reverse().map((event) => ({ id: event.id, action: event.action, category: event.category, outcome: event.outcome, createdAt: event.createdAt }))
    };
  }

  async getSeoIntelligenceSummary(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const [keywords, competitors, pages, serpSnapshots, metricsSnapshots] = await Promise.all([
      this.list('seoKeywords', scope, 'createdAt'),
      this.list('seoCompetitors', scope, 'createdAt'),
      this.list('projectPages', scope, 'createdAt'),
      this.list('serpSnapshots', scope, 'capturedAt'),
      this.list('keywordMetrics', scope, 'capturedAt')
    ]);
    const knownPositions = serpSnapshots.map((snapshot) => Number(snapshot.projectPosition)).filter((value) => Number.isFinite(value) && value > 0);
    return {
      trackedKeywords: keywords.filter((keyword) => keyword.status === 'tracked').length,
      trackedCompetitors: competitors.filter((competitor) => competitor.status === 'tracked').length,
      activePages: pages.filter((page) => page.status === 'active').length,
      keywordsWithSerpData: new Set(serpSnapshots.map((snapshot) => snapshot.keywordId)).size,
      keywordsWithMetrics: new Set(metricsSnapshots.map((snapshot) => snapshot.keywordId)).size,
      averageKnownPosition: knownPositions.length ? Number((knownPositions.reduce((sum, value) => sum + value, 0) / knownPositions.length).toFixed(2)) : 0
    };
  }

  async getTechnicalSeoSummary(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const [snapshots, issues] = await Promise.all([
      this.list('technicalPageSnapshots', scope, 'capturedAt'),
      this.list('technicalSeoIssues', { ...scope, status: 'open' }, 'createdAt')
    ]);
    const latestByPage = new Map();
    for (const snapshot of snapshots.sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt))) {
      if (!latestByPage.has(snapshot.projectPageId)) latestByPage.set(snapshot.projectPageId, snapshot);
    }
    const latest = [...latestByPage.values()];
    return {
      pagesAnalyzed: latest.length,
      indexablePages: latest.filter((snapshot) => snapshot.technicalSignals?.indexable).length,
      nonIndexablePages: latest.filter((snapshot) => !snapshot.technicalSignals?.indexable).length,
      pagesWithErrors: new Set(issues.filter((issue) => ['error', 'critical'].includes(issue.severity)).map((issue) => issue.projectPageId)).size,
      pagesWithWarnings: new Set(issues.filter((issue) => issue.severity === 'warning').map((issue) => issue.projectPageId)).size,
      openIssues: issues.length,
      criticalIssues: countWhere(issues, 'severity', 'critical'),
      errorIssues: countWhere(issues, 'severity', 'error'),
      warningIssues: countWhere(issues, 'severity', 'warning'),
      redirectedPages: latest.filter((snapshot) => snapshot.technicalSignals?.redirected).length,
      missingTitles: countWhere(issues, 'issueCode', 'NO_TITLE'),
      missingMetaDescriptions: countWhere(issues, 'issueCode', 'NO_META_DESCRIPTION'),
      missingH1: countWhere(issues, 'issueCode', 'NO_H1'),
      multipleH1: countWhere(issues, 'issueCode', 'MULTIPLE_H1'),
      missingCanonicals: countWhere(issues, 'issueCode', 'NO_CANONICAL')
    };
  }

  async getContentSeoSummary(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const [contentItems, opportunities, briefs] = await Promise.all([
      this.list('contentItems', scope, 'createdAt'),
      this.list('contentOpportunities', scope, 'createdAt'),
      this.list('contentBriefs', scope, 'createdAt')
    ]);
    const open = opportunities.filter((item) => ['new', 'reviewing', 'accepted'].includes(item.status));
    return {
      totalContentItems: contentItems.length,
      publishedContent: countWhere(contentItems, 'status', 'published'),
      plannedContent: contentItems.filter((item) => ['idea', 'planned'].includes(item.status)).length,
      contentWithoutPrimaryKeyword: contentItems.filter((item) => item.status !== 'archived' && !item.primaryKeywordId).length,
      keywordsWithoutContent: open.filter((item) => ['keyword_without_page', 'missing_content'].includes(item.opportunityType)).length,
      reviewDueContent: open.filter((item) => item.opportunityType === 'content_refresh').length,
      openContentOpportunities: open.length,
      cannibalizationConflicts: open.filter((item) => item.opportunityType === 'keyword_cannibalization').length,
      approvedBriefs: countWhere(briefs, 'status', 'approved')
    };
  }

  async getSearchPerformanceSummary(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const [records, signals] = await Promise.all([
      this.list('searchPerformanceRecords', scope, 'date'),
      this.list('searchPerformanceSignals', scope, 'createdAt')
    ]);
    const clicks = records.reduce((sum, record) => sum + Number(record.clicks || 0), 0);
    const impressions = records.reduce((sum, record) => sum + Number(record.impressions || 0), 0);
    const weightedPositionDenominator = records.reduce((sum, record) => sum + Number(record.impressions || 0), 0);
    return {
      organicClicks: clicks,
      impressions,
      ctr: impressions > 0 ? Number((clicks / impressions).toFixed(6)) : 0,
      averagePosition: weightedPositionDenominator > 0 ? Number((records.reduce((sum, record) => sum + (Number(record.averagePosition || 0) * Number(record.impressions || 0)), 0) / weightedPositionDenominator).toFixed(2)) : null,
      queryCount: new Set(records.map((record) => record.normalizedQuery).filter(Boolean)).size,
      pageCount: new Set(records.map((record) => record.normalizedPageUrl).filter(Boolean)).size,
      untrackedQueries: 0,
      performanceSignals: signals.filter((signal) => ['new', 'reviewing', 'accepted'].includes(signal.status)).length
    };
  }

  async getSeoImpactSummary(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const [changes, observations] = await Promise.all([
      this.list('seoChanges', scope, 'createdAt'),
      this.list('seoImpactObservations', scope, 'createdAt')
    ]);
    return {
      changesRecorded: changes.length,
      changesByType: countBy(changes, 'changeType'),
      impactObservationsCompleted: observations.filter((item) => ['completed', 'completed_with_partial_evidence'].includes(item.status)).length,
      observationsWaitingForEvidence: observations.filter((item) => item.status === 'waiting_for_data').length,
      impactDirectionCounts: countBy(observations, 'impactDirection'),
      overlappingChangeObservations: observations.filter((item) => Number(item.overlappingChangeCount || 0) > 0).length,
      recentChanges: changes.slice(0, 10),
      recentImpactObservations: observations.slice(0, 10)
    };
  }

  async getContinuousLearningSummary(context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const [evidence, patterns, candidates] = await Promise.all([
      this.list('seoLearningEvidence', scope, 'observedAt'),
      this.list('seoLearningPatterns', scope, 'lastCalculatedAt'),
      this.list('seoOptimizationCandidates', scope, 'detectedAt')
    ]);
    return {
      learningEvidence: evidence.length,
      learningPatterns: patterns.length,
      patternsByStrength: countBy(patterns, 'evidenceStrength'),
      conflictedPatterns: patterns.filter((item) => item.evidenceStrength === 'conflicted').length,
      stalePatterns: patterns.filter((item) => item.freshness === 'stale').length,
      optimizationCandidates: candidates.length,
      candidatesByStatus: countBy(candidates, 'status'),
      candidatesByType: countBy(candidates, 'candidateType'),
      candidateToTaskConversions: candidates.filter((item) => item.taskId).length
    };
  }

  async getProjectDashboardSummary(context = {}, filters = {}) {
    const overview = await this.getProjectOverview(context, filters);
    return { project: { id: overview.projectId, organizationId: overview.organizationId }, period: overview.period, kpis: [
      createKpi({ key: 'prospects', label: 'Prospects', value: overview.prospects.total, period: overview.period }),
      createKpi({ key: 'completed_tasks', label: 'Completed tasks', value: overview.tasks.completed, period: overview.period }),
      createKpi({ key: 'failed_jobs', label: 'Failed jobs', value: overview.jobs.failed, period: overview.period })
    ], funnel: overview.funnel, taskSummary: overview.tasks, approvalSummary: overview.approvals, jobSummary: overview.jobs, workflowSummary: overview.workflows, recentActivity: overview.recentActivity };
  }

  async getOperationalHealth(context = {}, filters = {}) {
    const scope = this.scopedOrganizationFilter(context, filters);
    const [approvals, jobs, executions, runs] = await Promise.all([this.list('approvals', scope, 'createdAt'), this.list('jobs', scope, 'createdAt'), this.list('executions', scope, 'createdAt'), this.list('operationalRuns', scope, 'createdAt')]);
    const indicators = {
      pendingApprovals: countWhere(approvals, 'status', 'pending'),
      failedJobs: countWhere(jobs, 'status', 'failed'),
      blockedExecutions: countWhere(executions, 'executionStatus', 'blocked'),
      failedWorkflows: countWhere(runs, 'status', 'failed'),
      staleClaims: jobs.filter((job) => job.claim?.claimExpiresAt && new Date(job.claim.claimExpiresAt) < this.clock.now()).length
    };
    const thresholds = this.config.healthThresholds;
    const issues = [];
    if (indicators.failedWorkflows >= thresholds.criticalFailedWorkflows) issues.push('failed_workflows');
    if (indicators.failedJobs >= thresholds.criticalFailedJobs) issues.push('failed_jobs');
    if (indicators.pendingApprovals >= thresholds.attentionPendingApprovals) issues.push('pending_approvals');
    if (indicators.blockedExecutions >= thresholds.attentionBlockedExecutions) issues.push('blocked_executions');
    const status = issues.includes('failed_workflows') || issues.includes('failed_jobs') ? 'critical' : issues.length ? 'attention' : 'healthy';
    return { status, issues, indicators };
  }

  async getTimeSeries(metric, context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const mapping = {
      tasks_completed: ['tasks', 'updatedAt', (item) => item.status === 'completed'],
      prospects_added: ['prospects', 'createdAt', () => true],
      workflow_runs: ['operationalRuns', 'createdAt', () => true],
      failed_jobs: ['jobs', 'createdAt', (item) => item.status === 'failed']
    };
    const [repoName, dateField, predicate] = mapping[metric] || mapping.tasks_completed;
    return bucketTimeSeries((await this.list(repoName, scope, dateField)).filter(predicate), { dateField, bucket: filters.bucket || this.config.timeSeriesDefaultBucket });
  }

  async getTrend(metric, context = {}, filters = {}) {
    const scope = this.scopedProjectFilter(context, filters);
    const current = await this.metricCount(metric, scope);
    const previous = await this.metricCount(metric, { ...scope, ...previousRange(normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period) });
    return createKpi({ key: metric, label: metric, value: current, previousValue: previous, period: normalizeAnalyticsFilter(scope, { clock: this.clock, config: this.config }).period });
  }

  async metricCount(metric, scope) {
    const series = await this.getTimeSeries(metric, { system: true, organizationId: scope.organizationId, projectId: scope.projectId }, scope);
    return series.reduce((sum, item) => sum + item.value, 0);
  }

  async list(name, filters = {}, dateField = 'createdAt') {
    const repository = this.repositories[name];
    if (!repository) return [];
    const records = await repository.list(filters);
    const normalized = normalizeAnalyticsFilter(filters, { clock: this.clock, config: this.config });
    return records.filter((record) => within(record[dateField] || record.createdAt, normalized.dateFrom, normalized.dateTo));
  }

  scopedProjectFilter(context = {}, filters = {}) {
    const organizationId = context.organizationId || filters.organizationId;
    const projectId = context.projectId || filters.projectId;
    if (!context.system && context.organizationId && filters.organizationId && context.organizationId !== filters.organizationId) throw new Error('Cross-tenant analytics access denied.');
    if (!context.system && context.projectId && filters.projectId && context.projectId !== filters.projectId) throw new Error('Project analytics access denied.');
    return { ...filters, organizationId, projectId };
  }

  scopedOrganizationFilter(context = {}, filters = {}) {
    const organizationId = context.organizationId || filters.organizationId;
    if (!context.system && context.organizationId && filters.organizationId && context.organizationId !== filters.organizationId) throw new Error('Cross-tenant analytics access denied.');
    return { ...filters, organizationId };
  }
}

function countBy(items, field) {
  return items.reduce((counts, item) => {
    const key = item[field] || 'unknown';
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
}

function countWhere(items, field, value) { return items.filter((item) => item[field] === value).length; }
function average(values) { const clean = values.map(Number).filter((value) => Number.isFinite(value)); return clean.length ? Number((clean.reduce((sum, value) => sum + value, 0) / clean.length).toFixed(2)) : 0; }
function averageDuration(items) { return average(items.filter((item) => item.createdAt && item.updatedAt).map((item) => elapsed(item.createdAt, item.updatedAt))); }
function elapsed(start, end) { return Math.max(0, new Date(end).getTime() - new Date(start).getTime()); }
function within(value, from, to) { if (!value) return true; const time = new Date(value); return time >= new Date(from) && time <= new Date(to); }
function pick(source, fields, aliases = {}) {
  return Object.fromEntries(fields.map((field) => [aliases[field] || field, source[field] || 0]));
}
