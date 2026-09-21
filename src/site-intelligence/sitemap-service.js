import { createHash } from 'node:crypto';
import { siteIntelligenceConfig } from '../config/site-intelligence.config.js';

export class SitemapService {
  constructor({ config = siteIntelligenceConfig, urlNormalizer } = {}) {
    this.config = config;
    this.urlNormalizer = urlNormalizer;
  }

  parse(content = '') {
    const text = String(content || '');
    const sitemapLocs = [...text.matchAll(/<sitemap\b[\s\S]*?<loc>\s*([^<]+)\s*<\/loc>[\s\S]*?<\/sitemap>/gi)].map((match) => decodeXml(match[1]));
    const urlEntries = [...text.matchAll(/<url\b[\s\S]*?<loc>\s*([^<]+)\s*<\/loc>([\s\S]*?)<\/url>/gi)].map((match) => ({
      loc: decodeXml(match[1]),
      lastmod: decodeXml(match[2].match(/<lastmod>\s*([^<]+)\s*<\/lastmod>/i)?.[1] || '')
    }));
    return {
      type: sitemapLocs.length ? 'sitemap_index' : urlEntries.length ? 'url_set' : 'unknown',
      childSitemaps: sitemapLocs,
      urls: urlEntries,
      contentHash: createHash('sha256').update(text).digest('hex')
    };
  }

  async process({ context = {}, sitemapUrl, contentByUrl = {}, allowedHosts = [], repositories, runId = '', depth = 0, visited = new Set(), parentSitemapId = '' } = {}) {
    if (depth > this.config.maxSitemapDepth) return { processed: [], discovered: [], warnings: ['sitemap_depth_limit'] };
    const normalized = this.urlNormalizer.normalize(sitemapUrl);
    if (!normalized.ok) return { processed: [], discovered: [], warnings: [normalized.reason] };
    if (visited.has(normalized.normalizedUrl)) return { processed: [], discovered: [], warnings: ['sitemap_loop_detected'] };
    visited.add(normalized.normalizedUrl);
    const content = contentByUrl[normalized.normalizedUrl] ?? contentByUrl[sitemapUrl] ?? '';
    const parsed = this.parse(content);
    const source = await repositories.sitemapSourceRepository.create({
      organizationId: context.organizationId,
      projectId: context.projectId,
      url: normalized.normalizedUrl,
      type: parsed.type,
      status: content ? 'processed' : 'missing_content',
      parentSitemapId,
      discoveredFrom: parentSitemapId ? 'sitemap_index' : 'configured',
      lastFetchedAt: new Date().toISOString(),
      lastProcessedAt: new Date().toISOString(),
      contentHash: parsed.contentHash,
      urlCount: parsed.urls.length,
      childSitemapCount: parsed.childSitemaps.length,
      metadata: { runId }
    });
    const discovered = [];
    const warnings = [];
    for (const entry of parsed.urls.slice(0, this.config.maxSitemapUrls)) {
      const item = this.urlNormalizer.normalize(entry.loc);
      if (!item.ok) { warnings.push('invalid_url'); continue; }
      const inScope = this.urlNormalizer.isAllowedHost(item.normalizedUrl, allowedHosts);
      const record = await repositories.discoveredUrlRepository.create({
        organizationId: context.organizationId,
        projectId: context.projectId,
        normalizedUrl: item.normalizedUrl,
        originalUrl: entry.loc,
        host: item.host,
        path: item.path,
        scopeStatus: inScope ? 'in_scope' : 'external',
        discoverySources: [{ type: 'sitemap', sourceId: source.id, url: source.url, lastmod: entry.lastmod }],
        metadata: { sitemapUrl: source.url, lastmod: entry.lastmod }
      });
      discovered.push(record);
    }
    const processed = [source];
    for (const child of parsed.childSitemaps.slice(0, this.config.maxSitemapSources)) {
      const childResult = await this.process({ context, sitemapUrl: child, contentByUrl, allowedHosts, repositories, runId, depth: depth + 1, visited, parentSitemapId: source.id });
      processed.push(...childResult.processed);
      discovered.push(...childResult.discovered);
      warnings.push(...childResult.warnings);
    }
    return { processed, discovered, warnings };
  }
}

function decodeXml(value = '') {
  return String(value || '').trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
