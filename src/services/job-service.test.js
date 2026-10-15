import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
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
import { JOB_STATUSES, createJobModel, inspectJobClaim, validateJob, validateJobClaim, validateJobScope } from '../models/job.js';
import { futureJobOwnershipContract, jobRepositoryContract } from '../repositories/contracts/repository-contracts.js';
import { serializeJob } from '../api/serializers/public-serializers.js';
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

function fencedClaim(overrides = {}) {
  return {
    claimId: 'claim-acquisition-a',
    claimedBy: 'worker-a',
    fencingToken: 7,
    leaseExpiresAt: '2026-10-15T10:01:00.000Z',
    scope: { scopeType: 'project', organizationId: 'org-a', projectId: 'project-a' },
    ...overrides
  };
}

test('C2-A validates complete claim identity without deriving execution authority', () => {
  const model = createJobModel(job({ claim: fencedClaim(), attemptNumber: 2 }));
  assert.equal(validateJob(model), true);
  assert.equal(model.attemptNumber, 2);
  assert.equal(model.claim.fencingToken, 7);
  assert.deepEqual(inspectJobClaim(model.claim), {
    kind: 'fenced', leaseState: 'unverified', authorizesExecution: false, ownershipVerified: false
  });
  const changedAttempt = createJobModel({ ...model, attemptNumber: 3 });
  assert.equal(changedAttempt.claim.claimId, model.claim.claimId);
  assert.equal(changedAttempt.claim.fencingToken, 7);
  const forged = createJobModel(job({ claim: fencedClaim({ authorizesExecution: true, ownershipVerified: true }) }));
  assert.equal(Object.hasOwn(forged.claim, 'authorizesExecution'), false);
  assert.equal(Object.hasOwn(forged.claim, 'ownershipVerified'), false);
  assert.deepEqual(serializeJob(model), serializeJob(createJobModel({ ...model, claim: null })));
});

test('C2-A rejects missing or partial fenced credentials and malformed generations', () => {
  for (const field of ['claimId', 'claimedBy', 'fencingToken', 'leaseExpiresAt', 'scope']) {
    const partial = fencedClaim();
    delete partial[field];
    assert.equal(inspectJobClaim(partial).kind, 'malformed', field);
    assert.throws(() => createJobModel(job({ claim: partial })), /job_claim_credentials_invalid/, field);
  }
  for (const fencingToken of [undefined, null, 0, -1, 1.5, NaN, Infinity, '7', Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => validateJobClaim(fencedClaim({ fencingToken })), /job_claim_credentials_invalid/);
  }
  for (const patch of [{ claimId: '' }, { claimedBy: ' ' }, { claimId: 123 }, { leaseExpiresAt: '' }, { leaseExpiresAt: '2026-02-30T10:00:00.000Z' }, { leaseExpiresAt: 'tomorrow' }, { claimedAt: '2026-10-15T10:00:00.000Z' }, { claimExpiresAt: '2026-10-15T10:01:00.000Z' }]) {
    assert.throws(() => validateJobClaim(fencedClaim(patch)), /job_claim_credentials_invalid/);
  }
  for (const claim of [{ claimedBy: 'worker-a' }, {}, [], 'claim', false]) {
    assert.equal(inspectJobClaim(claim).kind, 'malformed');
    assert.throws(() => createJobModel(job({ claim })), /job_claim_credentials_invalid/);
  }
});

test('C2-A recognizes legacy claims without upgrading them to fenced credentials', () => {
  const legacy = { claimedBy: 'worker-a', claimedAt: '2026-10-15T10:00:00.000Z', claimExpiresAt: '2026-10-15T10:01:00.000Z' };
  const model = createJobModel(job({ claim: legacy }));
  assert.deepEqual(model.claim, legacy);
  assert.equal(validateJob(model), true);
  assert.equal(inspectJobClaim(model.claim).kind, 'legacy');
  assert.equal(inspectJobClaim(model.claim).ownershipVerified, false);
  assert.equal(Object.hasOwn(model.claim, 'fencingToken'), false);
  assert.throws(() => validateJobClaim(model.claim), /job_claim_credentials_invalid/);
  assert.throws(() => validateJobClaim(model.claim, { allowLegacy: true, scope: context }), /job_legacy_claim_unfenced/);
});

