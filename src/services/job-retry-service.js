import { jobsConfig } from '../config/jobs.config.js';
import { normalizeJobFailure } from './job-failure.js';

export class JobRetryService {
  constructor({ config = jobsConfig, clock } = {}) {
    this.config = config;
    this.clock = clock || { now: () => new Date() };
  }

  canRetry(job, failure = {}) {
    const normalized = normalizeJobFailure(failure);
    if (!normalized.retryable) return false;
    if (['completed', 'cancelled', 'blocked'].includes(job.status)) return false;
    return Number(job.attemptNumber || 0) < Number(job.maxAttempts || this.config.defaultMaxAttempts);
  }

  calculateNextAttempt(job) {
    return Number(job.attemptNumber || 0) + 1;
  }

  calculateDelayMs(job) {
    const policy = { ...this.defaultPolicy(), ...(job.retryPolicy || {}) };
    const attemptNumber = Math.max(Number(job.attemptNumber || 1), 1);
    const baseDelayMs = Number(policy.baseDelayMs || this.config.defaultBaseDelayMs);
    const rawDelay = policy.backoffType === 'exponential' ? baseDelayMs * (2 ** (attemptNumber - 1)) : baseDelayMs;
    return Math.min(rawDelay, Number(policy.maxDelayMs || this.config.defaultMaxDelayMs));
  }

  calculateAvailableAt(job, failedAt = this.clock.now()) {
    return new Date(new Date(failedAt).getTime() + this.calculateDelayMs(job)).toISOString();
  }

  transitionForFailure(job, failure = {}, failedAt = this.clock.now()) {
    const normalized = normalizeJobFailure(failure);
    if (this.canRetry(job, normalized)) {
      return {
        status: 'waiting_retry',
        patch: {
          availableAt: this.calculateAvailableAt(job, failedAt),
          failedAt: null,
          lastError: normalized
        }
      };
    }
    return { status: 'failed', patch: { failedAt: new Date(failedAt).toISOString(), lastError: normalized } };
  }

  defaultPolicy() {
    return {
      maxAttempts: this.config.defaultMaxAttempts,
      backoffType: this.config.defaultBackoffType,
      baseDelayMs: this.config.defaultBaseDelayMs,
      maxDelayMs: this.config.defaultMaxDelayMs
    };
  }
}
