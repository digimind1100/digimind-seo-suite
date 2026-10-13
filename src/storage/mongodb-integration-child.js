import fs from 'node:fs/promises';
import { MongoClient } from 'mongodb';
import { createMongoRepositories } from '../repositories/mongodb-repositories.js';
import { MongoIndexManager } from './mongo-index-manager.js';

const pollIntervalMs = 25;
const barrierTimeoutMs = 10000;

async function waitForBarrier(filePath) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < barrierTimeoutMs) {
    try {
      await fs.access(filePath);
      return;
    } catch (_) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  }
  throw new Error('barrier_timeout');
}

function requiredEnvironment(name) {
  const value = process.env[name];
  if (!value) throw new Error(`missing_${name.toLowerCase()}`);
  return value;
}

function writeResult(result) {
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

async function run() {
  const uri = requiredEnvironment('PH01_MONGO_URI');
  const dbName = requiredEnvironment('PH01_DB_NAME');
  const instanceId = requiredEnvironment('PH01_INSTANCE_ID');
  const mode = requiredEnvironment('PH01_CHILD_MODE');
  const clientId = requiredEnvironment('PH01_CHILD_ID');
  const barrierPath = process.env.PH01_BARRIER_PATH;

  if (!dbName.startsWith('digimind_ph01_') || !dbName.includes(instanceId)) {
    throw new Error('unsafe_database_name');
  }

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const database = client.db(dbName);
    const marker = await database.collection('ph01_test_instances').findOne({ instanceId });
    if (!marker) throw new Error('test_instance_marker_missing');
    await new MongoIndexManager().initialize(database);
    const { operationalRuns } = createMongoRepositories(database);

    if (barrierPath) await waitForBarrier(barrierPath);

    if (mode === 'createActive') {
      const result = await operationalRuns.createOrFindActiveEquivalent({
        id: `ph01-run-${instanceId}-${clientId}`,
        organizationId: process.env.PH01_ORGANIZATION_ID || 'ph01-org',
        projectId: process.env.PH01_PROJECT_ID || 'ph01-project',
        runType: 'seo_operations_control',
        scopeKey: process.env.PH01_SCOPE_KEY || 'project:default',
        status: 'pending'
      });
      writeResult({ ok: true, mode, clientId, created: result.created, coalesced: result.coalesced, runId: result.run.id, status: result.run.status });
      return;
    }

    if (mode === 'updateRun') {
      const updated = await operationalRuns.update({
        organizationId: requiredEnvironment('PH01_ORGANIZATION_ID'),
        projectId: requiredEnvironment('PH01_PROJECT_ID'),
        runId: requiredEnvironment('PH01_RUN_ID'),
        expectedRecordVersion: Number(requiredEnvironment('PH01_EXPECTED_RECORD_VERSION')),
        changes: JSON.parse(process.env.PH01_CHANGES || '{}')
      });
      writeResult({ ok: true, mode, clientId, runId: updated?.id || null, status: updated?.status || null, recordVersion: updated?.recordVersion || null });
      return;
    }

    if (mode === 'findActive') {
      const run = await operationalRuns.findActiveEquivalent({
        organizationId: requiredEnvironment('PH01_ORGANIZATION_ID'),
        projectId: requiredEnvironment('PH01_PROJECT_ID'),
        runType: 'seo_operations_control',
        scopeKey: requiredEnvironment('PH01_SCOPE_KEY')
      });
      writeResult({ ok: true, mode, clientId, runId: run?.id || null, status: run?.status || null, recordVersion: run?.recordVersion || null });
      return;
    }

    throw new Error(`unknown_mode_${mode}`);
  } catch (error) {
    writeResult({ ok: false, mode, clientId, error: error?.message || String(error) });
    process.exitCode = 1;
  } finally {
    await client.close().catch(() => {});
  }
}

await run();
