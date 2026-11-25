import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { Decimal128, Double, Int32, Long, MongoClient, ObjectId } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoJobRepository, MongoProjectRepository, MongoRepository } from './mongodb-repositories.js';

let server;
let client;
let contender;
let database;
let jobs;
const databaseName = `digimind_b0_${randomUUID().replaceAll('-', '')}`;
const legacyClaim = { claimedBy: 'worker-a', claimedAt: '2026-10-15T10:00:00Z', claimExpiresAt: '2026-10-15T10:01:00Z' };
const fencedClaim = {
  claimId: 'fixture-acquisition', claimedBy: 'worker-a', fencingToken: 3,
  leaseExpiresAt: '2026-10-15T10:01:00.000Z',
  scope: { scopeType: 'project', organizationId: 'org-a', projectId: 'project-a' }
};
const releasedClaim = { ...fencedClaim, claimId: null, claimedBy: null, leaseExpiresAt: null };

before(async () => {
  // Test-only server and random database; never read a configured production URI.
  server = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1', dbName: databaseName } });
  const uri = server.getUri(databaseName);
  assert.match(uri, /^mongodb:\/\/(127\.0\.0\.1|localhost):/);
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  contender = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([client.connect(), contender.connect()]);
  database = client.db(databaseName);
  // Every test must work despite a collection default that equates case variants.
  await database.createCollection('jobs', { collation: { locale: 'en', strength: 2 } });
  jobs = new MongoJobRepository({ database });
}, { timeout: 90000 });

after(async () => {
  try {
    if (database) {
      assert.equal(database.databaseName, databaseName);
      assert.match(databaseName, /^digimind_b0_[a-f0-9]{32}$/);
      await database.dropDatabase();
    }
  } finally {
    await contender?.close();
    await client?.close();
    await server?.stop();
  }
});

beforeEach(async () => { await jobs.collection.deleteMany({}); });

function job(overrides = {}) {
  return {
    id: 'job-a', organizationId: 'org-a', projectId: 'project-a',
    jobType: 'task_execution', jobName: 'Test job', status: 'ready',
    claim: null, attemptNumber: 0, metadata: { original: true },
    ...overrides
  };
}

const managedScope = { scopeType: 'project', organizationId: 'org-a', projectId: 'project-a' };
const acquireRequest = (scope = managedScope, claim = {}) => [
  { jobId: 'job-a', ...scope },
  { claimId: 'fresh-claim-0001', claimedBy: 'worker-a', leaseDurationMs: 30000, expectedStatus: 'ready', expectedVersion: 0, ...claim }
];
function managedJob(overrides = {}) {
  return job({ ...managedScope, jobOwnershipVersion: 0, claim: null, ...overrides });
}
function ownedJob(overrides = {}) {
  const scope = overrides.scope || managedScope;
  const version = overrides.jobOwnershipVersion ?? 1;
  const claim = Object.hasOwn(overrides, 'claim') ? overrides.claim : {
    claimId: 'old-claim', claimedBy: 'old-worker', fencingToken: version,
    leaseExpiresAt: '2000-01-01T00:00:00.000Z', scope
  };
  return managedJob({ ...overrides, jobOwnershipVersion: version, claim });
}

test('B1-B acquires an explicitly prepared managed job atomically with server-time fencing', async () => {
  await jobs.collection.insertOne(managedJob({ attemptNumber: 7, startedAt: 'earlier', executionMetadata: { keep: true } }));
  const [scope, claim] = acquireRequest();
  const result = await jobs.acquireClaim(scope, claim);
  assert.equal(result.status, 'running');
  assert.equal(result.jobOwnershipVersion, 1);
  assert.equal(result.claim.fencingToken, 1);
  assert.equal(result.claim.claimId, claim.claimId);
  assert.equal(result.claim.claimedBy, claim.claimedBy);
  assert.deepEqual(result.claim.scope, managedScope);
  assert.equal(result.attemptNumber, 7);
  assert.equal(result.startedAt, 'earlier');
  assert.deepEqual(result.executionMetadata, { keep: true });
  assert.equal(Object.hasOwn(result, '_id'), false);
  assert.match(result.updatedAt, /^\d{4}-\d\d-\d\dT.*\.\d{3}Z$/);
  assert.match(result.claim.leaseExpiresAt, /^\d{4}-\d\d-\d\dT.*\.\d{3}Z$/);
  assert.ok(Date.parse(result.claim.leaseExpiresAt) - Date.parse(result.updatedAt) >= 29990);
  const stored = await jobs.collection.findOne({ id: 'job-a' });
  assert.deepEqual(stored, { ...result, _id: stored._id });
});

