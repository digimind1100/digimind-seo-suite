import { createHash } from 'node:crypto';

export const AI_CAPABILITIES = ['strategy_explanation', 'opportunity_synthesis', 'evidence_gap_analysis', 'project_seo_brief'];
export const AI_REQUEST_STATUSES = ['pending', 'validating', 'ready', 'running', 'completed', 'failed', 'blocked', 'cancelled'];
export const AI_GROUNDING_STATUSES = ['grounded', 'partially_grounded', 'unsupported', 'invalid_references', 'insufficient_context'];
export const AI_FRESHNESS_STATUSES = ['current', 'aging', 'stale', 'unknown'];
export const AI_REVIEW_DECISIONS = ['reviewed', 'accepted_as_advice', 'dismissed', 'superseded', 'expired'];
export const TRUST_CLASSIFICATIONS = ['trusted_system_context', 'trusted_application_context', 'user_instruction', 'untrusted_external_content'];

const REQUEST_TRANSITIONS = {
  pending: ['validating', 'cancelled'],
  validating: ['ready', 'blocked', 'failed', 'cancelled'],
  ready: ['running', 'blocked', 'cancelled'],
  running: ['completed', 'failed', 'blocked', 'cancelled'],
  completed: [],
  failed: [],
  blocked: [],
  cancelled: []
};

export function createAiCapabilityDefinition(input = {}) {
  const capability = {
    id: requiredString(input.id, 'capability id'),
    name: stringOr(input.name, input.id),
    description: stringOr(input.description),
    version: stringOr(input.version, 'v1'),
    allowedInputTypes: arrayOr(input.allowedInputTypes),
    allowedOutputSchema: objectOr(input.allowedOutputSchema),
    requiredEvidenceTypes: arrayOr(input.requiredEvidenceTypes),
    maxContextItems: numberOr(input.maxContextItems, 20),
    providerCapabilities: arrayOr(input.providerCapabilities),
    humanReviewRequired: input.humanReviewRequired !== false,
    riskClass: stringOr(input.riskClass, 'advisory'),
    externalKnowledgeAllowed: input.externalKnowledgeAllowed === true,
    enabled: input.enabled !== false,
    metadata: objectOr(input.metadata)
  };
  if (!AI_CAPABILITIES.includes(capability.id) && !input.allowCustomForTest) throw new Error(`ai_capability_not_found: ${capability.id}`);
  return capability;
}

export function createAiPromptTemplate(input = {}) {
  return {
    templateId: requiredString(input.templateId, 'templateId'),
    capability: requiredString(input.capability, 'capability'),
    version: stringOr(input.version, 'v1'),
    systemInstructions: requiredString(input.systemInstructions, 'systemInstructions'),
    taskInstructions: requiredString(input.taskInstructions, 'taskInstructions'),
    requiredContextSections: arrayOr(input.requiredContextSections),
    outputSchemaVersion: stringOr(input.outputSchemaVersion, 'v1'),
    safetyRulesVersion: stringOr(input.safetyRulesVersion, 'v1'),
    status: ['active', 'disabled'].includes(input.status) ? input.status : 'active'
  };
}

export function createAiModelPolicy(input = {}) {
  return {
    capability: requiredString(input.capability, 'capability'),
    preferredProvider: stringOr(input.preferredProvider, 'mock'),
    preferredModelClass: stringOr(input.preferredModelClass, 'deterministic_mock'),
    fallbackPolicy: objectOr(input.fallbackPolicy),
    maxContext: numberOr(input.maxContext, 8000),
    maxOutput: numberOr(input.maxOutput, 2000),
    structuredOutputRequired: input.structuredOutputRequired !== false,
    version: stringOr(input.version, 'v1'),
    metadata: objectOr(input.metadata)
  };
}

export function createAiEvidenceReference(input = {}) {
  const reference = {
    referenceId: requiredString(input.referenceId || input.id, 'referenceId'),
    sourceType: stringOr(input.sourceType, 'unknown'),
    sourceId: requiredString(input.sourceId || input.referenceId || input.id, 'sourceId'),
    organizationId: requiredString(input.organizationId, 'organizationId'),
    projectId: requiredString(input.projectId, 'projectId'),
    evidenceType: stringOr(input.evidenceType, 'unknown'),
    observedAt: stringOr(input.observedAt),
    freshness: enumOr(input.freshness, AI_FRESHNESS_STATUSES, 'unknown'),
    summary: stringOr(input.summary).slice(0, numberOr(input.maxSummaryLength, 600)),
    trustClassification: enumOr(input.trustClassification, TRUST_CLASSIFICATIONS, 'trusted_application_context'),
    metadata: objectOr(input.metadata)
  };
  return reference;
}

