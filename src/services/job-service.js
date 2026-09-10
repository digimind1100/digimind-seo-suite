import { jobsConfig } from '../config/jobs.config.js';
import { JobRepository } from '../data/job-repository.js';
import { createJobModel, isTerminalJob, validateJob } from '../models/job.js';
import { SystemClock } from '../time/clock.js';
import { IdempotencyService } from './idempotency-service.js';
import { JobRetryService } from './job-retry-service.js';
import { normalizeJobFailure } from './job-failure.js';
import { recordJobAudit } from './job-audit.js';

export class JobService {
  constructor({ repository, auditService, clock, idempotencyService, retryService, config = jobsConfig, projectService, domainEventService } = {}) {
    this.repository = repository || new JobRepository();
    this.auditService = auditService || null;
    this.clock = clock || new SystemClock();
    this.idempotencyService = idempotencyService || new IdempotencyService();
    this.retryService = retryService || new JobRetryService({ clock: this.clock, config });
    this.config = config;
    this.projectService = projectService || null;
    this.domainEventService = domainEventService || null;
  }

  async createJob(input, context = {}) {
    const now = this.clock.isoNow();
    const job = createJobModel({
      ...input,
      organizationId: context.organizationId || input.organizationId,
      projectId: context.projectId || input.projectId || '',
      createdByUserId: context.userId || input.createdByUserId || '',
      source: context.system ? input.source || 'system' : input.source || 'manual',
      status: input.status || this.initialStatus(input, now),
      priority: input.priority || this.config.defaultPriority,
      maxAttempts: input.maxAttempts || input.retryPolicy?.maxAttempts || this.config.defaultMaxAttempts,
      retryPolicy: { ...this.retryService.defaultPolicy(), ...(input.retryPolicy || {}) },
      createdAt: input.createdAt || now,
      updatedAt: now
    }, { now });
    validateJob(job);
    await this.assertProjectScope(job);

    const existing = await this.idempotencyService.findEquivalentJob(this.repository, job);
    if (existing) return { success: true, job: existing, duplicate: true, created: false };

    const created = await this.repository.create(job);
    await recordJobAudit(this.auditService, created, created.status === 'scheduled' ? 'job_scheduled' : 'job_created', created.status === 'scheduled' ? 'pending' : 'success', created.status === 'scheduled' ? 'Job scheduled' : 'Job created');
    if (created.status === 'ready') await recordJobAudit(this.auditService, created, 'job_ready', 'success', 'Job ready');
    return { success: true, job: created, duplicate: false, created: true };
  }

  async scheduleJob(input, context = {}) {
    return this.createJob({ ...input, status: undefined, scheduledFor: input.scheduledFor || input.availableAt }, context);
  }

  async getJob(id, context = {}) {
    const job = await this.repository.findById(id);
    if (!job || !this.canAccess(job, context)) return { success: false, job: null };
    return { success: true, job };
  }

  async listJobs(filters = {}, context = {}) {
    const scoped = this.scopedFilters(filters, context);
    const jobs = await this.repository.list(scoped);
    return { success: true, count: jobs.length, jobs };
  }

  async cancelJob(id, context = {}) {
    const current = await this.repository.findById(id);
    if (!current || !this.canAccess(current, context) || isTerminalJob(current)) return { success: false, job: current || null };
    const cancelled = await this.repository.updateStatus(id, current.status, 'cancelled', { cancelledAt: this.clock.isoNow(), claim: null });
    await recordJobAudit(this.auditService, cancelled, 'job_cancelled', 'cancelled', 'Job cancelled');
    return { success: Boolean(cancelled), job: cancelled };
  }

  async markReady(id, context = {}) {
    const current = await this.repository.findById(id);
    if (!current || !this.canAccess(current, context) || isTerminalJob(current) || current.status === 'ready') return { success: false, job: current || null };
    const ready = await this.repository.updateStatus(id, current.status, 'ready', { availableAt: this.clock.isoNow(), claim: null });
    await recordJobAudit(this.auditService, ready, 'job_ready', 'success', 'Job ready');
    return { success: Boolean(ready), job: ready };
  }