test('B1-B allows exactly one concurrent acquisition and isolates tenant and project scope', async () => {
  await jobs.collection.insertOne(managedJob());
  const [scope, request] = acquireRequest();
  const [first, second] = await Promise.all([
    jobs.acquireClaim(scope, request),
    jobs.acquireClaim(scope, { ...request, claimId: 'fresh-claim-0002', claimedBy: 'worker-b' })
  ]);
  assert.equal([first, second].filter(Boolean).length, 1);
  assert.equal(await jobs.acquireClaim({ ...scope, organizationId: 'org-b' }, request), null);
  assert.equal(await jobs.acquireClaim({ ...scope, projectId: 'project-b' }, request), null);
});

test('B1-B enforces case-only identity matching under the jobs collection default collation', async () => {
  await jobs.collection.insertOne(managedJob({ id: 'Job-A' }));
  const [scope, request] = acquireRequest(undefined, { claimId: 'case-check-claim' });
  const original = jobs.collection.findOneAndUpdate;
  let optionsSeen;
  jobs.collection.findOneAndUpdate = function (filter, update, options) {
    optionsSeen = options;
    return original.call(this, filter, update, options);
  };
  try { assert.equal(await jobs.acquireClaim(scope, request), null); }
  finally { jobs.collection.findOneAndUpdate = original; }
  assert.deepEqual(optionsSeen.collation, { locale: 'simple' });
  assert.equal((await jobs.collection.findOne({ id: 'Job-A' })).jobOwnershipVersion, 0);
});

test('B1-B requires the expected ownership version for an otherwise eligible job', async () => {
  await jobs.collection.insertOne(managedJob());
  const [scope, request] = acquireRequest(undefined, { expectedVersion: 1 });
  assert.equal(await jobs.acquireClaim(scope, request), null);
  assert.equal((await jobs.collection.findOne({ id: 'job-a' })).jobOwnershipVersion, 0);
});

test('B1-B treats missing and null scheduling fields as unrestricted', async () => {
  for (const scheduling of [{}, { availableAt: null, scheduledFor: null }]) {
    await jobs.collection.deleteMany({});
    await jobs.collection.insertOne(managedJob(scheduling));
    const [scope, request] = acquireRequest(undefined, { claimId: `schedule-${Object.keys(scheduling).length}` });
    const acquired = await jobs.acquireClaim(scope, request);
    assert.equal(acquired.status, 'running');
    assert.equal(acquired.jobOwnershipVersion, 1);
  }
});

test('B1-B supports organization scope and literal dollar-prefixed identities', async () => {
  const scope = { jobId: '$job-a', organizationId: '$org-a', projectId: '', scopeType: 'organization' };
  await jobs.collection.insertOne(managedJob({ id: scope.jobId, organizationId: scope.organizationId, projectId: '', scopeType: 'organization' }));
  const claim = { claimId: '$claim-a', claimedBy: '$worker-a', leaseDurationMs: 1000, expectedStatus: 'ready', expectedVersion: 0 };
  const acquired = await jobs.acquireClaim(scope, claim);
  assert.equal(acquired.id, '$job-a');
  assert.equal(acquired.organizationId, '$org-a');
  assert.equal(acquired.claim.claimId, '$claim-a');
  assert.deepEqual(acquired.claim.scope, { scopeType: 'organization', organizationId: '$org-a', projectId: '' });
  assert.equal(await jobs.acquireClaim({ jobId: 'JOB-A', organizationId: '$org-a', projectId: '', scopeType: 'organization' }, claim), null);
});

