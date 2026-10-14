import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApiRuntime, startApiServer, stopApiServer } from '../api/bootstrap.js';
import { apiRequest } from '../api/test-client.js';
import { DEMO_IDS, seedDemoData } from '../api/fixtures/demo-api-fixtures.js';
import { createMongoRepositories } from '../repositories/mongodb-repositories.js';
import { CsvStorageProvider } from './csv-storage-provider.js';
import { MongoIndexManager } from './mongo-index-manager.js';
import { MongoStorageProvider } from './mongo-storage-provider.js';

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);
const childScript = path.join(currentDir, 'mongodb-integration-child.js');

test('PH-01B live MongoDB harness validates operational run production contracts', { timeout: 90000 }, async () => {
  const context = await createHarness();
  try {
    await verifyMongoServerTimeCapabilities(context.database);
    await verifyActiveRunIndex(context.database);
    await verifyLifecycleAndTerminalConflict(context);
    await verifyMultiProcessActiveRunConcurrency(context);
    await verifyTenantProjectAndScopeIsolation(context);
    await verifyOptimisticConcurrency(context);
    await verifyExecutionAttemptFoundation(context);
    await verifyRestartPersistence(context);
    await verifyFailureInjection(context);
    await verifySafeApiBootstrap(context);
    await verifyRealApiMongoPersistence(context);
    await verifyStartupReadinessFinding();
    await verifyProductionAdapterRegistryClosed();
  } finally {
    await context.cleanup();
  }
});

test('PH-01B index initialization fails closed with conflicting pre-existing active runs', { timeout: 90000 }, async () => {
  const context = await createHarness({ initializeIndexes: false });
  try {
    await context.database.collection('operational_runs').insertMany([
      baseRun(context, { id: 'preexisting-active-a', status: 'pending' }),
      baseRun(context, { id: 'preexisting-active-b', status: 'running' })
    ]);
    await assert.rejects(() => new MongoIndexManager().initialize(context.database), /duplicate/i);
  } finally {
    await context.cleanup();
  }
});

async function createHarness({ initializeIndexes = true } = {}) {
  const instanceId = randomUUID().replace(/-/g, '');
  const dbName = `digimind_ph01_${instanceId}`;
  assert.equal(dbName.startsWith('digimind_ph01_'), true);
  const mongod = await MongoMemoryServer.create({
    instance: { ip: '127.0.0.1', dbName }
  });
  const uri = mongod.getUri(dbName);
  assert.match(uri, /^mongodb:\/\/(?:127\.0\.0\.1|localhost):/);

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  const database = client.db(dbName);
  await database.collection('ph01_test_instances').insertOne({ instanceId, dbName, createdAt: new Date().toISOString() });
  const marker = await database.collection('ph01_test_instances').findOne({ instanceId, dbName });
  assert.equal(Boolean(marker), true);
  if (initializeIndexes) await new MongoIndexManager().initialize(database);

  return {
    instanceId,
    dbName,
    uri,
    mongod,
    client,
    database,
    repositories: createMongoRepositories(database),
    async cleanup() {
      const activeMarker = await database.collection('ph01_test_instances').findOne({ instanceId, dbName }).catch(() => null);
      if (activeMarker) await database.dropDatabase();
      await client.close().catch(() => {});
      await mongod.stop({ doCleanup: true, force: true });
    }
  };
}

async function verifyActiveRunIndex(database) {
  const indexes = await database.collection('operational_runs').indexes();
  const activeIndex = indexes.find((index) =>
    JSON.stringify(index.key) === JSON.stringify({ organizationId: 1, projectId: 1, runType: 1, scopeKey: 1 })
  );
  assert.equal(activeIndex?.unique, true);
  assert.deepEqual(activeIndex.partialFilterExpression, {
    runType: 'seo_operations_control',
    status: { $in: ['pending', 'running'] }
  });
}

