import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { AccessControlService } from './access-control-service.js';
import { SeoOperationsReadModelService } from './seo-operations-read-model-service.js';
import { createDemoApiFixture, DEMO_IDS } from '../api/fixtures/demo-api-fixtures.js';
import { apiRequest, startTestServer } from '../api/test-client.js';

const context = { organizationId: 'org-9', projectId: 'project-9', role: 'owner', userId: 'user-9' };
const now = '2026-10-08T15:00:00.000Z';
const clock = { now: () => new Date(now) };

function state(overrides = {}) {
  return {
    organizationId: context.organizationId,
    projectId: context.projectId,
    capturedAt: now,
    stateVersion: 'state-9',
    operationalHealth: 'attention',
    sourceFreshness: {
      projectState: { state: 'fresh' },
      evidenceState: { state: 'unknown' },
      approvalState: { state: 'fresh' },
      impactState: { state: 'stale' }
    },
    unavailableSources: ['evidenceState'],
    projectState: { availability: 'available', status: 'active', count: 1, freshness: { state: 'fresh', observedAt: now } },
    evidenceState: { availability: 'unavailable', count: null, reasonCodes: ['source_unavailable'], freshness: { state: 'unknown' } },
    approvalState: { availability: 'available', count: 1, freshness: { state: 'fresh', observedAt: now } },
    impactState: { availability: 'available', count: 1, freshness: { state: 'stale', observedAt: '2026-10-01T00:00:00.000Z' } },
    ...overrides
  };
}

function assessment(overrides = {}) {
  return {
    organizationId: context.organizationId,
    projectId: context.projectId,
    assessmentId: 'assessment-9',
    stateVersion: 'state-9',
    stateCapturedAt: now,
    assessedAt: now,
    humanAttention: [
      { needId: 'need-human', needType: 'decision_human_review', sourceDomain: 'decisionState', sourceRefs: [{ id: 'decision-1', type: 'decision', organizationId: context.organizationId, projectId: context.projectId }], classification: 'human_attention', reasonCodes: ['decision_review_required'] }
    ],
    blocked: [{ needId: 'need-blocked', needType: 'action_generation', sourceDomain: 'actionState', sourceRefs: [], classification: 'blocked', reasonCodes: ['blocked'] }],
    deferred: [],
    followUpRequired: [{ needId: 'need-reconcile', needType: 'operational_reconciliation', sourceDomain: 'coordination', sourceRefs: [], classification: 'follow_up_required', reasonCodes: ['uncertain_dispatch'] }],
    workNow: [],
    alreadyInProgress: [],
    noActionNeeded: [],
    ...overrides
  };
}

