import crypto from 'node:crypto';

export const DECISION_TYPES = ['action_proposal', 'investigation', 'monitor', 'defer', 'insufficient_evidence', 'conflict_resolution_required'];
export const DECISION_STATUSES = ['proposed', 'under_review', 'accepted', 'deferred', 'rejected', 'superseded', 'cancelled', 'completed'];
export const TERMINAL_DECISION_STATUSES = ['rejected', 'completed', 'cancelled', 'superseded'];
export const EVIDENCE_SUFFICIENCY = ['sufficient', 'partial', 'insufficient', 'conflicted', 'unknown'];
export const FRESHNESS_STATES = ['current', 'aging', 'stale', 'superseded', 'unknown'];
export const RELATIONSHIP_TYPES = ['supports', 'contradicts', 'motivates', 'constrains', 'contextualizes'];

export const ACTION_TYPES = ['technical_fix', 'content_update', 'content_create', 'internal_link', 'metadata_update', 'canonical_change', 'redirect_change', 'sitemap_change', 'robots_change', 'backlink_outreach', 'guest_post', 'resource_page_outreach', 'directory_submission', 'performance_investigation', 'data_collection', 'monitoring', 'reporting'];
export const ACTION_LIFECYCLE_STATES = ['draft', 'proposed', 'ready_for_task', 'task_linked', 'resolved', 'stale', 'superseded', 'cancelled'];
export const TARGET_TYPES = ['page', 'content_item', 'keyword', 'backlink_prospect', 'technical_issue', 'opportunity', 'domain', 'project'];
export const SCOPE_TYPES = ['single_target', 'target_set', 'project_limited'];
export const RISK_CLASSES = ['informational', 'low', 'moderate', 'high', 'restricted'];
export const SIDE_EFFECT_CLASSES = ['none', 'read_only', 'reversible_write', 'external_communication', 'publication', 'infrastructure_change'];
export const PRECONDITION_REQUIREMENT_CLASSES = ['hard', 'advisory'];
export const PRECONDITION_STATUSES = ['pending', 'satisfied', 'failed', 'unknown', 'stale'];
export const DEPENDENCY_CLASSES = ['hard', 'advisory'];
export const DEPENDENCY_STATUSES = ['pending', 'satisfied', 'blocked', 'cancelled'];
export const CONFLICT_TYPES = ['mutually_exclusive', 'target_collision', 'strategy_conflict', 'scope_overlap', 'execution_collision'];
export const CONFLICT_STATUSES = ['open', 'acknowledged', 'resolved', 'superseded'];
export const CONFLICT_RESOLUTIONS = ['choose_action', 'sequence_actions', 'modify_scope', 'cancel_action', 'accept_conflict'];
export const VERIFICATION_STATUSES = ['planned', 'pending', 'completed', 'failed', 'inconclusive'];

