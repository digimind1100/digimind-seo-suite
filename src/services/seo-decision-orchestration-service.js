import {
  ACTION_TYPE_DEFINITIONS,
  actionFingerprint,
  canTransitionAction,
  canTransitionDecision,
  createActionCandidate,
  createActionConflict,
  createActionDependency,
  createActionVerification,
  createProgressionAssessment,
  createSeoDecision,
  createVerificationPlan,
  proposalFingerprint,
  stableHash
} from '../models/seo-decision-orchestration.js';
import {
  ActionCandidateRepository,
  ActionConflictRepository,
  ActionDependencyRepository,
  ActionProgressionAssessmentRepository,
  ActionVerificationRepository,
  SeoDecisionRepository,
  VerificationPlanRepository
} from '../data/seo-decision-orchestration-repositories.js';
import { AccessControlService } from './access-control-service.js';
import { TaskService } from './task-service.js';
import { createAuditEventFromContext } from './audit-event-factory.js';

const POLICY_VERSIONS = {
  decisionAuthority: 'decision-authority-v1',
  actionProgression: 'action-progression-v1',
  taskConversion: 'task-conversion-v1',
  changeQualification: 'change-qualification-v1',
  aiAdvisoryOnly: 'ai-advisory-only-v1'
};

const ACTION_TASK_CATEGORY = {
  technical_fix: 'optimization',
  content_update: 'content',
  content_create: 'content',
  internal_link: 'optimization',
  metadata_update: 'optimization',
  canonical_change: 'external_api_action',
  redirect_change: 'external_api_action',
  sitemap_change: 'external_api_action',
  robots_change: 'external_api_action',
  backlink_outreach: 'outreach',
  guest_post: 'guest_post',
  resource_page_outreach: 'outreach',
  directory_submission: 'directory_submission',
  performance_investigation: 'optimization',
  data_collection: 'discovery',
  monitoring: 'monitoring',
  reporting: 'reporting'
};

export class SeoDecisionActionOrchestrationService {
  constructor({ repositories = {}, taskService, accessControlService, auditService, domainEventService, impactService, clock } = {}) {
    this.decisionRepository = repositories.decisionRepository || repositories.seoDecisions || new SeoDecisionRepository();
    this.actionRepository = repositories.actionRepository || repositories.actionCandidates || new ActionCandidateRepository();
    this.dependencyRepository = repositories.dependencyRepository || repositories.actionDependencies || new ActionDependencyRepository();
    this.conflictRepository = repositories.conflictRepository || repositories.actionConflicts || new ActionConflictRepository();
    this.verificationPlanRepository = repositories.verificationPlanRepository || repositories.actionVerificationPlans || new VerificationPlanRepository();
    this.verificationRepository = repositories.verificationRepository || repositories.actionVerifications || new ActionVerificationRepository();
    this.assessmentRepository = repositories.assessmentRepository || repositories.actionProgressionAssessments || new ActionProgressionAssessmentRepository();
    this.taskService = taskService || new TaskService();
    this.accessControlService = accessControlService || new AccessControlService();
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
    this.impactService = impactService || null;
    this.clock = clock || { isoNow: () => new Date().toISOString() };
  }

  async proposeDecision(context = {}, input = {}) {
    this.assertScope(context, input);
    const evidence = evidenceSummary(input.provenance || {}, input.evidenceState || {});
    if (evidence.aiOnly) throw new OrchestrationDomainError('insufficient_evidence', 'AI-only references cannot satisfy primary evidence.');
    if (!evidence.hasPrimaryEvidence) throw new OrchestrationDomainError('insufficient_evidence', 'No primary evidence is available for an actionable decision.');
    const fingerprint = proposalFingerprint({ ...input, organizationId: context.organizationId, projectId: context.projectId });
    const existing = await this.decisionRepository.findByProposalFingerprint({ organizationId: context.organizationId, projectId: context.projectId, proposalFingerprint: fingerprint });
    if (existing) return { success: true, decision: existing, duplicateProposal: true, disposition: 'reused_existing_proposal' };
    const decision = await this.decisionRepository.create(createSeoDecision({
      ...input,
      organizationId: context.organizationId,
      projectId: context.projectId,
      status: 'proposed',
      createdBy: context.userId || input.createdBy || 'system',
      metadata: { ...(input.metadata || {}), proposalFingerprint: fingerprint, systemAutoAccepted: false, aiAuthorityGranted: false, history: [{ eventType: 'decision_proposed', actorType: context.actorType || 'system', actorUserId: context.userId || '', at: this.isoNow() }] }
    }));
    await this.audit(context, 'seo_decision_proposed', 'seo_decision', decision.id, { decisionType: decision.decisionType });
    await this.event(context, 'seo_decision_proposed', 'seo_decision', decision.id, { decisionType: decision.decisionType });
    return { success: true, decision, duplicateProposal: false, disposition: 'created' };
  }

