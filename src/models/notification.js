export const NOTIFICATION_CHANNELS = ['in_app', 'email', 'webhook', 'slack', 'sms'];
export const NOTIFICATION_DELIVERY_STATUSES = ['pending', 'queued', 'delivered', 'failed', 'cancelled', 'suppressed'];
export const NOTIFICATION_READ_STATUSES = ['unread', 'read'];
export const NOTIFICATION_PRIORITIES = ['low', 'normal', 'high', 'critical'];

export function createNotification(input = {}, { now = new Date().toISOString() } = {}) {
  return {
    id: stringOr(input.id, `notification-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    eventId: stringOr(input.eventId),
    eventType: stringOr(input.eventType),
    notificationType: stringOr(input.notificationType || input.eventType),
    recipientUserId: stringOr(input.recipientUserId),
    recipientRole: stringOr(input.recipientRole),
    channel: stringOr(input.channel || 'in_app'),
    title: stringOr(input.title),
    message: stringOr(input.message),
    deliveryStatus: stringOr(input.deliveryStatus || 'pending'),
    readStatus: stringOr(input.readStatus || 'unread'),
    priority: stringOr(input.priority || 'normal'),
    readAt: nullableString(input.readAt),
    deduplicationKey: stringOr(input.deduplicationKey),
    deliveryJobId: stringOr(input.deliveryJobId),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    metadata: objectOr(input.metadata)
  };
}

export function validateNotification(notification) {
  const missing = ['id', 'organizationId', 'eventId', 'eventType', 'recipientUserId', 'channel', 'title', 'message', 'deduplicationKey'].filter((field) => !notification[field]);
  if (missing.length > 0) throw new Error(`Missing notification fields: ${missing.join(', ')}`);
  if (!NOTIFICATION_CHANNELS.includes(notification.channel)) throw new Error(`Invalid notification channel: ${notification.channel}`);
  if (!NOTIFICATION_DELIVERY_STATUSES.includes(notification.deliveryStatus)) throw new Error(`Invalid notification delivery status: ${notification.deliveryStatus}`);
  if (!NOTIFICATION_READ_STATUSES.includes(notification.readStatus)) throw new Error(`Invalid notification read status: ${notification.readStatus}`);
  if (!NOTIFICATION_PRIORITIES.includes(notification.priority)) throw new Error(`Invalid notification priority: ${notification.priority}`);
  return true;
}

function objectOr(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function stringOr(value, fallback = '') {
  if (value === undefined || value === null || value === '') return fallback;
  return String(value).trim();
}

function nullableString(value) {
  if (value === undefined || value === null || value === '') return null;
  return String(value).trim();
}