async function verifyMongoServerTimeCapabilities(database) {
  const build = await database.admin().command({ buildInfo: 1 });
  assert.match(build.version, /^\d+\.\d+\.\d+/);
  const collection = database.collection('server_time_capability_probe');
  await collection.insertOne({
    id: 'probe',
    leaseExpiresAt: new Date(Date.now() + 60000).toISOString(),
    n: 0
  });
  const exprResult = await collection.findOneAndUpdate({
    id: 'probe',
    $expr: { $gt: [{ $dateFromString: { dateString: '$leaseExpiresAt' } }, '$$NOW'] }
  }, { $inc: { n: 1 } }, { returnDocument: 'after' });
  assert.equal((exprResult.value || exprResult).n, 1);
  const pipelineResult = await collection.findOneAndUpdate({ id: 'probe' }, [{
    $set: {
      updatedAt: { $dateToString: { date: '$$NOW', format: '%Y-%m-%dT%H:%M:%S.%LZ', timezone: 'UTC' } },
      leaseExpiresAt: {
        $dateToString: {
          date: { $dateAdd: { startDate: '$$NOW', unit: 'millisecond', amount: 60000 } },
          format: '%Y-%m-%dT%H:%M:%S.%LZ',
          timezone: 'UTC'
        }
      },
      n: { $add: ['$n', 1] }
    }
  }], { returnDocument: 'after' });
  const updated = pipelineResult.value || pipelineResult;
  assert.equal(updated.n, 2);
  assert.equal(new Date(updated.leaseExpiresAt) > new Date(updated.updatedAt), true);
}

async function verifyLifecycleAndTerminalConflict({ repositories, database, instanceId }) {
  const active = await repositories.operationalRuns.create(baseRun({ instanceId }, { id: 'active-run', status: 'pending' }));
  const running = await repositories.operationalRuns.update(scoped(active, { changes: { status: 'running' } }));
  assert.equal(running.status, 'running');
  assert.equal(running.recordVersion, 2);
  const completed = await repositories.operationalRuns.update(scoped(running, { changes: { status: 'completed' } }));
  assert.equal(completed.status, 'completed');

  const next = await repositories.operationalRuns.createOrFindActiveEquivalent(baseRun({ instanceId }, { id: 'next-active-run', status: 'pending' }));
  assert.equal(next.created, true);
  assert.equal((await database.collection('operational_runs').countDocuments(activeScopeQuery(instanceId))), 1);

  await assert.rejects(() => repositories.operationalRuns.update(scoped(completed, {
    changes: { status: 'running' }
  })), /concurrency_conflict/);
}

async function verifyMultiProcessActiveRunConcurrency(context) {
  const barrierPath = await newBarrierPath(context.instanceId, 'same-scope');
  const children = Array.from({ length: 8 }, (_, index) => runChild(context, {
    PH01_CHILD_ID: `same-${index}`,
    PH01_CHILD_MODE: 'createActive',
    PH01_BARRIER_PATH: barrierPath,
    PH01_ORGANIZATION_ID: `org-${context.instanceId}`,
    PH01_PROJECT_ID: `project-${context.instanceId}`,
    PH01_SCOPE_KEY: 'project:concurrent'
  }));
  await releaseBarrier(barrierPath);
  const results = await Promise.all(children);
  assert.equal(results.every((result) => result.ok), true);
  assert.equal(results.filter((result) => result.created).length, 1);
  assert.equal(results.filter((result) => result.coalesced).length, 7);
  assert.equal(await context.database.collection('operational_runs').countDocuments(activeScopeQuery(context.instanceId, { scopeKey: 'project:concurrent' })), 1);
}

async function verifyTenantProjectAndScopeIsolation(context) {
  const variants = [
    { child: 'org-b', organizationId: `org-${context.instanceId}-b`, projectId: `project-${context.instanceId}`, scopeKey: 'project:concurrent' },
    { child: 'project-b', organizationId: `org-${context.instanceId}`, projectId: `project-${context.instanceId}-b`, scopeKey: 'project:concurrent' },
    { child: 'scope-b', organizationId: `org-${context.instanceId}`, projectId: `project-${context.instanceId}`, scopeKey: 'project:other' }
  ];
  const results = await Promise.all(variants.map((variant) => runChild(context, {
    PH01_CHILD_ID: variant.child,
    PH01_CHILD_MODE: 'createActive',
    PH01_ORGANIZATION_ID: variant.organizationId,
    PH01_PROJECT_ID: variant.projectId,
    PH01_SCOPE_KEY: variant.scopeKey
  })));
  assert.equal(results.every((result) => result.ok && result.created), true);
}