test('B1-B checks managed eligibility, retained fencing, status and schedule against MongoDB server time', async () => {
  const denied = [
    managedJob({ status: 'scheduled' }), managedJob({ status: 'waiting_retry' }),
    managedJob({ availableAt: '2999-01-01T00:00:00.000Z' }), managedJob({ scheduledFor: '' }),
    managedJob({ availableAt: 'next week' }),
    job(), job({ ...managedScope, claim: null }), managedJob({ jobOwnershipVersion: 2 }),
    managedJob({ jobOwnershipVersion: 0, claim: { ...fencedClaim } }),
    managedJob({ jobOwnershipVersion: Number.MAX_SAFE_INTEGER }),
    managedJob({ jobOwnershipVersion: 1, claim: { ...ownedJob().claim, leaseExpiresAt: '2999-01-01T00:00:00.000Z' } }),
    managedJob({ jobOwnershipVersion: 1, claim: { ...ownedJob().claim, leaseExpiresAt: '2999-01-01T00:00:00.000Z', claimedBy: 'worker-a' } }),
    managedJob({ status: 'running', jobOwnershipVersion: 1, claim: ownedJob().claim }),
    managedJob({ jobOwnershipVersion: 1, claim: { ...ownedJob().claim, extra: true } }),
    managedJob({ jobOwnershipVersion: 1, claim: { ...ownedJob().claim, scope: { ...managedScope, projectId: 'elsewhere' } } }),
    managedJob({ organizationId: 'ORG-A' }), managedJob({ projectId: 'PROJECT-A' })
  ];
  for (const fixture of denied) {
    await jobs.collection.deleteMany({});
    await jobs.collection.insertOne(fixture);
    const [scope, request] = acquireRequest(undefined, { expectedVersion: fixture.jobOwnershipVersion ?? 0 });
    assert.equal(await jobs.acquireClaim(scope, request), null, JSON.stringify(fixture));
  }
  await jobs.collection.deleteMany({});
  await jobs.collection.insertOne(ownedJob({ jobOwnershipVersion: 4 }));
  const [scope, request] = acquireRequest(undefined, { expectedVersion: 4 });
  const reclaimed = await jobs.acquireClaim(scope, request);
  assert.equal(reclaimed.jobOwnershipVersion, 5);
  assert.equal(reclaimed.claim.fencingToken, 5);
  await jobs.collection.deleteMany({});
  await jobs.collection.insertOne(ownedJob({ jobOwnershipVersion: 4, status: 'running' }));
  assert.equal(await jobs.acquireClaim(scope, request), null);
  await jobs.collection.deleteMany({});
  const releasedFixture = ownedJob({
    jobOwnershipVersion: 4, status: 'ready', attemptNumber: 9, startedAt: 'preserve-started-at',
    executionMetadata: { preserve: true },
    claim: { claimId: null, claimedBy: null, fencingToken: 4, leaseExpiresAt: null, scope: managedScope }
  });
  await jobs.collection.insertOne(releasedFixture);
  const persistedReleased = await jobs.collection.findOne({ id: 'job-a' });
  assert.equal(persistedReleased.claim.leaseExpiresAt, null);
  assert.equal(persistedReleased.claim.claimId, null);
  assert.equal(persistedReleased.claim.claimedBy, null);
  const released = await jobs.acquireClaim(scope, request);
  assert.equal(released.jobOwnershipVersion, 5);
  assert.equal(released.claim.fencingToken, 5);
  assert.equal(released.attemptNumber, 9);
  assert.equal(released.startedAt, 'preserve-started-at');
  assert.deepEqual(released.executionMetadata, { preserve: true });
  await jobs.collection.deleteMany({});
  await jobs.collection.insertOne(ownedJob({
    jobOwnershipVersion: 4, status: 'running',
    claim: { claimId: null, claimedBy: null, fencingToken: 4, leaseExpiresAt: null, scope: managedScope }
  }));
  assert.equal(await jobs.acquireClaim(scope, request), null);
});

test('B1-B validates every request field before mutation', async () => {
  await jobs.collection.insertOne(managedJob());
  const [scope, claim] = acquireRequest();
  for (const [badScope, badClaim] of [
    [{ ...scope, projectId: undefined }, claim], [{ ...scope, scopeType: 'organization' }, claim],
    [{ ...scope, extra: true }, claim], [scope, { ...claim, extra: true }],
    [scope, { ...claim, expectedVersion: -1 }], [scope, { ...claim, expectedVersion: 1.5 }],
    [scope, { ...claim, expectedStatus: 'running' }], [scope, { ...claim, leaseDurationMs: 0 }],
    [scope, { ...claim, leaseDurationMs: 300001 }], [scope, { ...claim, claimId: 7 }],
    [scope, { ...claim, claimedBy: '' }], [scope, { ...claim, leaseExpiresAt: '2999-01-01T00:00:00.000Z' }]
  ]) await assert.rejects(() => jobs.acquireClaim(badScope, badClaim), /job_acquire_claim_invalid_request/);
  assert.equal((await jobs.collection.findOne({ id: 'job-a' })).jobOwnershipVersion, 0);
});

test('B1-B propagates database failures and never retries with a legacy fallback', async () => {
  await jobs.collection.insertOne(managedJob());
  const original = jobs.collection.findOneAndUpdate;
  let calls = 0;
  jobs.collection.findOneAndUpdate = async () => { calls++; throw new Error('database unavailable'); };
  const [scope, claim] = acquireRequest();
  try { await assert.rejects(() => jobs.acquireClaim(scope, claim), /database unavailable/); }
  finally { jobs.collection.findOneAndUpdate = original; }
  assert.equal(calls, 1);
  assert.equal((await jobs.collection.findOne({ id: 'job-a' })).jobOwnershipVersion, 0);
});

test('B1-B reports unsupported server expressions without fallback and preserves the B0 barrier', async () => {
  await jobs.create(job());
  const [scope, request] = acquireRequest();
  assert.equal(await jobs.acquireClaim(scope, request), null);
  await jobs.collection.deleteMany({});
  await jobs.collection.insertOne(managedJob());
  const original = jobs.collection.findOneAndUpdate;
  let calls = 0;
  jobs.collection.findOneAndUpdate = async () => { calls++; throw new Error('Unrecognized expression $dateAdd'); };
  try { await assert.rejects(() => jobs.acquireClaim(scope, request), /job_atomic_server_time_unavailable/); }
  finally { jobs.collection.findOneAndUpdate = original; }
  assert.equal(calls, 1);
  assert.equal((await jobs.collection.findOne({ id: 'job-a' })).jobOwnershipVersion, 0);
  const acquired = await jobs.acquireClaim(scope, request);
  assert.ok(acquired);
  await assert.rejects(() => jobs.update('job-a', { metadata: { legacyWrite: true } }), /job_legacy_mutation_blocked/);
  assert.equal((await jobs.collection.findOne({ id: 'job-a' })).claim.claimId, request.claimId);
});