  async reviewDecision(decisionId, context = {}) {
    const decision = await this.requireDecision(decisionId, context);
    this.requireHuman(context, 'update_project');
    const updated = await this.transitionDecision(decision.id, 'under_review', context, { reviewedBy: context.userId || '', reviewedAt: this.isoNow() });
    return { success: true, decision: updated };
  }

  async acceptDecision(decisionId, context = {}) {
    const decision = await this.requireDecision(decisionId, context);
    this.requireHuman(context, 'update_project');
    if (decision.status === 'proposed') {
      await this.transitionDecision(decision.id, 'under_review', context, { reviewedBy: context.userId || '', reviewedAt: this.isoNow() });
    }
    const reviewed = await this.requireDecision(decisionId, context);
    const accepted = await this.transitionDecision(reviewed.id, 'accepted', context, { reviewedBy: reviewed.reviewedBy || context.userId || '', reviewedAt: reviewed.reviewedAt || this.isoNow(), acceptedAt: this.isoNow() });
    await this.event(context, 'seo_decision_accepted', 'seo_decision', accepted.id, { taskCreatedAutomatically: false });
    return { success: true, decision: accepted, taskCreatedAutomatically: false, aiAuthorityGranted: false };
  }

  async deferDecision(decisionId, context = {}, { deferredUntil = '', reason = '' } = {}) {
    this.requireHuman(context, 'update_project');
    const decision = await this.requireDecision(decisionId, context);
    const updated = await this.transitionDecision(decision.id, 'deferred', context, { deferredUntil, metadata: { ...decision.metadata, deferReason: reason } });
    return { success: true, decision: updated };
  }

  async rejectDecision(decisionId, context = {}, { reason = '' } = {}) {
    this.requireHuman(context, 'update_project');
    const decision = await this.requireDecision(decisionId, context);
    const updated = await this.transitionDecision(decision.id, 'rejected', context, { metadata: { ...decision.metadata, rejectionReason: reason } });
    return { success: true, decision: updated };
  }

  async cancelDecision(decisionId, context = {}, { reason = '' } = {}) {
    this.requireHuman(context, 'update_project');
    const decision = await this.requireDecision(decisionId, context);
    const updated = await this.transitionDecision(decision.id, 'cancelled', context, { cancellationReason: reason });
    return { success: true, decision: updated };
  }

  async createActionCandidate(decisionId, context = {}, input = {}) {
    const decision = await this.requireDecision(decisionId, context);
    this.assertScope(context, input);
    const fingerprint = actionFingerprint({ ...input, organizationId: context.organizationId, projectId: context.projectId, decisionId: decision.id });
    const existing = await this.actionRepository.findEquivalent({ organizationId: context.organizationId, projectId: context.projectId, actionFingerprint: fingerprint });
    if (existing) return { success: true, actionCandidate: existing, duplicateAction: true };
    const action = await this.actionRepository.create(createActionCandidate({
      ...input,
      organizationId: context.organizationId,
      projectId: context.projectId,
      decisionId: decision.id,
      lifecycleState: input.lifecycleState || 'proposed',
      metadata: { ...(input.metadata || {}), actionFingerprint, actionBoundary: 'business_action_only' }
    }));
    await this.decisionRepository.update(decision.id, { actionCandidateIds: [...new Set([...(decision.actionCandidateIds || []), action.id])] });
    await this.audit(context, 'action_candidate_created', 'action_candidate', action.id, { actionType: action.actionType });
    return { success: true, actionCandidate: action, duplicateAction: false };
  }