test('C2-A distinguishes unclaimed, released, and reference-expired claims without storage authorization', () => {
  assert.equal(inspectJobClaim(null).kind, 'unclaimed');
  const released = fencedClaim({ claimId: null, claimedBy: null, leaseExpiresAt: null });
  assert.equal(inspectJobClaim(createJobModel(job({ claim: released })).claim).kind, 'released');
  assert.equal(released.fencingToken, 7);
  assert.throws(() => validateJobClaim({ ...released, claimedBy: 'worker-a' }), /job_claim_credentials_invalid/);
  for (const [referenceTime, leaseState] of [
    ['2026-10-15T10:00:00.000Z', 'not_expired'],
    ['2026-10-15T10:01:00.000Z', 'expired'],
    ['2026-10-15T10:02:00.000Z', 'expired']
  ]) {
    const inspection = inspectJobClaim(fencedClaim(), { referenceTime });
    assert.equal(inspection.leaseState, leaseState);
    assert.equal(inspection.ownershipVerified, false);
    assert.equal(inspection.authorizesExecution, false);
  }
  assert.throws(() => inspectJobClaim(fencedClaim(), { referenceTime: 'invalid' }), /job_reference_time_invalid/);
});

test('C2-A requires explicit organization scope and exact claim tenant/project matching', () => {
  const organizationScope = { scopeType: 'organization', organizationId: 'org-a', projectId: '' };
  assert.deepEqual(validateJobScope(organizationScope), organizationScope);
  assert.deepEqual(validateJobScope(context), fencedClaim().scope);
  assert.equal(validateJob(createJobModel(job({ ...organizationScope, claim: fencedClaim({ scope: organizationScope }) }))), true);
  for (const scope of [{ organizationId: 'org-a' }, { scopeType: 'project', organizationId: 'org-a' }, { scopeType: 'organization', organizationId: 'org-a', projectId: 'project-a' }, { scopeType: 'project', projectId: 'project-a' }]) {
    assert.throws(() => validateJobScope(scope), /job_.*scope_required/);
  }
  for (const scope of [{ ...fencedClaim().scope, organizationId: 'org-b' }, { ...fencedClaim().scope, projectId: 'project-b' }, organizationScope]) {
    assert.throws(() => createJobModel(job({ claim: fencedClaim({ scope }) })), /job_claim_scope_mismatch/);
  }
  const legacyOrganizationJob = createJobModel(job({ projectId: '' }));
  assert.equal(validateJob(legacyOrganizationJob), true);
  assert.throws(() => validateJobScope(legacyOrganizationJob), /job_explicit_scope_required/);
  assert.throws(() => createJobModel({ ...legacyOrganizationJob, claim: fencedClaim() }), /job_explicit_scope_required/);
});

test('C2-A keeps every existing job status and the legacy repository contract', () => {
  for (const status of JOB_STATUSES) assert.equal(validateJob(createJobModel(job({ status }))), true);
  assert.equal(jobRepositoryContract.claimJob, 'claimJob(id, claim)');
  assert.equal(jobRepositoryContract.releaseClaim, 'releaseClaim(id, claim)');
  assert.equal(Object.hasOwn(jobRepositoryContract, 'heartbeat'), false);
  assert.equal(futureJobOwnershipContract.implemented, false);
  assert.deepEqual(Object.keys(futureJobOwnershipContract.operations), ['acquireClaim', 'heartbeat', 'complete', 'fail', 'release', 'cancel']);
  for (const operation of Object.values(futureJobOwnershipContract.operations)) {
    assert.match(operation.signature, /scope/);
    assert.match(operation.expected, /expectedVersion/);
    assert.ok(operation.credentials);
    assert.ok(operation.lease);
  }
  assert.equal(typeof JobRepository.prototype.acquireClaim, 'undefined');
  assert.equal(typeof MongoJobRepository.prototype.heartbeat, 'undefined');
});

