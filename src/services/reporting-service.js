import { ReportSnapshotRepository } from '../data/report-snapshot-repository.js';
import { AnalyticsAggregationService } from './analytics-aggregation-service.js';
import { createReportSnapshot } from '../models/report-snapshot.js';
import { sanitizeNotificationData } from './notification-sanitizer.js';

export class ReportingService {
  constructor({ analyticsService, snapshotRepository, domainEventService, clock } = {}) {
    this.name = 'ReportingService';
    this.analyticsService = analyticsService || null;
    this.snapshotRepository = snapshotRepository || new ReportSnapshotRepository();
    this.domainEventService = domainEventService || null;
    this.clock = clock || { isoNow: () => new Date().toISOString() };
  }

  generateReport({ project, goalsSummary, prospects, scoredProspects, plannerOutput, executionSummary, operationalRunSummary } = {}) {
    const projectSummaryReport = this.buildProjectSummaryReport(project);
    const goalsReport = this.buildGoalsReport(goalsSummary);
    const prospectSummaryReport = this.buildProspectSummaryReport(prospects, scoredProspects);
    const scoringSummaryReport = this.buildScoringSummaryReport(scoredProspects);
    const plannerStrategyReport = this.buildPlannerStrategyReport(plannerOutput);
    const executionSummaryReport = this.buildExecutionSummaryReport(executionSummary);

    return {
      projectSummaryReport,
      goalsReport,
      prospectSummaryReport,
      scoringSummaryReport,
      plannerStrategyReport,
      executionSummary: executionSummaryReport,
      operationalRunSummary: operationalRunSummary || null,
      textSummary: this.buildTextSummary({
        projectSummaryReport,
        goalsReport,
        prospectSummaryReport,
        scoringSummaryReport,
        plannerStrategyReport,
        executionSummaryReport
      })
    };
  }

  buildProjectSummaryReport(project) {
    return {
      projectName: project?.projectName || 'Untitled Project',
      domain: project?.domain || 'unknown',
      status: project?.status || 'unknown',
      industry: project?.industry || 'General SEO',
      targetCountry: project?.targetCountry || 'Global'
    };
  }

  buildGoalsReport(goalsSummary) {
    const monthlySummary = goalsSummary?.monthlyTargetSummary || {};

    return {
      summary: {
        traffic: monthlySummary.traffic || monthlySummary.targetMonthlyTraffic || 0,
        backlinks: monthlySummary.backlinks || monthlySummary.targetMonthlyBacklinks || 0,
        authority: monthlySummary.authority || monthlySummary.targetAuthorityScore || 0,
        timeframe: monthlySummary.timeframe || monthlySummary.timeframeMonths || 0
      },
      status: goalsSummary?.status || 'planned'
    };
  }

  buildProspectSummaryReport(prospects, scoredProspects = []) {
    const prospectList = Array.isArray(prospects) ? prospects : [];
    const scoredList = Array.isArray(scoredProspects) ? scoredProspects : [];

    return {
      totalProspects: prospectList.length,
      scoredProspects: scoredList.length,
      prospects: prospectList.map((prospect, index) => ({
        domain: prospect?.domain || `prospect-${index + 1}`,
        status: prospect?.status || 'new'
      }))
    };
  }

  buildScoringSummaryReport(scoredProspects = []) {
    const scoredList = Array.isArray(scoredProspects) ? scoredProspects : [];

    if (scoredList.length === 0) {
      return {
        totalScoredProspects: 0,
        highestScore: 0,
        averageScore: 0
      };
    }

    const scores = scoredList.map((entry) => Number(entry?.score?.finalPriorityScore || 0));

    return {
      totalScoredProspects: scoredList.length,
      highestScore: Math.max(...scores),
      averageScore: Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
    };
  }

  buildPlannerStrategyReport(plannerOutput) {
    const orchestratorPayload = plannerOutput?.output || plannerOutput;
    const plannerResult = orchestratorPayload?.result || plannerOutput?.result || orchestratorPayload || plannerOutput || {};
    const monthlyTargetBreakdown = plannerResult.monthlyTargetBreakdown || {};

    return {
      monthlyTargetBreakdown: {
        trafficPerMonth: monthlyTargetBreakdown.trafficPerMonth || 0,
        backlinksPerMonth: monthlyTargetBreakdown.backlinksPerMonth || 0,
        authorityTarget: monthlyTargetBreakdown.authorityTarget || 0,
        timeframeMonths: monthlyTargetBreakdown.timeframeMonths || 0
      },
      nextRecommendedAgent: plannerResult.nextRecommendedAgent || 'BacklinkAgent',
      warnings: Array.isArray(plannerResult.warnings) ? plannerResult.warnings : []
    };
  }