  async updateActionMaterialParameters(actionCandidateId, context = {}, parameters = {}) {
    const action = await this.requireAction(actionCandidateId, context);
    const updated = await this.actionRepository.update(action.id, {
      parameters,
      actionVersion: Number(action.actionVersion) + 1,
      lifecycleState: canTransitionAction(action.lifecycleState, 'stale') ? 'stale' : action.lifecycleState,
      metadata: { ...action.metadata, revalidationRequired: true, approvalReuseInvalidated: true, materialChangeAt: this.isoNow() }
    }, { expectedRecordVersion: action.recordVersion });
    return { success: true, actionCandidate: updated, revalidationRequired: true, staleApprovalReused: false };
  }

  async addDependency(context = {}, input = {}) {
    this.assertScope(context, input);
    const action = await this.requireAction(input.actionCandidateId, context);
    const dependsOn = await this.requireAction(input.dependsOnActionCandidateId, context);
    if (action.projectId !== dependsOn.projectId || action.organizationId !== dependsOn.organizationId) throw new OrchestrationDomainError('project_scope_violation', 'Cross-project dependencies are forbidden.');
    const dependency = createActionDependency({ ...input, organizationId: context.organizationId, projectId: context.projectId });
    const graph = await this.dependenciesWith(dependency, context);
    if (hasCycle(graph)) throw new OrchestrationDomainError('dependency_cycle_detected', 'Action dependency cycle detected.');
    return { success: true, dependency: await this.dependencyRepository.create(dependency) };
  }

  async createConflict(context = {}, input = {}) {
    this.assertScope(context, input);
    for (const actionId of input.actionCandidateIds || []) await this.requireAction(actionId, context);
    const conflict = await this.conflictRepository.create(createActionConflict({ ...input, organizationId: context.organizationId, projectId: context.projectId }));
    return { success: true, conflict };
  }

  async resolveConflict(conflictId, context = {}, resolution = {}) {
    this.requireHuman(context, 'update_project');
    if (!resolution.reason) throw new OrchestrationDomainError('conflict_override_reason_required', 'Conflict resolution requires an explicit reason.');
    const conflict = await this.requireConflict(conflictId, context);
    const entry = { ...resolution, actorUserId: context.userId || '', resolvedAt: this.isoNow(), originalStatus: conflict.status };
    const updated = await this.conflictRepository.update(conflict.id, {
      status: 'resolved',
      resolution: entry,
      resolvedBy: context.userId || '',
      resolvedAt: entry.resolvedAt,
      resolutionHistory: [...(conflict.resolutionHistory || []), entry]
    });
    await this.audit(context, 'action_conflict_resolved', 'action_conflict', conflict.id, { reason: resolution.reason });
    return { success: true, conflict: updated };
  }