export const ACTION_TYPE_DEFINITIONS = Object.freeze({
  technical_fix: definition('technical_fix', 'Deterministic technical SEO repair.', 'moderate', ['page', 'technical_issue', 'project'], true, true, 'standard_change', 'reversible_write'),
  content_update: definition('content_update', 'Update existing content.', 'moderate', ['page', 'content_item', 'keyword'], true, true, 'content_change', 'publication'),
  content_create: definition('content_create', 'Create planned content.', 'moderate', ['content_item', 'keyword', 'project'], true, true, 'content_change', 'publication'),
  internal_link: definition('internal_link', 'Internal linking update.', 'low', ['page', 'content_item', 'project'], true, true, 'standard_change', 'reversible_write'),
  metadata_update: definition('metadata_update', 'Title or metadata update.', 'low', ['page', 'content_item'], true, true, 'standard_change', 'reversible_write'),
  canonical_change: definition('canonical_change', 'Canonical tag change.', 'high', ['page', 'technical_issue'], true, true, 'sensitive_change', 'infrastructure_change'),
  redirect_change: definition('redirect_change', 'Redirect configuration change.', 'high', ['page', 'technical_issue'], true, true, 'sensitive_change', 'infrastructure_change'),
  sitemap_change: definition('sitemap_change', 'Sitemap update.', 'moderate', ['project', 'page'], true, true, 'standard_change', 'infrastructure_change'),
  robots_change: definition('robots_change', 'Robots policy update.', 'restricted', ['project', 'domain'], true, true, 'restricted_change', 'infrastructure_change'),
  backlink_outreach: definition('backlink_outreach', 'Backlink outreach work.', 'high', ['backlink_prospect', 'domain'], true, true, 'communication', 'external_communication'),
  guest_post: definition('guest_post', 'Guest post placement work.', 'high', ['backlink_prospect', 'domain'], true, true, 'communication', 'external_communication'),
  resource_page_outreach: definition('resource_page_outreach', 'Resource page outreach.', 'high', ['backlink_prospect', 'domain'], true, true, 'communication', 'external_communication'),
  directory_submission: definition('directory_submission', 'Directory submission work.', 'moderate', ['backlink_prospect', 'domain'], true, true, 'communication', 'external_communication'),
  performance_investigation: definition('performance_investigation', 'Investigate search performance.', 'informational', ['keyword', 'page', 'project'], false, true, 'informational', 'read_only'),
  data_collection: definition('data_collection', 'Collect bounded SEO evidence.', 'informational', ['project', 'page', 'keyword'], false, true, 'informational', 'read_only'),
  monitoring: definition('monitoring', 'Monitor evidence without acting.', 'informational', ['project', 'page', 'keyword'], false, true, 'informational', 'read_only'),
  reporting: definition('reporting', 'Prepare/read reporting output.', 'informational', ['project'], false, true, 'informational', 'none')
});

export function createSeoDecision(input = {}, { now = new Date().toISOString() } = {}) {
  const decision = {
    id: stringOr(input.id || input.decisionId || `seo-decision-${stableHash([input.organizationId, input.projectId, input.title, now]).slice(0, 12)}`),
    decisionId: stringOr(input.decisionId || input.id || ''),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    title: stringOr(input.title),
    description: stringOr(input.description),
    decisionType: enumOr(input.decisionType, DECISION_TYPES, 'action_proposal'),
    status: enumOr(input.status, DECISION_STATUSES, 'proposed'),
    provenance: normalizeProvenance(input.provenance),
    rationale: normalizeRationale(input.rationale),
    evidenceState: normalizeEvidenceState(input.evidenceState),
    actionCandidateIds: arrayOfStrings(input.actionCandidateIds),
    currentRevision: Number(input.currentRevision || 1),
    recordVersion: Number(input.recordVersion || 1),
    createdBy: stringOr(input.createdBy || 'system'),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    reviewedBy: stringOr(input.reviewedBy),
    reviewedAt: input.reviewedAt || null,
    acceptedAt: input.acceptedAt || null,
    deferredUntil: input.deferredUntil || null,
    supersededByDecisionId: stringOr(input.supersededByDecisionId),
    cancellationReason: stringOr(input.cancellationReason),
    policyReferences: Array.isArray(input.policyReferences) ? input.policyReferences : [],
    metadata: plainObject(input.metadata)
  };
  decision.decisionId = decision.decisionId || decision.id;
  validateSeoDecision(decision);
  return decision;
}

export function createActionCandidate(input = {}, { now = new Date().toISOString() } = {}) {
  const parameterSet = normalizeParameterSet(input.parameters);
  const action = {
    id: stringOr(input.id || input.actionCandidateId || `action-candidate-${stableHash([input.organizationId, input.projectId, input.decisionId, input.actionType, JSON.stringify(input.target || {}), parameterSet.parameterFingerprint]).slice(0, 12)}`),
    actionCandidateId: stringOr(input.actionCandidateId || input.id || ''),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    decisionId: stringOr(input.decisionId),
    actionType: enumOr(input.actionType, ACTION_TYPES, ''),
    title: stringOr(input.title),
    description: stringOr(input.description),
    lifecycleState: enumOr(input.lifecycleState, ACTION_LIFECYCLE_STATES, 'proposed'),
    target: normalizeTarget(input.target),
    scope: normalizeScope(input.scope),
    parameters: parameterSet,
    evidenceReferences: normalizeReferences(input.evidenceReferences),
    preconditions: normalizePreconditions(input.preconditions),
    riskClassification: enumOr(input.riskClassification, RISK_CLASSES, ACTION_TYPE_DEFINITIONS[input.actionType]?.defaultRiskClass || 'moderate'),
    sideEffectClass: enumOr(input.sideEffectClass, SIDE_EFFECT_CLASSES, ACTION_TYPE_DEFINITIONS[input.actionType]?.sideEffectClass || 'read_only'),
    freshness: enumOr(input.freshness, FRESHNESS_STATES, 'current'),
    verificationPlanId: stringOr(input.verificationPlanId),
    taskId: stringOr(input.taskId),
    actionVersion: Number(input.actionVersion || 1),
    recordVersion: Number(input.recordVersion || 1),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    metadata: plainObject(input.metadata)
  };
  action.actionCandidateId = action.actionCandidateId || action.id;
  validateActionCandidate(action);
  return action;
}