function mutations(repository, id = 'job-a') {
  return [
    () => repository.update(id, { metadata: { changed: true } }),
    () => repository.updateStatus(id, undefined, 'ready', { claim: null }),
    () => repository.claimJob(id, legacyClaim),
    () => repository.releaseClaim(id)
  ];
}

test('B0 preserves supported unclaimed, scoped and projectless legacy updates', async () => {
  for (const scope of [
    { projectId: 'project-a' },
    { projectId: 'project-a', scopeType: 'project' },
    { projectId: '', scopeType: 'organization' },
    { projectId: '' },
    { projectId: null, scopeType: null },
    { projectId: 'project-a', scopeType: '' }
  ]) {
    await jobs.collection.deleteMany({});
    const original = job(scope);
    await jobs.create(original);
    const updated = await jobs.update(original.id, { organizationId: original.organizationId, projectId: original.projectId, metadata: { changed: true } });
    assert.equal(updated.organizationId, original.organizationId);
    assert.equal(updated.projectId, original.projectId);
    assert.deepEqual(updated.metadata, { changed: true });
    assert.equal((await jobs.updateStatus(original.id, 'ready', 'scheduled')).status, 'scheduled');
    assert.equal(await jobs.updateStatus(original.id, 'ready', 'completed'), null);
  }
  assert.equal(await jobs.update('missing', { metadata: {} }), null);
  assert.equal(await jobs.updateStatus('missing', 'ready', 'completed'), null);
  assert.equal(await jobs.releaseClaim('missing'), null);
  assert.equal(await jobs.claimJob('missing', legacyClaim), null);
});

test('B0 preserves complete legacy claims, owner checks, reclaim and release', async () => {
  await jobs.create(job());
  const first = await jobs.claimJob('job-a', legacyClaim);
  assert.deepEqual(first.claim, legacyClaim);
  assert.equal(first.attemptNumber, 1);
  assert.equal(await jobs.claimJob('job-a', { ...legacyClaim, claimedBy: 'worker-b' }), null);
  assert.equal(await jobs.releaseClaim('job-a', { claimedBy: 'worker-b' }), null);
  const offset = { ...legacyClaim, claimedAt: '2026-10-15T15:02:00+05:00', claimExpiresAt: '2026-10-15T15:03:00+05:00', claimedBy: 'worker-b' };
  const reclaimed = await jobs.claimJob('job-a', offset);
  assert.equal(reclaimed.attemptNumber, 2);
  assert.deepEqual(reclaimed.claim, offset);
  assert.equal((await jobs.releaseClaim('job-a', { claimedBy: 'worker-b' })).claim, null);
  assert.equal((await jobs.update('job-a', { claim: legacyClaim })).claim.claimedBy, 'worker-a');
  assert.equal((await jobs.updateStatus('job-a', 'running', 'completed', { claim: null })).status, 'completed');
  assert.equal(await jobs.claimJob('job-a', legacyClaim), null);
});

test('B0 protects prepared, active, released, retained and malformed ownership regardless of status', async () => {
  const categories = [
    { jobOwnershipVersion: 0 }, { jobOwnershipVersion: null }, { jobOwnershipVersion: false },
    { jobOwnershipVersion: '0' }, { jobOwnershipVersion: -1 },
    { jobOwnershipVersion: 3, claim: fencedClaim }, { claim: fencedClaim },
    { claim: releasedClaim }, { jobOwnershipVersion: 4, claim: null },
    { claim: null, fencingToken: 4 }, { claimId: null }, { claimedBy: '' },
    { leaseExpiresAt: null }, { scope: null },
    { claim: { ...legacyClaim, claimId: null } },
    { claim: { ...legacyClaim, jobOwnershipVersion: 0 } },
    { claim: { fencingToken: 4 } }, { claim: { claimedBy: 'partial' } },
    { claim: {} }, { claim: [] }, { claim: '' }, { claim: false },
    { claim: { ...legacyClaim, claimExpiresAt: 'invalid' } },
    { claim: { ...legacyClaim, unknownOwnership: true } },
    { 'claim.fencingToken': 4 }, { organizationId: '' },
    { scopeType: 'organization', projectId: 'project-a' }
  ];
  for (const [index, category] of categories.entries()) {
    await jobs.collection.deleteMany({});
    const seeded = job({ ...category, status: index % 2 ? 'completed' : 'ready' });
    await jobs.collection.insertOne(seeded);
    const original = await jobs.collection.findOne({ id: seeded.id });
    for (const mutate of mutations(jobs)) {
      await assert.rejects(mutate, /job_legacy_mutation_blocked/);
      assert.deepEqual(await jobs.collection.findOne({ id: seeded.id }), original);
    }
  }
});

