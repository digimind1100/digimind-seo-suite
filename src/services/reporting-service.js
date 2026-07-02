export class ReportingService {
  constructor() {
    this.name = 'ReportingService';
  }

  generateReport({ project, goalsSummary, prospects, scoredProspects, plannerOutput } = {}) {
    const projectSummaryReport = this.buildProjectSummaryReport(project);
    const goalsReport = this.buildGoalsReport(goalsSummary);
    const prospectSummaryReport = this.buildProspectSummaryReport(prospects, scoredProspects);
    const scoringSummaryReport = this.buildScoringSummaryReport(scoredProspects);
    const plannerStrategyReport = this.buildPlannerStrategyReport(plannerOutput);

    return {
      projectSummaryReport,
      goalsReport,
      prospectSummaryReport,
      scoringSummaryReport,
      plannerStrategyReport,
      textSummary: this.buildTextSummary({
        projectSummaryReport,
        goalsReport,
        prospectSummaryReport,
        scoringSummaryReport,
        plannerStrategyReport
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

  buildTextSummary({ projectSummaryReport, goalsReport, prospectSummaryReport, scoringSummaryReport, plannerStrategyReport }) {
    return [
      `Project ${projectSummaryReport.projectName} (${projectSummaryReport.domain}) is ${projectSummaryReport.status}.`,
      `Goals target ${goalsReport.summary.traffic} monthly traffic, ${goalsReport.summary.backlinks} backlinks, and authority ${goalsReport.summary.authority}.`,
      `There are ${prospectSummaryReport.totalProspects} prospects with ${scoringSummaryReport.totalScoredProspects} scored entries; highest score is ${scoringSummaryReport.highestScore}.`,
      `Planner guidance targets ${plannerStrategyReport.monthlyTargetBreakdown.trafficPerMonth} monthly traffic with next step ${plannerStrategyReport.nextRecommendedAgent}.`
    ].join(' ');
  }
}
