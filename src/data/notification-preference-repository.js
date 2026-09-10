import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CsvRepository } from './csv-repository.js';
import { createNotificationPreference, validateNotificationPreference } from '../models/notification-preference.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HEADERS = ['id', 'organizationId', 'userId', 'eventType', 'channel', 'enabled', 'createdAt', 'updatedAt'];

export class NotificationPreferenceRepository {
  constructor({ filePath } = {}) {
    this.repository = new CsvRepository({ filePath: filePath || path.join(__dirname, '../../data/notification-preferences.csv'), headers: HEADERS });
  }

  async getPreference({ organizationId, userId, eventType, channel }) {
    return (await this.listForUser(organizationId, userId)).find((item) => item.eventType === eventType && item.channel === channel) || null;
  }

  async setPreference(input) {
    const now = new Date().toISOString();
    const normalized = createNotificationPreference(input, { now: input.createdAt || now });
    validateNotificationPreference(normalized);
    const rows = await this.repository.readRecords();
    const index = rows.findIndex((row) => row.organizationId === normalized.organizationId && row.userId === normalized.userId && row.eventType === normalized.eventType && row.channel === normalized.channel);
    if (index >= 0) {
      const updated = createNotificationPreference({ ...this.parse(rows[index]), enabled: normalized.enabled, updatedAt: input.updatedAt || now });
      rows[index] = this.serialize(updated);
      await this.repository.writeRecords(rows);
      return updated;
    }
    rows.push(this.serialize(normalized));
    await this.repository.writeRecords(rows);
    return normalized;
  }

  async listForUser(organizationId, userId) {
    return (await this.repository.readRecords()).map((row) => this.parse(row)).filter((item) => item.organizationId === organizationId && item.userId === userId);
  }

  serialize(preference) {
    return { ...preference, enabled: preference.enabled ? 'true' : 'false' };
  }

  parse(row) {
    return createNotificationPreference({ ...row, enabled: row.enabled !== 'false' }, { now: row.createdAt || new Date().toISOString() });
  }
}