test('B0 rejects protected field, dotted-path, operator and scope injection without changing legacy records', async () => {
  await jobs.create(job({ claim: legacyClaim }));
  const original = await jobs.collection.findOne({ id: 'job-a' });
  const patches = [
    ...['jobOwnershipVersion', 'claimId', 'fencingToken', 'claimedBy', 'leaseExpiresAt', 'claimedAt', 'claimExpiresAt', 'scope'].flatMap((key) => [{ [key]: null }, { [`${key}.nested`]: 1 }]),
    { claim: fencedClaim }, { claim: releasedClaim }, { claim: {} }, { claim: undefined },
    { 'claim.claimId': 'injected' }, { 'claim.claimedBy': 'other' }, { 'claim.$[]': null },
    { $set: { claim: null } }, { $unset: { jobOwnershipVersion: 1 } },
    { organizationId: 'org-b' }, { projectId: 'project-b' }, { projectId: '' },
    { scopeType: 'organization' }, { scopeType: 'project' },
    { id: 'job-b' }, { 'organizationId.nested': 'org-b' }, { _id: 'replacement' }
  ];
  for (const patch of patches) {
    for (const mutate of [() => jobs.update('job-a', patch), () => jobs.updateStatus('job-a', 'ready', 'ready', patch)]) {
      await assert.rejects(mutate, /job_legacy_patch_invalid|job_legacy_mutation_blocked/);
      assert.deepEqual(await jobs.collection.findOne({ id: 'job-a' }), original);
    }
  }
  await assert.rejects(() => jobs.claimJob('job-a', { ...legacyClaim, fencingToken: 1 }), /job_legacy_mutation_blocked/);
  await assert.rejects(() => jobs.releaseClaim('job-a', { claimedBy: 'worker-a', claimId: 'injected' }), /job_legacy_patch_invalid/);
  await assert.rejects(() => jobs.update({ $ne: null }, { metadata: {} }), /job_legacy_patch_invalid/);
  assert.deepEqual(await jobs.collection.findOne({ id: 'job-a' }), original);
});

test('B0 atomic predicates reject stale writes after an independent client installs managed or malformed metadata', async () => {
  const transitions = [
    { jobOwnershipVersion: 0, scopeType: 'project' },
    { jobOwnershipVersion: 3, claim: fencedClaim },
    { claim: releasedClaim },
    { claim: { ...legacyClaim, claimId: null } }
  ];
  const otherCollection = contender.db(databaseName).collection('jobs');
  for (const transition of transitions) {
    for (let method = 0; method < 4; method++) {
      await jobs.collection.deleteMany({});
      await jobs.create(job());
      const originalFindAndUpdate = jobs.collection.findOneAndUpdate;
      let concurrentState;
      let intercepted = false;
      jobs.collection.findOneAndUpdate = async function (query, update, options) {
        intercepted = true;
        assert.ok(query.$and.some((condition) => condition.jobOwnershipVersion?.$exists === false));
        assert.ok(query.$and.some((condition) => condition.$expr?.$eq?.[0] === '$$ROOT'));
        await otherCollection.updateOne({ id: 'job-a' }, { $set: transition });
        concurrentState = await otherCollection.findOne({ id: 'job-a' });
        return originalFindAndUpdate.call(this, query, update, options);
      };
      try { assert.equal(await mutations(jobs)[method](), null); }
      finally { jobs.collection.findOneAndUpdate = originalFindAndUpdate; }
      assert.equal(intercepted, true);
      assert.deepEqual(await otherCollection.findOne({ id: 'job-a' }), concurrentState);
    }
  }
});

test('B0 rejects concurrent scope changes and benign snapshot changes rather than retrying a stale mutation', async () => {
  for (const transition of [{ organizationId: 'org-b' }, { projectId: 'project-b' }, { metadata: { concurrent: true } }]) {
    await jobs.collection.deleteMany({});
    await jobs.create(job());
    const originalFindAndUpdate = jobs.collection.findOneAndUpdate;
    let concurrentState;
    jobs.collection.findOneAndUpdate = async function (query, update, options) {
      const other = contender.db(databaseName).collection('jobs');
      await other.updateOne({ id: 'job-a' }, { $set: transition });
      concurrentState = await other.findOne({ id: 'job-a' });
      return originalFindAndUpdate.call(this, query, update, options);
    };
    try { assert.equal(await jobs.update('job-a', { metadata: { stale: true } }), null); }
    finally { jobs.collection.findOneAndUpdate = originalFindAndUpdate; }
    assert.deepEqual(await jobs.collection.findOne({ id: 'job-a' }), concurrentState);
  }
});