test('C2-A round-trips old CSV headers and new schemas without enabling fenced runtime writes', async (t) => {
  const { dir } = await runtime();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const repository = new JobRepository({ filePath: path.join(dir, 'compatibility.csv') });
  const legacy = { claimedBy: 'old-worker', claimedAt: '2026-10-15T10:00:00.000Z', claimExpiresAt: '2026-10-15T10:01:00.000Z' };
  const oldJob = createJobModel(job({ id: 'old-row', claim: legacy, status: 'running' }));
  const headers = repository.repository.headers.filter((field) => field !== 'scopeType');
  const serialized = repository.serialize(oldJob);
  await writeFile(repository.repository.filePath, `${headers.join(',')}\n${headers.map((field) => repository.repository.escapeCell(serialized[field] ?? '')).join(',')}\n`);
  assert.deepEqual((await repository.findById(oldJob.id)).claim, legacy);
  assert.equal(inspectJobClaim((await repository.findById(oldJob.id)).claim).kind, 'legacy');
  await repository.releaseClaim(oldJob.id, { claimedBy: 'old-worker' });
  assert.equal((await repository.findById(oldJob.id)).claim, null);
  const scope = { scopeType: 'organization', organizationId: 'org-a', projectId: '' };
  const foundation = createJobModel(job({ ...scope, id: 'future-row', idempotencyKey: 'future-row', claim: fencedClaim({ scope }), attemptNumber: 2 }));
  await repository.create(foundation);
  const loaded = await repository.findById(foundation.id);
  assert.deepEqual(loaded, foundation);
  assert.equal(inspectJobClaim(loaded.claim).ownershipVerified, false);
  assert.throws(() => repository.parse({ ...serialized, claim: '{broken' }), /job_claim_credentials_invalid/);
  assert.throws(() => repository.parse({ ...serialized, claim: JSON.stringify({ claimedBy: 'partial' }) }), /job_claim_credentials_invalid/);
  const before = await readFile(repository.repository.filePath, 'utf8');
  await assert.rejects(() => repository.claimJob(foundation.id, legacy), /job_fenced_runtime_not_implemented/);
  await assert.rejects(() => repository.claimJob(oldJob.id, fencedClaim()), /job_fenced_runtime_not_implemented/);
  await assert.rejects(() => repository.releaseClaim(foundation.id, { claimedBy: 'worker-a' }), /job_fenced_runtime_not_implemented/);
  await assert.rejects(() => repository.updateStatus(foundation.id, 'pending', 'completed'), /job_fenced_runtime_not_implemented/);
  await assert.rejects(() => repository.updateStatus(oldJob.id, 'running', 'running', { claim: fencedClaim() }), /job_fenced_runtime_not_implemented/);
  assert.equal(await readFile(repository.repository.filePath, 'utf8'), before);
  const released = createJobModel({ ...foundation, id: 'released-row', idempotencyKey: 'released-row', claim: { ...foundation.claim, claimId: null, claimedBy: null, leaseExpiresAt: null } });
  await repository.create(released);
  assert.deepEqual((await repository.findById(released.id)).claim, released.claim);
  await assert.rejects(() => repository.claimJob(released.id, legacy), /job_fenced_runtime_not_implemented/);
  const releasedBefore = await readFile(repository.repository.filePath, 'utf8');
  for (const mutate of [
    () => repository.releaseClaim(released.id),
    () => repository.releaseClaim(released.id, { claimedBy: 'worker-a' }),
    () => repository.updateStatus(released.id, released.status, 'ready'),
    () => repository.updateStatus(released.id, released.status, 'running', { claim: legacy }),
    () => repository.updateStatus(released.id, released.status, 'completed', { claim: null }),
    () => repository.updateStatus(released.id, released.status, released.status, { metadata: { changed: true } })
  ]) {
    await assert.rejects(mutate, /job_fenced_runtime_not_implemented/);
    assert.equal(await readFile(repository.repository.filePath, 'utf8'), releasedBefore);
    assert.deepEqual((await repository.findById(released.id)).claim, released.claim);
    assert.equal(inspectJobClaim((await repository.findById(released.id)).claim).authorizesExecution, false);
  }
  // create is the other supported write surface; it cannot replace an existing ID.
  await assert.rejects(() => repository.create({ ...released, claim: null, idempotencyKey: '' }), /Job already exists/);
  assert.equal(await readFile(repository.repository.filePath, 'utf8'), releasedBefore);
});