export function createActionDependency(input = {}, { now = new Date().toISOString() } = {}) {
  const dependency = {
    id: stringOr(input.id || input.dependencyId || `action-dependency-${stableHash([input.organizationId, input.projectId, input.actionCandidateId, input.dependsOnActionCandidateId]).slice(0, 12)}`),
    dependencyId: stringOr(input.dependencyId || input.id || ''),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    actionCandidateId: stringOr(input.actionCandidateId),
    dependsOnActionCandidateId: stringOr(input.dependsOnActionCandidateId),
    dependencyClass: enumOr(input.dependencyClass, DEPENDENCY_CLASSES, 'hard'),
    reason: stringOr(input.reason),
    status: enumOr(input.status, DEPENDENCY_STATUSES, 'pending'),
    createdAt: input.createdAt || now
  };
  dependency.dependencyId = dependency.dependencyId || dependency.id;
  required(dependency, ['id', 'organizationId', 'projectId', 'actionCandidateId', 'dependsOnActionCandidateId']);
  return dependency;
}

export function createActionConflict(input = {}, { now = new Date().toISOString() } = {}) {
  const conflict = {
    id: stringOr(input.id || input.conflictId || `action-conflict-${stableHash([input.organizationId, input.projectId, ...(input.actionCandidateIds || [])]).slice(0, 12)}`),
    conflictId: stringOr(input.conflictId || input.id || ''),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    actionCandidateIds: arrayOfStrings(input.actionCandidateIds),
    conflictType: enumOr(input.conflictType, CONFLICT_TYPES, 'target_collision'),
    severity: stringOr(input.severity || 'blocking'),
    reason: stringOr(input.reason),
    evidenceReferences: normalizeReferences(input.evidenceReferences),
    status: enumOr(input.status, CONFLICT_STATUSES, 'open'),
    resolution: input.resolution ? normalizeConflictResolution(input.resolution) : null,
    resolvedBy: stringOr(input.resolvedBy),
    resolvedAt: input.resolvedAt || null,
    resolutionHistory: Array.isArray(input.resolutionHistory) ? input.resolutionHistory : [],
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  conflict.conflictId = conflict.conflictId || conflict.id;
  required(conflict, ['id', 'organizationId', 'projectId', 'conflictType']);
  if (conflict.actionCandidateIds.length < 2) throw new Error('action_conflict_requires_multiple_actions');
  return conflict;
}

export function createVerificationPlan(input = {}, { now = new Date().toISOString() } = {}) {
  const plan = {
    id: stringOr(input.id || input.verificationPlanId || `verification-plan-${stableHash([input.organizationId, input.projectId, input.actionCandidateId, input.planVersion || 1]).slice(0, 12)}`),
    verificationPlanId: stringOr(input.verificationPlanId || input.id || ''),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    actionCandidateId: stringOr(input.actionCandidateId),
    actionVersion: Number(input.actionVersion || 1),
    planVersion: Number(input.planVersion || 1),
    verificationType: stringOr(input.verificationType || 'deterministic_observation'),
    requiredEvidenceTypes: arrayOfStrings(input.requiredEvidenceTypes),
    observationWindow: plainObject(input.observationWindow),
    status: enumOr(input.status, ['active', 'superseded', 'cancelled'], 'active'),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    metadata: plainObject(input.metadata)
  };
  plan.verificationPlanId = plan.verificationPlanId || plan.id;
  required(plan, ['id', 'organizationId', 'projectId', 'actionCandidateId']);
  return plan;
}

export function createActionVerification(input = {}, { now = new Date().toISOString() } = {}) {
  const verification = {
    id: stringOr(input.id || input.verificationId || `action-verification-${stableHash([input.organizationId, input.projectId, input.actionCandidateId, input.actionVersion, input.executionRecordId, input.observationIdentity || now]).slice(0, 12)}`),
    verificationId: stringOr(input.verificationId || input.id || ''),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    actionCandidateId: stringOr(input.actionCandidateId),
    actionVersion: Number(input.actionVersion || 1),
    verificationPlanId: stringOr(input.verificationPlanId),
    executionRecordId: stringOr(input.executionRecordId),
    status: enumOr(input.status, VERIFICATION_STATUSES, 'pending'),
    observations: Array.isArray(input.observations) ? input.observations : [],
    verifiedAt: input.verifiedAt || null,
    dedupeKey: stringOr(input.dedupeKey || stableHash([input.organizationId, input.projectId, input.actionCandidateId, input.actionVersion, input.executionRecordId, input.verificationPlanId, input.observationIdentity || ''])),
    changeQualification: input.changeQualification ? plainObject(input.changeQualification) : null,
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    metadata: plainObject(input.metadata)
  };
  verification.verificationId = verification.verificationId || verification.id;
  required(verification, ['id', 'organizationId', 'projectId', 'actionCandidateId', 'verificationPlanId']);
  return verification;
}

export function createProgressionAssessment(input = {}, { now = new Date().toISOString() } = {}) {
  return {
    id: stringOr(input.id || input.assessmentId || `progression-assessment-${stableHash([input.organizationId, input.projectId, input.actionCandidateId, input.actionVersion, now]).slice(0, 12)}`),
    assessmentId: stringOr(input.assessmentId || input.id || ''),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    actionCandidateId: stringOr(input.actionCandidateId),
    actionVersion: Number(input.actionVersion || 1),
    progressionAllowed: input.progressionAllowed === true || input.progressionAllowed === 'true',
    blockers: Array.isArray(input.blockers) ? input.blockers : [],
    warnings: Array.isArray(input.warnings) ? input.warnings : [],
    evidenceState: stringOr(input.evidenceState || 'unknown'),
    preconditionState: stringOr(input.preconditionState || 'unknown'),
    dependencyState: stringOr(input.dependencyState || 'unknown'),
    conflictState: stringOr(input.conflictState || 'unknown'),
    freshnessState: stringOr(input.freshnessState || 'unknown'),
    authorityState: stringOr(input.authorityState || 'unknown'),
    projectState: stringOr(input.projectState || 'unknown'),
    evaluatedAt: input.evaluatedAt || now,
    policyVersions: plainObject(input.policyVersions)
  };
}

export function canTransitionDecision(from, to) {
  const transitions = {
    proposed: ['under_review', 'rejected', 'cancelled'],
    under_review: ['accepted', 'deferred', 'rejected', 'cancelled'],
    deferred: ['under_review', 'cancelled', 'superseded'],
    accepted: ['completed', 'superseded', 'cancelled']
  };
  if (from === to) return true;
  if (TERMINAL_DECISION_STATUSES.includes(from)) return false;
  return (transitions[from] || []).includes(to);
}

export function canTransitionAction(from, to) {
  const transitions = {
    draft: ['proposed', 'cancelled'],
    proposed: ['ready_for_task', 'stale', 'superseded', 'cancelled'],
    ready_for_task: ['task_linked', 'stale', 'superseded', 'cancelled'],
    task_linked: ['resolved', 'stale', 'superseded', 'cancelled'],
    stale: ['proposed', 'superseded', 'cancelled'],
    resolved: ['superseded'],
    superseded: [],
    cancelled: []
  };
  if (from === to) return true;
  return (transitions[from] || []).includes(to);
}

export function normalizeReference(reference = {}) {
  return {
    referenceType: stringOr(reference.referenceType || reference.type),
    referenceId: stringOr(reference.referenceId || reference.id),
    organizationId: stringOr(reference.organizationId),
    projectId: stringOr(reference.projectId),
    version: stringOr(reference.version),
    observedAt: reference.observedAt || null,
    relationship: enumOr(reference.relationship, RELATIONSHIP_TYPES, 'supports')
  };
}

export function normalizeReferences(references = []) {
  return Array.isArray(references) ? references.map(normalizeReference).filter((ref) => ref.referenceType && ref.referenceId) : [];
}

export function proposalFingerprint(input = {}) {
  return stableHash({
    organizationId: input.organizationId,
    projectId: input.projectId,
    title: input.title,
    decisionType: input.decisionType,
    provenance: input.provenance,
    evidenceState: input.evidenceState,
    policyReferences: input.policyReferences || []
  });
}

export function actionFingerprint(input = {}) {
  return stableHash({
    organizationId: input.organizationId,
    projectId: input.projectId,
    decisionId: input.decisionId,
    actionType: input.actionType,
    target: normalizeTarget(input.target),
    scope: normalizeScope(input.scope),
    parameters: normalizeParameterSet(input.parameters)
  });
}

export function stableHash(value) {
  return crypto.createHash('sha256').update(stableStringify(value)).digest('hex');
}

export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

function definition(actionType, description, defaultRiskClass, targetTypes, verificationRequired, executionSupported, approvalPolicyClass, sideEffectClass) {
  return { actionType, description, defaultRiskClass, targetTypes, verificationRequired, executionSupported, approvalPolicyClass, sideEffectClass, version: 'v1' };
}

function normalizeProvenance(input = {}) {
  return {
    evidenceReferences: normalizeReferences(input.evidenceReferences),
    opportunityReferences: normalizeReferences(input.opportunityReferences),
    strategyRecommendationReferences: normalizeReferences(input.strategyRecommendationReferences),
    learningReferences: normalizeReferences(input.learningReferences),
    aiInsightReferences: normalizeReferences(input.aiInsightReferences),
    originatingSystem: stringOr(input.originatingSystem || 'seo_decision_orchestration'),
    generatedAt: input.generatedAt || new Date().toISOString()
  };
}

function normalizeRationale(input = {}) {
  return {
    deterministicReasons: arrayOfStrings(input.deterministicReasons),
    knownUnknowns: arrayOfStrings(input.knownUnknowns),
    conflicts: Array.isArray(input.conflicts) ? input.conflicts : [],
    constraints: Array.isArray(input.constraints) ? input.constraints : [],
    aiAdvisoryReferences: normalizeReferences(input.aiAdvisoryReferences),
    generatedAt: input.generatedAt || new Date().toISOString()
  };
}

function normalizeEvidenceState(input = {}) {
  return {
    sufficiency: enumOr(input.sufficiency, EVIDENCE_SUFFICIENCY, 'unknown'),
    freshness: enumOr(input.freshness, FRESHNESS_STATES.filter((item) => item !== 'superseded'), 'unknown'),
    conflictState: stringOr(input.conflictState || 'unknown'),
    evaluatedAt: input.evaluatedAt || new Date().toISOString(),
    supportingEvidenceCount: Number(input.supportingEvidenceCount || 0),
    conflictingEvidenceCount: Number(input.conflictingEvidenceCount || 0)
  };
}

function normalizeTarget(input = {}) {
  const target = {
    targetType: enumOr(input.targetType, TARGET_TYPES, ''),
    targetId: stringOr(input.targetId),
    label: stringOr(input.label),
    url: stringOr(input.url)
  };
  if (!target.targetType) throw new Error('invalid_action_target');
  if (!target.targetId && !target.url && target.targetType !== 'project') throw new Error('invalid_action_target');
  return target;
}

function normalizeScope(input = {}) {
  const scope = {
    scopeType: enumOr(input.scopeType, SCOPE_TYPES, ''),
    entityIds: arrayOfStrings(input.entityIds),
    description: stringOr(input.description)
  };
  if (!scope.scopeType) throw new Error('invalid_action_scope');
  return scope;
}

function normalizeParameterSet(input = {}) {
  const supplied = input.parameters && typeof input.parameters === 'object' ? input.parameters : input;
  rejectSecretKeys(supplied);
  const schemaVersion = stringOr(input.schemaVersion || 'v1');
  const parameters = plainObject(supplied);
  return {
    schemaVersion,
    parameters,
    parameterFingerprint: stringOr(input.parameterFingerprint || stableHash({ schemaVersion, parameters }))
  };
}

function normalizePreconditions(items = []) {
  return Array.isArray(items) ? items.map((item, index) => ({
    preconditionId: stringOr(item.preconditionId || `precondition-${index + 1}`),
    preconditionType: stringOr(item.preconditionType || 'deterministic_check'),
    requirementClass: enumOr(item.requirementClass, PRECONDITION_REQUIREMENT_CLASSES, 'hard'),
    description: stringOr(item.description),
    evaluatorType: stringOr(item.evaluatorType || 'registered_deterministic'),
    status: enumOr(item.status, PRECONDITION_STATUSES, 'pending'),
    evidenceReferences: normalizeReferences(item.evidenceReferences),
    evaluatedAt: item.evaluatedAt || null,
    expiresAt: item.expiresAt || null,
    failureReason: stringOr(item.failureReason)
  })) : [];
}

function normalizeConflictResolution(input = {}) {
  return {
    resolutionType: enumOr(input.resolutionType, CONFLICT_RESOLUTIONS, ''),
    chosenActionCandidateId: stringOr(input.chosenActionCandidateId),
    reason: stringOr(input.reason),
    actorUserId: stringOr(input.actorUserId),
    resolvedAt: input.resolvedAt || new Date().toISOString()
  };
}

function validateSeoDecision(decision) {
  required(decision, ['id', 'organizationId', 'projectId', 'title', 'decisionType', 'status']);
  ensureSameScope(decision, [
    ...decision.provenance.evidenceReferences,
    ...decision.provenance.opportunityReferences,
    ...decision.provenance.strategyRecommendationReferences,
    ...decision.provenance.learningReferences,
    ...decision.provenance.aiInsightReferences
  ]);
}

function validateActionCandidate(action) {
  required(action, ['id', 'organizationId', 'projectId', 'decisionId', 'actionType', 'title']);
  if (!ACTION_TYPE_DEFINITIONS[action.actionType]) throw new Error('invalid_action_type');
  const definitionForType = ACTION_TYPE_DEFINITIONS[action.actionType];
  if (!definitionForType.targetTypes.includes(action.target.targetType)) throw new Error('invalid_action_target');
  if (containsWorkerImplementation(action)) throw new Error('worker_implementation_stored_in_action');
  ensureSameScope(action, action.evidenceReferences);
}

function containsWorkerImplementation(action) {
  const value = stableStringify(action).toLowerCase();
  return value.includes('workername') || value.includes('workerimplementation') || value.includes('worker_name');
}

function ensureSameScope(parent, refs = []) {
  for (const ref of refs) {
    if (ref.organizationId && ref.organizationId !== parent.organizationId) throw new Error('tenant_scope_violation');
    if (ref.projectId && ref.projectId !== parent.projectId) throw new Error('project_scope_violation');
  }
}

function rejectSecretKeys(value, path = '') {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    const normalized = key.toLowerCase();
    if (['apikey', 'api_key', 'password', 'authorization', 'authheader', 'cookie', 'credentials', 'secret', 'token'].includes(normalized)) {
      throw new Error(`Sensitive action parameter is not allowed: ${path}${key}`);
    }
    rejectSecretKeys(child, `${path}${key}.`);
  }
}

function required(entity, fields) {
  const missing = fields.filter((field) => entity[field] === undefined || entity[field] === null || String(entity[field]).trim() === '');
  if (missing.length) throw new Error(`Missing required fields: ${missing.join(', ')}`);
}

function enumOr(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function stringOr(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function arrayOfStrings(value) {
  return Array.isArray(value) ? value.map((item) => stringOr(item)).filter(Boolean) : [];
}

function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