test('B0 preserves literal metadata and unchanged identities and exposes no replacement or heartbeat surface', async () => {
  await jobs.create(job());
  const updated = await jobs.update('job-a', { id: 'job-a', organizationId: 'org-a', projectId: 'project-a', 'metadata.note': '$literal-data' });
  assert.equal(updated.metadata.note, '$literal-data');
  assert.equal(updated.metadata.original, true);
  for (const method of ['replace', 'replaceOne', 'delete', 'heartbeat']) assert.equal(typeof jobs[method], 'undefined');
  for (const entity of [job({ jobOwnershipVersion: 0 }), job({ claim: fencedClaim }), job({ claim: releasedClaim })]) {
    await assert.rejects(() => jobs.create(entity), /job_legacy_patch_invalid|job_legacy_mutation_blocked/);
  }
  assert.equal(await jobs.collection.countDocuments({}), 1);
});

test('B0 database failures propagate without a legacy fallback or document changes', async () => {
  await jobs.create(job());
  const original = await jobs.collection.findOne({ id: 'job-a' });
  const originalFindAndUpdate = jobs.collection.findOneAndUpdate;
  let calls = 0;
  jobs.collection.findOneAndUpdate = async () => { calls++; throw new Error('database unavailable'); };
  try {
    for (const mutate of mutations(jobs)) await assert.rejects(mutate, /database unavailable/);
  }
  finally { jobs.collection.findOneAndUpdate = originalFindAndUpdate; }
  assert.equal(calls, 4);
  assert.deepEqual(await jobs.collection.findOne({ id: 'job-a' }), original);
});

test('B0 leaves shared and other-collection MongoDB mutation behavior unchanged', async () => {
  assert.notEqual(MongoJobRepository.prototype.update, MongoRepository.prototype.update);
  assert.equal(MongoProjectRepository.prototype.update, MongoRepository.prototype.update);
  const projects = new MongoProjectRepository({ database });
  await projects.create({ id: 'project-independent', jobOwnershipVersion: 0, claim: fencedClaim });
  const updated = await projects.update('project-independent', { jobOwnershipVersion: 9, claim: null, organizationId: 'org-b' });
  assert.equal(updated.jobOwnershipVersion, 9);
  assert.equal(updated.claim, null);
  assert.equal(updated.organizationId, 'org-b');
});

test('FIX1 reproduces the unfixed collation race through the real repository update path', async () => {
  const options = await database.listCollections({ name: 'jobs' }).next();
  assert.equal(options.options.collation.locale, 'en');
  assert.equal(options.options.collation.strength, 2);
  for (const transition of [
    { organizationId: 'ORG-A' }, { projectId: 'PROJECT-A' }, { 'claim.claimedBy': 'WORKER-A' }
  ]) {
    await jobs.collection.deleteMany({});
    await jobs.create(job({ claim: legacyClaim }));
    const original = jobs.collection.findOneAndUpdate;
    jobs.collection.findOneAndUpdate = async function (filter, update, options) {
      assert.deepEqual(options.collation, { locale: 'simple' });
      await contender.db(databaseName).collection('jobs').updateOne({ id: 'job-a' }, { $set: transition });
      // Positive control: remove only FIX1's write collation to reproduce the old path.
      const { collation, ...unfixedOptions } = options;
      return original.call(this, filter, update, unfixedOptions);
    };
    let result;
    try {
      result = await jobs.update('job-a', {
        organizationId: 'org-a', projectId: 'project-a', claim: legacyClaim, metadata: { stale: true }
      });
    } finally { jobs.collection.findOneAndUpdate = original; }
    assert.equal(result.organizationId, 'org-a');
    assert.equal(result.projectId, 'project-a');
    assert.equal(result.claim.claimedBy, 'worker-a');
    assert.deepEqual(result.metadata, { stale: true });
    assert.deepEqual(await jobs.findById('job-a'), result);
  }
});

