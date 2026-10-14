import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MongoConnectionManager } from './mongo-connection-manager.js';
import { MongoIndexManager, MONGO_INDEX_DEFINITIONS } from './mongo-index-manager.js';
import { MigrationRunner } from './migrations/migration-runner.js';
import { initialIndexesMigration } from './migrations/001-initial-indexes.js';
import { MigrationImportService } from './migration-import-service.js';
import { createMongoRepositories } from '../repositories/mongodb-repositories.js';
import { createExecutionAttempt } from '../models/execution-attempt.js';
import { ExecutionAttemptRepository } from '../data/execution-attempt-repository.js';

class FakeCursor {
  constructor(records) { this.records = records; }
  async toArray() { return this.records.map((record) => structuredClone(record)); }
}

class FakeCollection {
  constructor(name) {
    this.name = name;
    this.records = [];
    this.indexDefinitions = [{ key: { _id: 1 }, options: { name: '_id_' } }];
  }

  async createIndex(key, options = {}) {
    this.indexDefinitions.push({ key, options });
    return Object.keys(key).join('_');
  }

  async indexes() {
    return this.indexDefinitions.map((definition) => structuredClone(definition));
  }

  async insertOne(document) {
    this.assertUnique(document);
    this.records.push({ _id: `fake-${this.records.length + 1}`, ...structuredClone(document) });
    return { acknowledged: true };
  }

  find(query = {}) {
    return new FakeCursor(this.records.filter((record) => matches(record, query)));
  }

  async findOne(query = {}) {
    const record = this.records.find((candidate) => matches(candidate, query));
    return record ? structuredClone(record) : null;
  }

  async findOneAndUpdate(query, update) {
    if (this.failNextFindOneAndUpdate) {
      const error = this.failNextFindOneAndUpdate;
      this.failNextFindOneAndUpdate = null;
      throw error;
    }
    const index = this.records.findIndex((candidate) => matches(candidate, query));
    if (index < 0) return null;
    const updated = Array.isArray(update)
      ? applyPipelineUpdate(this.records[index], update)
      : applyOperatorUpdate(this.records[index], update);
    this.assertUnique(updated, index);
    this.records[index] = updated;
    return structuredClone(this.records[index]);
  }

  async deleteMany(query = {}) {
    const before = this.records.length;
    this.records = this.records.filter((record) => !matches(record, query));
    return { deletedCount: before - this.records.length };
  }

  assertUnique(document, ignoreIndex = null) {
    for (const definition of this.indexDefinitions) {
      if (!definition.options?.unique) continue;
      if (definition.options.partialFilterExpression && !matches(document, definition.options.partialFilterExpression)) continue;
      const keys = Object.keys(definition.key);
      const conflict = this.records.some((record, index) => {
        if (index === ignoreIndex) return false;
        if (definition.options.partialFilterExpression && !matches(record, definition.options.partialFilterExpression)) return false;
        return keys.every((key) => valueAt(record, key) === valueAt(document, key));
      });
      if (conflict) {
        const error = new Error('duplicate key error collection: mongodb://user:password@example');
        error.code = 11000;
        error.keyPattern = { ...definition.key };
        error.keyValue = Object.fromEntries(keys.map((key) => [key, valueAt(document, key)]));
        throw error;
      }
    }
  }
}

class FakeDatabase {
  constructor() { this.collections = new Map(); }
  collection(name) {
    if (!this.collections.has(name)) this.collections.set(name, new FakeCollection(name));
    return this.collections.get(name);
  }
  async command(command) {
    if (command.ping) return { ok: 1 };
    return { ok: 1 };
  }
}

function valueAt(record, path) {
  return String(path).split('.').reduce((current, segment) => current?.[segment], record);
}

function matches(record, query) {
  if (query.$or) return query.$or.some((branch) => matches(record, branch)) && matches(record, Object.fromEntries(Object.entries(query).filter(([key]) => key !== '$or')));
  return Object.entries(query).every(([key, expected]) => {
    if (key === '$or') return true;
    if (key === '$expr') return Boolean(evaluateMongoExpression(expected, record));
    const actual = valueAt(record, key);
    if (expected && typeof expected === 'object' && '$ne' in expected) return actual !== expected.$ne;
    if (expected && typeof expected === 'object' && '$in' in expected) return expected.$in.includes(actual);
    if (expected && typeof expected === 'object' && '$lte' in expected) return actual <= expected.$lte;
    if (expected && typeof expected === 'object' && '$gt' in expected) return actual > expected.$gt;
    if (expected && typeof expected === 'object' && '$exists' in expected) return expected.$exists ? actual !== undefined && actual !== null && actual !== '' : actual === undefined || actual === null || actual === '';
    if (expected && typeof expected === 'object' && '$type' in expected) return expected.$type === 'string' ? typeof actual === 'string' && actual !== '' : false;
    return actual === expected;
  });
}

function applyOperatorUpdate(record, update = {}) {
  const increments = Object.fromEntries(Object.entries(update.$inc || {}).map(([key, value]) => [key, Number(record[key] || 0) + Number(value || 0)]));
  return { ...record, ...(update.$set || {}), ...increments };
}

function applyPipelineUpdate(record, pipeline = []) {
  return pipeline.reduce((current, stage) => {
    if (!stage.$set) return current;
    const next = { ...current };
    for (const [key, value] of Object.entries(stage.$set)) next[key] = evaluateMongoExpression(value, next);
    return next;
  }, { ...record });
}

