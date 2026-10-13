import { createOperationalNeed } from '../models/operational-assessment.js';

export class IntelligenceNeedDetector {
  detect(state, context) {
    const needs = [];
    const evidence = state.evidenceState;
    const opportunity = state.opportunityState;
    const strategy = state.strategyState;
    const ai = state.aiState;
    let evidenceClassified = false;

    if (isAvailable(evidence) && (evidence.count === 0 || isAged(evidence))) {
      needs.push(need(state, context, 'evidence_refresh', 'evidenceState', 'work_now', ['evidence_missing_or_stale'], evidence));
      evidenceClassified = true;
    } else if (isUnavailable(evidence)) {
      needs.push(need(state, context, 'operational_reconciliation', 'evidenceState', 'blocked', ['evidence_source_unavailable'], evidence, { blockedBy: ['evidenceState'] }));
      evidenceClassified = true;
    }

    if (isAvailable(opportunity) && knownMismatch(opportunity.basisEvidenceStateVersion, evidence?.sourceStateVersion || evidence?.stateVersion)) {
      needs.push(need(state, context, 'opportunity_refresh', 'opportunityState', 'work_now', ['evidence_basis_changed'], opportunity, { prerequisites: ['evidenceState'] }));
    }

    const opportunityBasisChanged = knownMismatch(strategy?.basisOpportunityStateVersion, opportunity?.sourceStateVersion || opportunity?.stateVersion);
    const goalBasisChanged = knownMismatch(strategy?.basisGoalStateVersion, state.projectState?.goalStateVersion);
    if (isAvailable(strategy) && (opportunityBasisChanged || goalBasisChanged)) {
      needs.push(need(state, context, 'strategy_refresh', 'strategyState', 'work_now', [opportunityBasisChanged ? 'opportunity_basis_changed' : 'goal_basis_changed'], strategy, { prerequisites: ['opportunityState', 'projectState'] }));
    }

    if (isAvailable(ai) && (ai.count === 0 || isAged(ai))) {
      needs.push(need(state, context, 'ai_advisory_refresh', 'aiState', 'work_now', ['ai_advisory_missing_or_stale'], ai));
    } else if (isUnavailable(ai)) {
      needs.push(need(state, context, 'ai_advisory_refresh', 'aiState', 'deferred', ['ai_state_unavailable'], ai));
    }

    if (!evidenceClassified && isAvailable(evidence)) {
      needs.push(need(state, context, 'evidence_refresh', 'evidenceState', 'no_action_needed', ['evidence_current'], evidence));
    }
    return needs;
  }
}

export class DecisionActionNeedDetector {
  detect(state, context) {
    const needs = [];
    const decision = state.decisionState;
    const action = state.actionState;

    if (positive(decision?.proposalEvaluationDueCount)) {
      needs.push(need(state, context, 'decision_proposal_evaluation', 'decisionState', 'work_now', ['proposal_evaluation_due'], decision));
    }
    if (hasStatus(decision, ['proposed', 'under_review', 'pending_review']) || positive(decision?.humanReviewRequiredCount)) {
      needs.push(need(state, context, 'decision_human_review', 'decisionState', 'human_attention', ['decision_requires_human_authority'], decision));
    }
    if (positive(action?.acceptedDecisionWithoutActionCount) || positive(decision?.acceptedWithoutActionCount)) {
      needs.push(need(state, context, 'action_generation', 'actionState', 'work_now', ['accepted_decision_without_action'], action, { prerequisites: ['accepted_decision'] }));
    }
    if (positive(action?.needsRevalidationCount)) {
      needs.push(need(state, context, 'action_revalidation', 'actionState', 'work_now', ['action_revalidation_required'], action));
    }
    if (positive(action?.humanReviewRequiredCount) || hasStatus(action, ['review_required', 'needs_human_review'])) {
      needs.push(need(state, context, 'action_human_review', 'actionState', 'human_attention', ['action_requires_human_review'], action));
    }
    if (positive(action?.taskConversionReadyCount) || hasStatus(action, ['ready_for_task_conversion'])) {
      needs.push(need(state, context, 'task_conversion_review', 'actionState', 'human_attention', ['task_conversion_requires_explicit_review'], action));
    }
    if (positive(action?.blockedByDecisionAuthorityCount)) {
      needs.push(need(state, context, 'action_generation', 'actionState', 'blocked', ['decision_authority_missing'], action, { blockedBy: ['decisionState'] }));
    }
    if (positive(action?.activeEquivalentCount)) {
      needs.push(need(state, context, 'action_generation', 'actionState', 'already_in_progress', ['equivalent_action_already_active'], action));
    }
    return needs;
  }
}

