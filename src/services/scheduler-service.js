import { SystemClock } from '../time/clock.js';

export class SchedulerService {
  constructor({ jobService, clock } = {}) {
    this.jobService = jobService;
    this.clock = clock || new SystemClock();
  }

  async evaluateDueJobs(now = this.clock.now(), filters = {}) {
    const scheduled = await this.promoteScheduledJobs(now, filters);
    const retries = await this.promoteRetryJobs(now, filters);
    return {
      success: true,
      promotedJobs: scheduled.promotedJobs + retries.promotedJobs,
      jobs: [...scheduled.jobs, ...retries.jobs]
    };
  }

  async promoteScheduledJobs(now = this.clock.now(), filters = {}) {
    const due = (await this.jobService.repository.findDueScheduledJobs({ ...filters, now })).filter((job) => job.status === 'scheduled');
    const jobs = [];
    for (const job of due) {
      const result = await this.jobService.markReady(job.id, { system: true });
      if (result.success) jobs.push(result.job);
    }
    return { success: true, promotedJobs: jobs.length, jobs };
  }

  async promoteRetryJobs(now = this.clock.now(), filters = {}) {
    const due = (await this.jobService.repository.findDueScheduledJobs({ ...filters, now })).filter((job) => job.status === 'waiting_retry');
    const jobs = [];
    for (const job of due) {
      const result = await this.jobService.retryJob(job.id, { system: true });
      if (result.success) jobs.push(result.job);
    }
    return { success: true, promotedJobs: jobs.length, jobs };
  }

  async prepareReadyJobs(now = this.clock.now(), filters = {}) {
    await this.evaluateDueJobs(now, filters);
    return this.jobService.repository.findReadyJobs({ ...filters, now });
  }
}
