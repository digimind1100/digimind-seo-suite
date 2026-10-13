const CAPABILITY_AFFECTED_DOMAINS = Object.freeze({
  'seo.evidence.evaluate_refresh': ['evidenceState', 'opportunityState'],
  'seo.opportunity.evaluate_refresh': ['opportunityState', 'strategyState'],
  'seo.strategy.evaluate_refresh': ['strategyState', 'decisionState'],
  'seo.ai.evaluate_advisory_refresh': ['aiState'],
  'seo.decision.evaluate_proposals': ['decisionState', 'actionState'],
  'seo.action.evaluate_generation': ['actionState'],
  'seo.action.revalidate': ['actionState'],
  'seo.verification.evaluate': ['verificationState', 'changeState'],
  'seo.change.evaluate_qualification': ['changeState', 'impactState'],
  'seo.impact.evaluate_observation': ['impactState'],
  'seo.learning.evaluate_refresh': ['learningState', 'strategyState'],
  'seo.reporting.evaluate_refresh': ['reportingState']
});

export class OperationalRevalidationService {
  constructor({ stateBuilder, assessmentService, clock = { now: () => new Date() } } = {}) {
    this.stateBuilder = stateBuilder;
    this.assessmentService = assessmentService;
    this.clock = clock;
  }

  async revalidate({ context, originalState, originalAssessment, plan, result } = {}) {
    if (!context?.organizationId || !context?.projectId) throw new Error('revalidation context is required');
    if (!result?.capabilityId) throw new Error('coordination result is required');
    const affectedDomains = affectedDomainsForCapability(result.capabilityId);
    if (!this.stateBuilder?.build || !this.assessmentService?.assess) {
      return {
        revalidatedAt: toIso(this.clock.now()),
        affectedDomains,
        skipped: true,
        reasonCodes: ['revalidation_services_unavailable']
      };
    }
    const state = await this.stateBuilder.build(context);
    ensureSameScope(state, context, 'revalidated state');
    const assessment = this.assessmentService.assess(state);
    ensureSameScope(assessment, context, 'revalidated assessment');
    return {
      revalidatedAt: toIso(this.clock.now()),
      affectedDomains,
      skipped: false,
      stateVersion: state.stateVersion,
      assessmentId: assessment.assessmentId,
      assessmentNeedCount: countNeeds(assessment),
      originalStateVersion: originalState?.stateVersion || null,
      originalAssessmentId: originalAssessment?.assessmentId || null,
      planId: plan?.planId || null,
      reasonCodes: ['targeted_revalidation_completed']
    };
  }
}

export function affectedDomainsForCapability(capabilityId) {
  return [...(CAPABILITY_AFFECTED_DOMAINS[capabilityId] || [])];
}

function ensureSameScope(value, context, label) {
  if (value.organizationId !== context.organizationId) throw new Error(`tenant_scope_violation: ${label}`);
  if (value.projectId !== context.projectId) throw new Error(`project_scope_violation: ${label}`);
}

function countNeeds(assessment = {}) {
  return ['workNow', 'humanAttention', 'blocked', 'deferred', 'followUpRequired', 'alreadyInProgress', 'noActionNeeded']
    .reduce((sum, key) => sum + (Array.isArray(assessment[key]) ? assessment[key].length : 0), 0);
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
