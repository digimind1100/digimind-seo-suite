import assert from 'node:assert/strict';
import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createDemoApiFixture, DEMO_IDS } from '../api/fixtures/demo-api-fixtures.js';
import { apiRequest, startTestServer } from '../api/test-client.js';
import { JobRepository } from '../data/job-repository.js';
import { DeterministicSuccessProcessor, FailOnceProcessor } from '../jobs/deterministic-job-processors.js';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';
import { LocalQueueProvider } from '../queues/local-queue-provider.js';
import { QueueProviderRegistry } from '../queues/queue-provider-registry.js';
import { LocalSchedulerProvider } from '../schedulers/local-scheduler-provider.js';
import { SchedulerProviderRegistry } from '../schedulers/scheduler-provider-registry.js';
import { MONGO_INDEX_DEFINITIONS } from '../storage/mongo-index-manager.js';
import { MongoJobRepository } from '../repositories/mongodb-repositories.js';
import { FixedClock } from '../time/clock.js';
import { createJobModel, validateJob } from '../models/job.js';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { AuditService } from './audit-service.js';
import { JobDispatchService } from './job-dispatch-service.js';
import { normalizeJobFailure } from './job-failure.js';
import { JobRetryService } from './job-retry-service.js';
import { JobService } from './job-service.js';
import { SchedulerService } from './scheduler-service.js';

const context = { userId: 'user-a', role: 'owner', organizationId: 'org-a', projectId: 'project-a' };

