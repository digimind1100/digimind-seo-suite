import { NotificationDeliveryProvider } from './notification-delivery-provider.js';

export class UnavailableNotificationProvider extends NotificationDeliveryProvider {
  constructor({ channel }) {
    super({ providerName: `${channel}_unavailable`, channel });
  }

  isAvailable() { return false; }
  async deliver() {
    return this.normalizeResult({
      success: false,
      failure: { code: 'notification_provider_unavailable', retryable: false }
    });
  }
}
