export const CRAWL_RUN_STATUSES = ['pending', 'running', 'completed', 'completed_with_warnings', 'failed', 'cancelled'];
export const ISSUE_CATEGORIES = ['indexability', 'status', 'redirect', 'canonical', 'metadata', 'headings', 'content', 'links', 'images', 'language', 'security', 'structured_data', 'other'];
export const ISSUE_SEVERITIES = ['info', 'warning', 'error', 'critical'];
export const ISSUE_STATUSES = ['open', 'ignored', 'resolved'];
export const TECHNICAL_SEO_ISSUE_CODES = [
  'PAGE_4XX', 'PAGE_5XX', 'REDIRECTED_PAGE', 'REDIRECT_CHAIN_LONG', 'NON_HTML_PAGE',
  'NO_TITLE', 'TITLE_TOO_SHORT', 'TITLE_TOO_LONG',
  'NO_META_DESCRIPTION', 'META_DESCRIPTION_TOO_SHORT', 'META_DESCRIPTION_TOO_LONG',
  'NO_H1', 'MULTIPLE_H1',
  'NO_CANONICAL', 'CANONICAL_EXTERNAL', 'CANONICAL_MISMATCH',
  'NOINDEX_PAGE', 'MISSING_HTML_LANG', 'HTTP_PAGE', 'BROKEN_INTERNAL_LINK', 'MISSING_IMAGE_ALT'
];

export function createTechnicalPageSnapshot(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = deepFreeze({
    id: stringOr(input.id, `tech-snapshot-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    projectPageId: stringOr(input.projectPageId),
    requestedUrl: stringOr(input.requestedUrl),
    finalUrl: stringOr(input.finalUrl || input.requestedUrl),
    capturedAt: input.capturedAt || now,
    fetchProvider: stringOr(input.fetchProvider || 'unknown'),
    statusCode: numberOr(input.statusCode, 0),
    contentType: stringOr(input.contentType),
    redirectChain: arrayOr(input.redirectChain),
    pageData: objectOr(input.pageData),
    technicalSignals: objectOr(input.technicalSignals),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now
  });
  validateTechnicalPageSnapshot(entity);
  return entity;
}

export function createCrawlScope(input = {}) {
  return {
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    startUrls: arrayOfStrings(input.startUrls),
    allowedDomains: arrayOfStrings(input.allowedDomains).map((item) => item.toLowerCase()),
    maxPages: Math.max(1, numberOr(input.maxPages, 100)),
    maxDepth: Math.max(0, numberOr(input.maxDepth, 1)),
    includePatterns: arrayOfStrings(input.includePatterns),
    excludePatterns: arrayOfStrings(input.excludePatterns),
    respectNoindexDiscovery: input.respectNoindexDiscovery !== false,
    metadata: objectOr(input.metadata)
  };
}

export function createTechnicalCrawlRun(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `tech-crawl-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    status: stringOr(input.status || 'pending'),
    scope: createCrawlScope(input.scope || input),
    startedAt: nullableString(input.startedAt),
    completedAt: nullableString(input.completedAt),
    pagesRequested: numberOr(input.pagesRequested, 0),
    pagesFetched: numberOr(input.pagesFetched, 0),
    pagesSucceeded: numberOr(input.pagesSucceeded, 0),
    pagesFailed: numberOr(input.pagesFailed, 0),
    issuesFound: numberOr(input.issuesFound, 0),
    createdByUserId: stringOr(input.createdByUserId),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateTechnicalCrawlRun(entity);
  return entity;
}

export function createTechnicalSeoIssue(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `tech-issue-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    projectPageId: stringOr(input.projectPageId),
    snapshotId: stringOr(input.snapshotId),
    crawlRunId: stringOr(input.crawlRunId),
    issueCode: stringOr(input.issueCode),
    category: stringOr(input.category || 'other'),
    severity: stringOr(input.severity || 'warning'),
    title: stringOr(input.title),
    description: stringOr(input.description),
    evidence: objectOr(input.evidence),
    status: stringOr(input.status || 'open'),
    detectedAt: input.detectedAt || now,
    resolvedAt: nullableString(input.resolvedAt),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateTechnicalSeoIssue(entity);
  return entity;
}

export function validateTechnicalPageSnapshot(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'projectPageId', 'requestedUrl', 'finalUrl', 'capturedAt']);
  return true;
}

export function validateTechnicalCrawlRun(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'status']);
  if (!CRAWL_RUN_STATUSES.includes(entity.status)) throw new Error(`Invalid technical crawl status: ${entity.status}`);
  return true;
}

export function validateTechnicalSeoIssue(entity) {
  required(entity, ['id', 'organizationId', 'projectId', 'projectPageId', 'snapshotId', 'issueCode', 'category', 'severity', 'title']);
  if (!TECHNICAL_SEO_ISSUE_CODES.includes(entity.issueCode)) throw new Error(`Invalid technical SEO issue code: ${entity.issueCode}`);
  if (!ISSUE_CATEGORIES.includes(entity.category)) throw new Error(`Invalid technical SEO issue category: ${entity.category}`);
  if (!ISSUE_SEVERITIES.includes(entity.severity)) throw new Error(`Invalid technical SEO issue severity: ${entity.severity}`);
  if (!ISSUE_STATUSES.includes(entity.status)) throw new Error(`Invalid technical SEO issue status: ${entity.status}`);
  return true;
}

function required(entity, fields) {
  const missing = fields.filter((field) => entity[field] === undefined || entity[field] === null || entity[field] === '');
  if (missing.length) throw new Error(`Missing technical SEO fields: ${missing.join(', ')}`);
}
function stringOr(value, fallback = '') { return value === undefined || value === null || value === '' ? fallback : String(value).trim(); }
function nullableString(value) { return value === undefined || value === null || value === '' ? null : String(value).trim(); }
function numberOr(value, fallback) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? structuredClone(value) : {}; }
function arrayOr(value) { return Array.isArray(value) ? structuredClone(value) : []; }
function arrayOfStrings(value) { return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []; }
function deepFreeze(value) {
  if (!value || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}
