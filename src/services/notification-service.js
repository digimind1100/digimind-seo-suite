import { notificationPolicies } from '../config/notifications.config.js';
import { NotificationRepository } from '../data/notification-repository.js';
import { NotificationPreferenceRepository } from '../data/notification-preference-repository.js';
import { createNotification, validateNotification } from '../models/notification.js';
import { sanitizeNotificationData } from './notification-sanitizer.js';
import { NotificationTemplateService } from './notification-template-service.js';
import { RecipientResolutionService } from './recipient-resolution-service.js';
import { createAuditEventFromContext } from './audit-event-factory.js';
import { SystemClock } from '../time/clock.js';

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

export class NotificationService {
  constructor({ repository, preferenceRepository, jobService, auditService, templateService, recipientResolutionService, policies = notificationPolicies, clock } = {}) {
    this.repository = repository || new NotificationRepository();
    this.preferenceRepository = preferenceRepository || new NotificationPreferenceRepository();
    this.jobService = jobService || null;
    this.auditService = auditService || null;
    this.templateService = templateService || new NotificationTemplateService();
    this.recipientResolutionService = recipientResolutionService || new RecipientResolutionService();
    this.policies = policies;
    this.clock = clock || new SystemClock();
  }

  async processEvent(event, context = {}) {
    const policies = this.policies.filter((policy) => policy.enabled !== false && policy.eventType === event.eventType);
    const summary = { success: true, eventId: event.id, notificationsCreated: 0, deliveryJobsCreated: 0, suppressed: 0, duplicatesPrevented: 0, warnings: [], errors: [], notifications: [], deliveryJobs: [] };

    for (const policy of policies) {
      const recipients = await this.recipientResolutionService.resolve(event, policy);
      for (const recipient of recipients) {
        const preference = await this.preferenceRepository.getPreference({ organizationId: event.organizationId, userId: recipient.userId, eventType: event.eventType, channel: policy.channel });
        if (preference?.enabled === false && !policy.forceDelivery) {
          summary.suppressed += 1;
          await this.recordAudit(event, recipient, 'notification_suppressed', 'success', 'Notification suppressed by preference', { policyId: policy.id });
          continue;
        }

        const deduplicationKey = this.deduplicationKey(event, recipient.userId);
        const existing = await this.repository.findByDeduplicationKey({ organizationId: event.organizationId, recipientUserId: recipient.userId, channel: policy.channel, deduplicationKey });
        if (existing) {
          summary.duplicatesPrevented += 1;
          summary.notifications.push(existing);
          continue;
        }

        const template = this.templateService.render(policy.templateKey, event, recipient);
        const notification = await this.createNotification({
          organizationId: event.organizationId,
          projectId: event.projectId,
          eventId: event.id,
          eventType: event.eventType,
          notificationType: event.eventType,
          recipientUserId: recipient.userId,
          recipientRole: recipient.role,
          channel: policy.channel,
          title: template.title,
          message: template.message,
          priority: policy.priority || 'normal',
          deduplicationKey,
          metadata: sanitizeNotificationData({ policyId: policy.id, template: template.metadata, eventMetadata: event.metadata || {} })
        }, context);
        summary.notificationsCreated += 1;
        summary.notifications.push(notification);

        if (this.jobService) {
          const queued = await this.queueDelivery(notification, context);
          if (queued.created) summary.deliveryJobsCreated += 1;
          if (queued.duplicate) summary.duplicatesPrevented += 1;
          summary.deliveryJobs.push(queued.job);
        }
      }
    }
    return summary;
  }

  async createNotification(input, context = {}) {
    const now = this.clock.isoNow();
    const notification = createNotification({ ...input, metadata: sanitizeNotificationData(input.metadata || {}), createdAt: input.createdAt || now, updatedAt: now }, { now });
    validateNotification(notification);
    const created = await this.repository.create(notification);
    await this.recordAudit(created, null, 'notification_created', 'success', 'Notification created', context);
    return created;
  }

  async queueDelivery(notification, context = {}) {
    const idempotencyKey = `notification:${notification.id}:delivery:${notification.channel}`;
    const result = await this.jobService.createJob({
      organizationId: notification.organizationId,
      projectId: notification.projectId,
      jobType: 'notification_delivery',
      jobName: `Deliver ${notification.channel} notification`,
      payload: { notificationId: notification.id, channel: notification.channel },
      priority: notification.priority,
      ownership: { ownerType: 'user', ownerId: notification.recipientUserId },
      source: 'system',
      idempotencyKey,
      maxAttempts: notification.channel === 'in_app' ? 1 : undefined
    }, { system: true, organizationId: notification.organizationId, projectId: notification.projectId, userId: context.userId || '' });
    if (result.job) {
      await this.repository.updateDeliveryStatus(notification.id, 'queued', { deliveryJobId: result.job.id });
      await this.recordAudit({ ...notification, id: notification.eventId }, null, 'notification_delivery_queued', 'pending', 'Notification delivery queued', { jobId: result.job.id });
    }
    return result;
  }

