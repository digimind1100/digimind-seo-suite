import { HumanAttentionProjectionService } from './human-attention-projection-service.js';

export const DEFAULT_SEO_OPERATIONS_READ_MODEL_POLICY = Object.freeze({
  maxQueueItems: 25,
  maxRuns: 50,
  maxRefs: 5,
  maxWarnings: 10,
  maxErrors: 5,
  staleAfterHours: 24
});

const ACTIVE_RUN_STATUSES = Object.freeze(['pending', 'running']);
const FAILED_RUN_STATUSES = Object.freeze(['failed', 'cancelled']);
const DECISION_REVIEW_STATUSES = Object.freeze(['proposed', 'under_review', 'deferred']);
const ACTION_REVIEW_STATES = Object.freeze(['proposed', 'ready_for_task', 'stale']);
const VERIFICATION_OPEN_STATUSES = Object.freeze(['planned', 'pending', 'failed', 'inconclusive']);
const IMPACT_OPEN_STATUSES = Object.freeze(['waiting_for_data', 'completed_with_partial_evidence']);

export class SeoOperationsReadModelService {
  constructor({
    projectService,
    accessControlService,
    stateBuilder,
    assessmentService,
    attentionProjectionService,
    operationalRunService,
    jobService,
    approvalService,
    decisionActionService,
    impactService,
    clock = { now: () => new Date() },
    policy = {}
  } = {}) {
    this.projectService = projectService;
    this.accessControlService = accessControlService;
    this.stateBuilder = stateBuilder;
    this.assessmentService = assessmentService;
    this.attentionProjectionService = attentionProjectionService || new HumanAttentionProjectionService({ clock });
    this.operationalRunService = operationalRunService;
    this.jobService = jobService;
    this.approvalService = approvalService;
    this.decisionActionService = decisionActionService;
    this.impactService = impactService;
    this.clock = clock;
    this.policy = { ...DEFAULT_SEO_OPERATIONS_READ_MODEL_POLICY, ...policy };
  }

  async operationsOverview(context = {}, options = {}) {
    const snapshot = await this.snapshot(context);
    const runs = await this.controlRuns(context, options);
    const latestRun = runs[0] || null;
    return {
      organizationId: context.organizationId,
      projectId: context.projectId,
      generatedAt: iso(this.clock.now()),
      projectEligibility: projectEligibility(snapshot.state.projectState),
      operationalHealth: deriveHealth(snapshot.state, latestRun),
      latestRun,
      stateFreshness: snapshot.state.sourceFreshness,
      unavailableSources: snapshot.state.unavailableSources,
      attentionCounts: {
        humanAttention: snapshot.assessment.humanAttention.length,
        blocked: snapshot.assessment.blocked.length,
        deferred: snapshot.assessment.deferred.length,
        followUpRequired: snapshot.assessment.followUpRequired.length
      },
      pendingFollowUps: await this.pendingFollowUps(context, options),
      reconciliationNeeds: this.reconciliationNeeds(snapshot.assessment, latestRun),
      sourceStates: sourceStateSummary(snapshot.state),
      seoPerformanceSuccessImplied: false
    };
  }

  async decisionReviewQueue(context = {}, options = {}) {
    await this.authorize(context);
    const result = await this.decisionActionService?.listDecisions?.(context, {}) || { decisions: [] };
    const decisions = result.decisions || [];
    ensureScoped(decisions, context, 'decision');
    return queueResponse(context, decisions
      .filter((decision) => DECISION_REVIEW_STATUSES.includes(decision.status))
      .sort(byNewestThenId)
      .map((decision) => ({
        id: decision.id,
        title: decision.title,
        state: decision.status,
        decisionType: decision.decisionType,
        authoritativeWorkflow: 'decision_review',
        requiredPermission: 'update_project',
        reasonCodes: decision.rationale?.deterministicReasons || [],
        sourceReferences: boundRefs([...(decision.provenance?.evidenceReferences || []), ...(decision.provenance?.opportunityReferences || []), ...(decision.provenance?.strategyRecommendationReferences || []), ...(decision.provenance?.learningReferences || [])], this.policy.maxRefs),
        evidenceState: decision.evidenceState,
        createdAt: decision.createdAt,
        updatedAt: decision.updatedAt
      })), options, this.policy);
  }

