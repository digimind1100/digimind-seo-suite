export function createNotificationPreference(input = {}, { now = new Date().toISOString() } = {}) {
  return {
    id: stringOr(input.id, preferenceId(input)),
    organizationId: stringOr(input.organizationId),
    userId: stringOr(input.userId),
    eventType: stringOr(input.eventType),
    channel: stringOr(input.channel || 'in_app'),
    enabled: input.enabled !== false,
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now
  };
}

export function validateNotificationPreference(preference) {
  const missing = ['id', 'organizationId', 'userId', 'eventType', 'channel'].filter((field) => !preference[field]);
  if (missing.length > 0) throw new Error(`Missing notification preference fields: ${missing.join(', ')}`);
  return true;
}

export function preferenceId(input = {}) {
  return ['preference', input.organizationId, input.userId, input.eventType, input.channel || 'in_app'].map((value) => String(value || '').trim()).join(':');
}

function stringOr(value, fallback = '') {
  if (value === undefined || value === null || value === '') return fallback;
  return String(value).trim();
}