function evaluateMongoExpression(expression, record) {
  if (expression === '$$NOW') return new Date();
  if (typeof expression === 'string' && expression.startsWith('$')) return valueAt(record, expression.slice(1));
  if (!expression || typeof expression !== 'object' || Array.isArray(expression)) return expression;
  if ('$gt' in expression) return compareMongoValues(expression.$gt, record) > 0;
  if ('$lte' in expression) return compareMongoValues(expression.$lte, record) <= 0;
  if ('$add' in expression) return expression.$add.reduce((sum, value) => Number(sum || 0) + Number(evaluateMongoExpression(value, record) || 0), 0);
  if ('$dateFromString' in expression) return new Date(evaluateMongoExpression(expression.$dateFromString.dateString, record));
  if ('$dateAdd' in expression) {
    const startDate = evaluateMongoExpression(expression.$dateAdd.startDate, record);
    return new Date(startDate.getTime() + Number(expression.$dateAdd.amount || 0));
  }
  if ('$dateToString' in expression) return evaluateMongoExpression(expression.$dateToString.date, record).toISOString();
  return Object.fromEntries(Object.entries(expression).map(([key, value]) => [key, evaluateMongoExpression(value, record)]));
}

function compareMongoValues(values, record) {
  const [left, right] = values.map((value) => evaluateMongoExpression(value, record));
  const normalizedLeft = left instanceof Date ? left.getTime() : left;
  const normalizedRight = right instanceof Date ? right.getTime() : right;
  if (normalizedLeft > normalizedRight) return 1;
  if (normalizedLeft < normalizedRight) return -1;
  return 0;
}

function evidenceFor({
  attemptId,
  logicalOperationId,
  organizationId,
  projectId,
  outcome,
  evidenceSource = 'trusted_test_adapter',
  evidenceType = 'provider_readback',
  evidenceId = 'evidence-a',
  providerId = 'fake-provider'
} = {}) {
  return {
    evidenceSource,
    evidenceType,
    evidenceId,
    attemptId,
    logicalOperationId,
    organizationId,
    projectId,
    outcome,
    providerId,
    recordedAt: '2026-10-14T00:00:00.000Z'
  };
}

test('MongoConnectionManager reuses one client and handles missing config safely', async () => {
  let created = 0;
  const database = new FakeDatabase();
  const manager = new MongoConnectionManager({
    uri: 'mongodb://user:password@example/db',
    dbName: 'digimind_test',
    connectTimeoutMS: 123,
    serverSelectionTimeoutMS: 456,
    clientFactory: (_uri, options) => {
      created += 1;
      assert.equal(options.connectTimeoutMS, 123);
      assert.equal(options.serverSelectionTimeoutMS, 456);
      return { connect: async () => {}, db: () => database, close: async () => {} };
    }
  });

  const first = await manager.connect();
  const second = await manager.connect();
  const missing = await new MongoConnectionManager({ uri: '' }).connect();

  assert.equal(first.database, second.database);
  assert.equal(created, 1);
  assert.equal((await manager.ping()).available, true);
  assert.equal(missing.success, false);
  assert.equal(missing.error.code, 'MONGODB_NOT_CONFIGURED');
});

test('Mongo index manager defines production indexes for tenant and identity collections', async () => {
  const database = new FakeDatabase();
  const result = await new MongoIndexManager().initialize(database);

  assert.equal(result.success, true);
  assert.deepEqual(Object.keys(MONGO_INDEX_DEFINITIONS).sort(), [
    'action_candidates',
    'action_conflicts',
    'action_dependencies',
    'action_progression_assessments',
    'action_verification_plans',
    'action_verifications',
    'ai_intelligence_requests',
    'ai_intelligence_results',
    'ai_review_records',
    'ai_usage_records',
    'approvals',
    'audit_events',
    'content_analysis_snapshots',
    'content_briefs',
    'content_items',
    'content_opportunities',
    'discovered_urls',
    'domain_events',
    'execution_attempts',
    'execution_records',
    'external_identities',
    'jobs',
    'keyword_metrics_snapshots',
    'notification_preferences',
    'notifications',
    'operational_runs',
    'opportunity_relationships',
    'organization_memberships',
    'organizations',
    'performance_sync_runs',
    'project_internal_links',
    'project_pages',
    'projects',
    'prospects',
    'report_snapshots',
    'robots_snapshots',
    'search_markets',
    'search_performance_records',
    'search_performance_signals',
    'search_performance_sources',
    'seo_change_sets',
    'seo_changes',
    'seo_competitors',
    'seo_decisions',
    'seo_impact_observations',
    'seo_keywords',
    'seo_learning_evidence',
    'seo_learning_patterns',
    'seo_optimization_candidates',
    'seo_strategy_plans',
    'serp_snapshots',
    'site_crawl_runs',
    'site_discovery_runs',
    'sitemap_sources',
    'strategy_constraints',
    'strategy_recommendations',
    'strategy_reviews',
    'tasks',
    'technical_crawl_runs',
    'technical_page_snapshots',
    'technical_seo_issues',
    'unified_seo_opportunities',
    'users'
  ]);
  assert.ok(database.collection('external_identities').indexDefinitions.some((index) => index.options.unique && index.key.provider === 1 && index.key.providerUserId === 1));
  assert.ok(database.collection('organizations').indexDefinitions.some((index) => index.options.unique && index.key.slug === 1));
  assert.ok(database.collection('operational_runs').indexDefinitions.some((index) => index.key.organizationId === 1 && index.key.projectId === 1 && index.key.runType === 1 && index.key.scopeKey === 1 && index.key.status === 1));
  assert.ok(database.collection('operational_runs').indexDefinitions.some((index) => (
    index.options.unique
    && index.key.organizationId === 1
    && index.key.projectId === 1
    && index.key.runType === 1
    && index.key.scopeKey === 1
    && index.options.partialFilterExpression?.runType === 'seo_operations_control'
    && index.options.partialFilterExpression?.status?.$in?.includes('pending')
    && index.options.partialFilterExpression?.status?.$in?.includes('running')
  )));
  assert.ok(database.collection('operational_runs').indexDefinitions.some((index) => index.key.id === 1 && index.key.recordVersion === 1));
  assert.ok(database.collection('execution_attempts').indexDefinitions.some((index) => index.options.unique && index.key.attemptId === 1));
  assert.ok(database.collection('execution_attempts').indexDefinitions.some((index) => (
    index.options.unique
    && index.key.organizationId === 1
    && index.key.projectId === 1
    && index.key.logicalOperationId === 1
    && index.options.partialFilterExpression?.state?.$in?.includes('dispatch_in_progress')
  )));
});

