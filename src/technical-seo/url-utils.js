import { isIP } from 'node:net';

export function normalizeSeoUrl(value = '', baseUrl = '') {
  try {
    const url = baseUrl ? new URL(String(value || ''), baseUrl) : new URL(String(value || ''));
    url.protocol = url.protocol.toLowerCase();
    url.hostname = url.hostname.toLowerCase();
    url.hash = '';
    if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) url.port = '';
    url.pathname = url.pathname.replace(/\/{2,}/g, '/');
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
    url.searchParams.sort();
    return url.toString();
  } catch {
    return '';
  }
}

export function normalizeDomain(value = '') {
  try {
    const hostname = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase();
    return hostname.startsWith('www.') ? hostname.slice(4) : hostname;
  } catch {
    return String(value || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  }
}

export function classifyUrl(href = '', pageUrl = '', projectDomain = '') {
  const raw = String(href || '').trim();
  if (!raw) return { linkType: 'other', normalizedUrl: '' };
  if (raw.startsWith('#')) return { linkType: 'fragment', normalizedUrl: normalizeSeoUrl(raw, pageUrl) };
  const scheme = raw.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
  if (scheme === 'mailto') return { linkType: 'mailto', normalizedUrl: raw };
  if (scheme === 'tel') return { linkType: 'tel', normalizedUrl: raw };
  if (scheme === 'javascript') return { linkType: 'javascript', normalizedUrl: raw };
  const normalizedUrl = normalizeSeoUrl(raw, pageUrl);
  if (!normalizedUrl) return { linkType: 'other', normalizedUrl: '' };
  try {
    const host = normalizeDomain(new URL(normalizedUrl).hostname);
    const project = normalizeDomain(projectDomain || new URL(pageUrl).hostname);
    return { linkType: host === project ? 'internal' : 'external', normalizedUrl };
  } catch {
    return { linkType: 'other', normalizedUrl };
  }
}

export function validateUrlSafety(value = '') {
  let url;
  try { url = new URL(String(value || '')); } catch { return { safe: false, reason: 'invalid_url' }; }
  if (!['http:', 'https:'].includes(url.protocol)) return { safe: false, reason: 'unsafe_scheme' };
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (hostname === 'localhost') return { safe: false, reason: 'localhost' };
  const ipVersion = isIP(hostname);
  if (ipVersion === 4) return privateIpv4Reason(hostname);
  if (ipVersion === 6) return privateIpv6Reason(hostname);
  return { safe: true, reason: null };
}

function privateIpv4Reason(hostname) {
  const parts = hostname.split('.').map(Number);
  const [a, b] = parts;
  if (a === 10) return { safe: false, reason: 'private_ipv4' };
  if (a === 127) return { safe: false, reason: 'loopback_ipv4' };
  if (a === 169 && b === 254) return { safe: false, reason: 'link_local_ipv4' };
  if (a === 172 && b >= 16 && b <= 31) return { safe: false, reason: 'private_ipv4' };
  if (a === 192 && b === 168) return { safe: false, reason: 'private_ipv4' };
  if (a === 0) return { safe: false, reason: 'reserved_ipv4' };
  return { safe: true, reason: null };
}

function privateIpv6Reason(hostname) {
  const clean = hostname.replace(/^\[|\]$/g, '');
  if (clean === '::1') return { safe: false, reason: 'loopback_ipv6' };
  if (clean.startsWith('fe80:')) return { safe: false, reason: 'link_local_ipv6' };
  if (/^f[cd]/i.test(clean)) return { safe: false, reason: 'private_ipv6' };
  return { safe: true, reason: null };
}