  async actionReviewQueue(context = {}, options = {}) {
    await this.authorize(context);
    const [actionsResult, assessmentsResult] = await Promise.all([
      this.decisionActionService?.listActionCandidates?.(context, {}) || { actionCandidates: [] },
      this.decisionActionService?.listProgressionAssessments?.(context, {}) || { assessments: [] }
    ]);
    const actions = actionsResult.actionCandidates || [];
    const assessments = assessmentsResult.assessments || [];
    ensureScoped(actions, context, 'action');
    ensureScoped(assessments, context, 'progression assessment');
    const latestAssessmentByAction = latestBy(assessments, 'actionCandidateId', 'evaluatedAt');
    return queueResponse(context, actions
      .filter((action) => ACTION_REVIEW_STATES.includes(action.lifecycleState) || action.freshness === 'stale')
      .sort(byNewestThenId)
      .map((action) => ({
        id: action.id,
        decisionId: action.decisionId,
        title: action.title,
        state: action.lifecycleState,
        freshness: action.freshness,
        actionType: action.actionType,
        authoritativeWorkflow: action.lifecycleState === 'ready_for_task' ? 'task_conversion_review' : 'action_review',
        requiredPermission: 'update_project',
        taskConversionAuthorized: false,
        executionApprovalGranted: false,
        sourceReferences: boundRefs(action.evidenceReferences || [], this.policy.maxRefs),
        blockers: latestAssessmentByAction.get(action.id)?.blockers || [],
        warnings: latestAssessmentByAction.get(action.id)?.warnings || [],
        createdAt: action.createdAt,
        updatedAt: action.updatedAt
      })), options, this.policy);
  }

  async approvalAttentionQueue(context = {}, options = {}) {
    await this.authorize(context);
    const result = await this.approvalService?.listApprovalRequests?.({ organizationId: context.organizationId, projectId: context.projectId }) || { requests: [] };
    const approvals = result.requests || [];
    ensureScoped(approvals, context, 'approval');
    return queueResponse(context, approvals
      .filter((approval) => approval.status === 'pending')
      .sort(byNewestThenId)
      .map((approval) => ({
        id: approval.id,
        state: approval.status,
        actionType: approval.actionType,
        title: approval.title,
        authoritativeWorkflow: 'approval_attention',
        requiredPermission: approval.requiredPermission,
        mutationAvailableHere: false,
        sourceReferences: boundRefs([{ id: approval.id, type: 'approval', organizationId: approval.organizationId, projectId: approval.projectId, status: approval.status }], this.policy.maxRefs),
        createdAt: approval.createdAt,
        updatedAt: approval.updatedAt
      })), options, this.policy);
  }

  async verificationQueue(context = {}, options = {}) {
    await this.authorize(context);
    const [actionsResult, plansResult, verificationsResult] = await Promise.all([
      this.decisionActionService?.listActionCandidates?.(context, {}) || { actionCandidates: [] },
      this.decisionActionService?.listVerificationPlans?.(context, {}) || { verificationPlans: [] },
      this.decisionActionService?.listVerifications?.(context, {}) || { verifications: [] }
    ]);
    const actions = actionsResult.actionCandidates || [];
    const plans = plansResult.verificationPlans || [];
    const verifications = verificationsResult.verifications || [];
    ensureScoped([...actions, ...plans, ...verifications], context, 'verification');
    const actionById = new Map(actions.map((action) => [action.id, action]));
    const completedPlanIds = new Set(verifications.filter((verification) => verification.status === 'completed').map((verification) => verification.verificationPlanId));
    const items = [
      ...plans.filter((plan) => plan.status === 'active' && !completedPlanIds.has(plan.id)).map((plan) => ({
        id: plan.id,
        actionCandidateId: plan.actionCandidateId,
        title: actionById.get(plan.actionCandidateId)?.title || 'Verification required',
        state: 'planned',
        authoritativeWorkflow: 'verification_assessment',
        requiredPermission: 'update_project',
        followUpTiming: plan.observationWindow || {},
        sourceReferences: boundRefs([{ id: plan.actionCandidateId, type: 'action_candidate', organizationId: context.organizationId, projectId: context.projectId }], this.policy.maxRefs),
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt
      })),
      ...verifications.filter((verification) => VERIFICATION_OPEN_STATUSES.includes(verification.status)).map((verification) => ({
        id: verification.id,
        actionCandidateId: verification.actionCandidateId,
        verificationPlanId: verification.verificationPlanId,
        state: verification.status,
        authoritativeWorkflow: 'verification_review',
        requiredPermission: 'update_project',
        unresolvedFindings: boundRefs(verification.observations || [], this.policy.maxRefs),
        sourceReferences: boundRefs([{ id: verification.actionCandidateId, type: 'action_candidate', organizationId: context.organizationId, projectId: context.projectId }], this.policy.maxRefs),
        createdAt: verification.createdAt,
        updatedAt: verification.updatedAt
      }))
    ];
    return queueResponse(context, items.sort(byNewestThenId), options, this.policy);
  }