function readModelRuntime(overrides = {}) {
  const counters = { projectReads: 0, stateReads: 0, mutations: 0, aiCalls: 0 };
  const projectService = {
    async findProjectById(projectId) {
      counters.projectReads += 1;
      return { id: projectId, organizationId: context.organizationId, status: 'active' };
    }
  };
  const service = new SeoOperationsReadModelService({
    projectService,
    accessControlService: new AccessControlService(),
    stateBuilder: {
      async build() {
        counters.stateReads += 1;
        return state(overrides.state);
      }
    },
    assessmentService: { assess: () => assessment(overrides.assessment) },
    operationalRunService: {
      async listRuns() {
        return [
          { id: 'run-old', organizationId: context.organizationId, projectId: context.projectId, runType: 'seo_operations_control', status: 'completed', stages: {}, warnings: [], errors: [], metadata: {}, createdAt: '2026-10-07T00:00:00.000Z', updatedAt: '2026-10-07T00:00:00.000Z' },
          { id: 'run-active', organizationId: context.organizationId, projectId: context.projectId, runType: 'seo_operations_control', status: 'running', stages: { observe: { stage: 'observe', status: 'completed' } }, warnings: ['w1'], errors: [], metadata: { controlPlane: { reconciliationSummaries: [{ id: 'reconcile-1', state: 'still_uncertain' }] } }, createdAt: '2026-10-08T10:00:00.000Z', updatedAt: '2026-10-08T11:00:00.000Z' }
        ];
      }
    },
    jobService: {
      async listJobs() {
        return { jobs: [{ id: 'job-1', organizationId: context.organizationId, projectId: context.projectId, jobType: 'seo_operations_evaluation', status: 'scheduled', scheduledFor: '2026-10-09T00:00:00.000Z', payload: { followUpType: 'future_verification', reasonCodes: ['future_verification_due'], sourceRunId: 'run-active' }, createdAt: now, updatedAt: now }] };
      }
    },
    approvalService: {
      async listApprovalRequests() {
        return { requests: [{ id: 'approval-1', organizationId: context.organizationId, projectId: context.projectId, status: 'pending', actionType: 'external_api_action', requiredPermission: 'approve_outreach', title: 'Approval', createdAt: now, updatedAt: now }] };
      },
      async approveRequest() { counters.mutations += 1; }
    },
    decisionActionService: {
      async listDecisions() {
        return { decisions: [
          { id: 'decision-2', organizationId: context.organizationId, projectId: context.projectId, title: 'Second', status: 'under_review', decisionType: 'action_proposal', rationale: { deterministicReasons: ['needs_review'] }, provenance: {}, evidenceState: { sufficiency: 'partial' }, createdAt: '2026-10-08T10:00:00.000Z', updatedAt: '2026-10-08T10:00:00.000Z' },
          { id: 'decision-1', organizationId: context.organizationId, projectId: context.projectId, title: 'First', status: 'proposed', decisionType: 'action_proposal', rationale: { deterministicReasons: ['needs_review'] }, provenance: { evidenceReferences: [{ id: 'evidence-1', type: 'technical_issue', organizationId: context.organizationId, projectId: context.projectId }] }, evidenceState: { sufficiency: 'sufficient' }, createdAt: '2026-10-08T12:00:00.000Z', updatedAt: '2026-10-08T12:00:00.000Z' },
          { id: 'decision-done', organizationId: context.organizationId, projectId: context.projectId, title: 'Done', status: 'completed', decisionType: 'action_proposal', rationale: {}, provenance: {}, evidenceState: {}, createdAt: now, updatedAt: now }
        ] };
      },
      async listActionCandidates() {
        return { actionCandidates: [{ id: 'action-1', organizationId: context.organizationId, projectId: context.projectId, decisionId: 'decision-1', title: 'Action', lifecycleState: 'ready_for_task', freshness: 'current', actionType: 'technical_fix', evidenceReferences: [], createdAt: now, updatedAt: now }] };
      },
      async listProgressionAssessments() {
        return { assessments: [{ id: 'assessment-action-1', organizationId: context.organizationId, projectId: context.projectId, actionCandidateId: 'action-1', blockers: [{ code: 'decision_not_accepted' }], warnings: [], evaluatedAt: now }] };
      },
      async listVerificationPlans() {
        return { verificationPlans: [{ id: 'plan-1', organizationId: context.organizationId, projectId: context.projectId, actionCandidateId: 'action-1', status: 'active', observationWindow: { dueAt: '2026-10-10' }, createdAt: now, updatedAt: now }] };
      },
      async listVerifications() {
        return { verifications: [{ id: 'verification-1', organizationId: context.organizationId, projectId: context.projectId, actionCandidateId: 'action-1', verificationPlanId: 'plan-2', status: 'inconclusive', observations: [{ id: 'finding-1', type: 'finding' }], createdAt: now, updatedAt: now }] };
      },
      async acceptDecision() { counters.mutations += 1; },
      async convertActionToTask() { counters.mutations += 1; }
    },
    impactService: {
      async listObservations() {
        return [
          { id: 'impact-1', organizationId: context.organizationId, projectId: context.projectId, changeId: 'change-1', status: 'waiting_for_data', evidenceStatus: 'immature', impactDirection: 'unknown', temporalAssociation: 'unknown', causalAttribution: 'not_established', observedAt: now, createdAt: now, updatedAt: now },
          { id: 'impact-done', organizationId: context.organizationId, projectId: context.projectId, changeId: 'change-2', status: 'completed', evidenceStatus: 'available', impactDirection: 'positive', temporalAssociation: 'present', causalAttribution: 'not_established', observedAt: now, createdAt: now, updatedAt: now }
        ];
      }
    },
    clock,
    policy: { maxQueueItems: 1, maxRuns: 2, maxRefs: 1, maxWarnings: 1, maxErrors: 1, staleAfterHours: 24 },
    ...overrides.service
  });
  return { service, counters, projectService };
}

