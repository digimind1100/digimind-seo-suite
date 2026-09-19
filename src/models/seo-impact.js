export const SEO_CHANGE_TYPES = ['title_change', 'meta_description_change', 'content_update', 'internal_link_change', 'canonical_change', 'indexability_change', 'heading_change', 'technical_fix', 'backlink_acquired', 'backlink_lost', 'page_created', 'page_removed', 'redirect_change', 'other'];
export const SEO_CHANGE_STATUSES = ['recorded', 'applied', 'monitoring', 'observation_complete', 'reverted', 'cancelled'];
export const SEO_CHANGE_SET_STATUSES = ['recorded', 'applied', 'monitoring', 'observation_complete', 'reverted', 'cancelled'];
export const SEO_CHANGE_SOURCE_TYPES = ['human', 'task', 'worker', 'operational_run', 'job', 'import', 'integration', 'external_manual', 'system'];
export const SEO_AFFECTED_ENTITY_TYPES = ['project_page', 'content_item', 'seo_keyword', 'technical_seo_issue', 'prospect', 'task', 'operational_run'];
export const SEO_IMPACT_STATUSES = ['pending', 'waiting_for_data', 'ready', 'evaluating', 'completed', 'completed_with_partial_evidence', 'failed', 'cancelled'];
export const SEO_IMPACT_DIRECTIONS = ['positive', 'negative', 'mixed', 'neutral', 'unknown'];
export const SEO_EVIDENCE_STATUSES = ['available', 'partial', 'missing', 'immature', 'failed'];
export const SEO_TEMPORAL_ASSOCIATIONS = ['present', 'absent', 'unknown'];
export const SEO_CAUSAL_ATTRIBUTIONS = ['not_established'];

const CHANGE_TRANSITIONS = {
  recorded: ['applied', 'cancelled'],
  applied: ['monitoring', 'reverted', 'observation_complete', 'cancelled'],
  monitoring: ['observation_complete', 'reverted', 'cancelled'],
  observation_complete: ['reverted'],
  reverted: [],
  cancelled: []
};

const OBSERVATION_TRANSITIONS = {
  pending: ['waiting_for_data', 'ready', 'evaluating', 'cancelled', 'failed'],
  waiting_for_data: ['ready', 'evaluating', 'cancelled', 'failed'],
  ready: ['evaluating', 'cancelled', 'failed'],
  evaluating: ['completed', 'completed_with_partial_evidence', 'waiting_for_data', 'failed'],
  completed: [],
  completed_with_partial_evidence: [],
  failed: [],
  cancelled: []
};

export function createSeoChange(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `seo-change-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    changeSetId: stringOr(input.changeSetId),
    changeType: stringOr(input.changeType || 'other'),
    title: stringOr(input.title),
    description: stringOr(input.description),
    status: stringOr(input.status || 'recorded'),
    appliedAt: nullableString(input.appliedAt),
    recordedAt: stringOr(input.recordedAt || now),
    initiatedBy: stringOr(input.initiatedBy),
    performedBy: stringOr(input.performedBy),
    sourceType: stringOr(input.sourceType || 'human'),
    sourceId: stringOr(input.sourceId),
    taskId: stringOr(input.taskId),
    approvalId: stringOr(input.approvalId),
    executionRecordId: stringOr(input.executionRecordId),
    operationalRunId: stringOr(input.operationalRunId),
    jobId: stringOr(input.jobId),
    affectedEntities: normalizeAffectedEntities(input.affectedEntities),
    revertedChangeId: stringOr(input.revertedChangeId),
    revertedByChangeId: stringOr(input.revertedByChangeId),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateSeoChange(entity);
  return entity;
}

export function createSeoChangeSet(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `seo-change-set-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    title: stringOr(input.title),
    description: stringOr(input.description),
    sourceType: stringOr(input.sourceType || 'human'),
    sourceId: stringOr(input.sourceId),
    taskId: stringOr(input.taskId),
    operationalRunId: stringOr(input.operationalRunId),
    status: stringOr(input.status || 'recorded'),
    appliedAt: nullableString(input.appliedAt),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateSeoChangeSet(entity);
  return entity;
}