  async impactObservationQueue(context = {}, options = {}) {
    await this.authorize(context);
    const observations = await this.impactService?.listObservations?.(context, { limit: boundedLimit(options, this.policy) }) || [];
    ensureScoped(observations, context, 'impact observation');
    return queueResponse(context, observations
      .filter((observation) => IMPACT_OPEN_STATUSES.includes(observation.status) || observation.evidenceStatus === 'immature')
      .sort(byNewestThenId)
      .map((observation) => ({
        id: observation.id,
        changeId: observation.changeId,
        state: observation.status,
        evidenceStatus: observation.evidenceStatus,
        impactDirection: observation.impactDirection,
        temporalAssociation: observation.temporalAssociation,
        causalAttribution: observation.causalAttribution || 'not_established',
        causationClaimed: false,
        authoritativeWorkflow: observation.status === 'waiting_for_data' ? 'impact_observation' : 'impact_review',
        requiredPermission: 'view_project',
        sourceReferences: boundRefs([{ id: observation.changeId, type: 'seo_change', organizationId: context.organizationId, projectId: context.projectId }], this.policy.maxRefs),
        observedAt: observation.observedAt,
        createdAt: observation.createdAt,
        updatedAt: observation.updatedAt
      })), options, this.policy);
  }

  async operationalRunsView(context = {}, options = {}) {
    await this.authorize(context);
    return queueResponse(context, await this.controlRuns(context, options), options, { ...this.policy, maxQueueItems: this.policy.maxRuns });
  }

  async operationalHealthView(context = {}, options = {}) {
    const snapshot = await this.snapshot(context);
    const runs = await this.controlRuns(context, options);
    const latestRun = runs[0] || null;
    return {
      organizationId: context.organizationId,
      projectId: context.projectId,
      generatedAt: iso(this.clock.now()),
      operationalHealth: deriveHealth(snapshot.state, latestRun),
      healthIsSeoPerformance: false,
      sourceAvailability: sourceAvailability(snapshot.state),
      unavailableSources: snapshot.state.unavailableSources,
      staleSources: staleSources(snapshot.state, this.clock.now(), this.policy.staleAfterHours),
      unknownSources: unknownSources(snapshot.state),
      failures: latestRun?.status === 'failed' ? latestRun.errors : [],
      coordinationHealth: {
        activeRuns: runs.filter((run) => ACTIVE_RUN_STATUSES.includes(run.status)).length,
        failedRuns: runs.filter((run) => FAILED_RUN_STATUSES.includes(run.status)).length,
        humanGated: snapshot.assessment.humanAttention.length > 0,
        operationalFailure: latestRun?.status === 'failed'
      },
      followUpStatus: await this.pendingFollowUps(context, options)
    };
  }

  async attentionQueue(context = {}, options = {}) {
    const snapshot = await this.snapshot(context);
    return queueResponse(context, snapshot.attentionItems.map((item) => ({
      attentionId: item.attentionId,
      attentionType: item.attentionType,
      sourceDomain: item.sourceDomain,
      sourceRefs: boundRefs(item.sourceRefs || [], this.policy.maxRefs),
      reasonCodes: item.reasonCodes || [],
      urgency: item.urgency,
      authoritativeWorkflow: item.authoritativeWorkflow,
      requiredPermission: item.requiredPermission,
      humanGated: true,
      firstObservedAt: item.firstObservedAt,
      lastObservedAt: item.lastObservedAt
    })), options, this.policy);
  }

  async snapshot(context = {}) {
    await this.authorize(context);
    const state = this.stateBuilder?.build ? await this.stateBuilder.build(context) : unavailableState(context, this.clock.now());
    ensureStateScope(state, context);
    const assessment = this.assessmentService?.assess ? this.assessmentService.assess(state) : emptyAssessment(context, state, this.clock.now());
    ensureAssessmentScope(assessment, context);
    const attention = this.attentionProjectionService.project({ context, assessment, results: [] });
    ensureScoped(attention.items || [], context, 'attention');
    return { state, assessment, attentionItems: attention.items || [] };
  }

