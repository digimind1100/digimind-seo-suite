export const LEARNING_SUBJECT_TYPES = ['project', 'page', 'content', 'keyword', 'technical_issue', 'backlink_operation', 'change_type'];
export const LEARNING_EVIDENCE_TYPES = ['impact_observation', 'technical_evidence', 'content_evidence', 'performance_signal', 'manual'];
export const LEARNING_PATTERN_TYPES = ['change_type_by_page_type', 'technical_issue_resolution', 'content_optimization_type', 'keyword_position_band', 'change_type_by_content_type'];
export const EVIDENCE_STRENGTHS = ['insufficient', 'limited', 'developing', 'established', 'conflicted'];
export const LEARNING_FRESHNESS = ['current', 'aging', 'stale', 'unknown'];
export const LEARNING_PATTERN_STATUSES = ['active', 'archived'];
export const OPTIMIZATION_CANDIDATE_TYPES = ['query_visibility_review', 'near_ranking_review', 'ctr_review', 'recurring_technical_issue', 'content_performance_review', 'stale_content_review', 'historical_optimization_review'];
export const OPTIMIZATION_CANDIDATE_STATUSES = ['new', 'reviewing', 'accepted', 'dismissed', 'converted_to_task', 'resolved'];

const CANDIDATE_TRANSITIONS = {
  new: ['reviewing', 'accepted', 'dismissed', 'converted_to_task', 'resolved'],
  reviewing: ['accepted', 'dismissed', 'converted_to_task', 'resolved'],
  accepted: ['converted_to_task', 'dismissed', 'resolved'],
  dismissed: [],
  converted_to_task: ['resolved'],
  resolved: []
};

export function createSeoLearningEvidence(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `learning-evidence-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    subjectType: stringOr(input.subjectType || 'project'),
    subjectId: stringOr(input.subjectId || input.projectId),
    evidenceType: stringOr(input.evidenceType || 'impact_observation'),
    changeId: stringOr(input.changeId),
    changeSetId: stringOr(input.changeSetId),
    impactObservationId: stringOr(input.impactObservationId),
    taskId: stringOr(input.taskId),
    executionRecordId: stringOr(input.executionRecordId),
    projectPageId: stringOr(input.projectPageId),
    contentItemId: stringOr(input.contentItemId),
    keywordId: stringOr(input.keywordId),
    technicalIssueId: stringOr(input.technicalIssueId),
    changeType: stringOr(input.changeType),
    context: objectOr(input.context),
    observedMetrics: objectOr(input.observedMetrics),
    impactDirection: stringOr(input.impactDirection || 'unknown'),
    evidenceCompleteness: stringOr(input.evidenceCompleteness || 'unknown'),
    dataFreshness: stringOr(input.dataFreshness || 'unknown'),
    overlappingChangeCount: numberOr(input.overlappingChangeCount, 0),
    causalAttribution: stringOr(input.causalAttribution || 'not_established'),
    sourceType: stringOr(input.sourceType || input.evidenceType || 'impact_observation'),
    sourceId: stringOr(input.sourceId || input.impactObservationId),
    observedAt: stringOr(input.observedAt || now),
    metadata: objectOr(input.metadata),
    dedupeKey: stringOr(input.dedupeKey || evidenceKey(input)),
    createdAt: input.createdAt || now
  };
  validateSeoLearningEvidence(entity);
  return entity;
}

export function createSeoLearningPattern(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `learning-pattern-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    patternType: stringOr(input.patternType),
    patternKey: stringOr(input.patternKey || patternKey(input.patternType, input.context)),
    subjectType: stringOr(input.subjectType || 'project'),
    context: objectOr(input.context),
    sampleSize: numberOr(input.sampleSize, 0),
    directionCounts: directionCounts(input.directionCounts),
    completenessCounts: objectOr(input.completenessCounts),
    overlappingEvidenceCount: numberOr(input.overlappingEvidenceCount, 0),
    contradictoryEvidenceCount: numberOr(input.contradictoryEvidenceCount, 0),
    evidenceStrength: stringOr(input.evidenceStrength || 'insufficient'),
    freshness: stringOr(input.freshness || 'unknown'),
    status: stringOr(input.status || 'active'),
    evidenceIds: arrayOfStrings(input.evidenceIds),
    firstObservedAt: nullableString(input.firstObservedAt),
    lastObservedAt: nullableString(input.lastObservedAt),
    lastCalculatedAt: stringOr(input.lastCalculatedAt || now),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateSeoLearningPattern(entity);
  return entity;
}

