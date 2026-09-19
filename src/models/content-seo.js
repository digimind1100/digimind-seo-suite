import { KEYWORD_INTENTS } from './seo-intelligence.js';

export const CONTENT_TYPES = ['homepage', 'landing_page', 'blog_post', 'guide', 'category', 'product', 'service', 'comparison', 'faq', 'other'];
export const CONTENT_STATUSES = ['idea', 'planned', 'draft', 'published', 'updating', 'archived'];
export const CONTENT_SOURCES = ['manual', 'project_page', 'import', 'planner', 'system'];
export const CONTENT_OPPORTUNITY_TYPES = ['missing_content', 'keyword_without_page', 'content_without_keyword', 'content_refresh', 'keyword_cannibalization', 'competitor_content_gap', 'serp_content_gap', 'metadata_alignment', 'internal_link_opportunity', 'other'];
export const CONTENT_OPPORTUNITY_STATUSES = ['new', 'reviewing', 'accepted', 'dismissed', 'converted_to_task', 'completed'];
export const CONTENT_BRIEF_STATUSES = ['draft', 'review', 'approved', 'rejected', 'used', 'archived'];
export const CONTENT_REVIEW_STATES = ['fresh', 'review_due', 'stale', 'unknown'];
export const CONTENT_PRIORITIES = ['low', 'normal', 'high', 'critical'];

export function createContentItem(input = {}, { now = new Date().toISOString() } = {}) {
  const item = {
    id: stringOr(input.id, `content-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    projectPageId: stringOr(input.projectPageId),
    contentType: stringOr(input.contentType || 'other'),
    title: stringOr(input.title),
    slug: stringOr(input.slug || slugify(input.title)),
    status: stringOr(input.status || 'planned'),
    primaryKeywordId: stringOr(input.primaryKeywordId),
    secondaryKeywordIds: arrayOfStrings(input.secondaryKeywordIds),
    searchIntent: stringOr(input.searchIntent || 'unknown'),
    topic: stringOr(input.topic),
    language: stringOr(input.language || 'en'),
    wordCount: numberOr(input.wordCount, 0),
    publishedAt: nullableString(input.publishedAt),
    lastReviewedAt: nullableString(input.lastReviewedAt),
    source: stringOr(input.source || 'manual'),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateContentItem(item);
  return item;
}

export function createContentAnalysisSnapshot(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = deepFreeze({
    id: stringOr(input.id, `content-analysis-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    contentItemId: stringOr(input.contentItemId),
    projectPageId: stringOr(input.projectPageId),
    capturedAt: input.capturedAt || now,
    sourceSnapshotId: stringOr(input.sourceSnapshotId),
    analysis: normalizeContentAnalysis(input.analysis || {}),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now
  });
  validateContentAnalysisSnapshot(entity);
  return entity;
}

export function createContentOpportunity(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `content-opportunity-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    opportunityType: stringOr(input.opportunityType || 'other'),
    keywordId: stringOr(input.keywordId),
    contentItemId: stringOr(input.contentItemId),
    projectPageId: stringOr(input.projectPageId),
    competitorId: stringOr(input.competitorId),
    priority: stringOr(input.priority || 'normal'),
    status: stringOr(input.status || 'new'),
    evidence: objectOr(input.evidence),
    source: stringOr(input.source || 'system'),
    detectedAt: input.detectedAt || now,
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateContentOpportunity(entity);
  return entity;
}

export function createContentBrief(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `content-brief-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    keywordId: stringOr(input.keywordId),
    marketId: stringOr(input.marketId),
    contentItemId: stringOr(input.contentItemId),
    title: stringOr(input.title),
    objective: stringOr(input.objective),
    searchIntent: stringOr(input.searchIntent || 'unknown'),
    targetPageType: stringOr(input.targetPageType || 'other'),
    recommendedSections: normalizeSections(input.recommendedSections),
    supportingKeywords: arrayOfStrings(input.supportingKeywords),
    competitorEvidence: arrayOr(input.competitorEvidence),
    serpEvidence: objectOr(input.serpEvidence),
    status: stringOr(input.status || 'draft'),
    createdBy: stringOr(input.createdBy),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateContentBrief(entity);
  return entity;
}

export function normalizeContentAnalysis(input = {}) {
  const headings = Array.isArray(input.headings) ? input.headings.map((heading) => ({
    level: Number(heading.level) || 0,
    text: stringOr(heading.text)
  })).filter((heading) => heading.level > 0 || heading.text) : [];
  return {
    title: stringOr(input.title),
    titleLength: numberOr(input.titleLength, stringOr(input.title).length),
    headings,
    text: stringOr(input.text),
    textLength: numberOr(input.textLength, stringOr(input.text).length),
    wordCount: numberOr(input.wordCount, countWords(input.text)),
    paragraphs: numberOr(input.paragraphs, 0),
    internalLinks: numberOr(input.internalLinks, 0),
    externalLinks: numberOr(input.externalLinks, 0),
    images: numberOr(input.images, 0),
    keywordUsage: objectOr(input.keywordUsage),
    structuralSignals: objectOr(input.structuralSignals)
  };
}

