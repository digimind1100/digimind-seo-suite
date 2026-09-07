import { ProspectRepository } from '../data/prospect-repository.js';

const ALLOWED_STATUSES = [
  'new',
  'shortlisted',
  'contacted',
  'replied',
  'approved',
  'live',
  'rejected',
  'ignored'
];

const DEFAULT_PRIORITY = 'medium';

export function extractDomain(url) {
  if (typeof url !== 'string' || url.trim() === '') {
    return '';
  }

  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return url.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0].toLowerCase();
  }
}

export function normalizeDomain(domain) {
  if (typeof domain !== 'string' || domain.trim() === '') {
    return '';
  }

  return extractDomain(`https://${domain.trim()}`);
}

export function normalizeUrl(url) {
  if (typeof url !== 'string' || url.trim() === '') {
    return '';
  }

  const trimmed = url.trim();

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return `${parsed.protocol}//${parsed.host}${parsed.pathname}${parsed.search}`;
    } catch {
      return trimmed;
    }
  }

  return `https://${trimmed}`;
}

export class ProspectService {
  constructor({ repository } = {}) {
    this.repository = repository || new ProspectRepository();
  }

  validateProspectData(prospect) {
    if (!prospect || typeof prospect !== 'object' || Array.isArray(prospect)) {
      throw new Error('Prospect data must be an object.');
    }

    if (!prospect.domain && !prospect.websiteUrl) {
      throw new Error('Prospect domain or websiteUrl is required.');
    }

    return true;
  }

  normalizeProspect(prospect) {
    this.validateProspectData(prospect);

    const domain = normalizeDomain(prospect.domain || extractDomain(prospect.websiteUrl));
    const websiteUrl = normalizeUrl(prospect.websiteUrl || `https://${domain}`);
    const status = prospect.status && ALLOWED_STATUSES.includes(prospect.status) ? prospect.status : 'new';
    const priority = prospect.priority && typeof prospect.priority === 'string' && prospect.priority.trim() ? prospect.priority : DEFAULT_PRIORITY;

    return {
      ...prospect,
      domain,
      websiteUrl,
      status,
      priority,
      category: prospect.category || 'general',
      source: prospect.source || 'service',
      notes: prospect.notes || ''
    };
  }

  async createProspect(prospect) {
    const normalized = this.normalizeProspect(prospect);
    const existing = await this.repository.findByDomain(normalized.domain);

    if (existing) {
      throw new Error(`Duplicate normalized domain: ${normalized.domain}`);
    }

    const created = await this.repository.createProspect(normalized);
    return {
      success: true,
      prospect: created,
      normalizedDomain: normalized.domain,
      normalizedUrl: normalized.websiteUrl
    };
  }

  async listProspects(filters = {}) {
    const prospects = await this.repository.listProspects(filters);
    return {
      success: true,
      count: prospects.length,
      prospects
    };
  }

  async updateProspectStatus(domain, status) {
    if (!ALLOWED_STATUSES.includes(status)) {
      throw new Error(`Invalid status: ${status}`);
    }

    const normalizedDomain = normalizeDomain(domain);
    const updated = await this.repository.updateProspectStatus(normalizedDomain, status);

    return {
      success: true,
      prospect: updated,
      normalizedDomain
    };
  }
}