test('ExecutionAttempt model validates identity, states, evidence, and no derived uncertainty state', () => {
  const attempt = createExecutionAttempt({
    attemptId: 'attempt-model-a',
    logicalOperationId: 'task:task-a:external_api_action',
    organizationId: 'org-a',
    projectId: 'project-a',
    taskId: 'task-a',
    operationType: 'external_api_action',
    idempotencyKey: 'idem-a',
    evidenceRefs: [evidenceFor({
      attemptId: 'attempt-model-a',
      logicalOperationId: 'task:task-a:external_api_action',
      organizationId: 'org-a',
      projectId: 'project-a',
      outcome: 'provider_completed'
    })]
  });

  assert.equal(attempt.state, 'intent_recorded');
  assert.equal(attempt.evidenceRefs.length, 1);
  assert.throws(() => createExecutionAttempt({ ...attempt, attemptId: 'bad-state', state: 'outcome_unknown' }), /Invalid execution attempt state/);
  assert.throws(() => createExecutionAttempt({ ...attempt, attemptId: 'missing-link', taskId: '', jobId: '' }), /taskId or jobId/);
  assert.throws(() => createExecutionAttempt({ ...attempt, attemptId: 'provider-no-id', providerId: '', providerRequestId: 'req-a' }), /providerId/);
  assert.throws(() => createExecutionAttempt({ ...attempt, attemptId: 'terminal-no-evidence', state: 'provider_completed', evidenceRefs: [] }), /terminal_execution_attempt_evidence_required/);
  assert.throws(() => createExecutionAttempt({ ...attempt, attemptId: 'terminal-mismatch', state: 'confirmed_failed', evidenceRefs: [evidenceFor({ ...attempt, outcome: 'provider_completed' })] }), /terminal_execution_attempt_evidence_required/);
});

