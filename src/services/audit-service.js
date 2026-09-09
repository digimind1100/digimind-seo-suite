import { AuditEventRepository } from '../data/audit-event-repository.js';
import { AUDIT_CATEGORIES, AUDIT_OUTCOMES, createAuditEvent } from '../models/audit-event.js';
import { sanitizeAuditMetadata } from './audit-sanitizer.js';

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

export class AuditService {
  constructor({ repository } = {}) {
    this.repository = repository || new AuditEventRepository();
  }

  async record(event) {
    const normalized = this.normalize(event);
    return this.repository.append(normalized);
  }

  async list(filters = {}) {
    const pagination = normalizePagination(filters);
    const events = await this.repository.list(filters);
    return {
      success: true,
      events: events.slice(pagination.offset, pagination.offset + pagination.limit),
      count: events.length,
      limit: pagination.limit,
      offset: pagination.offset
    };
  }

  async getById(id) {
    const event = await this.repository.findById(id);
    return { success: Boolean(event), event };
  }

  async getActivitySummary(filters = {}) {
    const events = await this.repository.list(filters);
    return {
      success: true,
      total: events.length,
      byCategory: countBy(events, 'category'),
      byOutcome: countBy(events, 'outcome')
    };
  }

  normalize(event) {
    const normalized = createAuditEvent({
      ...event,
      metadata: sanitizeAuditMetadata(event?.metadata || {})
    });

    const required = ['action', 'category', 'outcome'];
    const missing = required.filter((field) => !normalized[field]);
    if (missing.length > 0) throw new Error(`Missing audit fields: ${missing.join(', ')}`);
    if (!AUDIT_CATEGORIES.includes(normalized.category)) throw new Error(`Invalid audit category: ${normalized.category}`);
    if (!AUDIT_OUTCOMES.includes(normalized.outcome)) throw new Error(`Invalid audit outcome: ${normalized.outcome}`);

    return normalized;
  }
}

export function normalizePagination(filters = {}) {
  const parsedLimit = Number(filters.limit);
  const parsedOffset = Number(filters.offset);
  return {
    limit: Number.isFinite(parsedLimit) ? Math.min(Math.max(Math.trunc(parsedLimit), 1), MAX_LIMIT) : DEFAULT_LIMIT,
    offset: Number.isFinite(parsedOffset) ? Math.max(Math.trunc(parsedOffset), 0) : 0
  };
}

function countBy(events, field) {
  return events.reduce((counts, event) => {
    counts[event[field]] = (counts[event[field]] || 0) + 1;
    return counts;
  }, {});
}
