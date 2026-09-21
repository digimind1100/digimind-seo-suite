import crypto from 'node:crypto';
import { strategyConfig } from '../config/strategy.config.js';
import { SeoStrategyPlanRepository, StrategicRecommendationRepository, StrategyConstraintRepository, StrategyReviewRepository } from '../data/strategy-repositories.js';
import { canTransitionStrategyPlan, createSeoStrategyPlan, createStrategicRecommendation } from '../models/strategy.js';
import { GoalAlignmentService, StrategyDependencyService, StrategyExplanationService, StrategyInputContextService, StrategyPriorityService, StrategySequencingService, resolvePolicy } from '../strategy/strategy-domain-services.js';

export class StrategyEngineService {
  constructor({ repositories = {}, opportunityService, taskService, auditService, domainEventService, config = strategyConfig } = {}) {
    this.planRepository = repositories.planRepository || repositories.seoStrategyPlans || new SeoStrategyPlanRepository();
    this.recommendationRepository = repositories.recommendationRepository || repositories.strategyRecommendations || new StrategicRecommendationRepository();
    this.constraintRepository = repositories.constraintRepository || repositories.strategyConstraints || new StrategyConstraintRepository();
    this.reviewRepository = repositories.reviewRepository || repositories.strategyReviews || new StrategyReviewRepository();
    this.opportunityService = opportunityService;
    this.taskService = taskService;
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
    this.config = config;
    this.contextService = new StrategyInputContextService({ opportunityService, repositories: { ...repositories, constraintRepository: this.constraintRepository, planRepository: this.planRepository }, config });
    this.goalAlignmentService = new GoalAlignmentService();
    this.dependencyService = new StrategyDependencyService();
    this.priorityService = new StrategyPriorityService();
    this.sequencingService = new StrategySequencingService();
    this.explanationService = new StrategyExplanationService();
  }

  async buildInputContext(context = {}, options = {}) {
    const input = await this.contextService.build(context, options);
    if (input.crossProjectInputs > 0) throw new Error('strategy_cross_project_reference');
    return input;
  }

  async generate(context = {}, options = {}) {
    const input = await this.buildInputContext(context, options);
    const policy = resolvePolicy(options.policyId || input.policy.id, this.config);
    this.dependencyService.build([], context, options.dependencies || []);
    const fingerprint = fingerprintInput(input, policy, options.strategyType || 'project_strategy');
    const current = await this.planRepository.findCurrent({ organizationId: context.organizationId, projectId: context.projectId, strategyType: options.strategyType || 'project_strategy' });
    if (current?.inputSnapshotFingerprint === fingerprint && !options.forceNewVersion) {
      const recommendations = await this.recommendationRepository.list({ organizationId: context.organizationId, projectId: context.projectId, strategyPlanId: current.id });
      return { success: true, plan: current, recommendations, duplicateEquivalentPlan: true, context: input };
    }

    const recommendations = [];
    for (const opportunity of input.opportunityPortfolio.opportunities.slice(0, this.config.maxRecommendationsPerPlan)) {
      assertSameProject(opportunity, context);
      const alignment = this.goalAlignmentService.align(opportunity, input.seoGoals);
      const applicableConstraints = input.constraints.filter((item) => appliesToOpportunity(item, opportunity));
      const priority = this.priorityService.prioritize({ opportunity, alignment, constraints: applicableConstraints });
      recommendations.push(createStrategicRecommendation({
        strategyPlanId: 'pending',
        organizationId: context.organizationId,
        projectId: context.projectId,
        title: `Strategic attention: ${opportunity.title}`,
        summary: opportunity.summary || opportunity.title,
        category: opportunity.category,
        opportunityReferences: [{ id: opportunity.id, type: 'unified_seo_opportunity' }],
        goalReferences: alignment.goalReferences,
        priorityBand: priority.priorityBand,
        priorityRationale: priority.rationale,
        impactPotential: opportunity.priorityDimensions?.impactPotential,
        urgency: opportunity.priorityDimensions?.urgency,
        effort: opportunity.priorityDimensions?.effort,
        risk: opportunity.priorityDimensions?.risk,
        evidenceStrength: opportunity.priorityDimensions?.evidenceStrength,
        businessAlignment: opportunity.priorityDimensions?.businessAlignment,
        freshness: opportunity.priorityDimensions?.freshness || opportunity.freshness?.state,
        constraintReferences: applicableConstraints.map((item) => ({ id: item.id, classification: item.classification })),
        status: priority.priorityBand === 'monitor' ? 'monitoring' : 'proposed',
        metadata: { goalAlignment: alignment.alignment }
      }));
    }

    const deps = this.dependencyService.build(recommendations, context, options.dependencies || []);
    const sequenced = this.sequencingService.sequence(recommendations, deps.dependencies, input.constraints).map((rec) => ({ ...rec, explanation: this.explanationService.explain(rec) }));
    const themes = themesFor(sequenced).slice(0, this.config.maxThemesPerPlan);
    const plan = await this.planRepository.create(createSeoStrategyPlan({
      organizationId: context.organizationId,
      projectId: context.projectId,
      strategyType: options.strategyType || 'project_strategy',
      status: 'ready_for_review',
      planningHorizon: horizonFor(sequenced),
      goalReferences: uniqueRefs(sequenced.flatMap((item) => item.goalReferences)),
      opportunityReferences: uniqueRefs(sequenced.flatMap((item) => item.opportunityReferences)),
      constraintReferences: uniqueRefs(sequenced.flatMap((item) => item.constraintReferences)),
      strategicThemes: themes,
      policyId: policy.id,
      policyVersion: policy.version,
      supersedesStrategyPlanId: current?.id || '',
      createdBy: context.userId || 'system',
      inputSnapshotFingerprint: fingerprint,
      metadata: { warnings: deps.cycles.length ? ['dependency_cycle_detected'] : [], automaticTasksFromStrategyGeneration: 0, automaticApprovalsFromStrategyGeneration: 0, automaticExecutionsFromStrategyGeneration: 0 }
    }));
    if (current && current.status !== 'superseded') await this.transitionPlan(current.id, 'superseded', context, { supersededByStrategyPlanId: plan.id });
    const savedRecommendations = [];
    for (const recommendation of sequenced) savedRecommendations.push(await this.recommendationRepository.create({ ...recommendation, strategyPlanId: plan.id, explanation: this.explanationService.explain(recommendation) }));
    const updatedPlan = await this.planRepository.update(plan.id, { recommendationReferences: savedRecommendations.map((item) => ({ id: item.id, type: 'strategic_recommendation' })) });
    await this.publish(context, 'strategy_generated', updatedPlan.id, { recommendationCount: savedRecommendations.length });
    return { success: true, plan: updatedPlan, recommendations: savedRecommendations, dependencies: deps, context: input, duplicateEquivalentPlan: false };
  }

