export const SEARCH_MARKET_STATUSES = ['active', 'paused', 'archived'];
export const SEARCH_ENGINES = ['google'];
export const SEARCH_DEVICES = ['desktop', 'mobile'];
export const KEYWORD_STATUSES = ['candidate', 'tracked', 'targeted', 'paused', 'archived'];
export const KEYWORD_PRIORITIES = ['low', 'normal', 'high', 'critical'];
export const KEYWORD_INTENTS = ['informational', 'navigational', 'commercial', 'transactional', 'unknown'];
export const KEYWORD_SOURCES = ['manual', 'planner', 'discovery', 'competitor', 'search_provider', 'import', 'system'];
export const PAGE_TYPES = ['homepage', 'landing_page', 'blog', 'category', 'product', 'service', 'other'];
export const PAGE_STATUSES = ['active', 'draft', 'redirected', 'noindex', 'archived'];
export const COMPETITOR_TYPES = ['organic', 'business', 'content', 'serp', 'unknown'];
export const COMPETITOR_STATUSES = ['candidate', 'tracked', 'paused', 'archived'];
export const SERP_RESULT_TYPES = ['organic', 'featured_snippet', 'local', 'other'];

export function createSearchMarket(input = {}, { now = new Date().toISOString() } = {}) {
  const market = {
    id: stringOr(input.id, `market-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    countryCode: stringOr(input.countryCode).toUpperCase(),
    locationCode: stringOr(input.locationCode),
    languageCode: stringOr(input.languageCode || 'en').toLowerCase(),
    searchEngine: stringOr(input.searchEngine || 'google').toLowerCase(),
    device: stringOr(input.device || 'desktop').toLowerCase(),
    isPrimary: Boolean(input.isPrimary),
    status: stringOr(input.status || 'active'),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateSearchMarket(market);
  return market;
}

export function createSeoKeyword(input = {}, { now = new Date().toISOString() } = {}) {
  const keyword = stringOr(input.keyword);
  const entity = {
    id: stringOr(input.id, `keyword-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    keyword,
    normalizedKeyword: stringOr(input.normalizedKeyword || normalizeKeyword(keyword)),
    marketId: stringOr(input.marketId),
    intent: stringOr(input.intent || 'unknown'),
    status: stringOr(input.status || 'candidate'),
    priority: stringOr(input.priority || 'normal'),
    targetPageId: stringOr(input.targetPageId),
    source: stringOr(input.source || 'manual'),
    tags: arrayOfStrings(input.tags),
    notes: stringOr(input.notes),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    metadata: objectOr(input.metadata)
  };
  validateSeoKeyword(entity);
  return entity;
}

export function createProjectPage(input = {}, { now = new Date().toISOString() } = {}) {
  const normalizedUrl = normalizeUrl(input.normalizedUrl || input.url);
  const entity = {
    id: stringOr(input.id, `page-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    url: stringOr(input.url),
    normalizedUrl,
    path: stringOr(input.path || pathFromUrl(normalizedUrl)),
    pageType: stringOr(input.pageType || 'other'),
    status: stringOr(input.status || 'active'),
    canonicalUrl: stringOr(input.canonicalUrl),
    title: stringOr(input.title),
    primaryKeywordId: stringOr(input.primaryKeywordId),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateProjectPage(entity);
  return entity;
}

export function createSeoCompetitor(input = {}, { now = new Date().toISOString() } = {}) {
  const normalizedDomain = normalizeDomain(input.normalizedDomain || input.domain || input.websiteUrl);
  const entity = {
    id: stringOr(input.id, `competitor-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    domain: stringOr(input.domain || normalizedDomain),
    normalizedDomain,
    websiteUrl: stringOr(input.websiteUrl || `https://${normalizedDomain}`),
    competitorType: stringOr(input.competitorType || 'unknown'),
    status: stringOr(input.status || 'candidate'),
    source: stringOr(input.source || 'manual'),
    priority: stringOr(input.priority || 'normal'),
    notes: stringOr(input.notes),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
  validateSeoCompetitor(entity);
  return entity;
}

export function createSerpSnapshot(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `serp-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    keywordId: stringOr(input.keywordId),
    marketId: stringOr(input.marketId),
    query: stringOr(input.query),
    capturedAt: input.capturedAt || now,
    provider: stringOr(input.provider || 'unknown'),
    searchEngine: stringOr(input.searchEngine || 'google'),
    device: stringOr(input.device || 'desktop'),
    location: stringOr(input.location),
    results: normalizeSerpResults(input.results || []),
    projectPosition: nullableNumber(input.projectPosition),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now
  };
  validateSerpSnapshot(entity);
  return entity;
}

export function createKeywordMetricsSnapshot(input = {}, { now = new Date().toISOString() } = {}) {
  const entity = {
    id: stringOr(input.id, `keyword-metrics-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    keywordId: stringOr(input.keywordId),
    marketId: stringOr(input.marketId),
    capturedAt: input.capturedAt || now,
    searchVolume: nullableNumber(input.searchVolume),
    competition: nullableNumber(input.competition),
    competitionIndex: nullableNumber(input.competitionIndex),
    cpc: nullableNumber(input.cpc),
    keywordDifficulty: nullableNumber(input.keywordDifficulty),
    provider: stringOr(input.provider || 'unknown'),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now
  };
  validateKeywordMetricsSnapshot(entity);
  return entity;
}

export function validateSearchMarket(market) {
  required(market, ['id', 'organizationId', 'projectId', 'countryCode', 'languageCode', 'searchEngine', 'device']);
  if (!SEARCH_MARKET_STATUSES.includes(market.status)) throw new Error(`Invalid search market status: ${market.status}`);
  if (!SEARCH_ENGINES.includes(market.searchEngine)) throw new Error(`Invalid search engine: ${market.searchEngine}`);
  if (!SEARCH_DEVICES.includes(market.device)) throw new Error(`Invalid search device: ${market.device}`);
  return true;
}

export function validateSeoKeyword(keyword) {
  required(keyword, ['id', 'organizationId', 'projectId', 'keyword', 'normalizedKeyword', 'marketId']);
  if (!KEYWORD_STATUSES.includes(keyword.status)) throw new Error(`Invalid keyword status: ${keyword.status}`);
  if (!KEYWORD_PRIORITIES.includes(keyword.priority)) throw new Error(`Invalid keyword priority: ${keyword.priority}`);
  if (!KEYWORD_INTENTS.includes(keyword.intent)) throw new Error(`Invalid keyword intent: ${keyword.intent}`);
  if (!KEYWORD_SOURCES.includes(keyword.source)) throw new Error(`Invalid keyword source: ${keyword.source}`);
  return true;
}

export function validateProjectPage(page) {
  required(page, ['id', 'organizationId', 'projectId', 'url', 'normalizedUrl', 'path']);
  if (!PAGE_TYPES.includes(page.pageType)) throw new Error(`Invalid page type: ${page.pageType}`);
  if (!PAGE_STATUSES.includes(page.status)) throw new Error(`Invalid page status: ${page.status}`);
  return true;
}

export function validateSeoCompetitor(competitor) {
  required(competitor, ['id', 'organizationId', 'projectId', 'domain', 'normalizedDomain']);
  if (!COMPETITOR_TYPES.includes(competitor.competitorType)) throw new Error(`Invalid competitor type: ${competitor.competitorType}`);
  if (!COMPETITOR_STATUSES.includes(competitor.status)) throw new Error(`Invalid competitor status: ${competitor.status}`);
  if (!KEYWORD_PRIORITIES.includes(competitor.priority)) throw new Error(`Invalid competitor priority: ${competitor.priority}`);
  return true;
}

export function validateSerpSnapshot(snapshot) {
  required(snapshot, ['id', 'organizationId', 'projectId', 'keywordId', 'marketId', 'query', 'capturedAt', 'provider']);
  if (!SEARCH_ENGINES.includes(snapshot.searchEngine)) throw new Error(`Invalid search engine: ${snapshot.searchEngine}`);
  if (!SEARCH_DEVICES.includes(snapshot.device)) throw new Error(`Invalid search device: ${snapshot.device}`);
  return true;
}

export function validateKeywordMetricsSnapshot(snapshot) {
  required(snapshot, ['id', 'organizationId', 'projectId', 'keywordId', 'marketId', 'capturedAt', 'provider']);
  return true;
}

export function normalizeKeyword(value = '') {
  return String(value).normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('und');
}

export function normalizeUrl(value = '') {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withProtocol);
    url.protocol = url.protocol.toLowerCase();
    url.hostname = url.hostname.toLowerCase();
    url.hash = '';
    if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) url.port = '';
    url.pathname = url.pathname.replace(/\/{2,}/g, '/');
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
    url.searchParams.sort();
    return url.toString();
  } catch {
    return raw.toLowerCase().replace(/#.*$/, '').replace(/\/+$/, '');
  }
}

