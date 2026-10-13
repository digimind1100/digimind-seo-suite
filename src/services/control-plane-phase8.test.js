import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { createOperationalTrigger } from '../models/operational-trigger.js';
import { MONGO_INDEX_DEFINITIONS } from '../storage/mongo-index-manager.js';
import { createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';
import { OperationalCapabilityAdapterRegistry } from './operational-capability-adapter-registry.js';
import { OperationalRunService } from './operational-run-service.js';
import { AccessControlService } from './access-control-service.js';
import { SeoOperationsControlPlaneService } from './seo-operations-control-plane-service.js';
import { SeoOperationsEvaluationJobProcessor, SeoOperationsFactEventHandler } from './seo-operations-entry-handlers.js';
import { createDemoApiFixture, DEMO_IDS } from '../api/fixtures/demo-api-fixtures.js';
import { apiRequest, startTestServer } from '../api/test-client.js';

const context = { organizationId: 'org-8', projectId: 'project-8', role: 'owner', userId: 'user-8' };
const clock = { now: () => new Date('2026-10-08T12:00:00.000Z') };

function tempFile(name) {
  return path.join(os.tmpdir(), `digimind-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.csv`);
}

function projectServiceFor(organizationId = context.organizationId) {
  return {
    async findProjectById(projectId) {
      return { id: projectId, organizationId, status: 'active' };
    }
  };
}

test('CSV active-run coalescing is best-effort, scoped, and releases after terminal status', async () => {
  const filePath = tempFile('phase8-csv-runs');
  const service = new OperationalRunService({ repository: new OperationalRunRepository({ filePath }) });

  const first = await service.createOrFindActiveRun({ ...context, runType: 'seo_operations_control', scopeKey: 'project:default' });
  const duplicate = await service.createOrFindActiveRun({ ...context, runType: 'seo_operations_control', scopeKey: 'project:default' });
  const otherScope = await service.createOrFindActiveRun({ ...context, runType: 'seo_operations_control', scopeKey: 'project:other' });

  assert.equal(first.created, true);
  assert.equal(first.atomic, false);
  assert.equal(duplicate.created, false);
  assert.equal(duplicate.coalesced, true);
  assert.equal(duplicate.limitation, 'csv_active_run_coalescing_not_cross_process_atomic');
  assert.equal(duplicate.run.id, first.run.id);
  assert.notEqual(otherScope.run.id, first.run.id);

  await service.completeRun({ ...context, runId: first.run.id, expectedRecordVersion: first.run.recordVersion });
  const recreated = await service.createOrFindActiveRun({ ...context, runType: 'seo_operations_control', scopeKey: 'project:default' });
  assert.equal(recreated.created, true);
  assert.notEqual(recreated.run.id, first.run.id);
  await fs.rm(filePath, { force: true });
});

test('Mongo operational run indexes declare an atomic active control-run uniqueness guard', () => {
  const activeIndex = MONGO_INDEX_DEFINITIONS.operational_runs.find((index) => (
    index.options?.unique
    && index.key.organizationId === 1
    && index.key.projectId === 1
    && index.key.runType === 1
    && index.key.scopeKey === 1
    && index.options.partialFilterExpression?.runType === 'seo_operations_control'
  ));

  assert.ok(activeIndex);
  assert.deepEqual(activeIndex.options.partialFilterExpression.status.$in, ['pending', 'running']);
});

test('Control-plane entry can atomically claim a run before coordinator execution', async () => {
  const filePath = tempFile('phase8-atomic-entry');
  const operationalRunService = new OperationalRunService({ repository: new OperationalRunRepository({ filePath }) });
  let coordinatorRuns = 0;
  const coordinator = {
    async run(input) {
      coordinatorRuns += 1;
      assert.ok(input.operationalRunId);
      const run = await operationalRunService.startRun({ organizationId: input.organizationId, projectId: input.projectId, runId: input.operationalRunId });
      return { run };
    }
  };
  const service = new SeoOperationsControlPlaneService({
    operationalRunService,
    coordinator,
    projectService: projectServiceFor(),
    accessControlService: new AccessControlService(),
    atomicRunClaimEnabled: true,
    clock
  });

  const created = await service.requestEvaluation({ context, triggerType: 'manual', source: 'api', input: { requestedScope: ['project:default'] } });
  const duplicate = await service.requestEvaluation({ context, triggerType: 'manual', source: 'api', input: { requestedScope: ['project:default'] } });

  assert.equal(created.action, 'create_run');
  assert.equal(duplicate.action, 'coalesce');
  assert.equal(duplicate.run.id, created.run.id);
  assert.equal(coordinatorRuns, 1);
  assert.equal((await service.listRuns(context)).length, 1);
  await fs.rm(filePath, { force: true });
});

test('Entry handlers ignore forged tenant and authority payload fields', async () => {
  const calls = [];
  const controlPlaneService = {
    async requestEvaluation(input) {
      calls.push(input);
      return { action: 'create_run', run: { id: `run-${calls.length}` } };
    }
  };
  const processor = new SeoOperationsEvaluationJobProcessor({ controlPlaneService });
  const handler = new SeoOperationsFactEventHandler({ controlPlaneService });

  await processor.process({
    id: 'job-8',
    jobType: 'seo_operations_evaluation',
    organizationId: 'org-authoritative',
    projectId: 'project-authoritative',
    payload: { organizationId: 'org-forged', projectId: 'project-forged', executeTask: true, requestedScope: { scopeKey: 'project:default' } }
  });
  await handler.handle({
    id: 'event-8',
    eventType: 'decision_state_changed',
    organizationId: 'org-event',
    projectId: 'project-event',
    payload: { organizationId: 'org-forged', projectId: 'project-forged', grantApproval: true, executeTask: true }
  });

  assert.equal(calls[0].context.organizationId, 'org-authoritative');
  assert.equal(calls[0].context.projectId, 'project-authoritative');
  assert.equal(calls[1].context.organizationId, 'org-event');
  assert.equal(calls[1].context.projectId, 'project-event');
  assert.equal(JSON.stringify(calls).includes('org-forged'), false);
  assert.equal(JSON.stringify(calls).includes('executeTask'), false);
});

test('Entry resource limits reject unsafe scope expansion and bound response sizes', async () => {
  assert.throws(() => createOperationalTrigger({
    ...context,
    triggerType: 'manual',
    source: 'api',
    requestedAt: '2026-10-08T12:00:00.000Z',
    requestedScope: ['a', 'b', 'c', 'd']
  }), /operational_trigger_scope_limit_exceeded/);

  const filePath = tempFile('phase8-resource-limits');
  const repository = new OperationalRunRepository({ filePath });
  const operationalRunService = new OperationalRunService({ repository });
  for (let i = 0; i < 5; i += 1) {
    await operationalRunService.createRun({
      ...context,
      id: `resource-run-${i}`,
      runType: 'seo_operations_control',
      scopeKey: `scope-${i}`,
      status: 'completed',
      warnings: Array.from({ length: 5 }, (_, index) => `warning-${index}`),
      errors: Array.from({ length: 5 }, (_, index) => `error-${index}`)
    });
  }
  const service = new SeoOperationsControlPlaneService({
    operationalRunService,
    projectService: projectServiceFor(),
    accessControlService: new AccessControlService(),
    entryPolicy: { maxRequestedScopes: 3, maxTriggerReasonCodes: 10, maxTriggerMetadataEntries: 10, maxRunsPerResponse: 2, maxWarningsPerRun: 2, maxErrorsPerRun: 1, maxAttentionItemsPerResponse: 50 },
    clock
  });

  const runs = await service.listRuns(context);
  assert.equal(runs.length, 2);
  assert.equal(runs[0].warnings.length, 2);
  assert.equal(runs[0].errors.length, 1);
  await fs.rm(filePath, { force: true });
});

test('SEO operations API rejects forged tenant body fields before evaluation', async (t) => {
  const fixture = await createDemoApiFixture();
  const server = await startTestServer(fixture.app);
  t.after(async () => {
    await server.close();
  });

  const forged = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/runs`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { organizationId: DEMO_IDS.orgB, projectId: DEMO_IDS.projectB1, reason: 'forged tenant' }
  });
  const oversizedScope = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/runs`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { requestedScope: ['a', 'b', 'c', 'd'] }
  });

  assert.equal(forged.status, 400);
  assert.equal(oversizedScope.status, 400);
  assert.match(oversizedScope.body.error.message, /operational_trigger_scope_limit_exceeded/);
});