test('FIX1 binary collation rejects case-only identity races across all four legacy mutation methods', async () => {
  const other = contender.db(databaseName).collection('jobs');
  for (const transition of [
    { organizationId: 'ORG-A' }, { projectId: 'PROJECT-A' }, { 'claim.claimedBy': 'WORKER-A' },
    { jobOwnershipVersion: 0 }, { jobOwnershipVersion: null }, { claim: releasedClaim }
  ]) {
    for (let method = 0; method < 4; method++) {
      await jobs.collection.deleteMany({});
      await jobs.create(job({ claim: legacyClaim }));
      const originalRead = jobs.collection.findOne;
      const originalWrite = jobs.collection.findOneAndUpdate;
      let reads = 0;
      let writes = 0;
      let concurrentState;
      jobs.collection.findOne = function (filter, options) {
        reads++;
        assert.deepEqual(options.collation, { locale: 'simple' });
        return originalRead.call(this, filter, options);
      };
      jobs.collection.findOneAndUpdate = async function (filter, update, options) {
        writes++;
        assert.deepEqual(options.collation, { locale: 'simple' });
        await other.updateOne({ id: 'job-a' }, { $set: transition });
        concurrentState = await other.findOne({ id: 'job-a' });
        return originalWrite.call(this, filter, update, options);
      };
      try {
        const operations = mutations(jobs);
        operations[0] = () => jobs.update('job-a', {
          organizationId: 'org-a', projectId: 'project-a', claim: legacyClaim, metadata: { stale: true }
        });
        assert.equal(await operations[method](), null);
      } finally {
        jobs.collection.findOne = originalRead;
        jobs.collection.findOneAndUpdate = originalWrite;
      }
      assert.equal(reads, 1);
      assert.equal(writes, 1);
      assert.deepEqual(await other.findOne({ id: 'job-a' }), concurrentState);
    }
  }
});

test('FIX1 snapshot reads use exact job IDs despite a case-insensitive collection default', async () => {
  await jobs.create(job({ claim: legacyClaim }));
  const original = await jobs.collection.findOne({ id: 'job-a' });
  assert.ok(await jobs.collection.findOne({ id: 'JOB-A' })); // Prove default collation would match.
  for (const mutate of mutations(jobs, 'JOB-A')) assert.equal(await mutate(), null);
  assert.deepEqual(await jobs.collection.findOne({ id: 'job-a' }), original);
  for (const patch of [{ organizationId: 'ORG-A' }, { projectId: 'PROJECT-A' }]) {
    await assert.rejects(() => jobs.update('job-a', patch), /identity_change/);
  }
  assert.equal(await jobs.releaseClaim('job-a', { claimedBy: 'WORKER-A' }), null);
  assert.equal(await jobs.claimJob('job-a', { ...legacyClaim, claimedBy: 'WORKER-A' }), null);
  assert.deepEqual(await jobs.collection.findOne({ id: 'job-a' }), original);
});

test('FIX1 distinguishes missing and null claims and rejects newly present null ownership markers', async () => {
  const other = contender.db(databaseName).collection('jobs');
  for (const scenario of [
    { missingClaim: true, transition: { $set: { claim: null } } },
    { missingClaim: false, transition: { $unset: { claim: '' } } },
    { missingClaim: true, transition: { $set: { jobOwnershipVersion: null } } },
    { missingClaim: false, transition: { $set: { fencingToken: null } } }
  ]) {
    await jobs.collection.deleteMany({});
    const input = job();
    if (scenario.missingClaim) delete input.claim;
    await jobs.create(input);
    assert.ok(await jobs.update('job-a', { 'metadata.beforeRace': true }));
    const originalWrite = jobs.collection.findOneAndUpdate;
    let concurrentState;
    jobs.collection.findOneAndUpdate = async function (filter, update, options) {
      await other.updateOne({ id: 'job-a' }, scenario.transition);
      concurrentState = await other.findOne({ id: 'job-a' });
      return originalWrite.call(this, filter, update, options);
    };
    try { assert.equal(await jobs.update('job-a', { metadata: { stale: true } }), null); }
    finally { jobs.collection.findOneAndUpdate = originalWrite; }
    assert.deepEqual(await other.findOne({ id: 'job-a' }), concurrentState);
  }
});

test('FIX1 snapshots compare nested arrays and literal expression-shaped objects recursively', async () => {
  const other = contender.db(databaseName).collection('jobs');
  for (const transition of [
    { 'metadata.nested.0.items.2.label': 'VALUE' },
    { 'metadata.nested.0.items': [null, 'one', { label: 'value' }] },
    { 'metadata.literal': { $eq: ['different'] } }
  ]) {
    await jobs.collection.deleteMany({});
    await jobs.create(job({ metadata: {
      original: true, literal: { $eq: ['$payload', '$$ROOT'] }, nested: [{ items: ['one', null, { label: 'value' }] }]
    } }));
    const stable = await jobs.update('job-a', { 'metadata.note': '$literal-data' });
    assert.deepEqual(stable.metadata.literal, { $eq: ['$payload', '$$ROOT'] });
    const originalWrite = jobs.collection.findOneAndUpdate;
    let concurrentState;
    jobs.collection.findOneAndUpdate = async function (filter, update, options) {
      await other.updateOne({ id: 'job-a' }, { $set: transition });
      concurrentState = await other.findOne({ id: 'job-a' });
      return originalWrite.call(this, filter, update, options);
    };
    try { assert.equal(await jobs.update('job-a', { metadata: { stale: true } }), null); }
    finally { jobs.collection.findOneAndUpdate = originalWrite; }
    assert.deepEqual(await other.findOne({ id: 'job-a' }), concurrentState);
  }
});

