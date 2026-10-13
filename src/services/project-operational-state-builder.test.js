import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createSourceSummary } from '../models/project-operational-state.js';
import { ProjectOperationalStateBuilder, listProjectOperationalStateDomains } from './project-operational-state-builder.js';

const context = { organizationId: 'org-a', projectId: 'project-a' };
const clockA = { now: () => new Date('2026-10-07T10:00:00.000Z') };
const clockB = { now: () => new Date('2026-10-07T11:00:00.000Z') };

function source(domains, counters, name) {
  return {
    async read(readContext) {
      counters[name] = (counters[name] || 0) + 1;
      assert.deepEqual(readContext, context);
      return typeof domains === 'function' ? domains() : domains;
    }
  };
}

function summary(items, capturedAt = '2026-10-07T10:00:00.000Z', extra = {}) {
  return createSourceSummary({
    availability: 'available',
    count: items.length,
    countsByStatus: items.reduce((acc, item) => {
      acc[item.status || 'unknown'] = (acc[item.status || 'unknown'] || 0) + 1;
      return acc;
    }, {}),
    refs: items.map((item) => ({ ...item, organizationId: context.organizationId, projectId: context.projectId })),
    refsTruncated: false,
    latestObservedAt: items[0]?.observedAt || null,
    freshness: { state: items.length ? 'fresh' : 'unknown', evaluatedAt: capturedAt },
    ...extra
  });
}

function sources(overrides = {}, counters = {}) {
  const base = {
    project: source({ projectState: summary([{ id: 'project-a', type: 'project', status: 'active', observedAt: '2026-10-07T09:00:00.000Z' }]) }, counters, 'project'),
    evidence: source({ evidenceState: summary([{ id: 'kw-1', type: 'keyword', status: 'observed', observedAt: '2026-10-07T08:00:00.000Z' }]) }, counters, 'evidence'),
    opportunity: source({ opportunityState: summary([{ id: 'opp-1', type: 'opportunity', status: 'open', observedAt: '2026-10-07T08:10:00.000Z' }]) }, counters, 'opportunity'),
    strategy: source({ strategyState: summary([{ id: 'strategy-1', type: 'strategy', status: 'active', observedAt: '2026-10-07T08:20:00.000Z' }], undefined, { exists: true }) }, counters, 'strategy'),
    ai: source({ aiState: summary([{ id: 'ai-1', type: 'ai_result', status: 'grounded', observedAt: '2026-10-07T08:30:00.000Z' }], undefined, { providerCallsStarted: 0, generationRequested: false }) }, counters, 'ai'),
    decisionAction: source({
      decisionState: summary([{ id: 'decision-1', type: 'decision', status: 'accepted', observedAt: '2026-10-07T08:40:00.000Z' }]),
      actionState: summary([{ id: 'action-1', type: 'action', status: 'queued', observedAt: '2026-10-07T08:50:00.000Z' }]),
      verificationState: summary([{ id: 'verification-1', type: 'verification', status: 'complete', observedAt: '2026-10-07T09:00:00.000Z' }])
    }, counters, 'decisionAction'),
    execution: source({
      taskState: summary([{ id: 'task-1', type: 'task', status: 'completed', observedAt: '2026-10-07T09:10:00.000Z' }]),
      approvalState: summary([{ id: 'approval-1', type: 'approval', status: 'approved', observedAt: '2026-10-07T09:20:00.000Z' }]),
      executionState: summary([{ id: 'execution-1', type: 'execution', status: 'completed', observedAt: '2026-10-07T09:30:00.000Z' }])
    }, counters, 'execution'),
    outcome: source({
      changeState: summary([{ id: 'change-1', type: 'change', status: 'observed', observedAt: '2026-10-07T09:40:00.000Z' }]),
      impactState: summary([{ id: 'impact-1', type: 'impact', status: 'not_established', observedAt: '2026-10-07T09:50:00.000Z' }]),
      learningState: summary([{ id: 'learning-1', type: 'learning', status: 'candidate', observedAt: '2026-10-07T09:55:00.000Z' }])
    }, counters, 'outcome')
  };
  return { ...base, ...overrides };
}

test('ProjectOperationalStateBuilder returns every read domain with bounded references and no full records', async () => {
  const many = Array.from({ length: 7 }, (_, index) => ({ id: `opp-${index}`, type: 'opportunity', status: 'open', observedAt: `2026-10-07T08:1${index}:00.000Z`, description: 'large raw field must not be copied' }));
  const builder = new ProjectOperationalStateBuilder({
    clock: clockA,
    sources: sources({
      opportunity: source({ opportunityState: summary(many, undefined, { refsTruncated: true }) }, {}, 'opportunity')
    }),
    policy: { maxRefsPerDomain: 5 }
  });
  const state = await builder.build(context);

  assert.deepEqual(listProjectOperationalStateDomains().sort(), [
    'actionState', 'aiState', 'approvalState', 'changeState', 'decisionState', 'evidenceState', 'executionState',
    'impactState', 'learningState', 'opportunityState', 'projectState', 'strategyState', 'taskState', 'verificationState'
  ].sort());
  assert.equal(state.schema, 'project-operational-state:v1');
  assert.equal(state.capturedAt, '2026-10-07T10:00:00.000Z');
  assert.equal(state.opportunityState.refs.length, 5);
  assert.equal(state.opportunityState.refsTruncated, true);
  assert.equal('description' in state.opportunityState.refs[0], false);
  assert.equal(state.aiState.providerCallsStarted, 0);
  assert.equal(state.aiState.generationRequested, false);
});