  async claimJob(id, workerId, context = {}) {
    const current = await this.repository.findById(id);
    if (!current || !this.canAccess(current, context)) return { success: false, job: null, claimed: false };
    const claimedAt = this.clock.isoNow();
    const claim = {
      claimedBy: workerId,
      claimedAt,
      claimExpiresAt: new Date(this.clock.now().getTime() + this.config.defaultClaimLeaseMs).toISOString()
    };
    const job = await this.repository.claimJob(id, claim);
    if (job) await recordJobAudit(this.auditService, job, 'job_claimed', 'success', 'Job claimed', { workerId });
    return { success: Boolean(job), job, claimed: Boolean(job) };
  }

  async completeJob(id, resultSummary = 'completed', context = {}) {
    const current = await this.repository.findById(id);
    if (!current || !this.canAccess(current, context) || current.status !== 'running' || isTerminalJob(current)) return { success: false, job: current || null };
    const completed = await this.repository.updateStatus(id, 'running', 'completed', { completedAt: this.clock.isoNow(), claim: null, metadata: { ...current.metadata, resultSummary } });
    await recordJobAudit(this.auditService, completed, 'job_completed', 'success', 'Job completed');
    return { success: Boolean(completed), job: completed };
  }

  async failJob(id, failure = {}, context = {}) {
    const current = await this.repository.findById(id);
    if (!current || !this.canAccess(current, context) || isTerminalJob(current)) return { success: false, job: current || null };
    const normalized = normalizeJobFailure(failure);
    const transition = this.retryService.transitionForFailure(current, normalized, this.clock.now());
    const failed = await this.repository.updateStatus(id, current.status, transition.status, { ...transition.patch, claim: null });
    await recordJobAudit(this.auditService, failed, transition.status === 'waiting_retry' ? 'job_retry_scheduled' : 'job_failed', transition.status === 'waiting_retry' ? 'pending' : 'failure', transition.status === 'waiting_retry' ? 'Job retry scheduled' : 'Job failed', { reason: normalized.reason });
    if (transition.status === 'failed') await this.publishJobFailed(failed, normalized);
    return { success: Boolean(failed), job: failed };
  }

  async retryJob(id, context = {}) {
    const current = await this.repository.findById(id);
    if (!current || !this.canAccess(current, context) || current.status !== 'waiting_retry') return { success: false, job: current || null };
    if (current.availableAt && new Date(current.availableAt) > this.clock.now()) return { success: false, job: current };
    return this.markReady(id, context);
  }

  initialStatus(input, now) {
    if (input.availableAt && new Date(input.availableAt) > new Date(now)) return 'waiting_retry';
    if (input.scheduledFor && new Date(input.scheduledFor) > new Date(now)) return 'scheduled';
    return 'ready';
  }

  async assertProjectScope(job) {
    if (!job.projectId || !this.projectService) return true;
    const project = await this.projectService.findProjectById(job.projectId);
    if (project && project.organizationId !== job.organizationId) throw new Error('Job project does not belong to organization.');
    return true;
  }

  canAccess(job, context = {}) {
    if (context.system) return true;
    if (context.organizationId && job.organizationId !== context.organizationId) return false;
    if (context.projectId && job.projectId && job.projectId !== context.projectId) return false;
    return true;
  }

  scopedFilters(filters = {}, context = {}) {
    if (context.system) return filters;
    return {
      ...filters,
      organizationId: context.organizationId || filters.organizationId,
      projectId: context.projectId || filters.projectId
    };
  }

  async publishJobFailed(job, failure) {
    if (!this.domainEventService || !job) return;
    try {
      await this.domainEventService.publish({
        organizationId: job.organizationId,
        projectId: job.projectId,
        eventType: 'job_failed',
        category: 'job',
        sourceType: 'job',
        sourceId: job.id,
        actorUserId: job.createdByUserId,
        workflowId: job.workflowId,
        runId: job.runId,
        taskId: job.taskId,
        payload: { jobType: job.jobType, attempts: job.attemptNumber, reason: failure.reason },
        metadata: { retryable: failure.retryable === true }
      });
    } catch (error) {
      console.warn(`Domain event warning: ${error.message}`);
    }
  }
}