test('FIX1 documents numeric BSON equivalence without allowing numeric ownership marker bypasses', async () => {
  const other = contender.db(databaseName).collection('jobs');
  for (const [initial, replacement, matches] of [
    [new Int32(1), new Double(1), true],
    [Long.fromNumber(1), Decimal128.fromString('1'), true],
    [new Int32(1), new Double(2), false]
  ]) {
    await jobs.collection.deleteMany({});
    await jobs.create(job({ metadata: { count: initial } }));
    const originalWrite = jobs.collection.findOneAndUpdate;
    let concurrentState;
    jobs.collection.findOneAndUpdate = async function (filter, update, options) {
      await other.updateOne({ id: 'job-a' }, { $set: { 'metadata.count': replacement } });
      concurrentState = await other.findOne({ id: 'job-a' }, { promoteValues: false });
      return originalWrite.call(this, filter, update, options);
    };
    let result;
    try { result = await jobs.update('job-a', { 'metadata.note': 'safe metadata update' }); }
    finally { jobs.collection.findOneAndUpdate = originalWrite; }
    const stored = await other.findOne({ id: 'job-a' }, { promoteValues: false });
    if (matches) {
      assert.ok(result); // Equal numeric values are not byte-exact snapshot conflicts.
      assert.deepEqual(stored.metadata.count, replacement);
      assert.equal(stored.organizationId, 'org-a');
      assert.equal(stored.projectId, 'project-a');
      assert.equal(Object.hasOwn(stored, 'jobOwnershipVersion'), false);
      assert.equal(stored.claim, null);
    } else {
      assert.equal(result, null);
      assert.deepEqual(stored, concurrentState);
    }
  }
  for (const marker of [new Double(0), Long.fromNumber(0), Decimal128.fromString('0')]) {
    await jobs.collection.deleteMany({});
    await other.insertOne(job({ jobOwnershipVersion: marker }));
    const original = await other.findOne({ id: 'job-a' }, { promoteValues: false });
    for (const mutate of mutations(jobs)) await assert.rejects(mutate, /job_legacy_mutation_blocked/);
    assert.deepEqual(await other.findOne({ id: 'job-a' }, { promoteValues: false }), original);
  }
});

test('FIX1 preserves valid legacy timestamps with milliseconds', async () => {
  const claim = { claimedBy: 'worker-a', claimedAt: '2026-10-15T10:00:00.123Z', claimExpiresAt: '2026-10-15T10:01:00.456Z' };
  await jobs.create(job());
  assert.deepEqual((await jobs.claimJob('job-a', claim)).claim, claim);
  assert.deepEqual((await jobs.update('job-a', { claim })).claim, claim);
  assert.deepEqual((await jobs.updateStatus('job-a', 'running', 'running')).claim, claim);
  assert.equal((await jobs.releaseClaim('job-a', { claimedBy: 'worker-a' })).claim, null);
});

test('FIX1 database read errors throw without performing mutations or changing the record', async () => {
  await jobs.create(job());
  const original = await jobs.collection.findOne({ id: 'job-a' });
  const originalRead = jobs.collection.findOne;
  const originalWrite = jobs.collection.findOneAndUpdate;
  let reads = 0;
  let writes = 0;
  jobs.collection.findOne = async () => { reads++; throw new Error('database read unavailable'); };
  jobs.collection.findOneAndUpdate = async () => { writes++; throw new Error('unexpected mutation'); };
  try {
    for (const mutate of mutations(jobs)) await assert.rejects(mutate, /database read unavailable/);
  } finally {
    jobs.collection.findOne = originalRead;
    jobs.collection.findOneAndUpdate = originalWrite;
  }
  assert.equal(reads, 4);
  assert.equal(writes, 0);
  assert.deepEqual(await jobs.collection.findOne({ id: 'job-a' }), original);
});

test('FIX1 accepts equal ObjectId values for _id without coercing or changing identity', async () => {
  await jobs.create(job());
  const original = await jobs.collection.findOne({ id: 'job-a' });
  const equivalent = new ObjectId(original._id.toHexString());
  assert.notEqual(equivalent, original._id);
  assert.ok(await jobs.update('job-a', { _id: equivalent, 'metadata.equalId': true }));
  assert.ok(await jobs.updateStatus('job-a', 'ready', 'scheduled', { _id: new ObjectId(equivalent.id) }));
  const beforeRejected = await jobs.collection.findOne({ id: 'job-a' });
  for (const invalid of [new ObjectId(), original._id.toHexString(), { _bsontype: 'ObjectId', id: original._id.id }]) {
    for (const mutate of [
      () => jobs.update('job-a', { _id: invalid }),
      () => jobs.updateStatus('job-a', 'scheduled', 'ready', { _id: invalid })
    ]) await assert.rejects(mutate, /identity_change/);
    assert.deepEqual(await jobs.collection.findOne({ id: 'job-a' }), beforeRejected);
  }
  assert.ok(beforeRejected._id.equals(original._id));
});
