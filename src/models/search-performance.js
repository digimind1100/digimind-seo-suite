import { normalizeKeyword, normalizeUrl } from './seo-intelligence.js';

export const PERFORMANCE_SOURCE_STATUSES = ['active', 'paused', 'disconnected', 'error'];
export const PERFORMANCE_SYNC_STATUSES = ['pending', 'running', 'completed', 'completed_with_warnings', 'failed', 'cancelled'];
export const PERFORMANCE_SIGNAL_TYPES = ['ctr_review_opportunity', 'near_ranking_opportunity', 'untracked_query_opportunity', 'query_decline', 'new_query_detected', 'new_page_search_traffic'];
export const PERFORMANCE_SIGNAL_STATUSES = ['new', 'reviewing', 'accepted', 'dismissed', 'converted_to_task', 'resolved'];
export const PERFORMANCE_PRIORITIES = ['low', 'normal', 'high', 'critical'];

export function createSearchPerformanceSource(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `performance-source-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    provider: stringOr(input.provider || 'mock'),
    externalPropertyId: stringOr(input.externalPropertyId),
    propertyType: stringOr(input.propertyType || 'domain'),
    status: stringOr(input.status || 'active'),
    connectedAt: input.connectedAt || now,
    lastSuccessfulSyncAt: nullableString(input.lastSuccessfulSyncAt),
    lastAttemptedSyncAt: nullableString(input.lastAttemptedSyncAt),
    metadata: sanitizeMetadata(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateSearchPerformanceSource(entity);
  return entity;
}

export function createPerformanceSyncRun(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `performance-sync-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    sourceId: stringOr(input.sourceId),
    periodStart: stringOr(input.periodStart),
    periodEnd: stringOr(input.periodEnd),
    status: stringOr(input.status || 'pending'),
    requestedDimensions: arrayOfStrings(input.requestedDimensions),
    recordCount: numberOr(input.recordCount, 0),
    provider: stringOr(input.provider || 'mock'),
    startedAt: nullableString(input.startedAt),
    completedAt: nullableString(input.completedAt),
    partial: booleanOr(input.partial, false),
    truncated: booleanOr(input.truncated, false),
    errorSummary: stringOr(input.errorSummary),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validatePerformanceSyncRun(entity);
  return entity;
}