async function verifyOptimisticConcurrency(context) {
  const run = await context.repositories.operationalRuns.create(baseRun(context, { id: 'optimistic-run', scopeKey: 'project:optimistic', status: 'pending' }));
  const barrierPath = await newBarrierPath(context.instanceId, 'optimistic');
  const children = [
    runChild(context, updateChildEnv(run, barrierPath, 'optimistic-a', { status: 'running' })),
    runChild(context, updateChildEnv(run, barrierPath, 'optimistic-b', { warnings: ['stale update'] }))
  ];
  await releaseBarrier(barrierPath);
  const results = await Promise.all(children);
  assert.equal(results.filter((result) => result.ok).length, 1);
  assert.equal(results.filter((result) => result.error === 'concurrency_conflict').length, 1);
  const persisted = await context.repositories.operationalRuns.findById(scoped(run));
  assert.equal(persisted.recordVersion, 2);
}

async function verifyExecutionAttemptFoundation(context) {
  const logicalOperationId = `task:ph02-${context.instanceId}:external_api_action`;
  const base = {
    logicalOperationId,
    organizationId: `org-${context.instanceId}`,
    projectId: `project-${context.instanceId}`,
    taskId: `task-${context.instanceId}`,
    operationType: 'external_api_action',
    idempotencyKey: `idem-${context.instanceId}`
  };
  const first = await context.repositories.executionAttempts.create({ ...base, attemptId: 'ph02-attempt-active-a' });
  assert.equal(first.state, 'intent_recorded');
  await assert.rejects(() => context.repositories.executionAttempts.create({ ...base, attemptId: 'ph02-attempt-active-b', idempotencyKey: `idem-${context.instanceId}-b` }), /Duplicate key conflict/);

  const dispatching = await context.repositories.executionAttempts.updateState({
    organizationId: base.organizationId,
    projectId: base.projectId,
    attemptId: first.attemptId,
    expectedAttemptVersion: first.attemptVersion
  }, {
    state: 'dispatch_in_progress',
    patch: { dispatchStartedAt: new Date().toISOString() }
  });
  const accepted = await context.repositories.executionAttempts.updateState({
    organizationId: base.organizationId,
    projectId: base.projectId,
    attemptId: first.attemptId,
    expectedAttemptVersion: dispatching.attemptVersion
  }, {
    state: 'provider_accepted',
    patch: { providerId: 'fake-provider', providerRequestId: `provider-${context.instanceId}`, providerAcceptedAt: new Date().toISOString() }
  });
  await assert.rejects(() => context.repositories.executionAttempts.updateState({
    organizationId: base.organizationId,
    projectId: base.projectId,
    attemptId: first.attemptId,
    expectedAttemptVersion: accepted.attemptVersion
  }, {
    state: 'provider_completed',
    evidenceRefs: [attemptEvidence(context, base, first.attemptId, 'provider_completed')]
  }), /execution_attempt_claim_credentials_required/);
  const claim = await captureAtomicServerTimeMutation(context.repositories.executionAttempts, () => context.repositories.executionAttempts.acquireClaim({
    organizationId: base.organizationId,
    projectId: base.projectId,
    logicalOperationId
  }, {
    claimId: `claim-${context.instanceId}-a`,
    claimedBy: 'integration-worker-a',
    leaseDurationMs: 60000,
    leaseExpiresAt: '2999-01-01T00:00:00.000Z',
    claimedAt: '2000-01-01T00:00:00.000Z'
  }));
  assert.equal(claim.fencingToken, 1);
  assert.notEqual(claim.leaseExpiresAt, '2999-01-01T00:00:00.000Z');
  const duplicateClaimBase = { ...base, logicalOperationId: `${logicalOperationId}:duplicate-claim`, taskId: `${base.taskId}-duplicate`, idempotencyKey: `${base.idempotencyKey}-duplicate` };
  await context.repositories.executionAttempts.create({ ...duplicateClaimBase, attemptId: 'ph02-attempt-duplicate-claim' });
  await assert.rejects(() => context.repositories.executionAttempts.acquireClaim({
    organizationId: duplicateClaimBase.organizationId,
    projectId: duplicateClaimBase.projectId,
    logicalOperationId: duplicateClaimBase.logicalOperationId
  }, {
    claimId: claim.claimId,
    claimedBy: 'integration-worker-duplicate',
    leaseDurationMs: 60000
  }), /Duplicate key conflict/);
  const originalAdmin = context.database.admin;
  context.database.admin = () => { throw new Error('process_time_fallback_forbidden'); };
  let trustedHeartbeat;
  try {
    trustedHeartbeat = await captureAtomicServerTimeMutation(context.repositories.executionAttempts, () => context.repositories.executionAttempts.heartbeat({
      organizationId: base.organizationId,
      projectId: base.projectId,
      attemptId: first.attemptId
    }, {
      claimId: claim.claimId,
      claimedBy: claim.claimedBy,
      fencingToken: claim.fencingToken,
      leaseDurationMs: 60000,
      heartbeatAt: '2999-01-01T00:00:00.000Z'
    }));
  } finally {
    context.database.admin = originalAdmin;
  }
  assert.notEqual(trustedHeartbeat.leaseExpiresAt, '2999-01-01T00:00:00.000Z');
  await context.database.collection('execution_attempts').findOneAndUpdate({
    attemptId: first.attemptId,
    organizationId: base.organizationId,
    projectId: base.projectId
  }, { $set: { leaseExpiresAt: new Date(Date.now() - 1000).toISOString() } });
  assert.equal(await context.repositories.executionAttempts.heartbeat({
    organizationId: base.organizationId,
    projectId: base.projectId,
    attemptId: first.attemptId
  }, {
    claimId: claim.claimId,
    claimedBy: claim.claimedBy,
    fencingToken: claim.fencingToken,
    leaseDurationMs: 60000,
    heartbeatAt: '2000-01-01T00:00:00.000Z'
  }), null);
  await assert.rejects(() => context.repositories.executionAttempts.updateState({
    organizationId: base.organizationId,
    projectId: base.projectId,
    attemptId: first.attemptId,
    expectedAttemptVersion: trustedHeartbeat.attemptVersion,
    claimId: claim.claimId,
    claimedBy: claim.claimedBy,
    fencingToken: claim.fencingToken,
    finalizedAt: '2000-01-01T00:00:00.000Z'
  }, {
    state: 'provider_completed',
    evidenceRefs: [attemptEvidence(context, base, first.attemptId, 'provider_completed')]
  }), /concurrency_conflict/);
  assert.equal(await context.repositories.executionAttempts.releaseClaim({
    organizationId: base.organizationId,
    projectId: base.projectId,
    attemptId: first.attemptId
  }, {
    claimId: claim.claimId,
    claimedBy: claim.claimedBy,
    fencingToken: trustedHeartbeat.fencingToken
  }), null);
  const reclaimed = await captureAtomicServerTimeMutation(context.repositories.executionAttempts, () => context.repositories.executionAttempts.acquireClaim({
    organizationId: base.organizationId,
    projectId: base.projectId,
    logicalOperationId
  }, {
    claimId: `claim-${context.instanceId}-b`,
    claimedBy: 'integration-worker-b',
    leaseDurationMs: 60000
  }));
  assert.equal(reclaimed.fencingToken, 2);
  assert.equal(await context.repositories.executionAttempts.heartbeat({
    organizationId: base.organizationId,
    projectId: base.projectId,
    attemptId: first.attemptId
  }, {
    claimId: claim.claimId,
    claimedBy: claim.claimedBy,
    fencingToken: trustedHeartbeat.fencingToken,
    leaseDurationMs: 60000
  }), null);
  const completed = await captureAtomicServerTimeMutation(context.repositories.executionAttempts, () => context.repositories.executionAttempts.updateState({
    organizationId: base.organizationId,
    projectId: base.projectId,
    attemptId: first.attemptId,
    expectedAttemptVersion: reclaimed.attemptVersion,
    claimId: reclaimed.claimId,
    claimedBy: reclaimed.claimedBy,
    fencingToken: reclaimed.fencingToken,
    finalizedAt: '2000-01-01T00:01:00.000Z'
  }, {
    state: 'provider_completed',
    evidenceRefs: [attemptEvidence(context, base, first.attemptId, 'provider_completed')],
    patch: { providerId: 'fake-provider', providerRequestId: `provider-${context.instanceId}`, providerCompletedAt: new Date().toISOString() }
  }), { requireDateAdd: false });
  assert.equal(completed.state, 'provider_completed');

  const second = await context.repositories.executionAttempts.create({ ...base, attemptId: 'ph02-attempt-active-c', idempotencyKey: `idem-${context.instanceId}-c` });
  assert.equal(second.attemptId, 'ph02-attempt-active-c');
  assert.equal((await context.repositories.executionAttempts.listByLogicalOperation({ organizationId: base.organizationId, projectId: base.projectId, logicalOperationId })).length, 2);
  assert.equal(await context.repositories.executionAttempts.findById({ organizationId: `${base.organizationId}-other`, projectId: base.projectId, attemptId: second.attemptId }), null);

  const indexes = await context.database.collection('execution_attempts').indexes();
  assert.ok(indexes.some((index) => index.unique && index.key.organizationId === 1 && index.key.projectId === 1 && index.key.logicalOperationId === 1 && index.partialFilterExpression?.state?.$in?.includes('provider_accepted')));
}