  async evaluateActionProgression(actionCandidateId, context = {}, options = {}) {
    const action = await this.requireAction(actionCandidateId, context);
    const decision = await this.requireDecision(action.decisionId, context);
    const dependencies = await this.dependencyRepository.list({ organizationId: context.organizationId, projectId: context.projectId, actionCandidateId: action.id });
    const conflicts = (await this.conflictRepository.list({ organizationId: context.organizationId, projectId: context.projectId })).filter((conflict) => conflict.actionCandidateIds.includes(action.id));
    const blockers = [];
    const warnings = [];
    if (decision.status !== 'accepted') blockers.push(blocker('decision_not_accepted', 'Parent decision has not been accepted by an authorized human.'));
    if (!['sufficient', 'partial'].includes(decision.evidenceState.sufficiency) || decision.evidenceState.supportingEvidenceCount <= 0) blockers.push(blocker('insufficient_evidence', 'Decision evidence is not sufficient.'));
    if (['stale', 'unknown'].includes(decision.evidenceState.freshness) || ['stale', 'unknown', 'superseded'].includes(action.freshness)) blockers.push(blocker(action.freshness === 'superseded' ? 'action_superseded' : 'stale_evidence', 'Material authority is stale, unknown, or superseded.'));
    for (const precondition of action.preconditions) {
      if (precondition.requirementClass === 'hard' && ['failed', 'unknown', 'stale', 'pending'].includes(precondition.status)) blockers.push(blocker(`precondition_${precondition.status}`, precondition.failureReason || precondition.description || 'Hard precondition blocks progression.'));
      if (precondition.requirementClass === 'advisory' && ['failed', 'unknown', 'stale'].includes(precondition.status)) warnings.push(warning(`advisory_precondition_${precondition.status}`, precondition.description || 'Advisory precondition warning.'));
    }
    for (const dependency of dependencies) {
      const parent = await this.requireAction(dependency.dependsOnActionCandidateId, context);
      if (dependency.dependencyClass === 'hard' && !['resolved', 'task_linked'].includes(parent.lifecycleState)) blockers.push(blocker('dependency_incomplete', dependency.reason || 'Hard dependency is incomplete.'));
      if (dependency.dependencyClass === 'advisory' && !['resolved', 'task_linked'].includes(parent.lifecycleState)) warnings.push(warning('advisory_dependency_incomplete', dependency.reason || 'Advisory dependency is incomplete.'));
    }
    for (const conflict of conflicts) {
      if (['open', 'acknowledged'].includes(conflict.status) && conflict.severity !== 'advisory') blockers.push(blocker('action_conflict_unresolved', conflict.reason || 'Blocking action conflict is unresolved.'));
      if (['open', 'acknowledged'].includes(conflict.status) && conflict.severity === 'advisory') warnings.push(warning('advisory_action_conflict', conflict.reason || 'Advisory action conflict is unresolved.'));
    }
    if (options.projectState && options.projectState !== 'active') blockers.push(blocker('project_state_blocks_progression', `Project state is ${options.projectState}.`));
    const assessment = createProgressionAssessment({
      organizationId: context.organizationId,
      projectId: context.projectId,
      actionCandidateId: action.id,
      actionVersion: action.actionVersion,
      progressionAllowed: blockers.length === 0,
      blockers,
      warnings,
      evidenceState: blockers.some((item) => ['insufficient_evidence', 'stale_evidence'].includes(item.code)) ? 'blocked' : 'satisfied',
      preconditionState: blockers.some((item) => item.code.startsWith('precondition_')) ? 'blocked' : warnings.some((item) => item.code.startsWith('advisory_precondition_')) ? 'warnings' : 'satisfied',
      dependencyState: blockers.some((item) => item.code === 'dependency_incomplete') ? 'blocked' : warnings.some((item) => item.code === 'advisory_dependency_incomplete') ? 'warnings' : 'satisfied',
      conflictState: blockers.some((item) => item.code === 'action_conflict_unresolved') ? 'blocked' : warnings.some((item) => item.code === 'advisory_action_conflict') ? 'warnings' : 'satisfied',
      freshnessState: ['current', 'aging'].includes(action.freshness) ? action.freshness : 'blocked',
      authorityState: decision.status === 'accepted' ? 'accepted_decision' : 'blocked',
      projectState: options.projectState || 'active',
      policyVersions: POLICY_VERSIONS
    });
    const saved = await this.assessmentRepository.create(assessment);
    return { success: true, assessment: saved };
  }

  async markReadyForTask(actionCandidateId, context = {}) {
    const assessment = await this.evaluateActionProgression(actionCandidateId, context);
    if (!assessment.assessment.progressionAllowed) throw new OrchestrationDomainError('progression_blocked', 'Action progression is currently blocked.', { blockers: assessment.assessment.blockers });
    const action = await this.requireAction(actionCandidateId, context);
    if (action.lifecycleState === 'ready_for_task') return { success: true, actionCandidate: action, assessment: assessment.assessment };
    if (!canTransitionAction(action.lifecycleState, 'ready_for_task')) throw new OrchestrationDomainError('invalid_action_transition', `Invalid action transition: ${action.lifecycleState} -> ready_for_task`);
    const updated = await this.actionRepository.update(action.id, { lifecycleState: 'ready_for_task' });
    return { success: true, actionCandidate: updated, assessment: assessment.assessment };
  }

