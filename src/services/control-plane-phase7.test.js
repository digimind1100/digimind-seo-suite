import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { createOperationalTrigger } from '../models/operational-trigger.js';
import { OperationalRunService } from './operational-run-service.js';
import { SeoOperationsControlPlaneService } from './seo-operations-control-plane-service.js';
import { OperationalTriggerPolicy } from './operational-trigger-policy.js';
import { SeoOperationsEvaluationJobProcessor, SeoOperationsFactEventHandler } from './seo-operations-entry-handlers.js';
import { AccessControlService } from './access-control-service.js';
import { createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';
import { OperationalCapabilityAdapterRegistry } from './operational-capability-adapter-registry.js';
import { createDemoApiFixture, DEMO_IDS } from '../api/fixtures/demo-api-fixtures.js';
import { apiRequest, startTestServer } from '../api/test-client.js';

const context = { organizationId: 'org-7', projectId: 'project-7', role: 'owner', userId: 'user-7' };
const clock = { now: () => new Date('2026-10-07T14:00:00.000Z') };

function tempFile(name) {
  return path.join(os.tmpdir(), `digimind-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.csv`);
}

async function runtime({ role = 'owner', projectStatus = 'active' } = {}) {
  const filePath = tempFile('phase7-runs');
  const operationalRunService = new OperationalRunService({ repository: new OperationalRunRepository({ filePath }) });
  const counters = { coordinatorRuns: 0, projectReads: 0, stateReads: 0 };
  const coordinator = {
    async run(input) {
      counters.coordinatorRuns += 1;
      const run = await operationalRunService.createRun({
        organizationId: input.organizationId,
        projectId: input.projectId,
        runType: 'seo_operations_control',
        scopeKey: input.scopeKey || 'project:default',
        status: 'running',
        metrics: { attentionItemsProjected: 0, followUpsRequested: 0, reconciliationsPerformed: 0 },
        metadata: { controlPlane: { attentionItemCount: 0, followUpCount: 0, reconciliationCount: 0 } }
      });
      return { run };
    }
  };
  const projectService = {
    async findProjectById(projectId) {
      counters.projectReads += 1;
      return { id: projectId, organizationId: context.organizationId, status: projectStatus };
    }
  };
  const stateBuilder = {
    async build(input) {
      counters.stateReads += 1;
      return { organizationId: input.organizationId, projectId: input.projectId, stateVersion: 'state-7', capturedAt: '2026-10-07T14:00:00.000Z' };
    }
  };
  const assessmentService = {
    assess: () => ({
      organizationId: context.organizationId,
      projectId: context.projectId,
      assessmentId: 'assessment-7',
      stateVersion: 'state-7',
      humanAttention: [],
      workNow: [],
      blocked: [],
      deferred: [],
      followUpRequired: [],
      alreadyInProgress: [],
      noActionNeeded: []
    })
  };
  const service = new SeoOperationsControlPlaneService({
    operationalRunService,
    coordinator,
    stateBuilder,
    assessmentService,
    projectService,
    accessControlService: new AccessControlService(),
    triggerPolicy: new OperationalTriggerPolicy(),
    clock
  });
  return { service, operationalRunService, filePath, counters, apiContext: { ...context, role } };
}

test('OperationalTrigger normalizes all allowed channels and rejects authority payloads', () => {
  for (const triggerType of ['manual', 'scheduled', 'event_driven', 'reconciliation']) {
    const trigger = createOperationalTrigger({
      ...context,
      triggerType,
      source: triggerType,
      requestedAt: '2026-10-07T14:00:00.000Z',
      requestedScope: ['project:default'],
      metadata: { note: 'safe' }
    });
    assert.equal(trigger.triggerType, triggerType);
    assert.deepEqual(trigger.requestedScope, ['project:default']);
  }
  for (const metadata of [
    { approveDecision: true },
    { grantApproval: true },
    { executeTask: true },
    { skipRevalidation: true },
    { impersonateRole: 'owner' },
    { capabilityId: 'seo.evidence.evaluate_refresh' },
    { provider: 'openai', model: 'x', prompt: 'do it' }
  ]) {
    assert.throws(() => createOperationalTrigger({ ...context, triggerType: 'manual', source: 'api', requestedAt: '2026-10-07T14:00:00.000Z', metadata }), /Forbidden operational trigger field/);
  }
  assert.throws(() => createOperationalTrigger({ ...context, triggerType: 'execute', source: 'api', requestedAt: '2026-10-07T14:00:00.000Z' }), /Unsupported operational trigger type/);
});

test('SeoOperationsControlPlaneService creates, coalesces, isolates projects, and defers ineligible projects', async () => {
  const first = await runtime();
  const created = await first.service.requestEvaluation({ context: first.apiContext, triggerType: 'manual', source: 'api', input: { requestedScope: ['project:default'] } });
  const coalesced = await first.service.requestEvaluation({ context: first.apiContext, triggerType: 'manual', source: 'api', input: { requestedScope: ['project:default'] } });

  assert.equal(created.action, 'create_run');
  assert.equal(coalesced.action, 'coalesce');
  assert.equal(first.counters.coordinatorRuns, 1);

  const otherProject = await first.service.requestEvaluation({ context: { ...first.apiContext, projectId: 'project-other' }, triggerType: 'manual', source: 'api', input: { requestedScope: ['project:default'] } });
  assert.equal(otherProject.action, 'create_run');

  const deferredRuntime = await runtime({ projectStatus: 'paused' });
  const deferred = await deferredRuntime.service.requestEvaluation({ context: deferredRuntime.apiContext, triggerType: 'manual', source: 'api', input: {} });
  assert.equal(deferred.action, 'defer');
  assert.equal(deferredRuntime.counters.coordinatorRuns, 0);
  await fs.rm(first.filePath, { force: true });
  await fs.rm(deferredRuntime.filePath, { force: true });
});

test('Authorization happens before operational reads and run permission grants no downstream authority', async () => {
  const denied = await runtime({ role: 'viewer' });
  await assert.rejects(() => denied.service.requestEvaluation({ context: denied.apiContext, triggerType: 'manual', source: 'api', input: {} }), /forbidden/);
  assert.equal(denied.counters.projectReads, 0);
  assert.equal(denied.counters.stateReads, 0);

  const allowed = await runtime({ role: 'editor' });
  await allowed.service.requestEvaluation({ context: allowed.apiContext, triggerType: 'manual', source: 'api', input: {} });
  assert.equal(allowed.service.accessControlService.hasPermission('editor', 'seo_operations.run'), true);
  assert.equal(allowed.service.accessControlService.hasPermission('editor', 'approve_outreach'), false);
  assert.equal(allowed.service.accessControlService.hasPermission('editor', 'task_execution'), false);
  assert.equal(allowed.service.accessControlService.hasPermission('editor', 'decision_accept'), false);
  await fs.rm(denied.filePath, { force: true });
  await fs.rm(allowed.filePath, { force: true });
});

test('Read endpoints service methods authorize before reads and fail closed across scope', async () => {
  const rt = await runtime();
  const created = await rt.service.requestEvaluation({ context: rt.apiContext, triggerType: 'manual', source: 'api', input: {} });
  const runId = created.run.id;
  const runs = await rt.service.listRuns({ ...rt.apiContext, role: 'viewer' });
  const detail = await rt.service.getRun({ ...rt.apiContext, role: 'viewer' }, runId);
  const overview = await rt.service.overview({ ...rt.apiContext, role: 'viewer' });
  const attention = await rt.service.attention({ ...rt.apiContext, role: 'viewer' });
  const cross = await rt.service.getRun({ ...rt.apiContext, projectId: 'project-other', role: 'viewer' }, runId);

  assert.equal(runs.length, 1);
  assert.equal(detail.id, runId);
  assert.equal(overview.organizationId, context.organizationId);
  assert.deepEqual(attention, []);
  assert.equal(cross, null);
  await fs.rm(rt.filePath, { force: true });
});

test('Job and event handlers are thin and call the common entry boundary', async () => {
  const calls = [];
  const controlPlaneService = {
    async requestEvaluation(input) {
      calls.push(input);
      return { action: calls.length === 1 ? 'create_run' : 'coalesce', run: { id: `run-${calls.length}` } };
    }
  };
  const jobProcessor = new SeoOperationsEvaluationJobProcessor({ controlPlaneService });
  const jobResult = await jobProcessor.process({
    id: 'job-7',
    jobType: 'seo_operations_evaluation',
    organizationId: context.organizationId,
    projectId: context.projectId,
    payload: { followUpId: 'follow-7', requestedScope: { scopeKey: 'project:default' }, reasonCodes: ['future_verification_due'] }
  });
  const eventHandler = new SeoOperationsFactEventHandler({ controlPlaneService });
  const eventResult = await eventHandler.handle({
    id: 'event-7',
    eventType: 'decision_state_changed',
    organizationId: context.organizationId,
    projectId: context.projectId,
    occurredAt: '2026-10-07T14:00:00.000Z',
    payload: { executeTask: true }
  });

  assert.equal(jobResult.success, true);
  assert.equal(calls[0].triggerType, 'scheduled');
  assert.equal(calls[0].system, true);
  assert.equal(eventResult.handled, true);
  assert.equal(calls[1].triggerType, 'event_driven');
  assert.equal(calls[1].system, true);
  assert.equal(JSON.stringify(calls).includes('executeTask'), false);
});

test('Cancellation is control-plane-only, scoped, and optimistic-concurrency guarded', async () => {
  const rt = await runtime();
  const created = await rt.service.requestEvaluation({ context: rt.apiContext, triggerType: 'manual', source: 'api', input: {} });
  const cancelled = await rt.service.cancelRun(rt.apiContext, created.run.id, { expectedRecordVersion: created.run.recordVersion });

  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.controlPlane.resultSummaries?.length || 0, 0);
  await assert.rejects(() => rt.service.cancelRun(rt.apiContext, created.run.id, { expectedRecordVersion: created.run.recordVersion }), /concurrency_conflict/);
  await fs.rm(rt.filePath, { force: true });
});