async function captureAtomicServerTimeMutation(repository, action, { requireDateAdd = true } = {}) {
  const original = repository.collection.findOneAndUpdate;
  const calls = [];
  repository.collection.findOneAndUpdate = async function patchedFindOneAndUpdate(query, update, options) {
    calls.push({ query, update });
    return original.call(this, query, update, options);
  };
  try {
    const result = await action();
    assert.ok(calls.some((call) => JSON.stringify(call.query).includes('"$expr"')));
    assert.ok(calls.some((call) => JSON.stringify(call).includes('$$NOW')));
    if (requireDateAdd) assert.ok(calls.some((call) => JSON.stringify(call.update).includes('"$dateAdd"')));
    return result;
  } finally {
    repository.collection.findOneAndUpdate = original;
  }
}

async function verifyRestartPersistence(context) {
  const run = await context.repositories.operationalRuns.createOrFindActiveEquivalent(baseRun(context, {
    id: 'restart-active-run',
    scopeKey: 'project:restart',
    status: 'pending'
  }));
  assert.equal(run.created, true);
  const first = await runChild(context, {
    PH01_CHILD_ID: 'restart-reader-a',
    PH01_CHILD_MODE: 'findActive',
    PH01_ORGANIZATION_ID: `org-${context.instanceId}`,
    PH01_PROJECT_ID: `project-${context.instanceId}`,
    PH01_SCOPE_KEY: 'project:restart'
  });
  const second = await runChild(context, {
    PH01_CHILD_ID: 'restart-reader-b',
    PH01_CHILD_MODE: 'findActive',
    PH01_ORGANIZATION_ID: `org-${context.instanceId}`,
    PH01_PROJECT_ID: `project-${context.instanceId}`,
    PH01_SCOPE_KEY: 'project:restart'
  });
  assert.equal(first.runId, run.run.id);
  assert.equal(second.runId, run.run.id);
}