export function createSeoImpactObservation(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `seo-impact-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    changeId: stringOr(input.changeId),
    changeSetId: stringOr(input.changeSetId),
    affectedEntityType: stringOr(input.affectedEntityType),
    affectedEntityId: stringOr(input.affectedEntityId),
    baselineWindow: objectOr(input.baselineWindow),
    observationWindow: objectOr(input.observationWindow),
    beforeEvidence: objectOr(input.beforeEvidence),
    afterEvidence: objectOr(input.afterEvidence),
    comparison: objectOr(input.comparison),
    impactDirection: stringOr(input.impactDirection || 'unknown'),
    evidenceStatus: stringOr(input.evidenceStatus || 'missing'),
    evidenceCompleteness: objectOr(input.evidenceCompleteness),
    temporalAssociation: stringOr(input.temporalAssociation || 'unknown'),
    overlappingChangeIds: arrayOfStrings(input.overlappingChangeIds),
    overlappingChangeCount: numberOr(input.overlappingChangeCount, Array.isArray(input.overlappingChangeIds) ? input.overlappingChangeIds.length : 0),
    causalAttribution: stringOr(input.causalAttribution || 'not_established'),
    status: stringOr(input.status || 'pending'),
    observedAt: nullableString(input.observedAt),
    completedAt: nullableString(input.completedAt),
    metadata: objectOr(input.metadata),
    dedupeKey: stringOr(input.dedupeKey || createImpactObservationKey(input)),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateSeoImpactObservation(entity);
  return entity;
}

export function normalizeAffectedEntities(value = []) {
  const items = Array.isArray(value) ? value : [];
  return items.map((item) => ({
    entityType: stringOr(item.entityType || item.type),
    entityId: stringOr(item.entityId || item.id),
    relationship: stringOr(item.relationship || 'affected'),
    metadata: objectOr(item.metadata)
  })).filter((item) => item.entityType && item.entityId);
}

export function createImpactObservationKey(input = {}) {
  return [input.organizationId, input.projectId, input.changeId, input.changeSetId, input.affectedEntityType, input.affectedEntityId, input.baselineWindow?.baselineStart || input.baselineWindow?.start || '', input.baselineWindow?.baselineEnd || input.baselineWindow?.end || '', input.observationWindow?.observationStart || input.observationWindow?.start || '', input.observationWindow?.observationEnd || input.observationWindow?.end || ''].map((part) => String(part || '').trim()).join('|');
}

export function compareSafe(current, baseline) {
  const now = Number(current || 0);
  const before = Number(baseline || 0);
  const absolute = now - before;
  return { current: now, baseline: before, absolute, percent: before === 0 ? null : (absolute / before) * 100, baselineWasZero: before === 0 };
}

export function comparePosition(current, baseline) {
  if (current == null || baseline == null || !Number.isFinite(Number(current)) || !Number.isFinite(Number(baseline))) return { current: current ?? null, baseline: baseline ?? null, positionDelta: null, positionDirection: 'unknown' };
  const positionDelta = Number(current) - Number(baseline);
  return { current: Number(current), baseline: Number(baseline), positionDelta, positionDirection: positionDelta < 0 ? 'improved' : positionDelta > 0 ? 'declined' : 'unchanged' };
}

export function canTransitionChange(from, to) {
  return from === to || (CHANGE_TRANSITIONS[from] || []).includes(to);
}

export function canTransitionImpactObservation(from, to) {
  return from === to || (OBSERVATION_TRANSITIONS[from] || []).includes(to);
}

export function validateSeoChange(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'changeType', 'status', 'recordedAt', 'sourceType']);
  if (!SEO_CHANGE_TYPES.includes(entity.changeType)) throw new Error(`Unsupported SEO change type: ${entity.changeType}`);
  if (!SEO_CHANGE_STATUSES.includes(entity.status)) throw new Error(`Invalid SEO change status: ${entity.status}`);
  if (!SEO_CHANGE_SOURCE_TYPES.includes(entity.sourceType)) throw new Error(`Invalid SEO change source type: ${entity.sourceType}`);
  for (const item of entity.affectedEntities) if (!SEO_AFFECTED_ENTITY_TYPES.includes(item.entityType)) throw new Error(`Invalid affected entity type: ${item.entityType}`);
  return true;
}

export function validateSeoChangeSet(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'title', 'sourceType', 'status']);
  if (!SEO_CHANGE_SET_STATUSES.includes(entity.status)) throw new Error(`Invalid SEO change set status: ${entity.status}`);
  if (!SEO_CHANGE_SOURCE_TYPES.includes(entity.sourceType)) throw new Error(`Invalid SEO change set source type: ${entity.sourceType}`);
  return true;
}

export function validateSeoImpactObservation(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'changeId', 'affectedEntityType', 'affectedEntityId', 'impactDirection', 'evidenceStatus', 'temporalAssociation', 'causalAttribution', 'status']);
  if (!SEO_AFFECTED_ENTITY_TYPES.includes(entity.affectedEntityType)) throw new Error(`Invalid impact entity type: ${entity.affectedEntityType}`);
  if (!SEO_IMPACT_DIRECTIONS.includes(entity.impactDirection)) throw new Error(`Invalid impact direction: ${entity.impactDirection}`);
  if (!SEO_EVIDENCE_STATUSES.includes(entity.evidenceStatus)) throw new Error(`Invalid evidence status: ${entity.evidenceStatus}`);
  if (!SEO_TEMPORAL_ASSOCIATIONS.includes(entity.temporalAssociation)) throw new Error(`Invalid temporal association: ${entity.temporalAssociation}`);
  if (!SEO_CAUSAL_ATTRIBUTIONS.includes(entity.causalAttribution)) throw new Error(`Invalid causal attribution: ${entity.causalAttribution}`);
  if (!SEO_IMPACT_STATUSES.includes(entity.status)) throw new Error(`Invalid impact observation status: ${entity.status}`);
  if (hasInvalidNumber(entity.comparison) || hasInvalidNumber(entity.evidenceCompleteness)) throw new Error('Impact observation contains invalid numeric evidence.');
  return true;
}

function hasInvalidNumber(value) {
  if (typeof value === 'number') return !Number.isFinite(value);
  if (!value || typeof value !== 'object') return false;
  return Object.values(value).some(hasInvalidNumber);
}
function required(entity, fields) {
  const missing = fields.filter((field) => entity[field] === undefined || entity[field] === null || entity[field] === '');
  if (missing.length) throw new Error(`Missing SEO impact fields: ${missing.join(', ')}`);
}
function stringOr(value, fallback = '') { return value === undefined || value === null || value === '' ? fallback : String(value).trim(); }
function nullableString(value) { return value === undefined || value === null || value === '' ? null : String(value).trim(); }
function numberOr(value, fallback) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? structuredClone(value) : {}; }
function arrayOfStrings(value) { return Array.isArray(value) ? value.map((item) => String(item || '').trim()).filter(Boolean) : []; }