export class ExecutionOutcomeNeedDetector {
  detect(state, context) {
    const needs = [];
    const approval = state.approvalState;
    const execution = state.executionState;
    const verification = state.verificationState;
    const change = state.changeState;
    const impact = state.impactState;
    const learning = state.learningState;

    if (hasStatus(approval, ['pending', 'waiting_approval', 'review_required']) || positive(approval?.attentionRequiredCount)) {
      needs.push(need(state, context, 'approval_attention', 'approvalState', 'human_attention', ['approval_requires_human_attention'], approval));
    }
    if (positive(verification?.assessmentDueCount)) {
      needs.push(need(state, context, 'verification_assessment', 'verificationState', 'work_now', ['verification_assessment_due'], verification, { prerequisites: ['executionState'] }));
    }
    if (positive(verification?.reviewRequiredCount) || hasStatus(verification, ['review_required', 'ambiguous'])) {
      needs.push(need(state, context, 'verification_review', 'verificationState', 'human_attention', ['verification_requires_review'], verification));
    }
    if (positive(change?.qualificationPendingCount)) {
      needs.push(need(state, context, 'change_qualification', 'changeState', 'work_now', ['change_qualification_pending'], change, { prerequisites: ['verificationState'] }));
    }
    if (positive(impact?.observationNotMatureCount)) {
      needs.push(need(state, context, 'impact_observation', 'impactState', 'deferred', ['impact_window_not_mature'], impact, { timing: timingFacts(impact) }));
      needs.push(need(state, context, 'impact_observation', 'impactState', 'follow_up_required', ['impact_future_observation_required'], impact, { timing: timingFacts(impact) }));
    }
    if (positive(impact?.ambiguousObservationCount) || hasStatus(impact, ['ambiguous', 'review_required'])) {
      needs.push(need(state, context, 'impact_review', 'impactState', 'human_attention', ['impact_requires_review_without_causation'], impact));
    }
    if (positive(learning?.refreshAvailableCount) || isAged(learning)) {
      needs.push(need(state, context, 'learning_refresh', 'learningState', 'work_now', ['learning_refresh_supported_by_state'], learning));
    }
    if (positive(execution?.activeEquivalentCount) || hasStatus(execution, ['running', 'in_progress'])) {
      needs.push(need(state, context, 'verification_assessment', 'executionState', 'already_in_progress', ['equivalent_execution_active'], execution));
    }
    return needs;
  }
}

export class ReportingNeedDetector {
  detect(state, context) {
    const reporting = state.reportingState;
    if (!reporting) return [];
    if (isAvailable(reporting) && (reporting.count === 0 || isAged(reporting) || reporting.affected === true)) {
      return [need(state, context, 'reporting_refresh', 'reportingState', 'work_now', ['reporting_refresh_supported_by_state'], reporting)];
    }
    if (isUnavailable(reporting)) {
      return [need(state, context, 'reporting_refresh', 'reportingState', 'deferred', ['reporting_state_unavailable'], reporting)];
    }
    return [];
  }
}

export function createOperationalNeedDetectors() {
  return Object.freeze([
    new IntelligenceNeedDetector(),
    new DecisionActionNeedDetector(),
    new ExecutionOutcomeNeedDetector(),
    new ReportingNeedDetector()
  ]);
}

function need(state, context, needType, sourceDomain, classification, reasonCodes, sourceState, extra = {}) {
  return createOperationalNeed({
    organizationId: state.organizationId,
    projectId: state.projectId,
    needType,
    sourceDomain,
    sourceRefs: boundedSourceRefs(sourceState, context.policy.maxRefsPerNeed),
    classification,
    reasonCodes,
    prerequisites: extra.prerequisites || [],
    blockedBy: extra.blockedBy || [],
    freshnessState: sourceState?.freshness?.state || 'unknown',
    detectedAt: context.detectedAt,
    sourceStateVersion: sourceState?.sourceStateVersion || sourceState?.stateVersion || state.stateVersion,
    policyVersion: context.policy.policyVersion,
    timing: extra.timing || null,
    facts: {
      count: sourceState?.count,
      availability: sourceState?.availability,
      ...extra.facts
    }
  });
}

function boundedSourceRefs(sourceState, max) {
  return Array.isArray(sourceState?.refs) ? sourceState.refs.slice(0, max) : [];
}

function isAvailable(sourceState) {
  return sourceState?.availability === 'available';
}

function isUnavailable(sourceState) {
  return sourceState?.availability === 'unavailable';
}

function isAged(sourceState) {
  return ['aging', 'stale'].includes(sourceState?.freshness?.state);
}

function positive(value) {
  return Number(value || 0) > 0;
}

function hasStatus(sourceState, statuses) {
  const counts = sourceState?.countsByStatus || {};
  return statuses.some((status) => Number(counts[status] || 0) > 0);
}

function knownMismatch(left, right) {
  return Boolean(left && right && left !== right);
}

function timingFacts(sourceState) {
  if (!sourceState?.nextEligibleAt && !sourceState?.maturesAt) return null;
  return {
    nextEligibleAt: sourceState.nextEligibleAt || null,
    maturesAt: sourceState.maturesAt || null
  };
}