async function verifyFailureInjection(context) {
  const noIndexContext = await createHarness({ initializeIndexes: false });
  try {
    await noIndexContext.repositories.operationalRuns.create(baseRun(noIndexContext, { id: 'missing-index-a', status: 'pending' }));
    await noIndexContext.repositories.operationalRuns.create(baseRun(noIndexContext, { id: 'missing-index-b', status: 'running' }));
    assert.equal(await noIndexContext.database.collection('operational_runs').countDocuments(activeScopeQuery(noIndexContext.instanceId)), 2);
  } finally {
    await noIndexContext.cleanup();
  }

  const errorRun = await context.repositories.operationalRuns.create(baseRun(context, { id: 'unexpected-error-run', scopeKey: 'project:error', status: 'completed' }));
  const original = context.repositories.operationalRuns.collection.findOneAndUpdate;
  context.repositories.operationalRuns.collection.findOneAndUpdate = async () => {
    throw new Error('MongoDB write failed at mongodb://user:password@example');
  };
  await assert.rejects(() => context.repositories.operationalRuns.update(scoped(errorRun, { changes: { warnings: ['unexpected'] } })), (error) => {
    assert.notEqual(error.message, 'concurrency_conflict');
    assert.equal(error.message.includes('password'), false);
    assert.equal(error.message.includes('[redacted connection]'), true);
    return true;
  });
  context.repositories.operationalRuns.collection.findOneAndUpdate = original;

  const unavailable = new MongoStorageProvider({
    uri: 'mongodb://127.0.0.1:1',
    dbName: `digimind_ph01_unavailable_${context.instanceId}`,
    connectTimeoutMS: 100,
    serverSelectionTimeoutMS: 100
  });
  const unavailableResult = await unavailable.connect();
  assert.equal(unavailableResult.success, false);
  assert.equal(String(unavailableResult.error.message).includes('mongodb://'), false);
}