  async getCurrent(context = {}, filters = {}) {
    const plan = await this.planRepository.findCurrent({ organizationId: context.organizationId, projectId: context.projectId, strategyType: filters.strategyType || 'project_strategy' });
    if (!plan) return null;
    return this.getPlan(plan.id, context);
  }

  async getPlan(planId, context = {}) {
    const plan = await this.planRepository.findById(planId);
    if (!plan || plan.organizationId !== context.organizationId || plan.projectId !== context.projectId) throw new Error('strategy_plan_not_found');
    const recommendations = await this.recommendationRepository.list({ organizationId: context.organizationId, projectId: context.projectId, strategyPlanId: plan.id });
    return { plan, recommendations };
  }

  async history(context = {}, { limit = this.config.historyLimit } = {}) {
    return (await this.planRepository.list({ organizationId: context.organizationId, projectId: context.projectId })).slice(0, Math.min(Number(limit), this.config.historyLimit));
  }

  async compare(leftPlanId, rightPlanId, context = {}) {
    const left = await this.getPlan(leftPlanId, context);
    const right = await this.getPlan(rightPlanId, context);
    const byOpp = (items) => new Map(items.map((item) => [item.opportunityReferences.map((ref) => ref.id).sort().join('|'), item]));
    const a = byOpp(left.recommendations);
    const b = byOpp(right.recommendations);
    const changes = [];
    for (const [key, rec] of b) {
      if (!a.has(key)) changes.push({ type: 'recommendation_added', recommendationId: rec.id });
      else {
        const old = a.get(key);
        if (old.priorityBand !== rec.priorityBand) changes.push({ type: 'priority_changed', from: old.priorityBand, to: rec.priorityBand, recommendationId: rec.id });
        if (old.recommendedSequence?.stage !== rec.recommendedSequence?.stage) changes.push({ type: 'sequence_changed', from: old.recommendedSequence?.stage, to: rec.recommendedSequence?.stage, recommendationId: rec.id });
      }
    }
    for (const [key, rec] of a) if (!b.has(key)) changes.push({ type: 'recommendation_removed', recommendationId: rec.id });
    const reviews = await this.reviewRepository.list({ organizationId: context.organizationId, projectId: context.projectId });
    return { leftPlanId, rightPlanId, changes: changes.slice(0, this.config.comparisonLimit), humanOverrides: reviews.filter((item) => item.action.startsWith('override_')), causalExplanationGenerated: false };
  }

