import { UnavailableNotificationProvider } from './unavailable-notification-provider.js';

export class NotificationDeliveryProviderRegistry {
  constructor({ providers = [] } = {}) {
    this.providers = new Map();
    providers.forEach((provider) => this.register(provider));
  }

  register(provider) {
    if (!provider?.channel || !provider?.providerName) throw new Error('Notification provider must define providerName and channel.');
    this.providers.set(provider.channel, provider);
    return provider;
  }

  list() { return [...this.providers.values()]; }
  getByChannel(channel) { return this.providers.get(channel) || null; }
  resolve(channel) { return this.getByChannel(channel) || new UnavailableNotificationProvider({ channel }); }
}
