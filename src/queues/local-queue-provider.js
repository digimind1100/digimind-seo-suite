import { QueueProvider } from './queue-provider.js';

export class LocalQueueProvider extends QueueProvider {
  constructor({ jobService } = {}) {
    super({ providerName: 'local' });
    this.jobService = jobService;
  }

  isAvailable() { return Boolean(this.jobService); }
  async enqueue(job) { return this.jobService.createJob(job, { system: true }); }
  async remove(jobId) { return this.jobService.cancelJob(jobId, { system: true }); }
  async get(jobId) { return this.jobService.getJob(jobId, { system: true }); }
  async listReady(options = {}) { return this.jobService.repository.findReadyJobs(options); }
  async claim(jobId, workerId) { return this.jobService.claimJob(jobId, workerId, { system: true }); }
  async acknowledge(jobId, resultSummary = 'completed') { return this.jobService.completeJob(jobId, resultSummary, { system: true }); }
  async fail(jobId, failure) { return this.jobService.failJob(jobId, failure, { system: true }); }
  async release(jobId, workerId) { return this.jobService.repository.releaseClaim(jobId, { claimedBy: workerId }); }
}