  async controlRuns(context = {}, options = {}) {
    await this.authorize(context);
    const runs = await this.operationalRunService?.listRuns?.({ organizationId: context.organizationId, projectId: context.projectId, runType: 'seo_operations_control' }) || [];
    ensureScoped(runs, context, 'operational run');
    return runs.sort(byNewestThenId).slice(0, boundedLimit(options, { ...this.policy, maxQueueItems: this.policy.maxRuns })).map((run) => ({
      id: run.id,
      organizationId: run.organizationId,
      projectId: run.projectId,
      runType: run.runType,
      scopeKey: run.scopeKey,
      status: run.status,
      currentStage: run.currentStage,
      stageProgress: stageProgress(run.stages),
      outcomes: boundRefs(run.metadata?.controlPlane?.resultSummaries || [], this.policy.maxRefs),
      warnings: (run.warnings || []).slice(0, this.policy.maxWarnings),
      errors: (run.errors || []).slice(0, this.policy.maxErrors),
      reconciliationIndicators: boundRefs(run.metadata?.controlPlane?.reconciliationSummaries || [], this.policy.maxRefs),
      metrics: run.metrics || {},
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt,
      seoPerformanceSuccessImplied: false
    }));
  }

  async pendingFollowUps(context = {}, options = {}) {
    const jobs = await this.jobService?.listJobs?.({ jobType: 'seo_operations_evaluation' }, context) || { jobs: [] };
    const scoped = (jobs.jobs || []).filter((job) => job.organizationId === context.organizationId && job.projectId === context.projectId);
    return {
      availability: this.jobService?.listJobs ? 'available' : 'unknown',
      count: scoped.filter((job) => !['completed', 'failed', 'cancelled'].includes(job.status)).length,
      items: scoped
        .filter((job) => !['completed', 'failed', 'cancelled'].includes(job.status))
        .sort(byNewestThenId)
        .slice(0, boundedLimit(options, this.policy))
        .map((job) => ({
          id: job.id,
          state: job.status,
          followUpType: job.payload?.followUpType || null,
          dueAt: job.scheduledFor || job.availableAt || null,
          reasonCodes: job.payload?.reasonCodes || [],
          sourceRunId: job.payload?.sourceRunId || null
        }))
    };
  }

  reconciliationNeeds(assessment, latestRun) {
    const assessmentNeeds = (assessment.followUpRequired || []).filter((need) => need.needType === 'operational_reconciliation');
    const runSummaries = latestRun?.reconciliationIndicators || [];
    return {
      count: assessmentNeeds.length + runSummaries.length,
      items: [
        ...assessmentNeeds.map((need) => ({ id: need.needId, state: 'required', reasonCodes: need.reasonCodes || [], sourceRefs: need.sourceRefs || [] })),
        ...runSummaries.map((item) => ({ ...item, state: item.state || 'required' }))
      ].slice(0, this.policy.maxQueueItems)
    };
  }

  async authorize(context = {}) {
    if (!context.organizationId || !context.projectId) throw new Error('tenant_context_required');
    if (!context.system && !this.accessControlService?.hasPermission(context.role, 'seo_operations.read')) throw new Error('forbidden');
    if (this.projectService?.findProjectById) {
      const project = await this.projectService.findProjectById(context.projectId);
      if (!project || project.organizationId !== context.organizationId) throw new Error('project_not_found');
    }
    return true;
  }
}

function queueResponse(context, items, options, policy) {
  const limit = boundedLimit(options, policy);
  const offset = Math.max(Number(options.offset || 0), 0);
  return {
    organizationId: context.organizationId,
    projectId: context.projectId,
    items: items.slice(offset, offset + limit),
    page: { limit, offset, count: Math.max(Math.min(items.length - offset, limit), 0), totalKnown: items.length, hasMore: offset + limit < items.length }
  };
}

function boundedLimit(options = {}, policy = DEFAULT_SEO_OPERATIONS_READ_MODEL_POLICY) {
  return Math.min(Math.max(Number(options.limit || policy.maxQueueItems || 25), 1), policy.maxQueueItems || 25);
}

function projectEligibility(projectState = {}) {
  if (projectState.availability === 'unavailable') return { state: 'unavailable', reasonCodes: projectState.reasonCodes || [] };
  if (projectState.availability === 'unknown') return { state: 'unknown', reasonCodes: projectState.reasonCodes || [] };
  return { state: projectState.status === 'active' || !projectState.status ? 'eligible' : 'ineligible', projectStatus: projectState.status || 'unknown' };
}

