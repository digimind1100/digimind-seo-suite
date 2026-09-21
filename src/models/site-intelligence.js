export const SITE_RUN_STATUSES = ['pending', 'running', 'completed', 'completed_with_warnings', 'failed', 'cancelled'];
export const DISCOVERY_SOURCES = ['configured_seed', 'sitemap', 'internal_link', 'project_page', 'search_performance', 'serp_evidence'];
export const CRAWLABILITY_STATES = ['crawlable', 'blocked_by_robots', 'out_of_scope', 'fetch_failed', 'unsupported', 'unknown'];
export const INDEXABILITY_STATES = ['indexable', 'noindex', 'canonicalized_elsewhere', 'redirected', 'not_found', 'gone', 'server_error', 'blocked_or_unverifiable', 'unknown'];
export const SITEMAP_TYPES = ['url_set', 'sitemap_index', 'unknown'];
export const ROBOTS_FETCH_STATUSES = ['success', 'not_found', 'forbidden', 'timeout', 'network_failure', 'malformed_content', 'unsupported_response', 'unknown'];

export function createSiteDiscoveryRun(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `site-discovery-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    status: stringOr(input.status || 'pending'),
    startedAt: nullableString(input.startedAt),
    completedAt: nullableString(input.completedAt),
    sourceTypes: arrayOfStrings(input.sourceTypes),
    limits: objectOr(input.limits),
    discoveredCount: numberOr(input.discoveredCount, 0),
    acceptedCount: numberOr(input.acceptedCount, 0),
    rejectedCount: numberOr(input.rejectedCount, 0),
    coverageStatus: stringOr(input.coverageStatus || 'unknown'),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  required(entity, ['id', 'organizationId', 'projectId', 'status']);
  if (!SITE_RUN_STATUSES.includes(entity.status)) throw new Error(`Invalid site discovery status: ${entity.status}`);
  return entity;
}

export function createDiscoveredUrl(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `discovered-url-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    normalizedUrl: stringOr(input.normalizedUrl),
    originalUrl: stringOr(input.originalUrl || input.normalizedUrl),
    host: stringOr(input.host),
    path: stringOr(input.path || '/'),
    discoverySources: arrayOr(input.discoverySources),
    firstDiscoveredAt: input.firstDiscoveredAt || now,
    lastDiscoveredAt: input.lastDiscoveredAt || now,
    minimumDepth: numberOr(input.minimumDepth, 0),
    scopeStatus: stringOr(input.scopeStatus || 'unknown'),
    projectPageId: stringOr(input.projectPageId),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  required(entity, ['id', 'organizationId', 'projectId', 'normalizedUrl']);
  return entity;
}

export function createSitemapSource(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `sitemap-source-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    url: stringOr(input.url),
    type: stringOr(input.type || 'unknown'),
    status: stringOr(input.status || 'pending'),
    parentSitemapId: stringOr(input.parentSitemapId),
    discoveredFrom: stringOr(input.discoveredFrom),
    lastFetchedAt: nullableString(input.lastFetchedAt),
    lastProcessedAt: nullableString(input.lastProcessedAt),
    contentHash: stringOr(input.contentHash),
    urlCount: numberOr(input.urlCount, 0),
    childSitemapCount: numberOr(input.childSitemapCount, 0),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  required(entity, ['id', 'organizationId', 'projectId', 'url', 'type']);
  if (!SITEMAP_TYPES.includes(entity.type)) throw new Error(`Invalid sitemap type: ${entity.type}`);
  return entity;
}

export function createRobotsSnapshot(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `robots-snapshot-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    url: stringOr(input.url),
    fetchedAt: input.fetchedAt || now,
    statusCode: numberOr(input.statusCode, 0),
    fetchStatus: stringOr(input.fetchStatus || 'unknown'),
    contentHash: stringOr(input.contentHash),
    declaredSitemaps: arrayOfStrings(input.declaredSitemaps),
    parserStatus: stringOr(input.parserStatus || 'unknown'),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now
  };
  required(entity, ['id', 'organizationId', 'projectId', 'url', 'fetchStatus']);
  if (!ROBOTS_FETCH_STATUSES.includes(entity.fetchStatus)) throw new Error(`Invalid robots fetch status: ${entity.fetchStatus}`);
  return entity;
}

export function createSiteCrawlRun(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `site-crawl-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    discoveryRunId: stringOr(input.discoveryRunId),
    status: stringOr(input.status || 'pending'),
    startedAt: nullableString(input.startedAt),
    completedAt: nullableString(input.completedAt),
    seedUrls: arrayOfStrings(input.seedUrls),
    crawlBudget: objectOr(input.crawlBudget),
    queuedCount: numberOr(input.queuedCount, 0),
    visitedCount: numberOr(input.visitedCount, 0),
    successCount: numberOr(input.successCount, 0),
    failureCount: numberOr(input.failureCount, 0),
    blockedCount: numberOr(input.blockedCount, 0),
    maxDepthReached: numberOr(input.maxDepthReached, 0),
    coverageStatus: stringOr(input.coverageStatus || 'unknown'),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  required(entity, ['id', 'organizationId', 'projectId', 'status']);
  if (!SITE_RUN_STATUSES.includes(entity.status)) throw new Error(`Invalid site crawl status: ${entity.status}`);
  return entity;
}

export function createCrawlabilityAssessment(input = {}) {
  const state = stringOr(input.state || 'unknown');
  if (!CRAWLABILITY_STATES.includes(state)) throw new Error(`Invalid crawlability state: ${state}`);
  return { state, userAgent: stringOr(input.userAgent), evidence: objectOr(input.evidence), evaluatedAt: input.evaluatedAt || new Date().toISOString() };
}

export function createIndexabilityAssessment(input = {}) {
  const state = stringOr(input.state || 'unknown');
  if (!INDEXABILITY_STATES.includes(state)) throw new Error(`Invalid indexability state: ${state}`);
  return { state, reasons: arrayOfStrings(input.reasons), evidence: objectOr(input.evidence), indexed: undefined, evaluatedAt: input.evaluatedAt || new Date().toISOString() };
}

function required(entity, fields) {
  const missing = fields.filter((field) => entity[field] === undefined || entity[field] === null || entity[field] === '');
  if (missing.length) throw new Error(`Missing site intelligence fields: ${missing.join(', ')}`);
}
function stringOr(value, fallback = '') { return value === undefined || value === null || value === '' ? fallback : String(value).trim(); }
function nullableString(value) { return value === undefined || value === null || value === '' ? null : String(value).trim(); }
function numberOr(value, fallback) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? structuredClone(value) : {}; }
function arrayOr(value) { return Array.isArray(value) ? structuredClone(value) : []; }
function arrayOfStrings(value) { return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []; }