  buildExecutionSummaryReport(executionSummary = {}) {
    return {
      successful: Number(executionSummary.successful || 0),
      failed: Number(executionSummary.failed || 0),
      blocked: Number(executionSummary.blocked || 0),
      retryable: Number(executionSummary.retryable || 0),
      health: executionSummary.health || 'healthy'
    };
  }

  buildTextSummary({ projectSummaryReport, goalsReport, prospectSummaryReport, scoringSummaryReport, plannerStrategyReport, executionSummaryReport }) {
    return [
      `Project ${projectSummaryReport.projectName} (${projectSummaryReport.domain}) is ${projectSummaryReport.status}.`,
      `Goals target ${goalsReport.summary.traffic} monthly traffic, ${goalsReport.summary.backlinks} backlinks, and authority ${goalsReport.summary.authority}.`,
      `There are ${prospectSummaryReport.totalProspects} prospects with ${scoringSummaryReport.totalScoredProspects} scored entries; highest score is ${scoringSummaryReport.highestScore}.`,
      `Planner guidance targets ${plannerStrategyReport.monthlyTargetBreakdown.trafficPerMonth} monthly traffic with next step ${plannerStrategyReport.nextRecommendedAgent}.`,
      `Execution health is ${executionSummaryReport.health} with ${executionSummaryReport.successful} successful, ${executionSummaryReport.failed} failed, and ${executionSummaryReport.blocked} blocked actions.`
    ].join(' ');
  }

  async generateProjectReport(context = {}, filters = {}) {
    const analytics = await this.requiredAnalytics().getProjectDashboardSummary(context, filters);
    return { reportType: 'project_dashboard', organizationId: context.organizationId || filters.organizationId, projectId: context.projectId || filters.projectId, period: analytics.period, data: analytics };
  }

  async generateOrganizationReport(context = {}, filters = {}) {
    const analytics = await this.requiredAnalytics().getOrganizationOverview(context, filters);
    return { reportType: 'organization_dashboard', organizationId: context.organizationId || filters.organizationId, projectId: '', period: analytics.period, data: analytics };
  }

  async saveSnapshot(report, context = {}) {
    const now = this.clock.isoNow();
    const snapshot = createReportSnapshot({
      organizationId: context.organizationId || report.organizationId,
      projectId: context.projectId || report.projectId || '',
      reportType: report.reportType,
      periodStart: report.period?.dateFrom,
      periodEnd: report.period?.dateTo,
      generatedAt: now,
      generatedByUserId: context.userId || '',
      data: sanitizeNotificationData(report.data || {}),
      metadata: sanitizeNotificationData({ source: 'reporting_service' }),
      createdAt: now
    }, { now });
    const created = await this.snapshotRepository.create(snapshot);
    if (this.domainEventService) {
      await this.domainEventService.publish({
        organizationId: created.organizationId,
        projectId: created.projectId,
        eventType: 'report_ready',
        category: 'reporting',
        sourceType: 'report_snapshot',
        sourceId: created.id,
        actorUserId: created.generatedByUserId,
        payload: { reportType: created.reportType },
        metadata: { periodStart: created.periodStart, periodEnd: created.periodEnd }
      });
    }
    return { success: true, snapshot: created };
  }

  async getSnapshot(id, context = {}) {
    const snapshot = await this.snapshotRepository.findById(id);
    if (!snapshot || !canAccessSnapshot(snapshot, context)) return { success: false, snapshot: null };
    return { success: true, snapshot };
  }

  async listSnapshots(context = {}, filters = {}) {
    const scoped = context.system ? filters : { ...filters, organizationId: context.organizationId || filters.organizationId, projectId: context.projectId || filters.projectId };
    const limit = Math.min(Math.max(Number(filters.limit || 25), 1), 100);
    const offset = Math.max(Number(filters.offset || 0), 0);
    const snapshots = (await this.snapshotRepository.list(scoped)).filter((snapshot) => canAccessSnapshot(snapshot, context));
    return { success: true, snapshots: snapshots.slice(offset, offset + limit), count: snapshots.length, limit, offset };
  }

  requiredAnalytics() {
    if (this.analyticsService) return this.analyticsService;
    this.analyticsService = new AnalyticsAggregationService();
    return this.analyticsService;
  }
}

function canAccessSnapshot(snapshot, context = {}) {
  if (context.system) return true;
  if (context.organizationId && snapshot.organizationId !== context.organizationId) return false;
  if (context.projectId && snapshot.projectId && snapshot.projectId !== context.projectId) return false;
  return true;
}