  async convertActionToTask(actionCandidateId, context = {}) {
    this.requireHuman(context, 'update_project');
    const action = await this.requireAction(actionCandidateId, context);
    if (action.taskId) {
      const existing = await this.taskService.repository.findById(action.taskId);
      if (existing) return { success: true, actionCandidate: action, task: existing, duplicateTask: true, taskConversionExplicit: true };
    }
    const decision = await this.requireDecision(action.decisionId, context);
    if (decision.status !== 'accepted') throw new OrchestrationDomainError('decision_not_accepted', 'Decision must be accepted before task conversion.');
    const assessment = await this.evaluateActionProgression(action.id, context);
    if (!assessment.assessment.progressionAllowed) throw new OrchestrationDomainError('progression_blocked', 'Action progression is currently blocked.', { blockers: assessment.assessment.blockers });
    const idempotencyKey = taskConversionKey(action, decision);
    const title = `SEO action: ${action.title}`;
    const workflowId = `seo-action:${idempotencyKey}`;
    const existing = await this.taskService.repository.findByProjectAndTitle(context.projectId, title, workflowId);
    const task = existing || (await this.taskService.createTask({
      organizationId: context.organizationId,
      projectId: context.projectId,
      workflowId,
      title,
      description: `${action.description}\nDecision: ${decision.id}\nAction candidate: ${action.id}\nAction type: ${action.actionType}`,
      category: ACTION_TASK_CATEGORY[action.actionType] || 'optimization',
      priority: taskPriority(action.riskClassification),
      assignedRole: 'editor',
      estimatedHours: 1,
      dependencies: [],
      sourceAgent: 'seo_decision_action_orchestration'
    })).task;
    const updated = await this.actionRepository.update(action.id, { taskId: task.id, lifecycleState: 'task_linked', metadata: { ...action.metadata, taskConversionIdempotencyKey: idempotencyKey, convertedBy: context.userId || '', convertedAt: this.isoNow() } });
    await this.audit(context, 'action_converted_to_task', 'action_candidate', action.id, { taskId: task.id, idempotencyKey });
    await this.event(context, 'action_task_linked', 'action_candidate', action.id, { taskId: task.id });
    return { success: true, actionCandidate: updated, task, duplicateTask: Boolean(existing), taskConversionExplicit: true };
  }

  async createVerificationPlan(actionCandidateId, context = {}, input = {}) {
    const action = await this.requireAction(actionCandidateId, context);
    const plan = await this.verificationPlanRepository.create(createVerificationPlan({ ...input, organizationId: context.organizationId, projectId: context.projectId, actionCandidateId: action.id, actionVersion: action.actionVersion }));
    const updated = await this.actionRepository.update(action.id, { verificationPlanId: plan.id });
    return { success: true, verificationPlan: plan, actionCandidate: updated };
  }

  async recordVerification(actionCandidateId, context = {}, input = {}) {
    const action = await this.requireAction(actionCandidateId, context);
    const plan = input.verificationPlanId ? await this.requireVerificationPlan(input.verificationPlanId, context) : action.verificationPlanId ? await this.requireVerificationPlan(action.verificationPlanId, context) : null;
    if (!plan) throw new OrchestrationDomainError('verification_not_due', 'Verification plan is required.');
    const draft = createActionVerification({ ...input, organizationId: context.organizationId, projectId: context.projectId, actionCandidateId: action.id, actionVersion: action.actionVersion, verificationPlanId: plan.id, status: input.status || 'completed', verifiedAt: input.verifiedAt || this.isoNow() });
    const existing = await this.verificationRepository.findByDedupeKey({ organizationId: context.organizationId, projectId: context.projectId, dedupeKey: draft.dedupeKey });
    if (existing) return { success: true, verification: existing, duplicateVerification: true };
    const qualification = this.qualifyChange(action, draft);
    const verification = await this.verificationRepository.create({ ...draft, changeQualification: qualification });
    if (qualification.qualifies && this.impactService?.recordChange) {
      await this.impactService.recordChange({
        title: action.title,
        description: action.description,
        changeType: changeTypeForAction(action.actionType),
        taskId: action.taskId,
        executionRecordId: verification.executionRecordId,
        affectedEntities: affectedEntitiesForAction(action),
        status: 'recorded',
        metadata: { actionCandidateId: action.id, actionVersion: action.actionVersion, verificationId: verification.id }
      }, context);
    }
    return { success: true, verification, duplicateVerification: false, changeQualificationApplied: true, seoChangeCreated: Boolean(qualification.qualifies && this.impactService?.recordChange) };
  }

  qualifyChange(action, verification) {
    const mutating = !['performance_investigation', 'data_collection', 'monitoring', 'reporting'].includes(action.actionType);
    const qualifies = verification.status === 'completed' && mutating && ['reversible_write', 'publication', 'infrastructure_change'].includes(action.sideEffectClass);
    return { policyVersion: POLICY_VERSIONS.changeQualification, qualifies, reason: qualifies ? 'verified_material_seo_change' : 'non_change_or_non_qualifying_action', verificationEqualsImpact: false, automaticSeoChange: false };
  }

