export class SchedulerProvider {
  constructor({ providerName = 'scheduler-provider' } = {}) {
    this.providerName = providerName;
  }

  isAvailable() { return false; }
  async schedule() { throw new Error('SchedulerProvider.schedule must be implemented.'); }
  async cancel() { throw new Error('SchedulerProvider.cancel must be implemented.'); }
  async getDueJobs() { throw new Error('SchedulerProvider.getDueJobs must be implemented.'); }
  async reschedule() { throw new Error('SchedulerProvider.reschedule must be implemented.'); }
}