test('Phase 7 architecture exposes only bounded entry/read APIs and keeps production adapters empty', async () => {
  const routeSource = await fs.readFile(new URL('../api/routes/v1.js', import.meta.url), 'utf8');
  const serviceSource = await fs.readFile(new URL('./seo-operations-control-plane-service.js', import.meta.url), 'utf8');
  const handlerSource = await fs.readFile(new URL('./seo-operations-entry-handlers.js', import.meta.url), 'utf8');
  const serviceDir = path.dirname(fileURLToPath(new URL('./seo-operations-control-plane-service.js', import.meta.url)));
  const serviceNames = await fs.readdir(serviceDir);
  const adapters = new OperationalCapabilityAdapterRegistry({ capabilityRegistry: createDefaultOperationalCapabilityRegistry(), adapters: [] });

  assert.equal(routeSource.includes('/seo-operations/runs'), true);
  assert.equal(routeSource.includes('/seo-operations/overview'), true);
  assert.equal(routeSource.includes('/seo-operations/attention'), true);
  assert.equal(/seo-operations\/(execute|run-all|approve-all|accept-all|force|retry-execution)|capabilities\/:capabilityId\/run|patch\('.*seo-operations/i.test(routeSource), false);
  assert.equal(/acceptDecision|grantApproval|convertActionToTask|startTaskExecution|executeTask|executionRecovery|RecoveryService|OpenAi|DataForSEO|fetch\(|axios|publishCommand|new Function|eval\(/i.test(`${serviceSource}\n${handlerSource}`), false);
  assert.equal(serviceNames.some((entry) => /OperationalTriggerRepository|FollowUpQueue|ControlPlaneQueue|NewScheduler|NewJobRepository/i.test(entry)), false);
  assert.equal(typeof adapters.register, 'undefined');
  assert.equal(adapters.list().length, 0);
});

test('SEO operations API authorizes before entry and exposes bounded run, overview, attention, and cancel surfaces', async (t) => {
  const fixture = await createDemoApiFixture();
  const server = await startTestServer(fixture.app);
  t.after(async () => {
    await server.close();
  });

  const viewerPost = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/seo-operations/runs`, {
    method: 'POST',
    userId: DEMO_IDS.userViewerB,
    body: { reason: 'viewer denied' }
  });
  const created = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/runs`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { reason: 'manual check', executeTask: true }
  });
  const safeCreated = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/runs`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { reason: 'manual check', requestedScope: ['project:default'] }
  });
  const runId = safeCreated.body.data.run?.id;
  const runs = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/runs`, { userId: DEMO_IDS.userOwnerA });
  const detail = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/runs/${runId}`, { userId: DEMO_IDS.userOwnerA });
  const overview = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/overview`, { userId: DEMO_IDS.userOwnerA });
  const attention = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/attention`, { userId: DEMO_IDS.userOwnerA });
  const cancelled = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/runs/${runId}/cancel`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { expectedRecordVersion: detail.body.data.run.recordVersion }
  });
  const missingCommand = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/execute`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: {}
  });

  assert.equal(viewerPost.status, 403);
  assert.equal(created.status, 400);
  assert.equal(safeCreated.status, 202);
  assert.equal(runs.status, 200);
  assert.equal(detail.status, 200);
  assert.equal('projectState' in detail.body.data.run, false);
  assert.equal(overview.status, 200);
  assert.equal(attention.status, 200);
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.data.run.status, 'cancelled');
  assert.equal(missingCommand.status, 404);
});