export function createSearchPerformanceRecord(input = {}, { now = new Date().toISOString() } = {}) {
  const query = stringOr(input.query);
  const pageUrl = stringOr(input.pageUrl);
  const clicks = numberOr(input.clicks, 0);
  const impressions = numberOr(input.impressions, 0);
  const ctr = input.ctr === undefined || input.ctr === null || input.ctr === '' ? safeCtr(clicks, impressions) : numberOr(input.ctr, null);
  const entity = {
    id: stringOr(input.id, `performance-record-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    sourceId: stringOr(input.sourceId),
    syncRunId: stringOr(input.syncRunId),
    date: stringOr(input.date),
    query,
    normalizedQuery: stringOr(input.normalizedQuery || normalizePerformanceQuery(query)),
    pageUrl,
    normalizedPageUrl: stringOr(input.normalizedPageUrl || (pageUrl ? normalizeUrl(pageUrl) : '')),
    country: nullableString(input.country),
    device: nullableString(input.device),
    searchAppearance: nullableString(input.searchAppearance),
    searchType: nullableString(input.searchType),
    clicks,
    impressions,
    ctr,
    averagePosition: nullablePositiveNumber(input.averagePosition),
    provider: stringOr(input.provider || 'mock'),
    observationKey: stringOr(input.observationKey),
    createdAt: input.createdAt || now
  };
  entity.observationKey ||= createObservationKey(entity);
  validateSearchPerformanceRecord(entity);
  return entity;
}

export function createSearchPerformanceSignal(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `performance-signal-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    signalType: stringOr(input.signalType),
    query: stringOr(input.query),
    keywordId: stringOr(input.keywordId),
    projectPageId: stringOr(input.projectPageId),
    contentItemId: stringOr(input.contentItemId),
    periodStart: stringOr(input.periodStart),
    periodEnd: stringOr(input.periodEnd),
    priority: stringOr(input.priority || 'normal'),
    evidence: objectOr(input.evidence),
    status: stringOr(input.status || 'new'),
    detectedAt: input.detectedAt || now,
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateSearchPerformanceSignal(entity);
  return entity;
}

export function normalizePerformanceQuery(value = '') {
  return normalizeKeyword(value);
}

export function createObservationKey(record = {}) {
  return [
    record.organizationId,
    record.projectId,
    record.sourceId,
    record.date,
    record.normalizedQuery || '',
    record.normalizedPageUrl || '',
    record.country || '',
    record.device || '',
    record.searchAppearance || '',
    record.searchType || ''
  ].join('|');
}

export function aggregatePerformanceRecords(records = []) {
  const clicks = sum(records, 'clicks');
  const impressions = sum(records, 'impressions');
  const ctr = safeCtr(clicks, impressions);
  const weightedPosition = weightedAverage(records.filter((record) => record.averagePosition != null), 'averagePosition', 'impressions');
  return { clicks, impressions, ctr, averagePosition: weightedPosition };
}

export function compareMetric(current, previous) {
  const currentValue = Number(current || 0);
  const previousValue = Number(previous || 0);
  const absolute = currentValue - previousValue;
  return {
    absolute,
    percent: previousValue === 0 ? null : Number(((absolute / previousValue) * 100).toFixed(2)),
    baselineWasZero: previousValue === 0
  };
}

export function positionChange(current, previous) {
  if (!Number.isFinite(Number(current)) || !Number.isFinite(Number(previous))) return { positionDelta: null, positionDirection: 'unknown' };
  const positionDelta = Number((Number(current) - Number(previous)).toFixed(2));
  const positionDirection = positionDelta < 0 ? 'improved' : positionDelta > 0 ? 'declined' : 'unchanged';
  return { positionDelta, positionDirection };
}

export function performanceFreshness({ latestPerformanceDate, lastSuccessfulSyncAt } = {}, { now = new Date(), expectedDelayDays = 3, staleAfterDays = 14 } = {}) {
  const latest = latestPerformanceDate || lastSuccessfulSyncAt;
  if (!latest) return 'unknown';
  const ageDays = (new Date(now).getTime() - new Date(latest).getTime()) / 86400000;
  if (ageDays <= expectedDelayDays) return 'fresh';
  if (ageDays <= staleAfterDays) return 'delayed';
  return 'stale';
}

export function validateSearchPerformanceSource(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'provider', 'status']);
  if (!PERFORMANCE_SOURCE_STATUSES.includes(entity.status)) throw new Error(`Invalid performance source status: ${entity.status}`);
  return true;
}
export function validatePerformanceSyncRun(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'sourceId', 'periodStart', 'periodEnd', 'status', 'provider']);
  if (!PERFORMANCE_SYNC_STATUSES.includes(entity.status)) throw new Error(`Invalid performance sync status: ${entity.status}`);
  return true;
}
export function validateSearchPerformanceRecord(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'sourceId', 'syncRunId', 'date', 'provider', 'observationKey']);
  if (entity.clicks < 0 || !Number.isFinite(entity.clicks)) throw new Error('Invalid clicks metric.');
  if (entity.impressions < 0 || !Number.isFinite(entity.impressions)) throw new Error('Invalid impressions metric.');
  if (entity.ctr != null && (!Number.isFinite(entity.ctr) || entity.ctr < 0)) throw new Error('Invalid CTR metric.');
  if (entity.averagePosition != null && (!Number.isFinite(entity.averagePosition) || entity.averagePosition <= 0)) throw new Error('Invalid average position metric.');
  return true;
}
export function validateSearchPerformanceSignal(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'signalType', 'periodStart', 'periodEnd', 'priority', 'status', 'detectedAt']);
  if (!PERFORMANCE_SIGNAL_TYPES.includes(entity.signalType)) throw new Error(`Invalid performance signal type: ${entity.signalType}`);
  if (!PERFORMANCE_SIGNAL_STATUSES.includes(entity.status)) throw new Error(`Invalid performance signal status: ${entity.status}`);
  if (!PERFORMANCE_PRIORITIES.includes(entity.priority)) throw new Error(`Invalid performance signal priority: ${entity.priority}`);
  return true;
}

export function safeCtr(clicks, impressions) {
  const c = Number(clicks || 0);
  const i = Number(impressions || 0);
  return i > 0 ? Number((c / i).toFixed(6)) : 0;
}
function weightedAverage(records, field, weightField) {
  const totalWeight = records.reduce((sumValue, record) => sumValue + Math.max(0, Number(record[weightField] || 0)), 0);
  if (!totalWeight) return null;
  return Number((records.reduce((sumValue, record) => sumValue + (Number(record[field]) * Math.max(0, Number(record[weightField] || 0))), 0) / totalWeight).toFixed(2));
}
function sum(items, field) { return items.reduce((total, item) => total + Number(item[field] || 0), 0); }
function required(entity, fields) {
  const missing = fields.filter((field) => entity[field] === undefined || entity[field] === null || entity[field] === '');
  if (missing.length) throw new Error(`Missing search performance fields: ${missing.join(', ')}`);
}
function stringOr(value, fallback = '') { return value === undefined || value === null || value === '' ? fallback : String(value).trim(); }
function nullableString(value) { return value === undefined || value === null || value === '' ? null : String(value).trim(); }
function numberOr(value, fallback) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function nullablePositiveNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return Number.NaN;
  return parsed;
}
function booleanOr(value, fallback) { if (value === true || value === 'true') return true; if (value === false || value === 'false') return false; return fallback; }
function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? structuredClone(value) : {}; }
function arrayOfStrings(value) { return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []; }
function sanitizeMetadata(value) {
  const clean = objectOr(value);
  for (const key of Object.keys(clean)) if (/token|secret|password|api[-_]?key|credential/i.test(key)) delete clean[key];
  return clean;
}