test('Phase 8 architecture keeps execution authority and production capability adapters closed', async () => {
  const [serviceSource, handlerSource, routesSource, repositorySource, indexSource] = await Promise.all([
    fs.readFile(new URL('./seo-operations-control-plane-service.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./seo-operations-entry-handlers.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('../api/routes/v1.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('../repositories/mongodb-repositories.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('../storage/mongo-index-manager.js', import.meta.url), 'utf8')
  ]);
  const adapters = new OperationalCapabilityAdapterRegistry({ capabilityRegistry: createDefaultOperationalCapabilityRegistry(), adapters: [] });

  assert.equal(/acceptDecision|grantApproval|convertActionToTask|startTaskExecution|executeTask|executionRecovery|RecoveryService|OpenAi|DataForSEO|fetch\(|axios|publishCommand|new Function|eval\(/i.test(`${serviceSource}\n${handlerSource}`), false);
  assert.equal(/seo-operations\/(execute|run-all|approve-all|accept-all|force|retry-execution)|capabilities\/:capabilityId\/run|patch\('.*seo-operations/i.test(routesSource), false);
  assert.equal(repositorySource.includes('createOrFindActiveEquivalent'), true);
  assert.equal(repositorySource.includes('error?.code === 11000'), true);
  assert.equal(indexSource.includes('partialFilterExpression'), true);
  assert.equal(typeof adapters.register, 'undefined');
  assert.equal(adapters.list().length, 0);
});
