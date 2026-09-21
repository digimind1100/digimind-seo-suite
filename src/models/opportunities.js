export const OPPORTUNITY_CATEGORIES = ['technical', 'content', 'keyword', 'search_performance', 'site_architecture', 'backlink', 'optimization'];
export const OPPORTUNITY_STATUSES = ['new', 'reviewing', 'accepted', 'dismissed', 'deferred', 'converted_to_task', 'resolved', 'superseded', 'stale'];
export const OPPORTUNITY_SCOPES = ['project', 'page', 'content', 'keyword', 'technical', 'site', 'backlink', 'prospect'];
export const PRIORITY_LEVELS = ['low', 'medium', 'high', 'unknown'];
export const EVIDENCE_STRENGTHS = ['insufficient', 'limited', 'developing', 'established', 'conflicted'];
export const FRESHNESS_STATES = ['current', 'aging', 'stale', 'unknown'];
export const RELATIONSHIP_TYPES = ['related_to', 'supports', 'duplicates', 'supersedes', 'blocked_by'];

const TRANSITIONS = {
  new: ['reviewing', 'accepted', 'dismissed', 'deferred', 'stale', 'superseded'],
  reviewing: ['accepted', 'dismissed', 'deferred', 'stale', 'superseded'],
  accepted: ['converted_to_task', 'resolved', 'dismissed', 'deferred', 'stale', 'superseded'],
  dismissed: ['stale'],
  deferred: ['reviewing', 'accepted', 'dismissed', 'stale'],
  converted_to_task: ['resolved', 'stale', 'superseded'],
  resolved: ['stale'],
  superseded: [],
  stale: []
};

export function createOpportunityCandidate(input = {}) {
  return {
    sourceType: stringOr(input.sourceType),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    opportunityType: stringOr(input.opportunityType),
    category: stringOr(input.category),
    title: stringOr(input.title),
    summary: stringOr(input.summary),
    scope: stringOr(input.scope || 'project'),
    primaryEntityType: stringOr(input.primaryEntityType || 'project'),
    primaryEntityId: stringOr(input.primaryEntityId || input.projectId),
    sourceReferences: arrayOr(input.sourceReferences),
    evidenceReferences: arrayOr(input.evidenceReferences),
    entityReferences: arrayOr(input.entityReferences),
    priorityDimensions: normalizePriorityDimensions(input.priorityDimensions),
    freshness: normalizeFreshness(input.freshness),
    actionConcept: stringOr(input.actionConcept || input.opportunityType),
    metadata: objectOr(input.metadata)
  };
}

export function createUnifiedSeoOpportunity(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `opportunity-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    opportunityType: stringOr(input.opportunityType),
    category: stringOr(input.category),
    title: stringOr(input.title),
    summary: stringOr(input.summary),
    status: stringOr(input.status || 'new'),
    scope: stringOr(input.scope || 'project'),
    primaryEntityType: stringOr(input.primaryEntityType || 'project'),
    primaryEntityId: stringOr(input.primaryEntityId || input.projectId),
    sourceReferences: arrayOr(input.sourceReferences),
    evidenceReferences: arrayOr(input.evidenceReferences),
    entityReferences: arrayOr(input.entityReferences),
    priorityDimensions: normalizePriorityDimensions(input.priorityDimensions),
    freshness: normalizeFreshness(input.freshness),
    fingerprint: stringOr(input.fingerprint),
    taskId: stringOr(input.taskId),
    recurrenceOfOpportunityId: stringOr(input.recurrenceOfOpportunityId),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateOpportunity(entity);
  return entity;
}

export function createOpportunityRelationship(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `opportunity-rel-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    fromOpportunityId: stringOr(input.fromOpportunityId),
    toOpportunityId: stringOr(input.toOpportunityId),
    relationshipType: stringOr(input.relationshipType || 'related_to'),
    evidence: objectOr(input.evidence),
    createdAt: input.createdAt || now
  };
  required(entity, ['id', 'organizationId', 'projectId', 'fromOpportunityId', 'toOpportunityId', 'relationshipType']);
  if (!RELATIONSHIP_TYPES.includes(entity.relationshipType)) throw new Error(`Invalid opportunity relationship type: ${entity.relationshipType}`);
  return entity;
}

export function canTransitionOpportunity(from, to) {
  return from === to || (TRANSITIONS[from] || []).includes(to);
}

export function validateOpportunity(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'opportunityType', 'category', 'title', 'status', 'scope', 'primaryEntityType', 'primaryEntityId', 'fingerprint']);
  if (!OPPORTUNITY_CATEGORIES.includes(entity.category)) throw new Error(`Invalid opportunity category: ${entity.category}`);
  if (!OPPORTUNITY_STATUSES.includes(entity.status)) throw new Error(`Invalid opportunity status: ${entity.status}`);
  if (!OPPORTUNITY_SCOPES.includes(entity.scope)) throw new Error(`Invalid opportunity scope: ${entity.scope}`);
  return true;
}

export function normalizePriorityDimensions(value = {}) {
  const dimensions = {
    impactPotential: level(value.impactPotential),
    urgency: level(value.urgency),
    effort: level(value.effort),
    evidenceStrength: EVIDENCE_STRENGTHS.includes(value.evidenceStrength) ? value.evidenceStrength : 'limited',
    businessAlignment: level(value.businessAlignment),
    risk: level(value.risk),
    freshness: FRESHNESS_STATES.includes(value.freshness) ? value.freshness : 'unknown'
  };
  if (Object.prototype.hasOwnProperty.call(value, 'score') || Object.prototype.hasOwnProperty.call(value, 'priorityScore')) throw new Error('Universal opportunity scores are not supported.');
  return dimensions;
}

function normalizeFreshness(value = {}) {
  if (typeof value === 'string') return { state: FRESHNESS_STATES.includes(value) ? value : 'unknown' };
  return { state: FRESHNESS_STATES.includes(value.state) ? value.state : 'unknown', observedAt: stringOr(value.observedAt), checkedAt: stringOr(value.checkedAt) };
}
function level(value) { return PRIORITY_LEVELS.includes(value) ? value : 'unknown'; }
function required(entity, fields) { const missing = fields.filter((field) => entity[field] === undefined || entity[field] === null || entity[field] === ''); if (missing.length) throw new Error(`Missing opportunity fields: ${missing.join(', ')}`); }
function stringOr(value, fallback = '') { return value === undefined || value === null || value === '' ? fallback : String(value).trim(); }
function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? structuredClone(value) : {}; }
function arrayOr(value) { return Array.isArray(value) ? structuredClone(value) : []; }