function deriveHealth(state, latestRun) {
  if (latestRun?.status === 'failed') return 'attention';
  if (latestRun?.status === 'running') return 'healthy';
  return state.operationalHealth || 'unknown';
}

function sourceStateSummary(state) {
  return Object.fromEntries(Object.entries(sourceAvailability(state)).map(([key, availability]) => [key, { availability, freshness: state[key]?.freshness?.state || 'unknown', count: state[key]?.count ?? null }]));
}

function sourceAvailability(state) {
  return Object.fromEntries(Object.keys(state.sourceFreshness || {}).map((key) => [key, state[key]?.availability || 'unknown']));
}

function unknownSources(state) {
  return Object.keys(state.sourceFreshness || {}).filter((key) => state[key]?.availability === 'unknown');
}

function staleSources(state, now, staleAfterHours) {
  const cutoff = new Date(iso(now)).getTime() - (Number(staleAfterHours) * 60 * 60 * 1000);
  return Object.keys(state.sourceFreshness || {}).filter((key) => {
    const freshness = state[key]?.freshness || {};
    if (freshness.state === 'stale') return true;
    if (!freshness.observedAt) return false;
    return new Date(freshness.observedAt).getTime() < cutoff;
  });
}

function stageProgress(stages = {}) {
  return Object.values(stages).map((stage) => ({
    stage: stage.stage,
    status: stage.status,
    startedAt: stage.startedAt,
    completedAt: stage.completedAt,
    warnings: (stage.warnings || []).slice(0, 3),
    errors: (stage.errors || []).slice(0, 2)
  }));
}

function latestBy(items, idField, timeField) {
  const map = new Map();
  for (const item of items || []) {
    const current = map.get(item[idField]);
    if (!current || new Date(item[timeField] || item.updatedAt || item.createdAt || 0) > new Date(current[timeField] || current.updatedAt || current.createdAt || 0)) map.set(item[idField], item);
  }
  return map;
}

function byNewestThenId(a, b) {
  const left = new Date(a.updatedAt || a.createdAt || a.completedAt || a.startedAt || a.observedAt || 0).getTime();
  const right = new Date(b.updatedAt || b.createdAt || b.completedAt || b.startedAt || b.observedAt || 0).getTime();
  return right - left || String(a.id || a.attentionId || '').localeCompare(String(b.id || b.attentionId || ''));
}

function boundRefs(refs = [], max = 5) {
  return (Array.isArray(refs) ? refs : []).slice(0, max).map((ref) => ({
    id: ref.id || ref.referenceId || ref.sourceRunId || ref.resultId || null,
    type: ref.type || ref.referenceType || ref.sourceType || null,
    organizationId: ref.organizationId || null,
    projectId: ref.projectId || null,
    status: ref.status || ref.state || null
  })).map((ref) => Object.fromEntries(Object.entries(ref).filter(([, value]) => value !== null && value !== undefined)));
}

function ensureScoped(items = [], context, label) {
  for (const item of items || []) {
    if (item.organizationId && item.organizationId !== context.organizationId) throw new Error(`tenant_scope_violation: ${label}`);
    if (item.projectId && item.projectId !== context.projectId) throw new Error(`project_scope_violation: ${label}`);
  }
}

function ensureStateScope(state, context) {
  if (state.organizationId !== context.organizationId) throw new Error('tenant_scope_violation: read model state');
  if (state.projectId !== context.projectId) throw new Error('project_scope_violation: read model state');
}

function ensureAssessmentScope(assessment, context) {
  if (assessment.organizationId !== context.organizationId) throw new Error('tenant_scope_violation: read model assessment');
  if (assessment.projectId !== context.projectId) throw new Error('project_scope_violation: read model assessment');
}

function unavailableState(context, now) {
  return { organizationId: context.organizationId, projectId: context.projectId, capturedAt: iso(now), operationalHealth: 'unknown', sourceFreshness: {}, unavailableSources: ['projectOperationalState'], projectState: { availability: 'unavailable', freshness: { state: 'unknown' } } };
}

function emptyAssessment(context, state, now) {
  return { organizationId: context.organizationId, projectId: context.projectId, assessmentId: 'assessment_unavailable', stateVersion: state.stateVersion || 'unknown', stateCapturedAt: state.capturedAt, assessedAt: iso(now), humanAttention: [], workNow: [], blocked: [], deferred: [], followUpRequired: [], alreadyInProgress: [], noActionNeeded: [] };
}

function iso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
