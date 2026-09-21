import { siteIntelligenceConfig } from '../config/site-intelligence.config.js';

export class UrlNormalizationService {
  constructor({ config = siteIntelligenceConfig } = {}) { this.config = config; }

  normalize(value = '', baseUrl = '') {
    try {
      const url = baseUrl ? new URL(String(value || '').trim(), baseUrl) : new URL(String(value || '').trim());
      const protocol = url.protocol.replace(':', '').toLowerCase();
      if (!this.config.allowedProtocols.includes(protocol)) return { ok: false, reason: 'unsupported_protocol', originalUrl: String(value || '') };
      url.protocol = `${protocol}:`;
      url.hostname = url.hostname.toLowerCase();
      url.hash = '';
      if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) url.port = '';
      url.pathname = url.pathname.replace(/\/{2,}/g, '/');
      if (!url.pathname) url.pathname = '/';
      url.searchParams.sort();
      return {
        ok: true,
        originalUrl: String(value || ''),
        normalizedUrl: url.toString(),
        host: url.hostname,
        path: url.pathname || '/',
        protocol
      };
    } catch {
      return { ok: false, reason: 'malformed_url', originalUrl: String(value || '') };
    }
  }

  isAllowedHost(normalizedUrl, allowedHosts = []) {
    if (!allowedHosts.length) return true;
    try {
      const host = new URL(normalizedUrl).hostname.toLowerCase();
      return allowedHosts.map((item) => String(item).toLowerCase()).includes(host);
    } catch {
      return false;
    }
  }
}