export function createSeoOptimizationCandidate(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `optimization-candidate-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    candidateType: stringOr(input.candidateType),
    subjectType: stringOr(input.subjectType),
    subjectId: stringOr(input.subjectId),
    title: stringOr(input.title),
    summary: stringOr(input.summary),
    sourceType: stringOr(input.sourceType || 'learning_pattern'),
    sourceId: stringOr(input.sourceId),
    learningPatternId: stringOr(input.learningPatternId),
    impactObservationId: stringOr(input.impactObservationId),
    performanceSignalId: stringOr(input.performanceSignalId),
    technicalIssueId: stringOr(input.technicalIssueId),
    contentOpportunityId: stringOr(input.contentOpportunityId),
    evidenceStrength: stringOr(input.evidenceStrength || 'insufficient'),
    evidenceSummary: objectOr(input.evidenceSummary),
    priorityInputs: objectOr(input.priorityInputs),
    status: stringOr(input.status || 'new'),
    taskId: stringOr(input.taskId),
    detectedAt: stringOr(input.detectedAt || now),
    resolvedAt: nullableString(input.resolvedAt),
    metadata: objectOr(input.metadata),
    dedupeKey: stringOr(input.dedupeKey || candidateKey(input)),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateSeoOptimizationCandidate(entity);
  return entity;
}

export function patternKey(type, context = {}) {
  const keys = Object.keys(context || {}).sort();
  return `${type || ''}|${keys.map((key) => `${key}:${context[key]}`).join('|')}`;
}

export function evidenceKey(input = {}) {
  return [input.organizationId, input.projectId, input.evidenceType || 'impact_observation', input.impactObservationId || input.sourceId || '', input.subjectType || '', input.subjectId || ''].join('|');
}

export function candidateKey(input = {}) {
  return [input.organizationId, input.projectId, input.candidateType, input.subjectType, input.subjectId, input.learningPatternId || input.impactObservationId || input.performanceSignalId || input.technicalIssueId || input.contentOpportunityId || input.sourceId || ''].join('|');
}

export function canTransitionCandidate(from, to) {
  return from === to || (CANDIDATE_TRANSITIONS[from] || []).includes(to);
}

export function validateSeoLearningEvidence(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'subjectType', 'subjectId', 'evidenceType', 'impactDirection', 'causalAttribution', 'sourceType', 'sourceId', 'observedAt']);
  if (!LEARNING_SUBJECT_TYPES.includes(entity.subjectType)) throw new Error(`Invalid learning subject type: ${entity.subjectType}`);
  if (!LEARNING_EVIDENCE_TYPES.includes(entity.evidenceType)) throw new Error(`Invalid learning evidence type: ${entity.evidenceType}`);
  if (!['complete', 'partial', 'missing', 'unknown'].includes(entity.evidenceCompleteness)) throw new Error(`Invalid evidence completeness: ${entity.evidenceCompleteness}`);
  if (!LEARNING_FRESHNESS.includes(entity.dataFreshness)) throw new Error(`Invalid evidence freshness: ${entity.dataFreshness}`);
  if (entity.causalAttribution !== 'not_established') throw new Error('Learning evidence cannot establish causation.');
  if (hasInvalidNumber(entity.observedMetrics)) throw new Error('Learning evidence contains invalid numeric data.');
  return true;
}

export function validateSeoLearningPattern(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'patternType', 'patternKey', 'subjectType', 'evidenceStrength', 'freshness', 'status']);
  if (!LEARNING_PATTERN_TYPES.includes(entity.patternType)) throw new Error(`Invalid learning pattern type: ${entity.patternType}`);
  if (!LEARNING_SUBJECT_TYPES.includes(entity.subjectType)) throw new Error(`Invalid learning pattern subject type: ${entity.subjectType}`);
  if (!EVIDENCE_STRENGTHS.includes(entity.evidenceStrength)) throw new Error(`Invalid evidence strength: ${entity.evidenceStrength}`);
  if (!LEARNING_FRESHNESS.includes(entity.freshness)) throw new Error(`Invalid learning freshness: ${entity.freshness}`);
  if (!LEARNING_PATTERN_STATUSES.includes(entity.status)) throw new Error(`Invalid learning pattern status: ${entity.status}`);
  return true;
}

export function validateSeoOptimizationCandidate(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'candidateType', 'subjectType', 'subjectId', 'title', 'sourceType', 'sourceId', 'evidenceStrength', 'status', 'detectedAt']);
  if (!OPTIMIZATION_CANDIDATE_TYPES.includes(entity.candidateType)) throw new Error(`Invalid optimization candidate type: ${entity.candidateType}`);
  if (!LEARNING_SUBJECT_TYPES.includes(entity.subjectType)) throw new Error(`Invalid optimization candidate subject type: ${entity.subjectType}`);
  if (!EVIDENCE_STRENGTHS.includes(entity.evidenceStrength)) throw new Error(`Invalid candidate evidence strength: ${entity.evidenceStrength}`);
  if (!OPTIMIZATION_CANDIDATE_STATUSES.includes(entity.status)) throw new Error(`Invalid optimization candidate status: ${entity.status}`);
  return true;
}

function directionCounts(value = {}) {
  return { positive: Number(value.positive || 0), negative: Number(value.negative || 0), mixed: Number(value.mixed || 0), neutral: Number(value.neutral || 0), unknown: Number(value.unknown || 0) };
}
function hasInvalidNumber(value) { if (typeof value === 'number') return !Number.isFinite(value); if (!value || typeof value !== 'object') return false; return Object.values(value).some(hasInvalidNumber); }
function required(entity, fields) { const missing = fields.filter((field) => entity[field] === undefined || entity[field] === null || entity[field] === ''); if (missing.length) throw new Error(`Missing learning fields: ${missing.join(', ')}`); }
function stringOr(value, fallback = '') { return value === undefined || value === null || value === '' ? fallback : String(value).trim(); }
function nullableString(value) { return value === undefined || value === null || value === '' ? null : String(value).trim(); }
function numberOr(value, fallback) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? structuredClone(value) : {}; }
function arrayOfStrings(value) { return Array.isArray(value) ? value.map((item) => String(item || '').trim()).filter(Boolean) : []; }
