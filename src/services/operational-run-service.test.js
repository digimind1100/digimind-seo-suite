import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { createOperationalRun, getOperationalStagePlan, OPERATIONAL_STAGES, SEO_OPERATIONS_CONTROL_STAGES } from '../models/operational-run.js';
import { OperationalRunService } from './operational-run-service.js';

function tempFile(name) {
  return path.join(os.tmpdir(), `digimind-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.csv`);
}

test('OperationalRun preserves legacy stage plans and isolates Control Plane stages', () => {
  const legacy = createOperationalRun({ id: 'legacy-run', runType: 'full_seo_cycle' });
  const control = createOperationalRun({ id: 'control-run', runType: 'seo_operations_control' });
  const discovery = createOperationalRun({ id: 'discovery-run', runType: 'discovery_cycle' });

  assert.deepEqual(Object.keys(legacy.stages), OPERATIONAL_STAGES);
  assert.deepEqual(Object.keys(discovery.stages), OPERATIONAL_STAGES);
  assert.deepEqual(Object.keys(control.stages), SEO_OPERATIONS_CONTROL_STAGES);
  assert.equal(control.stages.task_generation, undefined);
  assert.equal(legacy.stages.observe, undefined);
  assert.deepEqual(getOperationalStagePlan('seo_operations_control'), SEO_OPERATIONS_CONTROL_STAGES);
  assert.equal(legacy.recordVersion, 1);
  assert.equal(control.recordVersion, 1);
});

test('OperationalRunRepository supports scoped concurrency, active lookup, and CSV round trip', async () => {
  const filePath = tempFile('operational-runs');
  const repository = new OperationalRunRepository({ filePath });
  const created = await repository.create({
    id: 'run-control-a',
    organizationId: 'org-a',
    projectId: 'project-a',
    runType: 'seo_operations_control',
    scopeKey: 'project:default'
  });

  assert.equal(created.recordVersion, 1);
  assert.equal((await repository.findById({ organizationId: 'org-a', projectId: 'project-a', runId: created.id })).id, created.id);
  assert.equal(await repository.findById({ organizationId: 'org-b', projectId: 'project-a', runId: created.id }), null);
  assert.equal(await repository.findById({ organizationId: 'org-a', projectId: 'project-b', runId: created.id }), null);

  const updated = await repository.update({
    organizationId: 'org-a',
    projectId: 'project-a',
    runId: created.id,
    expectedRecordVersion: 1,
    changes: { status: 'running' }
  });
  assert.equal(updated.recordVersion, 2);
  assert.equal(updated.status, 'running');
  await assert.rejects(() => repository.update({
    organizationId: 'org-a',
    projectId: 'project-a',
    runId: created.id,
    expectedRecordVersion: 1,
    changes: { status: 'completed' }
  }), /concurrency_conflict/);
  assert.equal(await repository.update({
    organizationId: 'org-b',
    projectId: 'project-a',
    runId: created.id,
    expectedRecordVersion: 2,
    changes: { status: 'completed' }
  }), null);

  assert.equal((await repository.findActiveEquivalent({
    organizationId: 'org-a',
    projectId: 'project-a',
    runType: 'seo_operations_control',
    scopeKey: 'project:default'
  })).id, created.id);
  assert.equal(await repository.findActiveEquivalent({
    organizationId: 'org-a',
    projectId: 'project-a',
    runType: 'seo_operations_control',
    scopeKey: 'project:other'
  }), null);

  await repository.create({ id: 'run-control-completed', organizationId: 'org-a', projectId: 'project-a', runType: 'seo_operations_control', scopeKey: 'done', status: 'completed' });
  await repository.create({ id: 'run-control-cancelled', organizationId: 'org-a', projectId: 'project-a', runType: 'seo_operations_control', scopeKey: 'cancelled', status: 'cancelled' });
  assert.equal(await repository.findActiveEquivalent({ organizationId: 'org-a', projectId: 'project-a', runType: 'seo_operations_control', scopeKey: 'done' }), null);
  assert.equal(await repository.findActiveEquivalent({ organizationId: 'org-a', projectId: 'project-a', runType: 'seo_operations_control', scopeKey: 'cancelled' }), null);

  await repository.create({ id: 'run-legacy-waiting', organizationId: 'org-a', projectId: 'project-a', runType: 'full_seo_cycle', scopeKey: 'legacy', status: 'waiting_approval' });
  assert.equal((await repository.findActiveEquivalent({ organizationId: 'org-a', projectId: 'project-a', runType: 'full_seo_cycle', scopeKey: 'legacy' })).id, 'run-legacy-waiting');

  const reloaded = new OperationalRunRepository({ filePath });
  const roundTrip = await reloaded.findById({ organizationId: 'org-a', projectId: 'project-a', runId: created.id });
  assert.equal(roundTrip.scopeKey, 'project:default');
  assert.equal(roundTrip.recordVersion, 2);
  assert.deepEqual(Object.keys(roundTrip.stages), SEO_OPERATIONS_CONTROL_STAGES);

  await fs.rm(filePath, { force: true });
});

test('OperationalRunService is generic lifecycle only and grants no downstream authority', async () => {
  const filePath = tempFile('operational-run-service');
  const repository = new OperationalRunRepository({ filePath });
  const service = new OperationalRunService({ repository });
  const created = await service.createRun({ id: 'service-run', organizationId: 'org-a', projectId: 'project-a', runType: 'seo_operations_control', scopeKey: 'scope-a' });
  const running = await service.startRun({ organizationId: 'org-a', projectId: 'project-a', runId: created.id });
  const stage = await service.startStage({ organizationId: 'org-a', projectId: 'project-a', runId: created.id, expectedRecordVersion: running.recordVersion }, 'observe');
  const completed = await service.completeRun({ organizationId: 'org-a', projectId: 'project-a', runId: created.id, expectedRecordVersion: stage.recordVersion });

  assert.equal(completed.status, 'completed');
  assert.equal((await repository.findActiveEquivalent({ organizationId: 'org-a', projectId: 'project-a', runType: 'seo_operations_control', scopeKey: 'scope-a' })), null);

  const source = await fs.readFile(new URL('./operational-run-service.js', import.meta.url), 'utf8');
  assert.equal(/TaskService|ApprovalService|TaskExecutionService|RecoveryService|OpenAi|DataForSEO|Worker/.test(source), false);
  assert.equal(/createTask|approveRequest|executeTask|retryTask/.test(source), false);

  await fs.rm(filePath, { force: true });
});