test('FIX1 complete legacy timestamp formats survive old-header CSV reads without blocking unrelated jobs', async (t) => {
  const { dir } = await runtime();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const repository = new JobRepository({ filePath: path.join(dir, 'legacy-formats.csv') });
  const formats = [
    ['2026-10-15T10:00:00Z', '2026-10-15T10:01:00Z'],
    ['2026-10-15T15:00:00+05:00', '2026-10-15T15:01:00+05:00'],
    ['2026-10-15T10:00:00.000Z', '2026-10-15T10:01:00.000Z']
  ];
  const records = formats.map(([claimedAt, claimExpiresAt], index) => {
    const claim = { claimedBy: 'legacy-worker', claimedAt, claimExpiresAt };
    const model = createJobModel(job({ id: `legacy-${index}`, idempotencyKey: '', status: 'running', claim }));
    assert.equal(validateJob(model), true);
    assert.deepEqual(model.claim, claim);
    assert.equal(Date.parse(model.claim.claimedAt), Date.UTC(2026, 9, 15, 10));
    assert.equal(Date.parse(model.claim.claimExpiresAt), Date.UTC(2026, 9, 15, 10, 1));
    assert.deepEqual(inspectJobClaim(model.claim), { kind: 'legacy', leaseState: 'unverified', authorizesExecution: false, ownershipVerified: false });
    assert.equal(Object.hasOwn(model.claim, 'claimId'), false);
    assert.equal(Object.hasOwn(model.claim, 'fencingToken'), false);
    assert.throws(() => validateJobClaim(model.claim), /job_claim_credentials_invalid/);
    return model;
  });
  const unrelated = createJobModel(job({ id: 'unrelated-job', organizationId: 'org-b', projectId: 'project-b', idempotencyKey: '', claim: null }));
  records.push(unrelated);
  const headers = repository.repository.headers.filter((field) => field !== 'scopeType');
  const rows = records.map((record) => {
    const serialized = repository.serialize(record);
    return headers.map((field) => repository.repository.escapeCell(serialized[field] ?? '')).join(',');
  });
  await writeFile(repository.repository.filePath, [headers.join(','), ...rows, ''].join('\n'));
  const before = await readFile(repository.repository.filePath, 'utf8');
  assert.equal((await repository.list()).length, 4);
  for (const record of records) assert.deepEqual(await repository.findById(record.id), record);
  assert.deepEqual(await repository.list({ organizationId: 'org-b' }), [unrelated]);
  assert.equal(await readFile(repository.repository.filePath, 'utf8'), before);
  const legacyRequest = { claimedBy: 'other-worker', claimedAt: '2026-10-15T10:00:30Z', claimExpiresAt: '2026-10-15T10:01:30Z' };
  assert.equal(await repository.claimJob('legacy-0', legacyRequest), null);
  const updated = await repository.updateStatus('legacy-1', 'running', 'running', { metadata: { compatibility: true } });
  assert.deepEqual(updated.claim, records[1].claim);
  assert.deepEqual((await repository.findById('legacy-1')).claim, records[1].claim);
  const reclaimed = await repository.claimJob('legacy-0', { ...legacyRequest, claimedAt: '2026-10-15T10:02:00Z', claimExpiresAt: '2026-10-15T10:03:00Z' });
  assert.equal(inspectJobClaim(reclaimed.claim).kind, 'legacy');
  assert.equal(inspectJobClaim(reclaimed.claim).ownershipVerified, false);
  assert.deepEqual(await repository.findById(unrelated.id), unrelated);
});