export function calculateReviewState(contentItem, latestAnalysis = null, { now = new Date(), reviewDueDays = 180, staleDays = 365 } = {}) {
  const dates = [contentItem?.lastReviewedAt, latestAnalysis?.capturedAt, contentItem?.publishedAt].filter(Boolean).map((value) => new Date(value).getTime()).filter(Number.isFinite);
  if (!contentItem || contentItem.status !== 'published' || dates.length === 0) return 'unknown';
  const ageDays = (new Date(now).getTime() - Math.max(...dates)) / 86400000;
  if (ageDays >= staleDays) return 'stale';
  if (ageDays >= reviewDueDays) return 'review_due';
  return 'fresh';
}

export function createContentSeoSignals({ contentItem, latestAnalysis, keywordUsage, reviewState } = {}) {
  const usage = keywordUsage || latestAnalysis?.analysis?.keywordUsage || {};
  return {
    primaryKeywordAssigned: Boolean(contentItem?.primaryKeywordId),
    primaryKeywordInTitle: Boolean(usage.primary?.inTitle),
    primaryKeywordInH1: Boolean(usage.primary?.inH1),
    primaryKeywordInHeadings: Boolean(usage.primary?.inHeadings),
    primaryKeywordInText: Boolean(usage.primary?.inText),
    internalLinksCount: Number(latestAnalysis?.analysis?.internalLinks || 0),
    externalLinksCount: Number(latestAnalysis?.analysis?.externalLinks || 0),
    wordCount: Number(latestAnalysis?.analysis?.wordCount || contentItem?.wordCount || 0),
    reviewState: CONTENT_REVIEW_STATES.includes(reviewState) ? reviewState : 'unknown',
    targetPageMapped: Boolean(contentItem?.projectPageId)
  };
}

export function validateContentItem(item) {
  required(item, ['id', 'organizationId', 'projectId', 'contentType', 'status', 'source']);
  if (!CONTENT_TYPES.includes(item.contentType)) throw new Error(`Invalid content type: ${item.contentType}`);
  if (!CONTENT_STATUSES.includes(item.status)) throw new Error(`Invalid content status: ${item.status}`);
  if (!CONTENT_SOURCES.includes(item.source)) throw new Error(`Invalid content source: ${item.source}`);
  if (!KEYWORD_INTENTS.includes(item.searchIntent)) throw new Error(`Invalid content search intent: ${item.searchIntent}`);
  return true;
}

export function validateContentAnalysisSnapshot(snapshot) {
  required(snapshot, ['id', 'organizationId', 'projectId', 'contentItemId', 'capturedAt']);
  return true;
}

export function validateContentOpportunity(opportunity) {
  required(opportunity, ['id', 'organizationId', 'projectId', 'opportunityType', 'priority', 'status', 'detectedAt']);
  if (!CONTENT_OPPORTUNITY_TYPES.includes(opportunity.opportunityType)) throw new Error(`Invalid content opportunity type: ${opportunity.opportunityType}`);
  if (!CONTENT_OPPORTUNITY_STATUSES.includes(opportunity.status)) throw new Error(`Invalid content opportunity status: ${opportunity.status}`);
  if (!CONTENT_PRIORITIES.includes(opportunity.priority)) throw new Error(`Invalid content opportunity priority: ${opportunity.priority}`);
  return true;
}

export function validateContentBrief(brief) {
  required(brief, ['id', 'organizationId', 'projectId', 'keywordId', 'title', 'status']);
  if (!CONTENT_BRIEF_STATUSES.includes(brief.status)) throw new Error(`Invalid content brief status: ${brief.status}`);
  if (!KEYWORD_INTENTS.includes(brief.searchIntent)) throw new Error(`Invalid content brief search intent: ${brief.searchIntent}`);
  return true;
}

export function countWords(value = '') {
  const text = String(value || '').trim();
  return text ? text.split(/\s+/).length : 0;
}

function slugify(value = '') {
  return String(value || '').normalize('NFKC').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function required(entity, fields) {
  const missing = fields.filter((field) => entity[field] === undefined || entity[field] === null || entity[field] === '');
  if (missing.length) throw new Error(`Missing content SEO fields: ${missing.join(', ')}`);
}
function stringOr(value, fallback = '') { return value === undefined || value === null || value === '' ? fallback : String(value).trim(); }
function nullableString(value) { return value === undefined || value === null || value === '' ? null : String(value).trim(); }
function numberOr(value, fallback) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? structuredClone(value) : {}; }
function arrayOr(value) { return Array.isArray(value) ? structuredClone(value) : []; }
function arrayOfStrings(value) { return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []; }
function normalizeSections(value) {
  return Array.isArray(value) ? value.map((section) => typeof section === 'string' ? { title: section, source: 'explicit_evidence' } : { title: stringOr(section.title), source: stringOr(section.source || 'explicit_evidence'), evidence: objectOr(section.evidence) }).filter((section) => section.title) : [];
}
function deepFreeze(value) {
  if (!value || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}