test('Operations read models map authoritative services into bounded stable queues without mutations', async () => {
  const { service, counters } = readModelRuntime();

  const decisions = await service.decisionReviewQueue(context);
  const actions = await service.actionReviewQueue(context);
  const approvals = await service.approvalAttentionQueue(context);
  const verifications = await service.verificationQueue(context);
  const impacts = await service.impactObservationQueue(context);

  assert.deepEqual(decisions.items.map((item) => item.id), ['decision-1']);
  assert.equal(decisions.page.hasMore, true);
  assert.equal(decisions.items[0].sourceReferences.length, 1);
  assert.equal(actions.items[0].taskConversionAuthorized, false);
  assert.equal(actions.items[0].executionApprovalGranted, false);
  assert.equal(actions.items[0].blockers[0].code, 'decision_not_accepted');
  assert.equal(approvals.items[0].mutationAvailableHere, false);
  assert.equal(verifications.items.length, 1);
  assert.equal(impacts.items[0].causationClaimed, false);
  assert.equal(impacts.items[0].causalAttribution, 'not_established');
  assert.equal(counters.mutations, 0);
  assert.equal(counters.aiCalls, 0);
});

test('Operations overview and health distinguish unavailable, unknown, stale, human-gated, and operational failure from SEO success', async () => {
  const { service } = readModelRuntime();
  const overview = await service.operationsOverview(context);
  const health = await service.operationalHealthView(context);

  assert.equal(overview.projectEligibility.state, 'eligible');
  assert.equal(overview.sourceStates.evidenceState.availability, 'unavailable');
  assert.equal(overview.sourceStates.evidenceState.count, null);
  assert.equal(overview.attentionCounts.humanAttention, 1);
  assert.equal(overview.pendingFollowUps.count, 1);
  assert.equal(overview.reconciliationNeeds.count, 2);
  assert.equal(overview.seoPerformanceSuccessImplied, false);
  assert.equal(health.healthIsSeoPerformance, false);
  assert.deepEqual(health.unavailableSources, ['evidenceState']);
  assert.ok(health.staleSources.includes('impactState'));
  assert.equal(health.coordinationHealth.humanGated, true);
});

test('Read-model authorization happens before operational reads and cross-scope results fail closed', async () => {
  const denied = readModelRuntime();
  await assert.rejects(() => denied.service.operationsOverview({ ...context, role: 'guest' }), /forbidden/);
  assert.equal(denied.counters.stateReads, 0);

  const cross = readModelRuntime({
    service: {
      decisionActionService: {
        async listDecisions() {
          return { decisions: [{ id: 'cross', organizationId: 'other-org', projectId: context.projectId, status: 'proposed' }] };
        }
      }
    }
  });
  await assert.rejects(() => cross.service.decisionReviewQueue(context), /tenant_scope_violation/);
});

test('Read-model architecture is read-only and service-bound', async () => {
  const source = await fs.readFile(new URL('./seo-operations-read-model-service.js', import.meta.url), 'utf8');
  assert.equal(/Repository|repository|approveRequest|acceptDecision|convertActionToTask|executeTask|OpenAi|DataForSEO|fetch\(|axios|publishCommand/i.test(source), false);
  assert.equal(/seoPerformanceSuccessImplied:\s*false|healthIsSeoPerformance:\s*false/.test(source), true);
});

test('SEO operations Control Center API exposes GET-only queues through the existing app', async (t) => {
  const fixture = await createDemoApiFixture();
  const server = await startTestServer(fixture.app);
  t.after(async () => {
    await server.close();
  });

  const health = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/health`, { userId: DEMO_IDS.userOwnerA });
  const decisions = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/queues/decisions?limit=2`, { userId: DEMO_IDS.userOwnerA });
  const viewerAllowed = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/seo-operations/queues/actions`, { userId: DEMO_IDS.userViewerB });
  const commandMissing = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo-operations/queues/actions/execute`, { method: 'POST', userId: DEMO_IDS.userOwnerA, body: {} });

  assert.equal(health.status, 200);
  assert.equal(health.body.data.healthIsSeoPerformance, false);
  assert.equal(decisions.status, 200);
  assert.equal(Array.isArray(decisions.body.data), true);
  assert.equal(viewerAllowed.status, 200);
  assert.equal(commandMissing.status, 404);
});