  async traceDecision(decisionId, context = {}) {
    const decision = await this.requireDecision(decisionId, context);
    const actions = await this.actionRepository.listByDecision(decision.id, { organizationId: context.organizationId, projectId: context.projectId });
    const assessments = [];
    for (const action of actions) {
      const matches = await this.assessmentRepository.list({ organizationId: context.organizationId, projectId: context.projectId, actionCandidateId: action.id });
      assessments.push(...matches);
    }
    return { decision, actions, assessments, aiAdvisoryOnly: true, downstreamAuthoritativeRecordsDuplicated: false };
  }

  async listDecisions(context = {}, filters = {}) {
    const decisions = await this.decisionRepository.list({ ...filters, organizationId: context.organizationId, projectId: context.projectId });
    return { success: true, decisions };
  }

  async listActionCandidates(context = {}, filters = {}) {
    const actionCandidates = await this.actionRepository.list({ ...filters, organizationId: context.organizationId, projectId: context.projectId });
    return { success: true, actionCandidates };
  }

  async listVerificationPlans(context = {}, filters = {}) {
    const verificationPlans = await this.verificationPlanRepository.list({ ...filters, organizationId: context.organizationId, projectId: context.projectId });
    return { success: true, verificationPlans };
  }

  async listVerifications(context = {}, filters = {}) {
    const verifications = await this.verificationRepository.list({ ...filters, organizationId: context.organizationId, projectId: context.projectId });
    return { success: true, verifications };
  }

  async listProgressionAssessments(context = {}, filters = {}) {
    const assessments = await this.assessmentRepository.list({ ...filters, organizationId: context.organizationId, projectId: context.projectId });
    return { success: true, assessments };
  }

  async transitionDecision(decisionId, status, context = {}, patch = {}) {
    const decision = await this.requireDecision(decisionId, context);
    if (!canTransitionDecision(decision.status, status)) throw new OrchestrationDomainError('invalid_decision_transition', `Invalid decision transition: ${decision.status} -> ${status}`);
    const history = [...(decision.metadata?.history || []), { eventType: `decision_${status}`, actorType: context.actorType || 'human', actorUserId: context.userId || '', at: this.isoNow() }];
    const updated = await this.decisionRepository.update(decision.id, { ...patch, status, metadata: { ...decision.metadata, ...(patch.metadata || {}), history } }, { expectedRecordVersion: decision.recordVersion });
    await this.audit(context, `seo_decision_${status}`, 'seo_decision', decision.id, {});
    return updated;
  }

  async requireDecision(decisionId, context = {}) {
    const decision = await this.decisionRepository.findById(decisionId);
    if (!decision || decision.organizationId !== context.organizationId || decision.projectId !== context.projectId) throw new OrchestrationDomainError('decision_not_found', 'Decision was not found.');
    return decision;
  }

  async requireAction(actionCandidateId, context = {}) {
    const action = await this.actionRepository.findById(actionCandidateId);
    if (!action || action.organizationId !== context.organizationId || action.projectId !== context.projectId) throw new OrchestrationDomainError('action_not_found', 'Action candidate was not found.');
    return action;
  }

  async requireConflict(conflictId, context = {}) {
    const conflict = await this.conflictRepository.findById(conflictId);
    if (!conflict || conflict.organizationId !== context.organizationId || conflict.projectId !== context.projectId) throw new OrchestrationDomainError('action_conflict_unresolved', 'Conflict was not found.');
    return conflict;
  }

  async requireVerificationPlan(planId, context = {}) {
    const plan = await this.verificationPlanRepository.findById(planId);
    if (!plan || plan.organizationId !== context.organizationId || plan.projectId !== context.projectId) throw new OrchestrationDomainError('verification_not_due', 'Verification plan was not found.');
    return plan;
  }

  async dependenciesWith(dependency, context) {
    const existing = await this.dependencyRepository.list({ organizationId: context.organizationId, projectId: context.projectId });
    return [...existing, dependency];
  }

  assertScope(context = {}, input = {}) {
    if (input.organizationId && input.organizationId !== context.organizationId) throw new OrchestrationDomainError('tenant_scope_violation', 'Cross-tenant orchestration reference rejected.');
    if (input.projectId && input.projectId !== context.projectId) throw new OrchestrationDomainError('project_scope_violation', 'Cross-project orchestration reference rejected.');
  }