export function createAiContextPackage(input = {}) {
  return {
    contextId: stringOr(input.contextId, stableId('ai-context', input.contextFingerprint || Date.now())),
    organizationId: requiredString(input.organizationId, 'organizationId'),
    projectId: requiredString(input.projectId, 'projectId'),
    capability: requiredString(input.capability, 'capability'),
    capabilityVersion: stringOr(input.capabilityVersion, 'v1'),
    projectContext: objectOr(input.projectContext),
    goalReferences: arrayOr(input.goalReferences),
    opportunityReferences: arrayOr(input.opportunityReferences),
    strategyReferences: arrayOr(input.strategyReferences),
    evidenceReferences: arrayOr(input.evidenceReferences),
    constraints: arrayOr(input.constraints),
    knownUnknowns: arrayOr(input.knownUnknowns),
    conflicts: arrayOr(input.conflicts),
    contextCompleteness: stringOr(input.contextCompleteness, 'complete'),
    omittedBecauseOfBounds: arrayOr(input.omittedBecauseOfBounds),
    generatedAt: stringOr(input.generatedAt, new Date().toISOString()),
    contextPolicyVersion: stringOr(input.contextPolicyVersion, 'v1'),
    contextFingerprint: requiredString(input.contextFingerprint, 'contextFingerprint')
  };
}

export function createAiIntelligenceRequest(input = {}, { now = new Date().toISOString() } = {}) {
  const request = {
    id: stringOr(input.id, stableId('ai-request', `${input.organizationId}:${input.projectId}:${input.capability}:${now}`)),
    organizationId: requiredString(input.organizationId, 'organizationId'),
    projectId: requiredString(input.projectId, 'projectId'),
    requestedBy: requiredString(input.requestedBy || input.userId, 'requestedBy'),
    capability: requiredString(input.capability, 'capability'),
    capabilityVersion: stringOr(input.capabilityVersion, 'v1'),
    targetReferences: arrayOr(input.targetReferences),
    questionOrInstruction: stringOr(input.questionOrInstruction).slice(0, 2000),
    contextPolicy: objectOr(input.contextPolicy),
    status: enumOr(input.status, AI_REQUEST_STATUSES, 'pending'),
    providerPreference: stringOr(input.providerPreference),
    createdAt: stringOr(input.createdAt, now),
    startedAt: stringOr(input.startedAt),
    completedAt: stringOr(input.completedAt),
    requestFingerprint: stringOr(input.requestFingerprint),
    metadata: objectOr(input.metadata)
  };
  if (request.targetReferences.length > 25) throw new Error('ai_context_limit_exceeded: too many target references');
  return request;
}

export function canTransitionAiRequest(from, to) {
  return from === to || (REQUEST_TRANSITIONS[from] || []).includes(to);
}

export function transitionAiRequest(request, status, patch = {}, now = new Date().toISOString()) {
  if (!canTransitionAiRequest(request.status, status)) throw new Error(`ai_invalid_status_transition: ${request.status} to ${status}`);
  return {
    ...request,
    ...patch,
    status,
    startedAt: status === 'running' && !request.startedAt ? now : (patch.startedAt || request.startedAt),
    completedAt: ['completed', 'failed', 'blocked', 'cancelled'].includes(status) ? (patch.completedAt || now) : (patch.completedAt || request.completedAt)
  };
}

