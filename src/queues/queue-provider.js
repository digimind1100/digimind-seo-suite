export class QueueProvider {
  constructor({ providerName = 'queue-provider' } = {}) {
    this.providerName = providerName;
  }

  isAvailable() { return false; }
  async enqueue() { throw new Error('QueueProvider.enqueue must be implemented.'); }
  async remove() { throw new Error('QueueProvider.remove must be implemented.'); }
  async get() { throw new Error('QueueProvider.get must be implemented.'); }
  async listReady() { throw new Error('QueueProvider.listReady must be implemented.'); }
  async claim() { throw new Error('QueueProvider.claim must be implemented.'); }
  async acknowledge() { throw new Error('QueueProvider.acknowledge must be implemented.'); }
  async fail() { throw new Error('QueueProvider.fail must be implemented.'); }
  async release() { throw new Error('QueueProvider.release must be implemented.'); }
}
