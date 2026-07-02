const STAGE_ORDER = [
  'Business Goals',
  'Planning',
  'Discovery',
  'Qualification',
  'Strategy',
  'Execution',
  'Human Approval',
  'Monitoring',
  'Reporting',
  'Optimization',
  'Continuous Learning'
];

const STATUS_PRIORITY = {
  'Not Started': 0,
  Partial: 1,
  'Foundation Ready': 2,
  Ready: 3
};

const RECOMMENDATIONS = {
  'Not Started': {
    milestone: 'Establish Lifecycle Baseline',
    reason: 'Stages that have not started should be brought into the lifecycle before extending the platform.',
    suggestedServices: ['ProjectService', 'SeoGoalsService', 'WorkflowEngine']
  },
  Partial: {
    milestone: 'Complete Core Stage Foundation',
    reason: 'Partial stages need stronger implementation before advanced workflow features are added.',
    suggestedServices: ['WorkflowEngine', 'ReportingService', 'ApprovalService']
  },
  'Foundation Ready': {
    milestone: 'Connect Foundations to Execution',
    reason: 'Foundation-ready stages should be linked into end-to-end workflow execution and reporting.',
    suggestedServices: ['WorkflowEngine', 'ReportingService', 'ApprovalService']
  },
  Ready: {
    milestone: 'Advance Lifecycle Automation',
    reason: 'Ready stages are the best candidates for broader automation, optimization, and reuse.',
    suggestedServices: ['WorkflowEngine', 'ReportingService', 'ApprovalService', 'PlannerAgent']
  }
};

function normalizeStageStatuses(stageStatuses = []) {
  if (!Array.isArray(stageStatuses)) {
    return [];
  }

  return stageStatuses.map((item) => ({
    stage: item?.stage || 'Unknown Stage',
    status: item?.status || 'Not Started'
  }));
}

export class MilestonePlannerService {
  constructor() {
    this.name = 'MilestonePlannerService';
  }

  planMilestones(stageStatuses = []) {
    const normalized = normalizeStageStatuses(stageStatuses);
    const stageMap = new Map(normalized.map((item) => [item.stage, item.status]));

    const maturitySummary = STAGE_ORDER.map((stage) => ({
      stage,
      status: stageMap.get(stage) || 'Not Started',
      maturityScore: STATUS_PRIORITY[stageMap.get(stage) || 'Not Started'] ?? 0
    }));

    const weakestStages = [...maturitySummary]
      .sort((left, right) => left.maturityScore - right.maturityScore)
      .slice(0, 3)
      .map((item) => ({
        stage: item.stage,
        status: item.status
      }));

    const weakestStage = weakestStages[0] || { stage: 'Unknown Stage', status: 'Not Started' };
    const nextRecommendation = RECOMMENDATIONS[weakestStage.status] || RECOMMENDATIONS['Not Started'];
    const blockedFutureMilestones = maturitySummary
      .filter((item) => item.maturityScore < STATUS_PRIORITY.Ready)
      .map((item) => item.stage);

    return {
      currentMaturitySummary: maturitySummary,
      weakestStages,
      recommendedNextMilestone: nextRecommendation.milestone,
      reasonForRecommendation: nextRecommendation.reason,
      blockedFutureMilestones,
      suggestedNextServicesOrAgents: nextRecommendation.suggestedServices,
      nextStageFocus: weakestStage.stage
    };
  }
}
