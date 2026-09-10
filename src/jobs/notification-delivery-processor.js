import { JobProcessor } from './job-processor.js';

export class NotificationDeliveryProcessor extends JobProcessor {
  constructor({ notificationService, providerRegistry } = {}) {
    super({ processorName: 'notification-delivery-processor', supportedJobTypes: ['notification_delivery'] });
    this.notificationService = notificationService;
    this.providerRegistry = providerRegistry;
  }

  async process(job, context = {}) {
    const notification = await this.notificationService.repository.findById(job.payload.notificationId);
    if (!notification || notification.organizationId !== job.organizationId) {
      return { success: false, failure: { code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found.', retryable: false, reason: 'notification_not_found' } };
    }
    const provider = this.providerRegistry.resolve(job.payload.channel || notification.channel);
    if (!provider.isAvailable()) {
      await this.notificationService.updateDeliveryStatus(notification.id, 'failed', { provider: provider.providerName, failure: { code: 'notification_provider_unavailable', retryable: false } });
      return { success: false, failure: { code: 'notification_provider_unavailable', message: 'Notification provider unavailable.', retryable: false, reason: 'provider_unavailable' } };
    }
    const result = await provider.deliver(notification, context);
    if (result.success) {
      await this.notificationService.updateDeliveryStatus(notification.id, 'delivered', { provider: result.provider, deliveredAt: result.deliveredAt });
      return { success: true, resultSummary: 'notification_delivered', result };
    }
    await this.notificationService.updateDeliveryStatus(notification.id, 'failed', result);
    return { success: false, failure: { code: result.failure?.code || 'NOTIFICATION_DELIVERY_FAILED', message: 'Notification delivery failed.', retryable: Boolean(result.failure?.retryable), reason: 'notification_delivery_failed' } };
  }
}