export function createAiIntelligenceResult(input = {}, { now = new Date().toISOString() } = {}) {
  return {
    id: stringOr(input.id, stableId('ai-result', `${input.requestId}:${input.contextFingerprint}:${now}`)),
    organizationId: requiredString(input.organizationId, 'organizationId'),
    projectId: requiredString(input.projectId, 'projectId'),
    requestId: requiredString(input.requestId, 'requestId'),
    capability: requiredString(input.capability, 'capability'),
    capabilityVersion: stringOr(input.capabilityVersion, 'v1'),
    provider: stringOr(input.provider, 'mock'),
    modelReference: stringOr(input.modelReference, 'mock-deterministic-v1'),
    promptTemplateId: requiredString(input.promptTemplateId, 'promptTemplateId'),
    promptVersion: stringOr(input.promptVersion, 'v1'),
    modelPolicyVersion: stringOr(input.modelPolicyVersion, 'v1'),
    contextFingerprint: requiredString(input.contextFingerprint, 'contextFingerprint'),
    status: stringOr(input.status, 'completed'),
    summary: stringOr(input.summary),
    observations: arrayOr(input.observations),
    inferences: arrayOr(input.inferences),
    recommendations: arrayOr(input.recommendations),
    unknowns: arrayOr(input.unknowns),
    conflicts: arrayOr(input.conflicts),
    evidenceReferences: arrayOr(input.evidenceReferences),
    groundingStatus: enumOr(input.groundingStatus, AI_GROUNDING_STATUSES, 'unsupported'),
    usage: objectOr(input.usage),
    freshness: enumOr(input.freshness, AI_FRESHNESS_STATUSES, 'unknown'),
    generatedAt: stringOr(input.generatedAt, now),
    expiresAt: stringOr(input.expiresAt),
    metadata: objectOr(input.metadata)
  };
}

export function createAiUsageRecord(input = {}, { now = new Date().toISOString() } = {}) {
  return {
    id: stringOr(input.id, stableId('ai-usage', `${input.requestId}:${now}`)),
    requestId: requiredString(input.requestId, 'requestId'),
    organizationId: requiredString(input.organizationId, 'organizationId'),
    projectId: requiredString(input.projectId, 'projectId'),
    provider: stringOr(input.provider, 'mock'),
    modelReference: stringOr(input.modelReference, 'mock-deterministic-v1'),
    capability: requiredString(input.capability, 'capability'),
    inputUnits: numberOr(input.inputUnits, 0),
    outputUnits: numberOr(input.outputUnits, 0),
    cachedInputUnits: numberOr(input.cachedInputUnits, 0),
    estimatedCost: input.estimatedCost === undefined ? null : Number(input.estimatedCost),
    actualCost: input.actualCost === undefined || input.actualCost === null ? null : Number(input.actualCost),
    currency: stringOr(input.currency, 'USD'),
    providerCallMade: input.providerCallMade === true,
    createdAt: stringOr(input.createdAt, now),
    metadata: objectOr(input.metadata)
  };
}

export function createAiReviewRecord(input = {}, { now = new Date().toISOString() } = {}) {
  return {
    id: stringOr(input.id, stableId('ai-review', `${input.resultId}:${input.actorUserId}:${now}`)),
    organizationId: requiredString(input.organizationId, 'organizationId'),
    projectId: requiredString(input.projectId, 'projectId'),
    resultId: requiredString(input.resultId, 'resultId'),
    requestId: requiredString(input.requestId, 'requestId'),
    decision: enumOr(input.decision, AI_REVIEW_DECISIONS, 'reviewed'),
    actorUserId: requiredString(input.actorUserId, 'actorUserId'),
    reason: stringOr(input.reason),
    originalAiResult: objectOr(input.originalAiResult),
    createdAt: stringOr(input.createdAt, now),
    metadata: objectOr(input.metadata)
  };
}

export function stableFingerprint(value) {
  return createHash('sha256').update(JSON.stringify(sortKeys(value))).digest('hex');
}

export function stableId(prefix, value) {
  return `${prefix}-${stableFingerprint(value).slice(0, 16)}`;
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
}

function enumOr(value, allowed, fallback) { return allowed.includes(value) ? value : fallback; }
function stringOr(value, fallback = '') { return value === undefined || value === null || value === '' ? fallback : String(value).trim(); }
function requiredString(value, label) { const normalized = stringOr(value); if (!normalized) throw new Error(`Missing AI field: ${label}`); return normalized; }
function numberOr(value, fallback) { const number = Number(value); return Number.isFinite(number) ? number : fallback; }
function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? structuredClone(value) : {}; }
function arrayOr(value) { return Array.isArray(value) ? structuredClone(value) : []; }