test('FIX1 legacy compatibility rejects malformed or incomplete claims without relaxing fenced timestamps', () => {
  const legacy = { claimedBy: 'worker-a', claimedAt: '2026-10-15T15:00:00+05:00', claimExpiresAt: '2026-10-15T15:01:00+05:00' };
  for (const field of ['claimedAt', 'claimExpiresAt']) {
    for (const value of [undefined, null, '', 'not-a-timestamp', '2026-02-30T10:00:00Z', '2026-02-30T15:00:00+05:00', '2026-13-15T10:00:00Z']) {
      const claim = { ...legacy, [field]: value };
      assert.equal(inspectJobClaim(claim).kind, 'malformed');
      assert.throws(() => createJobModel(job({ claim })), /job_claim_credentials_invalid/);
    }
  }
  assert.equal(inspectJobClaim({ ...legacy, claimedAt: '2024-02-29T15:00:00+05:00' }).kind, 'legacy');
  for (const timestamp of ['2026-10-15T10:01:00Z', '2026-10-15T15:01:00+05:00']) {
    assert.throws(() => createJobModel(job({ claim: fencedClaim({ leaseExpiresAt: timestamp }) })), /job_claim_credentials_invalid/);
    assert.throws(() => inspectJobClaim(fencedClaim(), { referenceTime: timestamp }), /job_reference_time_invalid/);
  }
  assert.equal(validateJob(createJobModel(job({ claim: fencedClaim() }))), true);
});

test('FIX1 null and missing scope normalize consistently through model and CSV without widening ownership', async (t) => {
  const { dir } = await runtime();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const repository = new JobRepository({ filePath: path.join(dir, 'scope-roundtrip.csv') });
  const cases = [
    { name: 'missing' },
    { name: 'null', scopeType: null },
    { name: 'project', scopeType: 'project' },
    { name: 'organization', scopeType: 'organization', projectId: '' },
    { name: 'legacy-projectless', scopeType: null, projectId: '' }
  ];
  for (const { name, ...scopeInput } of cases) {
    const model = createJobModel(job({ ...scopeInput, id: `scope-${name}`, idempotencyKey: `scope-${name}` }));
    assert.equal(validateJob(model), true);
    const hasExplicitScope = ['project', 'organization'].includes(name);
    assert.equal(Object.hasOwn(model, 'scopeType'), hasExplicitScope);
    assert.equal(Object.hasOwn(repository.serialize(model), 'scopeType'), hasExplicitScope);
    const created = await repository.create(model);
    assert.deepEqual(created, model);
    assert.deepEqual(await repository.findById(model.id), model);
    if (name === 'legacy-projectless') {
      assert.throws(() => validateJobScope(model), /job_explicit_scope_required/);
    } else {
      assert.equal(validateJobScope(model).scopeType, name === 'organization' ? 'organization' : 'project');
    }
  }
  for (const scopeType of [undefined, null]) {
    const model = createJobModel(job({ scopeType, claim: fencedClaim() }));
    assert.equal(validateJob(model), true);
    assert.equal(Object.hasOwn(model, 'scopeType'), false);
    assert.deepEqual(repository.parse(repository.serialize(model)), model);
    const organizationScope = { scopeType: 'organization', organizationId: 'org-a', projectId: '' };
    assert.throws(() => createJobModel(job({ scopeType, projectId: '', claim: fencedClaim({ scope: organizationScope }) })), /job_explicit_scope_required/);
    for (const mismatch of [{ organizationId: 'org-b' }, { projectId: 'project-b' }]) {
      assert.throws(() => createJobModel(job({ scopeType, claim: fencedClaim({ scope: { ...fencedClaim().scope, ...mismatch } }) })), /job_claim_scope_mismatch/);
    }
  }
  const organizationScope = { scopeType: 'organization', organizationId: 'org-a', projectId: '' };
  const fencedOrganization = createJobModel(job({ ...organizationScope, claim: fencedClaim({ scope: organizationScope }) }));
  assert.deepEqual(repository.parse(repository.serialize(fencedOrganization)), fencedOrganization);
});