async function runtime({ processors = [], clockValue = '2026-09-09T10:00:00.000Z' } = {}) {
  const dir = path.join(os.tmpdir(), `digimind-job-test-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const clock = new FixedClock(clockValue);
  const auditService = new AuditService({ repository: new AuditEventRepository({ filePath: path.join(dir, 'audit-events.csv') }) });
  const jobService = new JobService({ repository: new JobRepository({ filePath: path.join(dir, 'jobs.csv') }), auditService, clock });
  const schedulerService = new SchedulerService({ jobService, clock });
  const processorRegistry = new JobProcessorRegistry({ processors });
  const dispatchService = new JobDispatchService({ jobService, processorRegistry });
  return { dir, clock, auditService, jobService, schedulerService, processorRegistry, dispatchService };
}

function job(overrides = {}) {
  return {
    organizationId: context.organizationId,
    projectId: context.projectId,
    jobType: 'task_execution',
    jobName: 'Run task',
    payload: { token: 'do-not-copy' },
    ownership: { ownerType: 'task', ownerId: 'task-a' },
    taskId: 'task-a',
    idempotencyKey: 'task:task-a:attempt:1',
    ...overrides
  };
}

test('Job model validates status, priority, ownership, and generic job types', () => {
  const model = createJobModel(job({ status: 'ready', priority: 'high' }));
  assert.equal(validateJob(model), true);
  assert.throws(() => validateJob(createJobModel(job({ status: 'queued' }))), /Invalid job status/);
  assert.throws(() => validateJob(createJobModel(job({ priority: 'urgent' }))), /Invalid job priority/);
  assert.throws(() => validateJob(createJobModel(job({ ownership: { ownerType: 'tenant', ownerId: 'x' } }))), /Invalid job owner type/);
});

test('JobService prevents duplicate active jobs by tenant project type and idempotency key', async () => {
  const { jobService } = await runtime();
  const first = await jobService.createJob(job(), context);
  const second = await jobService.createJob(job({ id: 'duplicate-id' }), context);
  const list = await jobService.listJobs({}, context);

  assert.equal(first.created, true);
  assert.equal(second.duplicate, true);
  assert.equal(second.job.id, first.job.id);
  assert.equal(list.jobs.length, 1);
});

test('SchedulerService promotes scheduled and retry jobs only when due', async () => {
  const { jobService, schedulerService, clock } = await runtime({ clockValue: '2026-09-09T09:59:00.000Z' });
  const created = await jobService.scheduleJob(job({ id: 'scheduled', scheduledFor: '2026-09-09T10:00:00.000Z' }), context);
  assert.equal(created.job.status, 'scheduled');
  assert.equal((await schedulerService.evaluateDueJobs(clock.now())).promotedJobs, 0);
  clock.set('2026-09-09T10:00:00.000Z');
  assert.equal((await schedulerService.evaluateDueJobs(clock.now())).promotedJobs, 1);
  assert.equal((await schedulerService.evaluateDueJobs(clock.now())).promotedJobs, 0);
  assert.equal((await jobService.getJob(created.job.id, context)).job.status, 'ready');
});

test('JobRetryService handles fixed, exponential, max attempts, and non-retryable failures', async () => {
  const clock = new FixedClock('2026-09-09T10:00:00.000Z');
  const retry = new JobRetryService({ clock });
  const fixed = createJobModel(job({ attemptNumber: 1, retryPolicy: { backoffType: 'fixed', baseDelayMs: 60000, maxDelayMs: 300000 } }));
  const exponential = createJobModel(job({ attemptNumber: 3, retryPolicy: { backoffType: 'exponential', baseDelayMs: 60000, maxDelayMs: 180000 } }));

  assert.equal(retry.calculateAvailableAt(fixed, clock.now()), '2026-09-09T10:01:00.000Z');
  assert.equal(retry.calculateAvailableAt(exponential, clock.now()), '2026-09-09T10:03:00.000Z');
  assert.equal(retry.canRetry(createJobModel(job({ attemptNumber: 3, maxAttempts: 3 })), { retryable: true }), false);
  assert.equal(retry.canRetry(fixed, { retryable: false }), false);
});

test('claims block concurrent workers, allow reclaim after expiry, and guard terminal jobs', async () => {
  const { jobService, clock } = await runtime();
  const created = await jobService.createJob(job(), context);
  const workerA = await jobService.claimJob(created.job.id, 'worker-a', context);
  const workerBBlocked = await jobService.claimJob(created.job.id, 'worker-b', context);
  clock.advance(60001);
  const workerB = await jobService.claimJob(created.job.id, 'worker-b', context);
  await jobService.completeJob(created.job.id, 'done', context);
  const workerCAfterTerminal = await jobService.claimJob(created.job.id, 'worker-c', context);

  assert.equal(workerA.claimed, true);
  assert.equal(workerBBlocked.claimed, false);
  assert.equal(workerB.claimed, true);
  assert.equal(workerCAfterTerminal.claimed, false);
});

test('dispatch claims, resolves processor, completes once, and schedules retry on retryable failure', async () => {
  const successProcessor = new DeterministicSuccessProcessor({ supportedJobTypes: ['task_execution'] });
  const successRuntime = await runtime({ processors: [successProcessor] });
  const created = await successRuntime.jobService.createJob(job(), context);
  const first = await successRuntime.dispatchService.dispatch(created.job.id, 'worker-a', context);
  const second = await successRuntime.dispatchService.dispatch(created.job.id, 'worker-a', context);

  assert.equal(first.success, true);
  assert.equal(second.executed, false);
  assert.equal(successProcessor.executions, 1);

  const failOnce = new FailOnceProcessor();
  const retryRuntime = await runtime({ processors: [failOnce] });
  const retryJob = await retryRuntime.jobService.createJob(job({ id: 'retry-job', idempotencyKey: 'retry-key', retryPolicy: { baseDelayMs: 60000 } }), context);
  const failed = await retryRuntime.dispatchService.dispatch(retryJob.job.id, 'worker-a', context);
  retryRuntime.clock.advance(60000);
  await retryRuntime.schedulerService.evaluateDueJobs(retryRuntime.clock.now());
  const retried = await retryRuntime.dispatchService.dispatch(retryJob.job.id, 'worker-a', context);

  assert.equal(failed.job.status, 'waiting_retry');
  assert.equal(retried.job.status, 'completed');
  assert.equal(retried.job.attemptNumber, 2);
});

test('provider and processor registries resolve local contracts', async () => {
  const { jobService } = await runtime();
  const queue = new LocalQueueProvider({ jobService });
  const scheduler = new LocalSchedulerProvider({ jobService });
  const queueRegistry = new QueueProviderRegistry({ providers: [queue] });
  const schedulerRegistry = new SchedulerProviderRegistry({ providers: [scheduler] });
  const processorRegistry = new JobProcessorRegistry({ processors: [new DeterministicSuccessProcessor()] });

  assert.equal(queueRegistry.resolve().provider.providerName, 'local');
  assert.equal(schedulerRegistry.resolve().provider.providerName, 'local');
  assert.ok(processorRegistry.resolve(createJobModel(job({ jobType: 'report_generation' }))));
});

test('failure normalization sanitizes metadata and audit integration avoids full payload storage', async () => {
  const { auditService, jobService } = await runtime();
  const created = await jobService.createJob(job({ metadata: { safe: true } }), context);
  await jobService.claimJob(created.job.id, 'worker-a', context);
  await jobService.failJob(created.job.id, { retryable: false, reason: 'bad_secret', metadata: { secret: 'hidden' } }, context);
  const failure = normalizeJobFailure({ retryable: true, metadata: { apiKey: 'fake' } });
  const audit = await auditService.list({ organizationId: context.organizationId, targetType: 'job', limit: 100 });

  assert.equal(failure.metadata.apiKey, '[redacted]');
  assert.ok(audit.events.some((event) => event.action === 'job_failed'));
  assert.equal(audit.events.some((event) => JSON.stringify(event.metadata).includes('do-not-copy')), false);
});

test('JobService enforces tenant scope and project organization relationship', async () => {
  const { jobService } = await runtime();
  const created = await jobService.createJob(job(), context);
  const orgB = { organizationId: 'org-b', projectId: 'project-b', userId: 'user-b' };

  assert.equal((await jobService.getJob(created.job.id, orgB)).job, null);
  assert.equal((await jobService.cancelJob(created.job.id, orgB)).success, false);

  const scopedRuntime = await runtime();
  scopedRuntime.jobService.projectService = { findProjectById: async () => ({ id: 'project-a', organizationId: 'org-other' }) };
  await assert.rejects(() => scopedRuntime.jobService.createJob(job(), context), /does not belong/);
});

test('CSV and Mongo job repository foundations preserve job fields and indexes', async () => {
  const { dir } = await runtime();
  const repository = new JobRepository({ filePath: path.join(dir, 'csv-jobs.csv') });
  const created = await repository.create(createJobModel(job({ id: 'csv-job', retryPolicy: { backoffType: 'exponential' }, ownership: { ownerType: 'workflow', ownerId: 'wf' }, metadata: { ok: true } })));
  const loaded = await repository.findById(created.id);

  assert.equal(loaded.retryPolicy.backoffType, 'exponential');
  assert.equal(loaded.ownership.ownerType, 'workflow');
  assert.equal(loaded.metadata.ok, true);
  assert.ok(MONGO_INDEX_DEFINITIONS.jobs.some((definition) => definition.key.id === 1 && definition.options.unique));
  assert.equal(typeof MongoJobRepository.prototype.claimJob, 'function');
});

test('API exposes read-only job endpoints and no arbitrary public creation', async (t) => {
  const fixture = await createDemoApiFixture();
  const server = await startTestServer(fixture.app);
  t.after(async () => server.close());

  await fixture.services.jobService.createJob({
    organizationId: DEMO_IDS.orgA,
    projectId: DEMO_IDS.projectA1,
    jobType: 'report_generation',
    jobName: 'Report',
    ownership: { ownerType: 'project', ownerId: DEMO_IDS.projectA1 },
    idempotencyKey: 'report:demo'
  }, { system: true });

  const list = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/jobs`, { userId: DEMO_IDS.userOwnerA });
  const projectList = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/jobs`, { userId: DEMO_IDS.userOwnerA });
  const crossTenant = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/jobs`, { userId: DEMO_IDS.userViewerB });
  const create = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/jobs`, { method: 'POST', userId: DEMO_IDS.userOwnerA, body: job() });

  assert.equal(list.status, 200);
  assert.equal(projectList.body.data.length, 1);
  assert.equal(crossTenant.body.data.some((item) => item.organizationId === DEMO_IDS.orgA), false);
  assert.equal(create.status, 404);
});
