export const STRATEGY_TYPES = ['project_strategy', 'technical_strategy', 'content_strategy', 'growth_strategy', 'authority_strategy', 'recovery_strategy'];
export const STRATEGY_STATUSES = ['draft', 'ready_for_review', 'accepted', 'partially_accepted', 'rejected', 'superseded', 'expired'];
export const RECOMMENDATION_STATUSES = ['proposed', 'accepted', 'rejected', 'deferred', 'converted_to_task', 'blocked', 'monitoring'];
export const PRIORITY_BANDS = ['critical_attention', 'high', 'medium', 'low', 'monitor', 'insufficient_evidence'];
export const PLANNING_HORIZONS = ['immediate', 'short_term', 'medium_term', 'long_term', 'monitoring', 'blocked'];
export const GOAL_ALIGNMENT_TYPES = ['direct', 'supporting', 'indirect', 'none', 'unknown', 'conflicted'];
export const CONSTRAINT_TYPES = ['budget', 'capacity', 'time', 'technical_dependency', 'approval_dependency', 'content_capacity', 'outreach_capacity', 'risk_tolerance', 'external_dependency', 'business_rule'];
export const CONSTRAINT_CLASSIFICATIONS = ['hard', 'soft', 'informational'];
export const CONSTRAINT_STATUSES = ['active', 'inactive', 'expired', 'unknown'];
export const DEPENDENCY_TYPES = ['requires', 'recommended_before', 'blocks', 'unblocks', 'supports', 'conflicts_with'];
export const STRATEGIC_THEMES = ['technical_accessibility', 'indexability', 'content_growth', 'keyword_expansion', 'internal_linking', 'authority_building', 'ctr_improvement', 'content_refresh', 'site_architecture', 'monitoring'];

const PLAN_TRANSITIONS = {
  draft: ['ready_for_review', 'superseded', 'expired'],
  ready_for_review: ['accepted', 'partially_accepted', 'rejected', 'superseded', 'expired'],
  accepted: ['superseded', 'expired'],
  partially_accepted: ['superseded', 'expired'],
  rejected: ['superseded'],
  superseded: [],
  expired: []
};

