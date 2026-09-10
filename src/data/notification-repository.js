import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createNotification, validateNotification } from '../models/notification.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HEADERS = ['id', 'organizationId', 'projectId', 'eventId', 'eventType', 'notificationType', 'recipientUserId', 'recipientRole', 'channel', 'title', 'message', 'deliveryStatus', 'readStatus', 'priority', 'readAt', 'deduplicationKey', 'deliveryJobId', 'createdAt', 'updatedAt', 'metadata'];

export class NotificationRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/notifications.csv'), headers: HEADERS });
  }

  async create(notification) {
    const normalized = createNotification(notification, { now: notification.createdAt || new Date().toISOString() });
    validateNotification(normalized);
    const rows = await this.repository.readRecords();
    if (rows.some((row) => row.id === normalized.id)) throw new Error(`Notification already exists: ${normalized.id}`);
    if (normalized.deduplicationKey && rows.some((row) => row.organizationId === normalized.organizationId && row.recipientUserId === normalized.recipientUserId && row.channel === normalized.channel && row.deduplicationKey === normalized.deduplicationKey)) {
      throw new Error(`Duplicate notification for deduplication key: ${normalized.deduplicationKey}`);
    }
    rows.push(this.serialize(normalized));
    await this.repository.writeRecords(rows);
    return this.parse(rows[rows.length - 1]);
  }

  async findById(id) {
    return (await this.list()).find((notification) => notification.id === id) || null;
  }

  async list(filters = {}) {
    const notifications = (await this.repository.readRecords()).map((row) => this.parse(row));
    return notifications.filter((notification) => matchesNotificationFilters(notification, filters)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || b.id.localeCompare(a.id));
  }

  async count(filters = {}) {
    return (await this.list(filters)).length;
  }

  async updateDeliveryStatus(id, deliveryStatus, patch = {}) {
    return this.patch(id, { ...patch, deliveryStatus });
  }

  async markRead(id, readAt = new Date().toISOString()) {
    const current = await this.findById(id);
    if (!current) return null;
    if (current.readStatus === 'read') return current;
    return this.patch(id, { readStatus: 'read', readAt });
  }

  async findByDeduplicationKey({ organizationId, recipientUserId, channel, deduplicationKey }) {
    return (await this.list({ organizationId, recipientUserId, channel })).find((notification) => notification.deduplicationKey === deduplicationKey) || null;
  }

  async patch(id, changes) {
    const rows = await this.repository.readRecords();
    const index = rows.findIndex((row) => row.id === id);
    if (index < 0) return null;
    const updated = createNotification({ ...this.parse(rows[index]), ...changes, updatedAt: changes.updatedAt || new Date().toISOString() });
    validateNotification(updated);
    rows[index] = this.serialize(updated);
    await this.repository.writeRecords(rows);
    return updated;
  }

  serialize(notification) {
    return { ...notification, metadata: JSON.stringify(notification.metadata || {}), readAt: notification.readAt || '' };
  }

  parse(row) {
    return createNotification({ ...row, metadata: parseJson(row.metadata, {}), readAt: row.readAt || null }, { now: row.createdAt || new Date().toISOString() });
  }
}

export function matchesNotificationFilters(notification, filters = {}) {
  for (const field of ['id', 'organizationId', 'projectId', 'eventId', 'eventType', 'notificationType', 'recipientUserId', 'recipientRole', 'channel', 'deliveryStatus', 'readStatus', 'priority', 'deduplicationKey', 'deliveryJobId']) {
    if (filters[field] && notification[field] !== filters[field]) return false;
  }
  if (filters.dateFrom && new Date(notification.createdAt) < new Date(filters.dateFrom)) return false;
  if (filters.dateTo && new Date(notification.createdAt) > new Date(filters.dateTo)) return false;
  return true;
}

function parseJson(value, fallback) {
  if (typeof value !== 'string' || value.trim() === '') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}