test('ProjectOperationalStateBuilder computes deterministic versions independent of capture time', async () => {
  const first = await new ProjectOperationalStateBuilder({ clock: clockA, sources: sources() }).build(context);
  const second = await new ProjectOperationalStateBuilder({ clock: clockB, sources: sources() }).build(context);
  const changed = await new ProjectOperationalStateBuilder({
    clock: clockB,
    sources: sources({ task: undefined, execution: source({
      taskState: summary([{ id: 'task-2', type: 'task', status: 'pending', observedAt: '2026-10-07T09:10:00.000Z' }]),
      approvalState: summary([]),
      executionState: summary([])
    }, {}, 'execution') })
  }).build(context);

  assert.notEqual(first.capturedAt, second.capturedAt);
  assert.equal(first.stateVersion, second.stateVersion);
  assert.notEqual(first.stateVersion, changed.stateVersion);
  assert.equal(changed.operationalHealth, 'attention');
});

test('ProjectOperationalStateBuilder distinguishes missing, unavailable, and zero-count sources', async () => {
  const builder = new ProjectOperationalStateBuilder({
    clock: clockA,
    sources: sources({
      evidence: undefined,
      strategy: source({ strategyState: summary([]) }, {}, 'strategy'),
      ai: { async read() { throw new Error('read model offline'); } }
    })
  });
  const state = await builder.build(context);

  assert.equal(state.evidenceState.availability, 'unknown');
  assert.equal(state.evidenceState.count, null);
  assert.equal(state.strategyState.availability, 'available');
  assert.equal(state.strategyState.count, 0);
  assert.equal(state.aiState.availability, 'unavailable');
  assert.equal(state.unavailableSources.includes('aiState'), true);
  assert.equal(state.operationalHealth, 'degraded');
});

test('ProjectOperationalStateBuilder fails closed on tenant and project scope mismatches', async () => {
  await assert.rejects(() => new ProjectOperationalStateBuilder({
    clock: clockA,
    sources: sources({
      evidence: source({
        evidenceState: createSourceSummary({
          availability: 'available',
          count: 1,
          refs: [{ id: 'kw-cross', organizationId: 'org-b', projectId: 'project-a' }],
          freshness: { state: 'fresh', evaluatedAt: '2026-10-07T10:00:00.000Z' }
        })
      }, {}, 'evidence')
    })
  }).build(context), /tenant_scope_violation/);

  await assert.rejects(() => new ProjectOperationalStateBuilder({
    clock: clockA,
    sources: sources({
      execution: source({
        taskState: createSourceSummary({
          availability: 'available',
          count: 1,
          refs: [{ id: 'task-cross', organizationId: 'org-a', projectId: 'project-b' }],
          freshness: { state: 'fresh', evaluatedAt: '2026-10-07T10:00:00.000Z' }
        }),
        approvalState: summary([]),
        executionState: summary([])
      }, {}, 'execution')
    })
  }).build(context), /project_scope_violation/);
});

test('ProjectOperationalStateBuilder remains read-only and does not introduce forbidden Phase 2 surfaces', async () => {
  const counters = {};
  const state = await new ProjectOperationalStateBuilder({ clock: clockA, sources: sources({}, counters) }).build(context);
  const builderSource = await fs.readFile(new URL('./project-operational-state-builder.js', import.meta.url), 'utf8');
  const modelSource = await fs.readFile(new URL('../models/project-operational-state.js', import.meta.url), 'utf8');
  const serviceDir = path.dirname(fileURLToPath(new URL('./project-operational-state-builder.js', import.meta.url)));
  const entries = await fs.readdir(serviceDir);

  assert.deepEqual(counters, { project: 1, evidence: 1, opportunity: 1, strategy: 1, ai: 1, decisionAction: 1, execution: 1, outcome: 1 });
  assert.equal(state.projectState.availability, 'available');
  assert.equal(/ProjectOperationalStateRepository|createTask|approveRequest|executeTask|startRun|createRun|OpenAi|DataForSEO|fetch\(|axios/i.test(builderSource), false);
  assert.equal(/operational_health_score|ResumeBuilder\.pk|assessmentNeed|needDetection/i.test(`${builderSource}\n${modelSource}`), false);
  assert.equal(entries.some((entry) => /project-operational-state-repository/i.test(entry)), false);
});