  async review(planId, context = {}, input = {}) {
    const detail = await this.getPlan(planId, context);
    const action = input.action || 'accept';
    const targetStatus = action === 'accept' ? 'accepted' : action === 'partially_accept' ? 'partially_accepted' : action === 'reject' ? 'rejected' : detail.plan.status;
    if (targetStatus !== detail.plan.status) await this.transitionPlan(planId, targetStatus, context);
    const review = await this.reviewRepository.create({
      organizationId: context.organizationId,
      projectId: context.projectId,
      strategyPlanId: planId,
      action,
      selectedRecommendationIds: input.selectedRecommendationIds || [],
      systemRecommendation: { plan: detail.plan, recommendations: detail.recommendations },
      humanDecision: { action, overrides: input.overrides || {} },
      actorUserId: context.userId || 'system',
      reason: input.reason || ''
    });
    await this.audit(context, `strategy_${action}`, planId, { selectedRecommendationIds: review.selectedRecommendationIds });
    return { success: true, plan: (await this.getPlan(planId, context)).plan, review, strategyAcceptanceApprovalBypasses: 0, sourceEvidenceMutated: 0 };
  }

  async overrideRecommendation(recommendationId, context = {}, input = {}) {
    if (!input.reason) throw new Error('strategy_override_reason_required');
    const recommendation = await this.getRecommendation(recommendationId, context);
    const patch = {};
    if (input.priorityBand) patch.priorityBand = input.priorityBand;
    if (input.sequenceStage) patch.recommendedSequence = { ...(recommendation.recommendedSequence || {}), stage: input.sequenceStage, humanOverride: true };
    const updated = await this.recommendationRepository.update(recommendation.id, { ...patch, metadata: { ...recommendation.metadata, humanOverride: { reason: input.reason, actorUserId: context.userId, at: new Date().toISOString(), systemRecommendation: recommendation } } });
    const review = await this.reviewRepository.create({ organizationId: context.organizationId, projectId: context.projectId, strategyPlanId: recommendation.strategyPlanId, action: input.priorityBand ? 'override_priority' : 'override_sequence', selectedRecommendationIds: [recommendation.id], systemRecommendation: recommendation, humanDecision: patch, actorUserId: context.userId || 'system', reason: input.reason });
    return { success: true, recommendation: updated, review };
  }

  async convertRecommendationToTask(recommendationId, context = {}) {
    if (!this.taskService) throw new Error('strategy_task_service_unavailable');
    const recommendation = await this.getRecommendation(recommendationId, context);
    const title = `Strategy: ${recommendation.title}`;
    const workflowId = `strategy-recommendation:${recommendation.id}`;
    const existing = await this.taskService.repository.findByProjectAndTitle(context.projectId, title, workflowId);
    if (recommendation.status === 'converted_to_task' && existing) return { success: true, recommendation, task: existing, duplicateTask: true, approvalBypasses: 0, automaticExecutions: 0, seoSuccessClaims: 0 };
    const created = existing ? { task: existing } : await this.taskService.createTask({ organizationId: context.organizationId, projectId: context.projectId, workflowId, title, description: `${recommendation.summary}\nStrategy plan: ${recommendation.strategyPlanId}\nRecommendation: ${recommendation.id}\nOpportunities: ${recommendation.opportunityReferences.map((ref) => ref.id).join(', ')}`, category: taskCategory(recommendation.category), priority: taskPriority(recommendation.priorityBand), assignedRole: 'editor', estimatedHours: 1, dependencies: recommendation.opportunityReferences.map((ref) => ref.id), sourceAgent: 'strategy_prioritization_engine' });
    const updated = await this.recommendationRepository.update(recommendation.id, { status: 'converted_to_task', metadata: { ...recommendation.metadata, taskId: created.task.id, convertedBy: context.userId, convertedAt: new Date().toISOString() } });
    await this.audit(context, 'strategy_recommendation_converted_to_task', recommendation.id, { taskId: created.task.id });
    return { success: true, recommendation: updated, task: created.task, duplicateTask: Boolean(existing), approvalBypasses: 0, automaticExecutions: 0, seoSuccessClaims: 0 };
  }

  async getRecommendation(recommendationId, context = {}) {
    const recommendation = await this.recommendationRepository.findById(recommendationId);
    if (!recommendation || recommendation.organizationId !== context.organizationId || recommendation.projectId !== context.projectId) throw new Error('strategy_recommendation_not_found');
    return recommendation;
  }

