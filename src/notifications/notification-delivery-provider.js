export class NotificationDeliveryProvider {
  constructor({ providerName, channel } = {}) {
    this.providerName = providerName;
    this.channel = channel;
  }

  isAvailable() { return false; }
  validate() { return true; }
  async deliver() { throw new Error('NotificationDeliveryProvider.deliver must be implemented.'); }
  normalizeResult(result = {}) { return { success: Boolean(result.success), provider: this.providerName, channel: this.channel, ...result }; }
}