  async listNotifications(filters = {}, context = {}) {
    const pagination = normalizePagination(filters);
    const scoped = this.scopedFilters(filters, context);
    const notifications = await this.repository.list(scoped);
    return { success: true, notifications: notifications.slice(pagination.offset, pagination.offset + pagination.limit), count: notifications.length, limit: pagination.limit, offset: pagination.offset };
  }

  async getNotification(id, context = {}) {
    const notification = await this.repository.findById(id);
    if (!notification || !this.canAccess(notification, context)) return { success: false, notification: null };
    return { success: true, notification };
  }

  async markRead(id, context = {}) {
    const current = await this.repository.findById(id);
    if (!current || !this.canAccess(current, context)) return { success: false, notification: null };
    const updated = await this.repository.markRead(id, this.clock.isoNow());
    if (current.readStatus !== 'read') await this.recordAudit(updated, null, 'notification_read', 'success', 'Notification read', context);
    return { success: true, notification: updated };
  }

  async markAllRead(context = {}) {
    const result = await this.listNotifications({ readStatus: 'unread', limit: MAX_LIMIT }, context);
    const updated = [];
    for (const notification of result.notifications) updated.push((await this.markRead(notification.id, context)).notification);
    return { success: true, notifications: updated, count: updated.length };
  }

  async cancelNotification(id, context = {}) {
    const current = await this.repository.findById(id);
    if (!current || !this.canAccess(current, context)) return { success: false, notification: null };
    const updated = await this.repository.updateDeliveryStatus(id, 'cancelled');
    await this.recordAudit(updated, null, 'notification_cancelled', 'cancelled', 'Notification cancelled', context);
    return { success: true, notification: updated };
  }

  async updateDeliveryStatus(id, deliveryStatus, metadata = {}) {
    const notification = await this.repository.findById(id);
    const updated = await this.repository.updateDeliveryStatus(id, deliveryStatus, { metadata: sanitizeNotificationData({ ...notification?.metadata, delivery: metadata }) });
    if (updated) {
      const action = deliveryStatus === 'delivered' ? 'notification_delivered' : deliveryStatus === 'failed' ? 'notification_failed' : null;
      if (action) await this.recordAudit(updated, null, action, deliveryStatus === 'failed' ? 'failure' : 'success', deliveryStatus === 'failed' ? 'Notification failed' : 'Notification delivered', metadata);
    }
    return updated;
  }

  deduplicationKey(event, userId) {
    if (event.eventType.startsWith('approval_')) return `approval:${event.sourceId}:${event.eventType.replace('approval_', '')}:${userId}`;
    if (event.eventType.startsWith('workflow_')) return `workflow:${event.runId || event.sourceId}:${event.eventType.replace('workflow_', '')}:${userId}`;
    if (event.eventType === 'report_ready') return `report:${event.sourceId}:ready:${userId}`;
    return `${event.sourceType}:${event.sourceId}:${event.eventType}:${userId}`;
  }

  canAccess(notification, context = {}) {
    if (context.system) return true;
    if (context.organizationId && notification.organizationId !== context.organizationId) return false;
    return Boolean(context.userId) && notification.recipientUserId === context.userId;
  }

  scopedFilters(filters = {}, context = {}) {
    if (context.system) return filters;
    return { ...filters, organizationId: context.organizationId || filters.organizationId, recipientUserId: context.userId };
  }

  async recordAudit(entity, recipient, action, outcome, summary, metadata = {}) {
    if (!this.auditService) return;
    try {
      await this.auditService.record(createAuditEventFromContext({
        context: {
          userId: metadata.userId || recipient?.userId || entity.actorUserId || entity.recipientUserId || '',
          role: metadata.role || recipient?.role || entity.recipientRole || '',
          organizationId: entity.organizationId || '',
          projectId: entity.projectId || '',
          workflowId: entity.workflowId || '',
          runId: entity.runId || ''
        },
        action,
        category: 'system',
        target: { type: 'notification', id: entity.id || '' },
        outcome,
        summary,
        metadata
      }));
    } catch (error) {
      console.warn(`Audit warning: ${error.message}`);
    }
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