async function verifySafeApiBootstrap(context) {
  const mongoProvider = new MongoStorageProvider({
    uri: context.uri,
    dbName: context.dbName,
    connectTimeoutMS: 1000,
    serverSelectionTimeoutMS: 1000
  });
  const runtime = await startApiServer({
    environment: {
      DIGIMIND_STORAGE_PROVIDER: 'mongodb',
      MONGODB_URI: context.uri,
      MONGODB_DB_NAME: context.dbName
    },
    providers: [new CsvStorageProvider({ dataDirectory: await fs.mkdtemp(path.join(os.tmpdir(), 'digimind-ph01-csv-')) }), mongoProvider],
    port: 0,
    host: '127.0.0.1',
    enableRequestLogging: false,
    logger: { log() {} }
  });
  try {
    assert.equal(runtime.server.listening, true);
    assert.equal(runtime.provider.name, 'mongodb');
    assert.equal(runtime.services.repositories.projectRepository, runtime.provider.getRepository('projects'));
    assert.equal(runtime.services.repositories.operationalRunRepository, runtime.provider.getRepository('operationalRuns'));
    assert.equal(runtime.services.repositories.seoDecisionRepository, runtime.provider.getRepository('seoDecisions'));
    await verifyActiveRunIndex(runtime.provider.connectionManager.database);
  } finally {
    await stopApiServer(runtime);
  }

  const unavailableProvider = new MongoStorageProvider({
    uri: 'mongodb://127.0.0.1:1',
    dbName: `digimind_ph01_unavailable_${context.instanceId}`,
    connectTimeoutMS: 100,
    serverSelectionTimeoutMS: 100
  });
  const unavailableCsvDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'digimind-ph01-csv-'));
  await assert.rejects(() => startApiServer({
    environment: { DIGIMIND_STORAGE_PROVIDER: 'mongodb', MONGODB_URI: 'mongodb://127.0.0.1:1', MONGODB_DB_NAME: unavailableProvider.connectionManager.dbName },
    providers: [new CsvStorageProvider({ dataDirectory: unavailableCsvDirectory }), unavailableProvider],
    port: 0,
    host: '127.0.0.1',
    logger: { log() {} }
  }), (error) => {
    assert.equal(error.code, 'MONGODB_CONNECT_FAILED');
    assert.equal(error.message.includes('mongodb://'), false);
    assert.equal(unavailableProvider.connected, false);
    return true;
  });
  await fs.rm(unavailableCsvDirectory, { recursive: true, force: true });

  const failedIndexContext = await createHarness({ initializeIndexes: false });
  const failedIndexProvider = new MongoStorageProvider({
    uri: failedIndexContext.uri,
    dbName: failedIndexContext.dbName,
    connectTimeoutMS: 1000,
    serverSelectionTimeoutMS: 1000
  });
  try {
    const failedIndexCsvDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'digimind-ph01-csv-'));
    await failedIndexContext.database.collection('operational_runs').insertMany([
      baseRun(failedIndexContext, { id: 'bootstrap-conflict-a', status: 'pending' }),
      baseRun(failedIndexContext, { id: 'bootstrap-conflict-b', status: 'running' })
    ]);
    await assert.rejects(() => startApiServer({
      environment: { DIGIMIND_STORAGE_PROVIDER: 'mongodb', MONGODB_URI: failedIndexContext.uri, MONGODB_DB_NAME: failedIndexContext.dbName },
      providers: [new CsvStorageProvider({ dataDirectory: failedIndexCsvDirectory }), failedIndexProvider],
      port: 0,
      host: '127.0.0.1',
      logger: { log() {} }
    }), /duplicate/i);
    assert.equal(failedIndexProvider.connected, false);
    assert.equal(failedIndexProvider.connectionManager.database, null);
    await fs.rm(failedIndexCsvDirectory, { recursive: true, force: true });
  } finally {
    await failedIndexContext.cleanup();
  }

  const csvDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'digimind-ph01-csv-'));
  const csvRuntime = await createApiRuntime({
    environment: { DIGIMIND_STORAGE_PROVIDER: 'csv' },
    dataDirectory: csvDirectory
  });
  assert.equal(csvRuntime.provider.name, 'csv');
  assert.equal(csvRuntime.services.repositories.operationalRunRepository, csvRuntime.provider.getRepository('operationalRuns'));
  assert.equal(csvRuntime.services.repositories.searchMarketRepository.constructor.name, 'SearchMarketRepository');
  await stopApiServer(csvRuntime);
  await fs.rm(csvDirectory, { recursive: true, force: true });

  const constructionFailureProvider = new MongoStorageProvider({
    uri: context.uri,
    dbName: context.dbName,
    connectTimeoutMS: 1000,
    serverSelectionTimeoutMS: 1000
  });
  const originalGetRepository = constructionFailureProvider.getRepository.bind(constructionFailureProvider);
  constructionFailureProvider.getRepository = (name) => {
    if (name === 'projects') throw new Error('repository setup failed at mongodb://user:password@example');
    return originalGetRepository(name);
  };
  const constructionFailureCsvDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'digimind-ph01-csv-'));
  await assert.rejects(() => createApiRuntime({
    environment: { DIGIMIND_STORAGE_PROVIDER: 'mongodb', MONGODB_URI: context.uri, MONGODB_DB_NAME: context.dbName },
    providers: [new CsvStorageProvider({ dataDirectory: constructionFailureCsvDirectory }), constructionFailureProvider]
  }), (error) => {
    assert.equal(error.message.includes('password'), false);
    assert.equal(error.message.includes('[redacted connection]'), true);
    return true;
  });
  assert.equal(constructionFailureProvider.connectionManager.database, null);
  await fs.rm(constructionFailureCsvDirectory, { recursive: true, force: true });

  const occupied = http.createServer((req, res) => res.end('occupied'));
  await new Promise((resolve) => occupied.listen(0, '127.0.0.1', resolve));
  const occupiedPort = occupied.address().port;
  const listenFailureProvider = new MongoStorageProvider({
    uri: context.uri,
    dbName: context.dbName,
    connectTimeoutMS: 1000,
    serverSelectionTimeoutMS: 1000
  });
  const listenFailureCsvDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'digimind-ph01-csv-'));
  try {
    await assert.rejects(() => startApiServer({
      environment: { DIGIMIND_STORAGE_PROVIDER: 'mongodb', MONGODB_URI: context.uri, MONGODB_DB_NAME: context.dbName },
      providers: [new CsvStorageProvider({ dataDirectory: listenFailureCsvDirectory }), listenFailureProvider],
      port: occupiedPort,
      host: '127.0.0.1',
      logger: { log() {} }
    }), /EADDRINUSE|listen/i);
    assert.equal(listenFailureProvider.connectionManager.database, null);
  } finally {
    await new Promise((resolve) => occupied.close(resolve));
    await fs.rm(listenFailureCsvDirectory, { recursive: true, force: true });
  }
}

