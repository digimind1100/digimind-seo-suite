import assert from 'node:assert/strict';
import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { MONGO_INDEX_DEFINITIONS } from '../storage/mongo-index-manager.js';
import { MongoAuditEventRepository } from '../repositories/mongodb-repositories.js';
import { AuditService } from './audit-service.js';
import { ActivityHistoryService } from './activity-history-service.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { ApprovalService } from './approval-service.js';
import { ExecutionRepository } from '../data/execution-repository.js';
import { ExecutionTrackingService } from './execution-tracking-service.js';

async function createAuditRuntime() {
  const dir = path.join(os.tmpdir(), `digimind-audit-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const repository = new AuditEventRepository({ filePath: path.join(dir, 'audit-events.csv') });
  return { dir, repository, service: new AuditService({ repository }) };
}

async function record(service, overrides = {}) {
  return service.record({
    organizationId: 'org-a',
    projectId: 'project-a',
    actorUserId: 'user-a',
    actorRole: 'owner',
    action: 'project_created',
    category: 'project',
    targetType: 'project',
    targetId: 'project-a',
    outcome: 'success',
    timestamp: '2026-09-08T00:00:00.000Z',
    summary: 'Project created',
    metadata: {},
    ...overrides
  });
}

test('AuditService validates event model and sanitizes nested metadata', async () => {
  const { service } = await createAuditRuntime();
  const event = await record(service, {
    metadata: {
      token: 'fake-token',
      nested: { password: 'fake-password', safe: 'ok' },
      apiKey: 'fake-key',
      authorization: 'Bearer fake'
    }
  });

  assert.equal(event.category, 'project');
  assert.equal(event.metadata.token, '[redacted]');
  assert.equal(event.metadata.nested.password, '[redacted]');
  assert.equal(event.metadata.nested.safe, 'ok');
  assert.equal(event.metadata.apiKey, '[redacted]');
  assert.equal(event.metadata.authorization, '[redacted]');
  await assert.rejects(() => record(service, { category: 'surprise' }), /Invalid audit category/);
});

test('CSV AuditRepository is append-oriented and supports id lookup', async () => {
  const { repository, service } = await createAuditRuntime();
  const event = await record(service, { id: 'audit-1' });

  assert.equal(typeof repository.update, 'undefined');
  assert.equal(typeof repository.delete, 'undefined');
  await assert.rejects(() => repository.append(event), /already exists/);
  assert.equal((await repository.findById('audit-1')).id, 'audit-1');
});

test('ActivityHistoryService supports scoped filtering, ordering, pagination, and actor filters', async () => {
  const { service } = await createAuditRuntime();
  await record(service, { id: 'audit-1', timestamp: '2026-09-08T00:00:01.000Z', actorUserId: 'user-a', action: 'project_created', category: 'project', outcome: 'success' });
  await record(service, { id: 'audit-2', timestamp: '2026-09-08T00:00:02.000Z', actorUserId: 'user-b', action: 'approval_approved', category: 'approval', targetType: 'approval', targetId: 'approval-a', outcome: 'success' });
  await record(service, { id: 'audit-3', timestamp: '2026-09-08T00:00:03.000Z', organizationId: 'org-b', projectId: 'project-b', action: 'access_denied', category: 'security', outcome: 'denied' });
  const history = new ActivityHistoryService({ auditService: service });

  const orgActivity = await history.listOrganizationActivity('org-a');
  const projectActivity = await history.listProjectActivity('project-a', { organizationId: 'org-a' });
  const filtered = await history.listOrganizationActivity('org-a', { actorUserId: 'user-b', category: 'approval', action: 'approval_approved', outcome: 'success' });
  const paged = await history.listOrganizationActivity('org-a', { limit: 1, offset: 1 });

  assert.deepEqual(orgActivity.events.map((event) => event.id), ['audit-1', 'audit-2']);
  assert.equal(projectActivity.count, 2);
  assert.equal(filtered.events[0].targetType, 'approval');
  assert.equal(paged.events[0].id, 'audit-2');
});

test('project-scoped activity verifies project ownership when project service is supplied', async () => {
  const { service } = await createAuditRuntime();
  await record(service, { id: 'audit-project-b', organizationId: 'org-b', projectId: 'project-b' });
  const history = new ActivityHistoryService({
    auditService: service,
    projectService: { findProjectById: async () => ({ id: 'project-b', organizationId: 'org-b' }) }
  });

  const blocked = await history.listProjectActivity('project-b', { organizationId: 'org-a' });
  assert.equal(blocked.count, 0);
});

test('approval and execution services emit high-level audit events without copying execution result data', async () => {
  const { dir, service } = await createAuditRuntime();
  const approvalService = new ApprovalService({
    repository: new ApprovalRequestRepository({ filePath: path.join(dir, 'approvals.csv') }),
    auditService: service
  });
  const trackingService = new ExecutionTrackingService({
    repository: new ExecutionRepository({ filePath: path.join(dir, 'executions.csv') }),
    auditService: service
  });

  await approvalService.createApprovalRequest({
    id: 'approval-1',
    organizationId: 'org-a',
    projectId: 'project-a',
    requestedByUserId: 'user-a',
    requestedByRole: 'owner',
    actionType: 'outreach_email',
    requiredPermission: 'approve_outreach',
    title: 'Approve outreach',
    description: 'Approve outreach task.',
    payload: { taskId: 'task-1' }
  });
  await approvalService.approveRequest('approval-1', { role: 'owner', performedByUserId: 'user-a', performedByRole: 'owner', organizationId: 'org-a', projectId: 'project-a' });
  const started = await trackingService.startExecution({ organizationId: 'org-a', projectId: 'project-a', taskId: 'task-1', workflowId: 'workflow-1', workerName: 'PlanningWorker', taskCategory: 'planning' });
  await trackingService.completeExecution(started.id, { resultData: { fullPayload: 'not copied to audit' }, resultSummary: 'completed' });

  const activity = await service.list({ organizationId: 'org-a', limit: 100 });
  assert.ok(activity.events.some((event) => event.action === 'approval_requested'));
  assert.ok(activity.events.some((event) => event.action === 'approval_approved'));
  const executionAudit = activity.events.find((event) => event.action === 'worker_execution_completed');
  assert.equal(executionAudit.metadata.executionRecordId, started.id);
  assert.equal(executionAudit.metadata.fullPayload, undefined);
});

test('Mongo audit repository foundation and indexes use audit_events without domain coupling', () => {
  assert.ok(MONGO_INDEX_DEFINITIONS.audit_events.some((definition) => definition.key.id === 1 && definition.options.unique));
  assert.equal(typeof MongoAuditEventRepository.prototype.append, 'function');
  const repository = new MongoAuditEventRepository({ database: { collection: () => ({}) } });
  assert.equal(typeof repository.update, 'undefined');
});