export function createSeoStrategyPlan(input = {}, { now = new Date().toISOString() } = {}) {
  const plan = {
    id: stringOr(input.id, `strategy-plan-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    strategyType: enumOr(input.strategyType, STRATEGY_TYPES, 'project_strategy'),
    status: enumOr(input.status, STRATEGY_STATUSES, 'draft'),
    planningHorizon: enumOr(input.planningHorizon, PLANNING_HORIZONS, 'short_term'),
    goalReferences: arrayOr(input.goalReferences),
    opportunityReferences: arrayOr(input.opportunityReferences),
    constraintReferences: arrayOr(input.constraintReferences),
    strategicThemes: arrayOr(input.strategicThemes).filter((theme) => STRATEGIC_THEMES.includes(theme)),
    recommendationReferences: arrayOr(input.recommendationReferences),
    policyId: stringOr(input.policyId, 'balanced'),
    policyVersion: stringOr(input.policyVersion),
    generatedAt: stringOr(input.generatedAt, now),
    supersedesStrategyPlanId: stringOr(input.supersedesStrategyPlanId),
    createdBy: stringOr(input.createdBy),
    inputSnapshotFingerprint: stringOr(input.inputSnapshotFingerprint),
    metadata: objectOr(input.metadata),
    createdAt: stringOr(input.createdAt, now),
    updatedAt: stringOr(input.updatedAt, now)
  };
  required(plan, ['id', 'organizationId', 'projectId', 'strategyType', 'status', 'policyId', 'policyVersion', 'inputSnapshotFingerprint']);
  return plan;
}

export function createStrategicRecommendation(input = {}, { now = new Date().toISOString() } = {}) {
  const recommendation = {
    id: stringOr(input.id, `strategy-rec-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    strategyPlanId: stringOr(input.strategyPlanId),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    title: stringOr(input.title),
    summary: stringOr(input.summary),
    category: stringOr(input.category, 'strategy'),
    opportunityReferences: arrayOr(input.opportunityReferences),
    goalReferences: arrayOr(input.goalReferences),
    priorityBand: enumOr(input.priorityBand, PRIORITY_BANDS, 'insufficient_evidence'),
    priorityRationale: objectOr(input.priorityRationale),
    impactPotential: dim(input.impactPotential),
    urgency: dim(input.urgency),
    effort: dim(input.effort),
    risk: dim(input.risk),
    evidenceStrength: evidence(input.evidenceStrength),
    businessAlignment: dim(input.businessAlignment),
    freshness: freshness(input.freshness),
    dependencyReferences: arrayOr(input.dependencyReferences),
    constraintReferences: arrayOr(input.constraintReferences),
    recommendedSequence: objectOr(input.recommendedSequence),
    planningHorizon: enumOr(input.planningHorizon, PLANNING_HORIZONS, 'short_term'),
    status: enumOr(input.status, RECOMMENDATION_STATUSES, 'proposed'),
    explanation: objectOr(input.explanation),
    metadata: objectOr(input.metadata),
    createdAt: stringOr(input.createdAt, now),
    updatedAt: stringOr(input.updatedAt, now)
  };
  if (Object.prototype.hasOwnProperty.call(input, 'score') || Object.prototype.hasOwnProperty.call(input, 'strategyScore')) throw new Error('Universal strategy scores are not supported.');
  required(recommendation, ['id', 'strategyPlanId', 'organizationId', 'projectId', 'title']);
  if (recommendation.opportunityReferences.length === 0) throw new Error('StrategicRecommendation requires opportunity provenance.');
  return recommendation;
}

export function createStrategyConstraint(input = {}, { now = new Date().toISOString() } = {}) {
  const constraint = {
    id: stringOr(input.id, `strategy-constraint-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    type: enumOr(input.type, CONSTRAINT_TYPES, 'business_rule'),
    name: stringOr(input.name),
    description: stringOr(input.description),
    classification: enumOr(input.classification || input.severity, CONSTRAINT_CLASSIFICATIONS, 'informational'),
    status: enumOr(input.status, CONSTRAINT_STATUSES, 'active'),
    source: stringOr(input.source, 'explicit'),
    effectiveFrom: stringOr(input.effectiveFrom),
    expiresAt: stringOr(input.expiresAt),
    createdBy: stringOr(input.createdBy),
    metadata: objectOr(input.metadata),
    createdAt: stringOr(input.createdAt, now),
    updatedAt: stringOr(input.updatedAt, now)
  };
  required(constraint, ['id', 'organizationId', 'projectId', 'type', 'name', 'classification', 'status', 'source']);
  return constraint;
}

export function createStrategyReview(input = {}, { now = new Date().toISOString() } = {}) {
  const review = {
    id: stringOr(input.id, `strategy-review-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    strategyPlanId: stringOr(input.strategyPlanId),
    action: stringOr(input.action),
    selectedRecommendationIds: arrayOr(input.selectedRecommendationIds),
    systemRecommendation: objectOr(input.systemRecommendation),
    humanDecision: objectOr(input.humanDecision),
    actorUserId: stringOr(input.actorUserId),
    reason: stringOr(input.reason),
    createdAt: stringOr(input.createdAt, now),
    metadata: objectOr(input.metadata)
  };
  required(review, ['id', 'organizationId', 'projectId', 'strategyPlanId', 'action', 'actorUserId']);
  if (['override_priority', 'override_sequence', 'defer_recommendation'].includes(review.action) && !review.reason) throw new Error('Strategy override actions require reason metadata.');
  return review;
}

export function canTransitionStrategyPlan(from, to) {
  return from === to || (PLAN_TRANSITIONS[from] || []).includes(to);
}

function dim(value) { return ['low', 'medium', 'high', 'unknown', 'conflicted'].includes(value) ? value : 'unknown'; }
function evidence(value) { return ['insufficient', 'limited', 'developing', 'established', 'conflicted'].includes(value) ? value : 'insufficient'; }
function freshness(value) { return ['current', 'aging', 'stale', 'unknown', 'conflicted'].includes(value) ? value : 'unknown'; }
function enumOr(value, allowed, fallback) { return allowed.includes(value) ? value : fallback; }
function required(entity, fields) { const missing = fields.filter((field) => entity[field] === undefined || entity[field] === null || entity[field] === ''); if (missing.length) throw new Error(`Missing strategy fields: ${missing.join(', ')}`); }
function stringOr(value, fallback = '') { return value === undefined || value === null || value === '' ? fallback : String(value).trim(); }
function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? structuredClone(value) : {}; }
function arrayOr(value) { return Array.isArray(value) ? structuredClone(value) : []; }
