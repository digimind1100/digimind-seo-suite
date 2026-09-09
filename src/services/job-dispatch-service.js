import { normalizeJobFailure } from './job-failure.js';

export class JobDispatchService {
  constructor({ jobService, processorRegistry } = {}) {
    this.jobService = jobService;
    this.processorRegistry = processorRegistry;
  }

  async dispatch(jobId, workerId, context = {}) {
    const lookup = await this.jobService.getJob(jobId, context);
    if (!lookup.success || !lookup.job) return { success: false, executed: false, reason: 'job_not_found' };
    if (['completed', 'cancelled', 'failed'].includes(lookup.job.status)) return { success: false, executed: false, reason: 'terminal_job' };
    const claim = await this.jobService.claimJob(jobId, workerId, context);
    if (!claim.claimed) return { success: false, executed: false, reason: 'claim_blocked', job: lookup.job };

    const processor = this.processorRegistry.resolve(claim.job);
    if (!processor) {
      const failed = await this.jobService.failJob(jobId, { code: 'PROCESSOR_NOT_FOUND', message: 'No processor supports this job type.', retryable: false, reason: 'processor_not_found' }, context);
      return { success: false, executed: false, reason: 'processor_not_found', job: failed.job };
    }

    try {
      const result = await processor.process(claim.job, context);
      if (result?.success === false) {
        const failed = await this.jobService.failJob(jobId, normalizeJobFailure(result.failure || result), context);
        return { success: false, executed: true, job: failed.job, result };
      }
      const completed = await this.jobService.completeJob(jobId, result?.resultSummary || 'completed', context);
      return { success: true, executed: true, job: completed.job, result };
    } catch (error) {
      const failed = await this.jobService.failJob(jobId, { code: 'PROCESSOR_ERROR', message: error.message, retryable: false, reason: 'processor_error' }, context);
      return { success: false, executed: true, job: failed.job };
    }
  }

  async dispatchNext(workerId, context = {}) {
    const ready = await this.jobService.repository.findReadyJobs({
      organizationId: context.organizationId,
      projectId: context.projectId,
      now: this.jobService.clock.isoNow()
    });
    const job = ready[0];
    if (!job) return { success: false, executed: false, reason: 'no_ready_job' };
    return this.dispatch(job.id, workerId, context);
  }
}
