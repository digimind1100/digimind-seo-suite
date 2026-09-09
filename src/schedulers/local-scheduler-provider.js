import { SchedulerProvider } from './scheduler-provider.js';

export class LocalSchedulerProvider extends SchedulerProvider {
  constructor({ jobService } = {}) {
    super({ providerName: 'local' });
    this.jobService = jobService;
  }

  isAvailable() { return Boolean(this.jobService); }
  async schedule(job) { return this.jobService.scheduleJob(job, { system: true }); }
  async cancel(jobId) { return this.jobService.cancelJob(jobId, { system: true }); }
  async getDueJobs(now, options = {}) { return this.jobService.repository.findDueScheduledJobs({ ...options, now }); }
  async reschedule(job, date) { return this.jobService.repository.updateStatus(job.id, job.status, 'scheduled', { scheduledFor: new Date(date).toISOString(), availableAt: null }); }
}
