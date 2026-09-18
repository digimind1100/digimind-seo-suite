import { technicalSeoConfig } from '../config/technical-seo.config.js';
import { validateUrlSafety } from './url-utils.js';

export class PageFetchProvider {
  constructor({ providerName = 'page-fetch-provider' } = {}) {
    this.providerName = providerName;
  }
  isAvailable() { return true; }
  async fetchPage() { throw new Error('PageFetchProvider.fetchPage must be implemented.'); }
  normalizeResponse(response) { return response; }
}

export class MockPageFetchProvider extends PageFetchProvider {
  constructor({ fixtures = defaultFixtures(), providerName = 'mock-page-fetch' } = {}) {
    super({ providerName });
    this.fixtures = new Map(Object.entries(fixtures));
  }

  async fetchPage(request = {}) {
    const started = Date.now();
    const safety = validateUrlSafety(request.url);
    if (!safety.safe) return this.normalizeResponse({ request, statusCode: 0, error: safety.reason, body: '', headers: {}, finalUrl: request.url, started });
    const fixture = this.fixtures.get(request.url) || this.fixtures.get(new URL(request.url).toString());
    if (!fixture) return this.normalizeResponse({ request, statusCode: 404, body: '<html><head><title>Not found</title></head><body><h1>Not found</h1></body></html>', headers: { 'content-type': 'text/html' }, finalUrl: request.url, started });
    if (fixture.timeout || fixture.failure) return this.normalizeResponse({ request, statusCode: 0, error: fixture.timeout ? 'timeout' : 'fetch_failed', body: '', headers: {}, finalUrl: request.url, started });
    const redirectChain = fixture.redirectChain || [];
    for (const redirect of redirectChain) {
      const target = redirect.to || redirect.url;
      const redirectSafety = validateUrlSafety(target);
      if (!redirectSafety.safe) return this.normalizeResponse({ request, statusCode: 0, error: `unsafe_redirect:${redirectSafety.reason}`, body: '', headers: {}, finalUrl: target, redirectChain, started });
    }
    return this.normalizeResponse({
      request,
      statusCode: fixture.statusCode ?? 200,
      headers: fixture.headers || { 'content-type': fixture.contentType || 'text/html; charset=utf-8' },
      body: fixture.body || '',
      finalUrl: fixture.finalUrl || redirectChain.at(-1)?.to || request.url,
      redirectChain,
      metadata: fixture.metadata || {},
      started
    });
  }

  normalizeResponse(response) {
    const maxBodyBytes = Number(response.request?.maxBodyBytes || technicalSeoConfig.maxBodyBytes);
    const body = String(response.body || '');
    const truncated = Buffer.byteLength(body, 'utf8') > maxBodyBytes;
    return {
      requestedUrl: response.request?.url || '',
      finalUrl: response.finalUrl || response.request?.url || '',
      statusCode: Number(response.statusCode || 0),
      contentType: response.headers?.['content-type'] || response.headers?.['Content-Type'] || '',
      responseHeaders: response.headers || {},
      body: truncated ? body.slice(0, maxBodyBytes) : body,
      redirectChain: response.redirectChain || [],
      fetchedAt: new Date().toISOString(),
      durationMs: Math.max(0, Date.now() - Number(response.started || Date.now())),
      metadata: { ...(response.metadata || {}), error: response.error || null, bodyTruncated: truncated }
    };
  }
}

export class BasicHttpPageFetchProvider extends PageFetchProvider {
  constructor({ providerName = 'basic-http-fetch' } = {}) { super({ providerName }); }
  isAvailable() { return typeof fetch === 'function'; }
  async fetchPage(request = {}) {
    const safety = validateUrlSafety(request.url);
    if (!safety.safe) throw new Error(`Unsafe URL blocked: ${safety.reason}`);
    throw new Error('Basic HTTP provider is a safety foundation only; live network fetch is not enabled in tests or demos.');
  }
}

export class PageFetchProviderRegistry {
  constructor({ providers = [], defaultProviderName = '' } = {}) {
    this.providers = new Map();
    providers.forEach((provider) => this.register(provider));
    this.defaultProviderName = defaultProviderName || providers[0]?.providerName || '';
  }
  register(provider) {
    if (!provider?.providerName) throw new Error('Page fetch provider must define providerName.');
    this.providers.set(provider.providerName, provider);
    if (!this.defaultProviderName) this.defaultProviderName = provider.providerName;
    return provider;
  }
  list() { return [...this.providers.values()]; }
  get(name) { return this.providers.get(name) || null; }
  getDefault() { return this.get(this.defaultProviderName) || this.list().find((provider) => provider.isAvailable()) || null; }
  async fetch(request = {}, providerName = '') {
    const provider = providerName ? this.get(providerName) : this.getDefault();
    if (!provider || !provider.isAvailable()) throw new Error('No available page fetch provider.');
    return provider.fetchPage(request);
  }
}

function defaultFixtures() {
  return {
    'https://example.com/': {
      body: '<!doctype html><html lang="en"><head><title>Example Home Title</title><meta name="description" content="A deterministic fixture page for technical SEO analysis coverage."><link rel="canonical" href="https://example.com/"><meta name="robots" content="index,follow"><meta name="viewport" content="width=device-width"></head><body><h1>Example Home</h1><a href="/about">About</a><a href="https://external.example/path">External</a><img src="/hero.png" alt="Hero image"><script type="application/ld+json">{"@type":"WebPage"}</script></body></html>'
    },
    'https://example.com/redirect': { statusCode: 200, finalUrl: 'https://example.com/final', redirectChain: [{ from: 'https://example.com/redirect', to: 'https://example.com/final', statusCode: 301 }], body: '<html lang="en"><head><title>Redirect Final Title</title><meta name="description" content="Redirect final page description with enough length."><link rel="canonical" href="https://example.com/final"></head><body><h1>Final</h1></body></html>' },
    'https://example.com/not-found': { statusCode: 404, body: '<html><head><title>Missing</title></head><body><h1>Missing</h1></body></html>' },
    'https://example.com/server-error': { statusCode: 500, body: '<html><head><title>Error</title></head><body><h1>Error</h1></body></html>' },
    'https://example.com/file.pdf': { statusCode: 200, contentType: 'application/pdf', headers: { 'content-type': 'application/pdf' }, body: '%PDF-1.4' },
    'https://example.com/timeout': { timeout: true }
  };
}
