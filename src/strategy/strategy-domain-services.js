import { strategyConfig } from '../config/strategy.config.js';

const ACTIVE_OPPORTUNITY_STATUSES = new Set(['new', 'reviewing', 'accepted', 'deferred', 'converted_to_task']);

export class StrategyInputContextService {
  constructor({ opportunityService, repositories = {}, config = strategyConfig } = {}) {
    this.opportunityService = opportunityService;
    this.goalRepository = repositories.goalRepository || null;
    this.constraintRepository = repositories.constraintRepository;
    this.planRepository = repositories.planRepository;
    this.taskRepository = repositories.taskRepository;
    this.approvalRepository = repositories.approvalRepository;
    this.executionRepository = repositories.executionRepository;
    this.config = config;
  }
  async build(context = {}, options = {}) {
    const limit = Math.min(Number(options.limit || this.config.maxOpportunitiesPerPlan), this.config.maxOpportunitiesPerPlan);
    const portfolio = await this.opportunityService.listOpportunities(context, { limit });
    const opportunities = portfolio.opportunities.filter((item) => ACTIVE_OPPORTUNITY_STATUSES.has(item.status)).slice(0, limit);
    const constraints = this.constraintRepository ? (await this.constraintRepository.list({ organizationId: context.organizationId, projectId: context.projectId })).filter((item) => ['active', 'unknown'].includes(item.status)) : [];
    const previousPlans = this.planRepository ? (await this.planRepository.list({ organizationId: context.organizationId, projectId: context.projectId })).slice(0, this.config.historyLimit) : [];
    return {
      project: { organizationId: context.organizationId, projectId: context.projectId },
      seoGoals: Array.isArray(options.goals) ? structuredClone(options.goals) : [],
      opportunityPortfolio: { opportunities, total: portfolio.count, bounded: true },
      constraints,
      operationalContext: await this.operational(context),
      historicalStrategyContext: { plans: previousPlans, bounded: true },
      evidenceFreshness: countBy(opportunities.map((item) => item.freshness?.state || item.priorityDimensions?.freshness || 'unknown')),
      policy: resolvePolicy(options.policyId, this.config),
      unknownValuesPreserved: opportunities.some((item) => Object.values(item.priorityDimensions || {}).includes('unknown')) || opportunities.length === 0,
      crossProjectInputs: opportunities.filter((item) => item.projectId !== context.projectId || item.organizationId !== context.organizationId).length + constraints.filter((item) => item.projectId !== context.projectId || item.organizationId !== context.organizationId).length
    };
  }
  async operational(context) {
    const [tasks, approvals, executions] = await Promise.all([
      this.taskRepository?.list?.({ organizationId: context.organizationId, projectId: context.projectId }) || this.taskRepository?.listTasks?.({ organizationId: context.organizationId, projectId: context.projectId }) || [],
      this.approvalRepository?.list?.({ organizationId: context.organizationId, projectId: context.projectId }) || this.approvalRepository?.listRequests?.({ organizationId: context.organizationId, projectId: context.projectId }) || [],
      this.executionRepository?.list?.({ organizationId: context.organizationId, projectId: context.projectId }) || []
    ]);
    return { openTasks: tasks.filter((item) => !['completed', 'cancelled'].includes(item.status)).length, waitingApprovals: approvals.filter((item) => item.status === 'pending').length, activeExecutions: executions.filter((item) => ['running', 'pending'].includes(item.executionStatus || item.status)).length, recentFailures: executions.filter((item) => ['failed', 'error'].includes(item.executionStatus || item.status)).length, sourceOfTruth: 'existing_operational_records' };
  }
}

export class GoalAlignmentService {
  align(opportunity, goals = []) {
    if (!goals.length) return { alignment: 'unknown', goalReferences: [], inventedGoals: 0, goalAchievementClaims: 0 };
    const evidenceParts = [opportunity.title, opportunity.summary, opportunity.category, opportunity.opportunityType];
    const matching = goals.filter((goal) => sameProject(opportunity, goal) && textMatch(evidenceParts, goal));
    const conflicts = matching.filter((goal) => goal.status === 'conflicted');
    if (conflicts.length) return { alignment: 'conflicted', goalReferences: conflicts.map(goalRef), conflicts: conflicts.map(goalRef), inventedGoals: 0, goalAchievementClaims: 0 };
    if (matching.length) return { alignment: matching.some((goal) => goal.alignment === 'direct' || goal.primary) ? 'direct' : 'supporting', goalReferences: matching.map(goalRef), inventedGoals: 0, goalAchievementClaims: 0 };
    return { alignment: 'unknown', goalReferences: [], inventedGoals: 0, goalAchievementClaims: 0 };
  }
}

export class StrategyDependencyService {
  build(recommendations = [], context = {}, rules = []) {
    const dependencies = [];
    for (const rule of rules) {
      if (rule.organizationId !== context.organizationId || rule.projectId !== context.projectId) throw new Error('strategy_cross_project_reference');
      if (!['requires', 'recommended_before', 'blocks', 'unblocks', 'supports', 'conflicts_with'].includes(rule.type)) throw new Error('strategy_generation_input_invalid');
      dependencies.push({ ...rule, hard: ['requires', 'blocks'].includes(rule.type), advisory: ['recommended_before', 'supports'].includes(rule.type), provenance: rule.provenance || { rule: 'explicit_dependency_rule' } });
    }
    const cycles = detectCycles(dependencies);
    return { dependencies, cycles, cycleDetectedSafely: cycles.length > 0, infiniteTraversal: false, crossProjectDependencies: 0, unsupportedSeoRules: 0 };
  }
}