  async transitionPlan(planId, status, context = {}, metadata = {}) {
    const plan = await this.planRepository.findById(planId);
    if (!plan || plan.organizationId !== context.organizationId || plan.projectId !== context.projectId) throw new Error('strategy_plan_not_found');
    if (!canTransitionStrategyPlan(plan.status, status)) throw new Error('invalid_strategy_transition');
    return this.planRepository.update(planId, { status, metadata: { ...plan.metadata, ...metadata } });
  }

  async report(context = {}) {
    const current = await this.getCurrent(context).catch(() => null);
    const recommendations = current?.recommendations || [];
    return { activeRecommendations: recommendations.filter((item) => ['proposed', 'accepted'].includes(item.status)).length, recommendationsByTheme: countBy(current?.plan?.strategicThemes || []), recommendationsByPriorityBand: countBy(recommendations.map((item) => item.priorityBand)), blockedRecommendations: recommendations.filter((item) => item.recommendedSequence?.stage === 'blocked').length, acceptedRecommendations: recommendations.filter((item) => item.status === 'accepted').length, convertedRecommendations: recommendations.filter((item) => item.status === 'converted_to_task').length, goalCoverage: uniqueRefs(recommendations.flatMap((item) => item.goalReferences)).length, evidenceFreshnessDistribution: countBy(recommendations.map((item) => item.freshness)), semantics: { goalCoverageIsAchievement: false, acceptedIsExecuted: false, taskCompletedIsSeoImpact: false, highPriorityIsSuccess: false } };
  }

  async audit(context, action, targetId, metadata = {}) {
    if (!this.auditService?.record) return null;
    return this.auditService.record({ organizationId: context.organizationId, projectId: context.projectId, actorUserId: context.userId || 'system', action, category: 'strategy', targetType: 'strategy', targetId, outcome: 'success', summary: action, metadata });
  }
  async publish(context, eventType, sourceId, payload = {}) {
    if (!this.domainEventService?.publish) return null;
    return this.domainEventService.publish({ organizationId: context.organizationId, projectId: context.projectId, eventType, category: 'strategy', sourceType: 'seo_strategy_plan', sourceId, actorUserId: context.userId, payload });
  }
}

function fingerprintInput(input, policy, strategyType) {
  const stable = { strategyType, policyId: policy.id, policyVersion: policy.version, goals: input.seoGoals, opportunities: input.opportunityPortfolio.opportunities.map((item) => ({ id: item.id, status: item.status, updatedAt: item.updatedAt, priorityDimensions: item.priorityDimensions, freshness: item.freshness })), constraints: input.constraints.map((item) => ({ id: item.id, status: item.status, classification: item.classification, updatedAt: item.updatedAt })) };
  return crypto.createHash('sha256').update(JSON.stringify(stable)).digest('hex');
}
function assertSameProject(item, context) { if (item.organizationId !== context.organizationId || item.projectId !== context.projectId) throw new Error('strategy_cross_project_reference'); }
function appliesToOpportunity(constraint, opportunity) { return constraint.projectId === opportunity.projectId && constraint.organizationId === opportunity.organizationId && (!constraint.metadata?.category || constraint.metadata.category === opportunity.category); }
function themesFor(recommendations) { const mapped = recommendations.flatMap((item) => ({ technical: ['technical_accessibility', 'indexability'], content: ['content_growth', 'content_refresh'], keyword: ['keyword_expansion'], search_performance: ['ctr_improvement'], site_architecture: ['site_architecture', 'internal_linking'], backlink: ['authority_building'], optimization: ['monitoring'] }[item.category] || ['monitoring'])); return [...new Set(mapped)]; }
function horizonFor(recommendations) { if (recommendations.some((item) => item.planningHorizon === 'short_term')) return 'short_term'; if (recommendations.some((item) => item.planningHorizon === 'medium_term')) return 'medium_term'; return 'monitoring'; }
function uniqueRefs(refs = []) { const map = new Map(); for (const ref of refs) map.set(`${ref.type || 'ref'}:${ref.id}`, ref); return [...map.values()]; }
function taskCategory(category) { return category === 'backlink' ? 'outreach' : category === 'content' ? 'content' : ['technical', 'optimization', 'site_architecture', 'search_performance', 'keyword'].includes(category) ? 'optimization' : 'content'; }
function taskPriority(band) { if (['critical_attention', 'high'].includes(band)) return 'high'; if (band === 'low' || band === 'monitor') return 'low'; return 'medium'; }
function countBy(items) { return items.reduce((acc, value) => ({ ...acc, [value || 'unknown']: (acc[value || 'unknown'] || 0) + 1 }), {}); }
