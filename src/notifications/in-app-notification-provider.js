import { NotificationDeliveryProvider } from './notification-delivery-provider.js';

export class InAppNotificationProvider extends NotificationDeliveryProvider {
  constructor({ clock } = {}) {
    super({ providerName: 'in_app', channel: 'in_app' });
    this.clock = clock || { isoNow: () => new Date().toISOString() };
  }

  isAvailable() { return true; }
  validate(notification) { return notification.channel === 'in_app'; }
  async deliver() {
    return this.normalizeResult({ success: true, deliveredAt: this.clock.isoNow() });
  }
}