export function normalizeDomain(value = '') {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const hostname = new URL(withProtocol).hostname.toLowerCase();
    return hostname.startsWith('www.') ? hostname.slice(4) : hostname;
  } catch {
    return raw.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].replace(/\/+$/, '');
  }
}

export function normalizeSerpResults(results = []) {
  return (Array.isArray(results) ? results : []).map((result, index) => ({
    position: Number(result.position) || index + 1,
    title: stringOr(result.title),
    url: normalizeUrl(result.url),
    domain: normalizeDomain(result.domain || result.url),
    snippet: stringOr(result.snippet),
    resultType: SERP_RESULT_TYPES.includes(result.resultType) ? result.resultType : 'organic'
  }));
}

export function detectProjectPosition(results = [], projectDomain = '') {
  const normalized = normalizeDomain(projectDomain);
  const match = normalizeSerpResults(results).find((result) => result.domain === normalized);
  return match?.position || null;
}

export function deriveTrackedCompetitorResults(results = [], competitors = []) {
  const tracked = new Set(competitors.filter((competitor) => competitor.status === 'tracked').map((competitor) => competitor.normalizedDomain));
  return normalizeSerpResults(results).map((result) => ({ ...result, trackedCompetitor: tracked.has(result.domain) }));
}

export function freshnessStatus(snapshot, { now = new Date(), maxAgeHours = 24 } = {}) {
  if (!snapshot?.capturedAt) return 'missing';
  const ageHours = (new Date(now).getTime() - new Date(snapshot.capturedAt).getTime()) / 3600000;
  return ageHours <= maxAgeHours ? 'fresh' : 'stale';
}

function pathFromUrl(value) {
  try { return new URL(value).pathname || '/'; } catch { return '/'; }
}

function required(entity, fields) {
  const missing = fields.filter((field) => entity[field] === undefined || entity[field] === null || entity[field] === '');
  if (missing.length > 0) throw new Error(`Missing SEO intelligence fields: ${missing.join(', ')}`);
}

function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function arrayOfStrings(value) { return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []; }
function stringOr(value, fallback = '') { return value === undefined || value === null || value === '' ? fallback : String(value).trim(); }
function nullableNumber(value) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