test('Mongo repositories preserve application IDs, unique identities, and scoped filtering', async () => {
  const database = new FakeDatabase();
  await new MongoIndexManager().initialize(database);
  const repositories = createMongoRepositories(database);

  await repositories.organizations.create({ id: 'mongo-org-a', name: 'Org A', slug: 'mongo-org-a', status: 'active' });
  await repositories.organizations.create({ id: 'mongo-org-b', name: 'Org B', slug: 'mongo-org-b', status: 'active' });
  await assert.rejects(() => repositories.organizations.create({ id: 'mongo-org-c', name: 'Org C', slug: 'mongo-org-a', status: 'active' }), /Duplicate key conflict/);

  await repositories.externalIdentities.create({ id: 'identity-a', userId: 'user-a', provider: 'clerk', providerUserId: 'clerk-a' });
  await assert.rejects(() => repositories.externalIdentities.create({ id: 'identity-b', userId: 'user-b', provider: 'clerk', providerUserId: 'clerk-a' }), /Duplicate key conflict/);

  await repositories.projects.createProject({ id: 'mongo-project-a', organizationId: 'mongo-org-a', domain: 'a.example', competitors: [], goals: { targetKeywords: ['seo'] } });
  await repositories.projects.createProject({ id: 'mongo-project-b', organizationId: 'mongo-org-b', domain: 'b.example', competitors: [], goals: null });
  await repositories.prospects.createProspect({ id: 'mongo-prospect-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', domain: 'prospect-a.example' });
  await repositories.tasks.createTask({ id: 'mongo-task-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', workflowId: 'wf', title: 'A', dependencies: [] });
  await repositories.approvals.create({ id: 'mongo-approval-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', payload: { taskId: 'mongo-task-a' }, status: 'pending' });
  await repositories.executions.create({ id: 'mongo-execution-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', taskId: 'mongo-task-a', attemptNumber: 1, resultData: { ok: true } });
  await repositories.operationalRuns.create({ id: 'mongo-run-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', status: 'pending', timeline: [] });
  await repositories.domainEvents.append({ id: 'mongo-event-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', eventType: 'workflow_completed', category: 'workflow', sourceType: 'workflow', sourceId: 'wf-a', occurredAt: '2026-09-10T00:00:00.000Z', payload: { ok: true } });
  await repositories.notifications.create({ id: 'mongo-notification-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', eventId: 'mongo-event-a', eventType: 'workflow_completed', notificationType: 'workflow_completed', recipientUserId: 'mongo-user-a', channel: 'in_app', title: 'Workflow completed', message: 'The SEO workflow completed successfully.', deliveryStatus: 'pending', readStatus: 'unread', priority: 'normal', deduplicationKey: 'workflow:mongo-run-a:completed:mongo-user-a' });
  await repositories.notificationPreferences.setPreference({ id: 'mongo-pref-a', organizationId: 'mongo-org-a', userId: 'mongo-user-a', eventType: 'workflow_completed', channel: 'in_app', enabled: false });
  await repositories.reportSnapshots.create({ id: 'mongo-snapshot-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', reportType: 'project_dashboard', periodStart: '2026-09-01T00:00:00.000Z', periodEnd: '2026-09-10T23:59:59.999Z', generatedAt: '2026-09-10T00:00:00.000Z', data: { ok: true } });
  await repositories.searchMarkets.create({ id: 'mongo-market-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', countryCode: 'US', languageCode: 'en', searchEngine: 'google', device: 'desktop', status: 'active' });
  await repositories.seoKeywords.create({ id: 'mongo-keyword-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', marketId: 'mongo-market-a', keyword: 'CV Maker', normalizedKeyword: 'cv maker', status: 'tracked', priority: 'normal' });
  await repositories.projectPages.create({ id: 'mongo-page-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', url: 'https://a.example/cv', normalizedUrl: 'https://a.example/cv', path: '/cv', status: 'active' });
  await repositories.seoCompetitors.create({ id: 'mongo-competitor-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', domain: 'competitor.example', normalizedDomain: 'competitor.example', status: 'tracked' });
  await repositories.serpSnapshots.create({ id: 'mongo-serp-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', keywordId: 'mongo-keyword-a', marketId: 'mongo-market-a', query: 'CV Maker', provider: 'mock', capturedAt: '2026-09-10T00:00:00.000Z', results: [{ position: 1, url: 'https://a.example/cv', domain: 'a.example' }] });
  await repositories.keywordMetrics.create({ id: 'mongo-metrics-a', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', keywordId: 'mongo-keyword-a', marketId: 'mongo-market-a', provider: 'mock', capturedAt: '2026-09-10T00:00:00.000Z', searchVolume: 100 });

  assert.equal((await repositories.projects.findById('mongo-project-a')).id, 'mongo-project-a');
  assert.equal((await repositories.projects.listProjects({ organizationId: 'mongo-org-a' })).length, 1);
  assert.equal((await repositories.prospects.listProspects({ projectId: 'mongo-project-a' })).length, 1);
  assert.equal((await repositories.tasks.listTasks({ projectId: 'mongo-project-a' })).length, 1);
  assert.equal((await repositories.approvals.list({ taskId: 'mongo-task-a' })).length, 1);
  assert.equal((await repositories.executions.list({ projectId: 'mongo-project-a' })).length, 1);
  assert.equal((await repositories.operationalRuns.list({ projectId: 'mongo-project-a' })).length, 1);
  assert.equal((await repositories.domainEvents.list({ organizationId: 'mongo-org-a' })).length, 1);
  assert.equal((await repositories.notifications.list({ recipientUserId: 'mongo-user-a', readStatus: 'unread' })).length, 1);
  assert.equal((await repositories.notificationPreferences.getPreference({ organizationId: 'mongo-org-a', userId: 'mongo-user-a', eventType: 'workflow_completed', channel: 'in_app' })).enabled, false);
  assert.equal((await repositories.reportSnapshots.list({ organizationId: 'mongo-org-a' })).length, 1);
  assert.equal((await repositories.seoKeywords.findByNormalizedKeyword({ organizationId: 'mongo-org-a', projectId: 'mongo-project-a', marketId: 'mongo-market-a', normalizedKeyword: 'cv maker' })).id, 'mongo-keyword-a');
  assert.equal((await repositories.serpSnapshots.getLatestForKeyword('mongo-keyword-a'))._id, undefined);
  assert.equal((await repositories.keywordMetrics.getLatestForKeyword('mongo-keyword-a')).id, 'mongo-metrics-a');
  assert.equal((await repositories.projects.listProjects({ organizationId: 'mongo-org-a' })).filter((project) => project.organizationId !== 'mongo-org-a').length, 0);
});

test('Mongo operational run repository supports scoped lookup, active equivalence, and optimistic concurrency', async () => {
  const database = new FakeDatabase();
  await new MongoIndexManager().initialize(database);
  const { operationalRuns } = createMongoRepositories(database);

  const created = await operationalRuns.create({ id: 'mongo-control-run', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', runType: 'seo_operations_control', scopeKey: 'project:default' });
  assert.equal(created.recordVersion, 1);
  assert.deepEqual(Object.keys(created.stages), ['observe', 'assess', 'coordinate', 'revalidate', 'surface_attention', 'schedule_followup', 'summarize']);
  assert.equal((await operationalRuns.findById({ organizationId: 'mongo-org-a', projectId: 'mongo-project-a', runId: created.id })).id, created.id);
  assert.equal(await operationalRuns.findById({ organizationId: 'mongo-org-b', projectId: 'mongo-project-a', runId: created.id }), null);
  assert.equal(await operationalRuns.findById({ organizationId: 'mongo-org-a', projectId: 'mongo-project-b', runId: created.id }), null);

  const updated = await operationalRuns.update({
    organizationId: 'mongo-org-a',
    projectId: 'mongo-project-a',
    runId: created.id,
    expectedRecordVersion: 1,
    changes: { status: 'running' }
  });
  assert.equal(updated.recordVersion, 2);
  await assert.rejects(() => operationalRuns.update({
    organizationId: 'mongo-org-a',
    projectId: 'mongo-project-a',
    runId: created.id,
    expectedRecordVersion: 1,
    changes: { status: 'completed' }
  }), /concurrency_conflict/);
  assert.equal(await operationalRuns.update({
    organizationId: 'mongo-org-b',
    projectId: 'mongo-project-a',
    runId: created.id,
    expectedRecordVersion: 2,
    changes: { status: 'completed' }
  }), null);

  assert.equal((await operationalRuns.findActiveEquivalent({ organizationId: 'mongo-org-a', projectId: 'mongo-project-a', runType: 'seo_operations_control', scopeKey: 'project:default' })).id, created.id);
  assert.equal(await operationalRuns.findActiveEquivalent({ organizationId: 'mongo-org-a', projectId: 'mongo-project-a', runType: 'seo_operations_control', scopeKey: 'project:other' }), null);
  const coalesced = await operationalRuns.createOrFindActiveEquivalent({ id: 'mongo-control-run-duplicate', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', runType: 'seo_operations_control', scopeKey: 'project:default', status: 'pending' });
  assert.equal(coalesced.created, false);
  assert.equal(coalesced.coalesced, true);
  assert.equal(coalesced.atomic, true);
  assert.equal(coalesced.run.id, created.id);

  await operationalRuns.create({ id: 'mongo-completed-run', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', runType: 'seo_operations_control', scopeKey: 'done', status: 'completed' });
  await operationalRuns.create({ id: 'mongo-legacy-waiting-run', organizationId: 'mongo-org-a', projectId: 'mongo-project-a', runType: 'full_seo_cycle', scopeKey: 'legacy', status: 'waiting_approval' });
  assert.equal(await operationalRuns.findActiveEquivalent({ organizationId: 'mongo-org-a', projectId: 'mongo-project-a', runType: 'seo_operations_control', scopeKey: 'done' }), null);
  assert.equal((await operationalRuns.findActiveEquivalent({ organizationId: 'mongo-org-a', projectId: 'mongo-project-a', runType: 'full_seo_cycle', scopeKey: 'legacy' })).id, 'mongo-legacy-waiting-run');
});

test('Mongo operational run scoped updates translate active-run duplicate keys without hiding unrelated failures', async () => {
  const database = new FakeDatabase();
  await new MongoIndexManager().initialize(database);
  const { operationalRuns } = createMongoRepositories(database);

  const active = await operationalRuns.create({
    id: 'mongo-active-run',
    organizationId: 'mongo-org-a',
    projectId: 'mongo-project-a',
    runType: 'seo_operations_control',
    scopeKey: 'project:default',
    status: 'running'
  });
  const terminal = await operationalRuns.create({
    id: 'mongo-terminal-run',
    organizationId: 'mongo-org-a',
    projectId: 'mongo-project-a',
    runType: 'seo_operations_control',
    scopeKey: 'project:default',
    status: 'completed'
  });

  await assert.rejects(() => operationalRuns.update({
    organizationId: terminal.organizationId,
    projectId: terminal.projectId,
    runId: terminal.id,
    expectedRecordVersion: terminal.recordVersion,
    changes: { status: 'running' }
  }), /concurrency_conflict/);
  assert.equal((await operationalRuns.findById({ organizationId: terminal.organizationId, projectId: terminal.projectId, runId: terminal.id })).status, 'completed');
  assert.equal((await operationalRuns.findActiveEquivalent({ organizationId: active.organizationId, projectId: active.projectId, runType: active.runType, scopeKey: active.scopeKey })).id, active.id);

  const unrelated = new Error('MongoDB write failed at mongodb://user:password@example');
  database.collection('operational_runs').failNextFindOneAndUpdate = unrelated;
  await assert.rejects(() => operationalRuns.update({
    organizationId: terminal.organizationId,
    projectId: terminal.projectId,
    runId: terminal.id,
    expectedRecordVersion: terminal.recordVersion,
    changes: { warnings: ['safe-warning'] }
  }), (error) => {
    assert.notEqual(error.message, 'concurrency_conflict');
    assert.equal(error.message.includes('password'), false);
    assert.equal(error.message.includes('[redacted connection]'), true);
    return true;
  });

  const unrelatedDuplicate = new Error('duplicate key error collection: mongodb://user:password@example');
  unrelatedDuplicate.code = 11000;
  unrelatedDuplicate.keyPattern = { id: 1 };
  database.collection('operational_runs').failNextFindOneAndUpdate = unrelatedDuplicate;
  await assert.rejects(() => operationalRuns.update({
    organizationId: terminal.organizationId,
    projectId: terminal.projectId,
    runId: terminal.id,
    expectedRecordVersion: terminal.recordVersion,
    changes: { warnings: ['duplicate-id-warning'] }
  }), (error) => {
    assert.notEqual(error.message, 'concurrency_conflict');
    assert.equal(error.message, 'Duplicate key conflict.');
    assert.equal(error.message.includes('password'), false);
    return true;
  });
});

test('Mongo execution repository preserves audit append semantics', async () => {
  const database = new FakeDatabase();
  await new MongoIndexManager().initialize(database);
  const { executions } = createMongoRepositories(database);

  await executions.create({ id: 'exec-1', projectId: 'project-a', taskId: 'task-a', attemptNumber: 1, executionStatus: 'started' });
  await executions.update('exec-1', { executionStatus: 'executed' });
  await executions.create({ id: 'exec-2', projectId: 'project-a', taskId: 'task-a', attemptNumber: 2, executionStatus: 'started' });
  await executions.create({ id: 'exec-blocked', projectId: 'project-a', taskId: 'task-a', attemptNumber: 0, executionStatus: 'blocked' });

  const history = await executions.findByTaskId('task-a');
  assert.equal(history.length, 3);
  assert.equal(history.find((record) => record.id === 'exec-1').executionStatus, 'executed');
  assert.ok(history.some((record) => record.attemptNumber === 0 && record.executionStatus === 'blocked'));
});

test('Mongo execution attempt repository enforces active uniqueness, tenant scope, transitions, and claim fencing foundation', async () => {
  const database = new FakeDatabase();
  await new MongoIndexManager().initialize(database);
  const { executionAttempts } = createMongoRepositories(database);
  const base = {
    attemptId: 'attempt-a',
    logicalOperationId: 'task:task-a:external_api_action',
    organizationId: 'org-a',
    projectId: 'project-a',
    taskId: 'task-a',
    operationType: 'external_api_action',
    idempotencyKey: 'idem-a'
  };

  const created = await executionAttempts.create(base);
  assert.equal(created.state, 'intent_recorded');
  await assert.rejects(() => executionAttempts.update('attempt-a', { state: 'provider_completed' }), /execution_attempt_scoped_mutation_required/);
  await assert.rejects(() => executionAttempts.delete('attempt-a'), /execution_attempt_scoped_mutation_required/);
  assert.equal((await executionAttempts.findById({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-a' })).attemptId, 'attempt-a');
  assert.equal(await executionAttempts.findById({ organizationId: 'org-b', projectId: 'project-a', attemptId: 'attempt-a' }), null);
  await assert.rejects(() => executionAttempts.create({ ...base, attemptId: 'attempt-active-duplicate' }), /Duplicate key conflict/);

  const dispatching = await executionAttempts.updateState({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-a', expectedAttemptVersion: 1 }, {
    state: 'dispatch_in_progress',
    patch: { dispatchStartedAt: '2026-10-14T00:00:00.000Z' }
  });
  const accepted = await executionAttempts.updateState({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-a', expectedAttemptVersion: dispatching.attemptVersion }, {
    state: 'provider_accepted',
    patch: { providerId: 'fake-provider', providerRequestId: 'provider-req-a', providerAcceptedAt: '2026-10-14T00:00:01.000Z' }
  });
  await assert.rejects(() => executionAttempts.updateState({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-a', expectedAttemptVersion: accepted.attemptVersion }, {
    state: 'provider_accepted',
    patch: { providerId: 'other-provider' }
  }), /execution_attempt_identity_immutable: providerId/);
  await assert.rejects(() => executionAttempts.updateState({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-a', expectedAttemptVersion: accepted.attemptVersion }, {
    state: 'provider_accepted',
    patch: { providerRequestId: null }
  }), /execution_attempt_identity_immutable: providerRequestId/);
  await assert.rejects(() => executionAttempts.updateState({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-a', expectedAttemptVersion: accepted.attemptVersion }, {
    state: 'provider_completed',
    patch: { providerCompletedAt: '2026-10-14T00:00:02.000Z' }
  }), /terminal_execution_attempt_evidence_required/);
  await assert.rejects(() => executionAttempts.updateState({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-a', expectedAttemptVersion: accepted.attemptVersion }, {
    state: 'provider_completed',
    evidenceRefs: [evidenceFor({ ...base, attemptId: 'attempt-a', outcome: 'confirmed_failed' })],
    patch: { providerCompletedAt: '2026-10-14T00:00:02.000Z' }
  }), /terminal_execution_attempt_evidence_required/);
  await assert.rejects(() => executionAttempts.updateState({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-a', expectedAttemptVersion: accepted.attemptVersion }, {
    state: 'provider_completed',
    evidenceRefs: [evidenceFor({ ...base, attemptId: 'attempt-a', outcome: 'provider_completed' })],
    patch: { organizationId: 'org-b', providerCompletedAt: '2026-10-14T00:00:02.000Z' }
  }), /execution_attempt_identity_immutable/);
  await assert.rejects(() => executionAttempts.updateScoped({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-a', expectedAttemptVersion: accepted.attemptVersion }, {
    ...accepted,
    logicalOperationId: 'task:other:external_api_action',
    attemptVersion: accepted.attemptVersion + 1
  }), /execution_attempt_identity_immutable/);

  const activeClaim = await executionAttempts.acquireClaim({ organizationId: 'org-a', projectId: 'project-a', logicalOperationId: base.logicalOperationId }, {
    claimId: 'claim-active-a',
    claimedBy: 'worker-a',
    leaseExpiresAt: '2026-10-14T00:05:00.000Z',
    claimedAt: '2026-10-14T00:00:00.000Z'
  });
  assert.equal(activeClaim.fencingToken, 1);
  const completed = await executionAttempts.updateState({
    organizationId: 'org-a',
    projectId: 'project-a',
    attemptId: 'attempt-a',
    expectedAttemptVersion: activeClaim.attemptVersion,
    claimId: 'claim-active-a',
    claimedBy: 'worker-a',
    fencingToken: activeClaim.fencingToken,
    finalizedAt: '2026-10-14T00:01:00.000Z'
  }, {
    state: 'provider_completed',
    evidenceRefs: [evidenceFor({ ...base, attemptId: 'attempt-a', outcome: 'provider_completed' })],
    patch: { providerId: 'fake-provider', providerRequestId: 'provider-req-a', providerCompletedAt: '2026-10-14T00:00:02.000Z' }
  });
  assert.equal(completed.state, 'provider_completed');
  assert.equal(completed.attemptVersion, 5);
  assert.equal(completed.evidenceRefs.length, 1);
  await assert.rejects(() => executionAttempts.updateEvidence({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-a' }, [evidenceFor({ ...base, attemptId: 'attempt-a', outcome: 'provider_completed', evidenceId: 'late' })]), /terminal_execution_attempt_immutable/);
  assert.equal(await executionAttempts.findActiveAttempt({ organizationId: 'org-a', projectId: 'project-a', logicalOperationId: base.logicalOperationId }), null);

  const historical = await executionAttempts.create({ ...base, attemptId: 'attempt-b', idempotencyKey: 'idem-b' });
  assert.equal(historical.attemptId, 'attempt-b');
  assert.equal((await executionAttempts.listByLogicalOperation({ organizationId: 'org-a', projectId: 'project-a', logicalOperationId: base.logicalOperationId })).length, 2);
  await assert.rejects(() => executionAttempts.updateState({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, { state: 'provider_completed' }), /invalid_execution_attempt_transition/);

  const claimed = await executionAttempts.acquireClaim({ organizationId: 'org-a', projectId: 'project-a', logicalOperationId: base.logicalOperationId }, {
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    leaseExpiresAt: '2026-10-14T00:01:00.000Z',
    claimedAt: '2026-10-14T00:00:00.000Z'
  });
  assert.equal(claimed.claimId, 'claim-a');
  assert.equal(claimed.fencingToken, 1);
  await assert.rejects(() => executionAttempts.acquireClaim({ organizationId: 'org-a', projectId: 'project-a', logicalOperationId: base.logicalOperationId }, {
    claimId: 'claim-expired',
    claimedBy: 'worker-x',
    leaseExpiresAt: '2026-10-14T00:00:00.000Z',
    claimedAt: '2026-10-14T00:00:30.000Z'
  }), /execution_attempt_lease_must_be_future/);
  assert.equal(await executionAttempts.acquireClaim({ organizationId: 'org-a', projectId: 'project-a', logicalOperationId: base.logicalOperationId }, {
    claimId: 'claim-b',
    claimedBy: 'worker-b',
    leaseExpiresAt: '2026-10-14T00:02:00.000Z',
    claimedAt: '2026-10-14T00:00:30.000Z'
  }), null);
  const unsupportedAtomicTime = new Error('Unrecognized expression $dateAdd');
  database.collection('execution_attempts').failNextFindOneAndUpdate = unsupportedAtomicTime;
  await assert.rejects(() => executionAttempts.heartbeat({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, {
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    fencingToken: claimed.fencingToken,
    leaseDurationMs: 60000
  }), /execution_attempt_atomic_server_time_unavailable/);
  assert.equal((await executionAttempts.findById({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' })).attemptVersion, claimed.attemptVersion);
  await executionAttempts.create({
    ...base,
    attemptId: 'attempt-duplicate-claim',
    logicalOperationId: 'task:task-b:external_api_action',
    taskId: 'task-b',
    idempotencyKey: 'idem-duplicate-claim'
  });
  await assert.rejects(() => executionAttempts.acquireClaim({ organizationId: 'org-a', projectId: 'project-a', logicalOperationId: 'task:task-b:external_api_action' }, {
    claimId: 'claim-a',
    claimedBy: 'worker-b',
    leaseDurationMs: 60000
  }), /Duplicate key conflict/);
  const backdatedHeartbeat = await executionAttempts.heartbeat({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, {
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    fencingToken: claimed.fencingToken,
    leaseDurationMs: 60000,
    heartbeatAt: '2000-01-01T00:00:00.000Z'
  });
  assert.notEqual(backdatedHeartbeat.leaseExpiresAt, '2000-01-01T00:00:00.000Z');
  const heartbeat = await executionAttempts.heartbeat({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, {
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    fencingToken: claimed.fencingToken,
    leaseDurationMs: 60000,
    heartbeatAt: '2999-01-01T00:00:00.000Z'
  });
  assert.notEqual(heartbeat.leaseExpiresAt, '2999-01-01T00:00:00.000Z');
  await database.collection('execution_attempts').findOneAndUpdate(
    { attemptId: 'attempt-b', organizationId: 'org-a', projectId: 'project-a' },
    { $set: { leaseExpiresAt: new Date(Date.now() - 1000).toISOString() } }
  );
  assert.equal(await executionAttempts.heartbeat({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, {
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    fencingToken: heartbeat.fencingToken,
    leaseDurationMs: 60000,
    heartbeatAt: '2000-01-01T00:00:00.000Z'
  }), null);
  await assert.rejects(() => executionAttempts.updateState({
    organizationId: 'org-a',
    projectId: 'project-a',
    attemptId: 'attempt-b',
    expectedAttemptVersion: heartbeat.attemptVersion,
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    fencingToken: heartbeat.fencingToken,
    finalizedAt: '2000-01-01T00:00:00.000Z'
  }, {
    state: 'confirmed_failed',
    evidenceRefs: [evidenceFor({ ...base, attemptId: 'attempt-b', outcome: 'confirmed_failed', evidenceType: 'provider_failure_confirmation' })]
  }), /concurrency_conflict/);
  assert.equal(await executionAttempts.releaseClaim({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, {
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    fencingToken: heartbeat.fencingToken
  }), null);
  const reclaimedExpired = await executionAttempts.acquireClaim({ organizationId: 'org-a', projectId: 'project-a', logicalOperationId: base.logicalOperationId }, {
    claimId: 'claim-expiry-reclaim',
    claimedBy: 'worker-expiry-reclaim',
    leaseDurationMs: 60000
  });
  assert.equal(reclaimedExpired.fencingToken, 2);
  assert.equal(await executionAttempts.heartbeat({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, {
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    fencingToken: heartbeat.fencingToken,
    leaseDurationMs: 60000
  }), null);
  const releasedExpiredReclaim = await executionAttempts.releaseClaim({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, {
    claimId: 'claim-expiry-reclaim',
    claimedBy: 'worker-expiry-reclaim',
    fencingToken: reclaimedExpired.fencingToken
  });
  assert.equal(releasedExpiredReclaim.claimId, null);
  const claimedAgain = await executionAttempts.acquireClaim({ organizationId: 'org-a', projectId: 'project-a', logicalOperationId: base.logicalOperationId }, {
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    leaseDurationMs: 60000
  });
  await assert.rejects(() => executionAttempts.updateState({
    organizationId: 'org-a',
    projectId: 'project-a',
    attemptId: 'attempt-b',
    expectedAttemptVersion: claimedAgain.attemptVersion,
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    fencingToken: 999,
    finalizedAt: '2000-01-01T00:00:00.000Z'
  }, {
    state: 'confirmed_failed',
    evidenceRefs: [evidenceFor({ ...base, attemptId: 'attempt-b', outcome: 'confirmed_failed', evidenceType: 'provider_failure_confirmation' })]
  }), /concurrency_conflict/);
  const released = await executionAttempts.releaseClaim({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, {
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    fencingToken: claimedAgain.fencingToken
  });
  assert.equal(released.claimId, null);
  await assert.rejects(() => executionAttempts.releaseClaim({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, {}), /execution_attempt_claim_credentials_required/);
  const reclaimed = await executionAttempts.acquireClaim({ organizationId: 'org-a', projectId: 'project-a', logicalOperationId: base.logicalOperationId }, {
    claimId: 'claim-c',
    claimedBy: 'worker-c',
    leaseDurationMs: 60000,
    claimedAt: '2000-01-01T00:00:00.000Z'
  });
  assert.equal(reclaimed.fencingToken, 4);
  assert.equal(await executionAttempts.heartbeat({ organizationId: 'org-a', projectId: 'project-a', attemptId: 'attempt-b' }, {
    claimId: 'claim-a',
    claimedBy: 'worker-a',
    fencingToken: claimedAgain.fencingToken,
    leaseDurationMs: 60000
  }), null);
  const failed = await executionAttempts.updateState({
    organizationId: 'org-a',
    projectId: 'project-a',
    attemptId: 'attempt-b',
    expectedAttemptVersion: reclaimed.attemptVersion,
    claimId: 'claim-c',
    claimedBy: 'worker-c',
    fencingToken: reclaimed.fencingToken,
    finalizedAt: '2026-10-14T00:02:30.000Z'
  }, {
    state: 'confirmed_failed',
    evidenceRefs: [evidenceFor({ ...base, attemptId: 'attempt-b', outcome: 'confirmed_failed', evidenceType: 'provider_failure_confirmation' })]
  });
  assert.equal(failed.state, 'confirmed_failed');
  const replacement = await executionAttempts.create({ ...base, attemptId: 'attempt-c', idempotencyKey: 'idem-c' });
  assert.equal(replacement.state, 'intent_recorded');
});

test('CSV execution attempt repository rejects identity mutation and terminal bypasses', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'digimind-execution-attempt-csv-'));
  const repository = new ExecutionAttemptRepository({ filePath: path.join(directory, 'execution-attempts.csv') });
  const base = {
    attemptId: 'csv-attempt-a',
    logicalOperationId: 'task:csv-task-a:external_api_action',
    organizationId: 'csv-org-a',
    projectId: 'csv-project-a',
    taskId: 'csv-task-a',
    operationType: 'external_api_action',
    idempotencyKey: 'csv-idem-a'
  };
  try {
    const created = await repository.create(base);
    await assert.rejects(() => repository.updateState({ organizationId: base.organizationId, projectId: base.projectId, attemptId: base.attemptId, expectedAttemptVersion: created.attemptVersion }, {
      state: 'dispatch_in_progress',
      patch: { projectId: 'csv-project-b' }
    }), /execution_attempt_identity_immutable/);
    await assert.rejects(() => repository.updateScoped({ organizationId: base.organizationId, projectId: base.projectId, attemptId: base.attemptId, expectedAttemptVersion: created.attemptVersion }, {
      logicalOperationId: 'task:other:external_api_action',
      attemptVersion: created.attemptVersion + 1
    }), /execution_attempt_identity_immutable/);
    const claimed = await repository.acquireClaim({ organizationId: base.organizationId, projectId: base.projectId, logicalOperationId: base.logicalOperationId }, {
      claimId: 'csv-claim-a',
      claimedBy: 'csv-worker',
      leaseExpiresAt: '2026-10-14T00:05:00.000Z',
      claimedAt: '2026-10-14T00:00:00.000Z'
    });
    await assert.rejects(() => repository.updateState({
      organizationId: base.organizationId,
      projectId: base.projectId,
      attemptId: base.attemptId,
      expectedAttemptVersion: claimed.attemptVersion,
      claimId: claimed.claimId,
      claimedBy: claimed.claimedBy,
      fencingToken: claimed.fencingToken,
      finalizedAt: '2026-10-14T00:01:00.000Z'
    }, { state: 'confirmed_failed' }), /terminal_execution_attempt_evidence_required/);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('migration runner applies pending migrations once and records metadata', async () => {
  const database = new FakeDatabase();
  const runner = new MigrationRunner({ database, migrations: [initialIndexesMigration] });
  const first = await runner.applyPending();
  const second = await runner.applyPending();

  assert.deepEqual(first.applied.map((migration) => migration.id), ['001-initial-indexes']);
  assert.deepEqual(second.skipped, ['001-initial-indexes']);
  assert.equal((await runner.listApplied()).length, 1);
});

test('migration import dry-run validates and detects conflicts without writes', async () => {
  const sourceRecords = [
    { id: 'project-a', organizationId: 'org-a', projectName: 'A', domain: 'a.example' },
    { id: 'project-a', organizationId: 'org-a', projectName: 'A duplicate', domain: 'a2.example' },
    { id: '', organizationId: 'org-a', projectName: 'Invalid', domain: 'invalid.example' }
  ];
  let writes = 0;
  const sourceProvider = { getRepository: () => ({ listProjects: async () => sourceRecords }) };
  const targetProvider = {
    getRepository: () => ({
      findById: async (id) => id === 'project-a' ? { id } : null,
      createProject: async () => { writes += 1; }
    })
  };
  const result = await new MigrationImportService({ sourceProvider, targetProvider, entityTypes: ['projects'] }).dryRun();
  const report = result.reports[0];

  assert.equal(result.dryRun, true);
  assert.equal(result.writesPerformed, 0);
  assert.equal(writes, 0);
  assert.equal(report.totalRead, 3);
  assert.equal(report.valid, 1);
  assert.equal(report.invalid, 1);
  assert.equal(report.conflicts, 1);
});