async function verifyRealApiMongoPersistence(context) {
  const csvDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'digimind-ph01-csv-'));
  const provider = new MongoStorageProvider({
    uri: context.uri,
    dbName: context.dbName,
    connectTimeoutMS: 1000,
    serverSelectionTimeoutMS: 1000
  });
  const runtime = await startApiServer({
    environment: {
      DIGIMIND_STORAGE_PROVIDER: 'mongodb',
      DIGIMIND_AUTH_PROVIDER: 'development',
      MONGODB_URI: context.uri,
      MONGODB_DB_NAME: context.dbName
    },
    providers: [new CsvStorageProvider({ dataDirectory: csvDirectory }), provider],
    port: 0,
    host: '127.0.0.1',
    enableRequestLogging: false,
    logger: { log() {} }
  });
  try {
    await seedDemoData(runtime.services);
    const baseUrl = `http://127.0.0.1:${runtime.server.address().port}`;
    const projectId = `ph01-api-project-${context.instanceId}`;
    const create = await apiRequest(baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects`, {
      method: 'POST',
      userId: DEMO_IDS.userOwnerA,
      body: {
        id: projectId,
        projectName: 'PH01 API Mongo Project',
        domain: `${projectId}.example`,
        websiteUrl: `https://${projectId}.example`,
        industry: 'software',
        language: 'en',
        targetCountry: 'US'
      }
    });
    assert.equal(create.status, 201);
    assert.equal(create.body.data.project.id, projectId);

    const persisted = await runtime.provider.connectionManager.database.collection('projects').findOne({ id: projectId });
    assert.equal(persisted.id, projectId);
    assert.equal(persisted.organizationId, DEMO_IDS.orgA);
    assert.equal(runtime.services.repositories.projectRepository, runtime.provider.getRepository('projects'));

    const read = await apiRequest(baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${projectId}`, {
      userId: DEMO_IDS.userOwnerA
    });
    assert.equal(read.status, 200);
    assert.equal(read.body.data.project.id, projectId);

    await assert.rejects(() => fs.access(path.join(csvDirectory, 'projects.csv')));
  } finally {
    await stopApiServer(runtime);
    await fs.rm(csvDirectory, { recursive: true, force: true });
  }
}

async function verifyStartupReadinessFinding() {
  const serverSource = await fs.readFile(path.join(currentDir, '..', 'api', 'server.js'), 'utf8');
  assert.match(serverSource, /await startApiServer/);
  assert.equal(/server\.listen\(/.test(serverSource), false);
  const bootstrapSource = await fs.readFile(path.join(currentDir, '..', 'api', 'bootstrap.js'), 'utf8');
  assert.match(bootstrapSource, /await createApiRuntime/);
  assert.match(bootstrapSource, /server\.listen\(/);
}

async function verifyProductionAdapterRegistryClosed() {
  const source = await fs.readFile(path.join(currentDir, '..', 'api', 'service-factory.js'), 'utf8');
  assert.match(source, /new OperationalCapabilityAdapterRegistry\(\{ capabilityRegistry: controlPlaneCapabilityRegistry, adapters: \[\] \}\)/);
}

function baseRun(context, overrides = {}) {
  return {
    id: `ph01-${overrides.id || randomUUID()}`,
    organizationId: `org-${context.instanceId}`,
    projectId: `project-${context.instanceId}`,
    runType: 'seo_operations_control',
    scopeKey: 'project:default',
    status: 'pending',
    ...overrides
  };
}

function attemptEvidence(context, base, attemptId, outcome, overrides = {}) {
  return {
    evidenceSource: 'trusted_integration_adapter',
    evidenceType: overrides.evidenceType || 'provider_readback',
    evidenceId: overrides.evidenceId || `evidence-${context.instanceId}-${attemptId}-${outcome}`,
    attemptId,
    logicalOperationId: base.logicalOperationId,
    organizationId: base.organizationId,
    projectId: base.projectId,
    outcome,
    providerId: 'fake-provider',
    recordedAt: '2026-10-14T00:00:00.000Z',
    metadata: {}
  };
}

function scoped(run, overrides = {}) {
  return {
    organizationId: run.organizationId,
    projectId: run.projectId,
    runId: run.id,
    expectedRecordVersion: run.recordVersion,
    ...overrides
  };
}

function activeScopeQuery(instanceId, { scopeKey = 'project:default' } = {}) {
  return {
    organizationId: `org-${instanceId}`,
    projectId: `project-${instanceId}`,
    runType: 'seo_operations_control',
    scopeKey,
    status: { $in: ['pending', 'running'] }
  };
}

function updateChildEnv(run, barrierPath, childId, changes) {
  return {
    PH01_CHILD_ID: childId,
    PH01_CHILD_MODE: 'updateRun',
    PH01_BARRIER_PATH: barrierPath,
    PH01_ORGANIZATION_ID: run.organizationId,
    PH01_PROJECT_ID: run.projectId,
    PH01_RUN_ID: run.id,
    PH01_EXPECTED_RECORD_VERSION: String(run.recordVersion),
    PH01_CHANGES: JSON.stringify(changes)
  };
}

async function newBarrierPath(instanceId, name) {
  const filePath = path.join(os.tmpdir(), `digimind-ph01-${instanceId}-${name}.barrier`);
  await fs.rm(filePath, { force: true });
  return filePath;
}

async function releaseBarrier(filePath) {
  await fs.writeFile(filePath, 'go', 'utf8');
}

async function runChild(context, env) {
  const child = spawn(process.execPath, [childScript], {
    env: {
      ...process.env,
      PH01_MONGO_URI: context.uri,
      PH01_DB_NAME: context.dbName,
      PH01_INSTANCE_ID: context.instanceId,
      ...env
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const exitCode = await new Promise((resolve) => child.on('close', resolve));
  const line = stdout.trim().split(/\r?\n/).filter(Boolean).pop();
  assert.ok(line, `child produced no structured output; exit=${exitCode}; stderr=${stderr}`);
  const result = JSON.parse(line);
  if (exitCode !== 0 && !result.error) assert.fail(`child failed without structured error: ${stderr}`);
  return result;
}