export class StrategyPriorityService {
  prioritize({ opportunity, alignment, constraints = [], dependencies = [] } = {}) {
    const dims = opportunity.priorityDimensions || {};
    const activeHard = constraints.filter((item) => item.classification === 'hard' && item.status === 'active');
    const monitorOnly = constraints.filter((item) => item.status === 'active' && item.metadata?.monitorOnly === true);
    const unknowns = ['impactPotential', 'urgency', 'effort', 'risk', 'businessAlignment'].filter((field) => ['unknown', undefined, ''].includes(dims[field]));
    const conflicting = dims.evidenceStrength === 'conflicted' || alignment.alignment === 'conflicted';
    let band = 'medium';
    if (monitorOnly.length) band = 'monitor';
    else if ((dims.evidenceStrength || 'insufficient') === 'insufficient' || unknowns.length >= 2) band = 'insufficient_evidence';
    else if (activeHard.length) band = 'monitor';
    else if (dims.urgency === 'high' && dims.impactPotential === 'high' && ['direct', 'supporting'].includes(alignment.alignment)) band = 'critical_attention';
    else if (dims.urgency === 'high' || dims.impactPotential === 'high') band = 'high';
    else if (dims.urgency === 'low' && dims.impactPotential === 'low') band = 'low';
    return { priorityBand: band, rationale: { supportedDimensions: dims, unknowns, conflicts: conflicting ? ['conflicted_evidence_or_goal_alignment'] : [], constraints: activeHard.map((item) => item.id), dependencies: dependencies.map((item) => item.id).slice(0, strategyConfig.maxDependenciesPerRecommendation), universalStrategyScores: 0, guaranteedImpactClaims: 0, fakePercentages: 0 } };
  }
}

export class StrategySequencingService {
  sequence(recommendations = [], dependencies = [], constraints = []) {
    return recommendations.map((recommendation) => {
      const hardBlock = constraints.find((item) => item.classification === 'hard' && recommendation.constraintReferences.some((ref) => ref.id === item.id));
      const prereq = dependencies.find((item) => item.toRecommendationId === recommendation.id && item.hard);
      const stage = hardBlock || prereq ? 'blocked' : recommendation.priorityBand === 'critical_attention' || recommendation.priorityBand === 'high' ? 'high_attention' : recommendation.priorityBand === 'monitor' ? 'monitoring' : recommendation.category === 'technical' ? 'foundations' : recommendation.category === 'backlink' ? 'authority' : 'growth';
      const planningHorizon = stage === 'blocked' ? 'blocked' : stage === 'monitoring' ? 'monitoring' : stage === 'foundations' || stage === 'high_attention' ? 'short_term' : 'medium_term';
      return { ...recommendation, recommendedSequence: { stage, exactOrder: null, prioritySeparatedFromSequence: true, prerequisiteRecommendationId: prereq?.fromRecommendationId || '', blockingConstraintId: hardBlock?.id || '', explanation: stage === 'blocked' ? 'Blocked by hard dependency or explicit hard constraint.' : 'Placed by deterministic stage rules without fake precise ranking.' }, planningHorizon };
    });
  }
}

export class StrategyExplanationService {
  explain(recommendation) {
    return {
      whyRecommended: recommendation.summary,
      opportunityReferences: recommendation.opportunityReferences,
      goalReferences: recommendation.goalReferences,
      priority: { band: recommendation.priorityBand, rationale: recommendation.priorityRationale },
      sequence: recommendation.recommendedSequence,
      blockers: [...(recommendation.constraintReferences || []), ...(recommendation.dependencyReferences || [])],
      unknowns: recommendation.priorityRationale?.unknowns || [],
      conflicts: recommendation.priorityRationale?.conflicts || [],
      llmCalls: 0,
      causalClaimsGenerated: 0,
      inventedForecasts: 0
    };
  }
}

export function resolvePolicy(policyId = 'balanced', config = strategyConfig) {
  const policy = config.policies[policyId] || config.policies[config.defaultPolicyId];
  if (!policy) throw new Error('invalid_strategy_policy');
  return policy;
}

function countBy(items) { return items.reduce((acc, value) => ({ ...acc, [value || 'unknown']: (acc[value || 'unknown'] || 0) + 1 }), {}); }
function sameProject(a, b) { return !b.projectId || (a.projectId === b.projectId && a.organizationId === b.organizationId); }
function textMatch(parts, goal) { const text = parts.join(' ').toLowerCase(); return [goal.category, goal.type, goal.keyword, goal.name, goal.title].filter(Boolean).some((part) => text.includes(String(part).toLowerCase())); }
function goalRef(goal) { return { id: goal.id, type: goal.type || goal.category || 'seo_goal' }; }
function detectCycles(edges) {
  const graph = new Map();
  for (const edge of edges.filter((item) => item.hard)) {
    if (!graph.has(edge.fromRecommendationId)) graph.set(edge.fromRecommendationId, []);
    graph.get(edge.fromRecommendationId).push(edge.toRecommendationId);
  }
  const cycles = [];
  const visit = (node, path = []) => {
    if (path.includes(node)) { cycles.push([...path.slice(path.indexOf(node)), node]); return; }
    for (const next of graph.get(node) || []) visit(next, [...path, node]);
  };
  for (const node of graph.keys()) visit(node);
  return cycles;
}