  requireHuman(context = {}, permission) {
    if (context.system || ['system', 'ai', 'job', 'worker', 'scheduler'].includes(context.actorType)) throw new OrchestrationDomainError('unauthorized_action', 'Only an authenticated authorized human may perform this action.');
    if (!context.userId) throw new OrchestrationDomainError('unauthorized_action', 'Authenticated user is required.');
    if (!this.accessControlService.hasPermission(context.role || '', permission)) throw new OrchestrationDomainError('unauthorized_action', `Role ${context.role || ''} does not have permission: ${permission}`);
  }

  async audit(context, action, targetType, targetId, metadata = {}) {
    if (!this.auditService) return null;
    return this.auditService.record(createAuditEventFromContext({ context, action, category: 'project', target: { type: targetType, id: targetId }, outcome: 'success', summary: action.replace(/_/g, ' '), metadata }));
  }

  async event(context, eventType, sourceType, sourceId, payload = {}) {
    if (!this.domainEventService) return null;
    return this.domainEventService.publish({ organizationId: context.organizationId, projectId: context.projectId, actorUserId: context.userId || '', eventType, category: 'system', sourceType, sourceId, payload });
  }

  isoNow() {
    return this.clock.isoNow ? this.clock.isoNow() : new Date().toISOString();
  }
}

export class OrchestrationDomainError extends Error {
  constructor(code, message, details = {}) {
    super(message || code);
    this.name = 'OrchestrationDomainError';
    this.code = code;
    this.details = details;
  }
}

export function taskConversionKey(action, decision) {
  return stableHash([action.organizationId, action.projectId, decision.id, action.id, action.actionVersion]);
}

function evidenceSummary(provenance = {}, evidenceState = {}) {
  const primary = [
    ...(provenance.evidenceReferences || []),
    ...(provenance.opportunityReferences || []),
    ...(provenance.strategyRecommendationReferences || []),
    ...(provenance.learningReferences || [])
  ];
  const ai = provenance.aiInsightReferences || [];
  const count = Number(evidenceState.supportingEvidenceCount || primary.length || 0);
  return { hasPrimaryEvidence: primary.length > 0 && count > 0, aiOnly: primary.length === 0 && ai.length > 0 };
}

function blocker(code, message) {
  return { code, message, severity: 'blocker' };
}

function warning(code, message) {
  return { code, message, severity: 'warning' };
}

function taskPriority(risk) {
  if (['high', 'restricted'].includes(risk)) return 'high';
  if (risk === 'informational') return 'low';
  return 'medium';
}

function changeTypeForAction(actionType) {
  if (['content_update', 'content_create'].includes(actionType)) return 'content_update';
  if (['metadata_update'].includes(actionType)) return 'metadata_update';
  if (['canonical_change'].includes(actionType)) return 'canonical_update';
  if (['redirect_change'].includes(actionType)) return 'redirect_update';
  if (['internal_link'].includes(actionType)) return 'internal_link_update';
  return ACTION_TYPE_DEFINITIONS[actionType]?.sideEffectClass === 'infrastructure_change' ? 'technical_update' : 'other';
}

function affectedEntitiesForAction(action) {
  const typeMap = { page: 'project_page', content_item: 'content_item', keyword: 'seo_keyword', technical_issue: 'technical_seo_issue' };
  const entityType = typeMap[action.target.targetType] || 'project';
  return [{ entityType, entityId: action.target.targetId || action.target.url || action.projectId, relationship: 'primary' }];
}

function hasCycle(dependencies = []) {
  const graph = new Map();
  for (const dep of dependencies) {
    if (!graph.has(dep.actionCandidateId)) graph.set(dep.actionCandidateId, []);
    graph.get(dep.actionCandidateId).push(dep.dependsOnActionCandidateId);
  }
  const visiting = new Set();
  const visited = new Set();
  function visit(node) {
    if (visiting.has(node)) return true;
    if (visited.has(node)) return false;
    visiting.add(node);
    for (const next of graph.get(node) || []) if (visit(next)) return true;
    visiting.delete(node);
    visited.add(node);
    return false;
  }
  return [...graph.keys()].some(visit);
}
