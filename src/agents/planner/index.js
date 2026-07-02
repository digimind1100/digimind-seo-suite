import { BaseAgent } from '../base-agent.js';
import { SeoGoalsService } from '../../services/seo-goals-service.js';

const DEFAULT_GOALS = {
  targetMonthlyTraffic: 500,
  targetMonthlyBacklinks: 3,
  targetAuthorityScore: 40,
  targetKeywords: ['seo basics'],
  targetCountry: 'Global',
  timeframeMonths: 2
};

function buildRecommendedDiscoveryCategories(project) {
  const categories = ['directories', 'guest_posts', 'resource_pages'];

  if (project?.industry?.toLowerCase().includes('saas')) {
    categories.push('communities');
  }

  return categories;
}

function buildBacklinkTargetPlan(project, goals) {
  const backlinksTarget = goals?.targetMonthlyBacklinks || DEFAULT_GOALS.targetMonthlyBacklinks;

  return {
    monthlyBacklinkTarget: backlinksTarget,
    focusAreas: ['guest_posts', 'resource_pages', 'directories'],
    recommendedMix: {
      guestPosts: Math.max(1, Math.round(backlinksTarget * 0.4)),
      resourcePages: Math.max(1, Math.round(backlinksTarget * 0.3)),
      directories: Math.max(1, Math.round(backlinksTarget * 0.3))
    }
  };
}

function buildKeywordTargetPlan(project, goals) {
  const keywords = goals?.targetKeywords || DEFAULT_GOALS.targetKeywords;

  return {
    targetKeywords: keywords,
    primaryTheme: project?.industry || 'general SEO',
    keywordPriority: keywords.slice(0, 3)
  };
}

function buildWeeklyExecutionRoadmap(project, goals) {
  const months = goals?.timeframeMonths || DEFAULT_GOALS.timeframeMonths;
  const weeks = Math.max(1, Math.ceil(months * 4.33));

  return Array.from({ length: Math.min(4, weeks) }, (_, index) => ({
    week: index + 1,
    focus: index === 0
      ? 'Define topic clusters and validate target keywords.'
      : index === 1
        ? 'Prepare on-page and content alignment tasks.'
        : index === 2
          ? 'Prioritize backlink opportunities and outreach preparation.'
          : 'Review progress and refine the next cycle.'
  }));
}

export class PlannerAgent extends BaseAgent {
  constructor({ goalsService } = {}) {
    super({
      name: 'PlannerAgent',
      description: 'Creates a deterministic SEO strategy from project context and measurable goals.'
    });

    this.goalsService = goalsService || new SeoGoalsService();
  }

  validateInput(input) {
    return super.validateInput(input);
  }

  async execute(input, context = {}) {
    const project = context?.project || null;
    const goals = project?.goals || null;
    const warnings = [];
    let normalizedGoals = null;

    if (goals) {
      normalizedGoals = this.goalsService.normalizeGoals({
        ...DEFAULT_GOALS,
        ...goals,
        targetCountry: goals.targetCountry || project?.targetCountry || DEFAULT_GOALS.targetCountry
      });
    } else {
      warnings.push({
        code: 'GOALS_MISSING',
        message: 'No SEO goals were provided; using a default planning suggestion.'
      });

      normalizedGoals = this.goalsService.normalizeGoals({
        ...DEFAULT_GOALS,
        targetCountry: project?.targetCountry || DEFAULT_GOALS.targetCountry,
        targetKeywords: DEFAULT_GOALS.targetKeywords
      });
    }

    const monthlyTargetBreakdown = this.goalsService.calculateMonthlyTargetSummary(normalizedGoals);
    const weeklyBreakdown = this.goalsService.calculateWeeklyTargetBreakdown(normalizedGoals);
    const goalStatus = this.goalsService.generateGoalStatus(normalizedGoals);

    return {
      projectSummary: {
        projectName: project?.projectName || 'Untitled Project',
        domain: project?.domain || 'unknown',
        industry: project?.industry || 'General SEO',
        targetCountry: project?.targetCountry || normalizedGoals.targetCountry,
        competitors: project?.competitors || []
      },
      seoObjective: `Increase organic visibility for ${project?.projectName || 'this project'} in ${project?.targetCountry || normalizedGoals.targetCountry} by targeting ${normalizedGoals.targetKeywords.length} keyword themes over ${normalizedGoals.timeframeMonths} months.`,
      monthlyTargetBreakdown,
      weeklyExecutionRoadmap: buildWeeklyExecutionRoadmap(project, normalizedGoals),
      recommendedDiscoveryCategories: buildRecommendedDiscoveryCategories(project),
      backlinkTargetPlan: buildBacklinkTargetPlan(project, normalizedGoals),
      keywordTargetPlan: buildKeywordTargetPlan(project, normalizedGoals),
      estimatedEffortLevel: normalizedGoals.targetMonthlyTraffic > 1000 ? 'high' : 'medium',
      nextRecommendedAgent: 'BacklinkAgent',
      warnings,
      goalStatus,
      goalContext: normalizedGoals
    };
  }

  formatResult(result) {
    return {
      agent: this.name,
      status: 'planning-ready',
      result
    };
  }
}
