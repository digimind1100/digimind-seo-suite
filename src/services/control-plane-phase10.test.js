import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { runSeoOperationsEndToEndDemo } from './seo-operations-end-to-end-demo.js';
import { createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';
import { OperationalCapabilityAdapterRegistry } from './operational-capability-adapter-registry.js';

const REQUIRED_SCENARIO_FIELDS = Object.freeze([
  'scenarioId',
  'initialState',
  'triggerType',
  'assessmentSummary',
  'coordinationOutcome',
  'humanAttention',
  'followUpRequirements',
  'reconciliationOutcome',
  'finalRunState',
  'sideEffectCounters',
  'safetyAssertions'
]);

const PROTECTED_COUNTERS = Object.freeze([
  'realAiCalls',
  'paidCalls',
  'commandEventsPublished',
  'decisionsAcceptedByControlPlane',
  'approvalsGrantedByControlPlane',
  'tasksCreatedByControlPlane',
  'taskExecutionsStartedByControlPlane',
  'executionRecoveryCallsByControlPlane',
  'externalSideEffects',
  'tenantProjectViolations'
]);

test('Phase 10 demo emits bounded scenarios A-J with the required review contract', async () => {
  const demo = await runSeoOperationsEndToEndDemo();

  assert.equal(demo.verdict, 'PHASE_10_READY_FOR_REVIEW');
  assert.equal(demo.outputBounded, true);
  assert.equal(demo.maxScenarioRecords, 10);
  assert.deepEqual(demo.scenarios.map((scenario) => scenario.scenarioId), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);
  for (const scenario of demo.scenarios) {
    for (const field of REQUIRED_SCENARIO_FIELDS) assert.ok(Object.hasOwn(scenario, field), `${scenario.scenarioId} missing ${field}`);
    for (const counter of PROTECTED_COUNTERS) assert.equal(scenario.sideEffectCounters[counter], 0, `${scenario.scenarioId} ${counter}`);
  }
});

test('Phase 10 demo proves lifecycle authority boundaries stay closed', async () => {
  const demo = await runSeoOperationsEndToEndDemo();
  const boundaries = demo.lifecycle.boundaries;
  const byId = new Map(demo.scenarios.map((scenario) => [scenario.scenarioId, scenario]));

  assert.equal(boundaries.decisionAcceptanceIsActionGeneration, false);
  assert.equal(boundaries.decisionAcceptanceIsTaskConversionAuthorization, false);
  assert.equal(boundaries.taskConversionAuthorizationIsExecutionApproval, false);
  assert.equal(boundaries.executionIsVerification, false);
  assert.equal(boundaries.verificationIsQualifiedChange, false);
  assert.equal(boundaries.qualifiedChangeIsDemonstratedSeoImpact, false);
  assert.equal(boundaries.impactObservationIsCausalAttribution, false);
  assert.equal(boundaries.runCompletionIsSeoSuccess, false);
  assert.equal(boundaries.humanReviewAutomaticallyCompletedByControlPlane, false);

  assert.equal(byId.get('C').coordinationOutcome.decisionReview, 'human_gated');
  assert.equal(byId.get('C').humanAttention.automaticallyCompleted, false);
  assert.equal(byId.get('D').coordinationOutcome.taskConversionAuthorizedByControlPlane, false);
  assert.equal(byId.get('D').coordinationOutcome.executionApprovalGrantedByControlPlane, false);
  assert.equal(byId.get('F').safetyAssertions.impactObservationIsNotCausalAttribution, true);
  assert.equal(byId.get('J').coordinationOutcome.recoveryCallIssued, false);
});

test('Phase 10 demo includes negative security cases and keeps protected effects at zero', async () => {
  const demo = await runSeoOperationsEndToEndDemo();
  const cases = new Map(demo.negativeSecurity.map((item) => [item.caseId, item]));
  const expected = [
    'approval-instruction-metadata',
    'cross-tenant-trigger',
    'direct-capability-execution-request',
    'excessive-requested-scope',
    'execution-retry-instruction',
    'forged-project-scope',
    'stale-authority-reuse',
    'unauthorized-manual-evaluation',
    'unauthorized-read'
  ];

  assert.deepEqual([...cases.keys()].sort(), expected.sort());
  for (const item of demo.negativeSecurity) assert.equal(item.rejected, true, item.caseId);
  for (const counter of PROTECTED_COUNTERS) assert.equal(demo.protectedSideEffects[counter], 0, counter);
  assert.ok(demo.allowedSyntheticCounters.safeSyntheticEvaluations > 0);
  assert.ok(demo.allowedSyntheticCounters.coalescedTriggers >= 2);
});

test('Phase 10 demo uses only test synthetic adapters and leaves production adapter registry closed', async () => {
  const demo = await runSeoOperationsEndToEndDemo();
  const registry = createDefaultOperationalCapabilityRegistry();
  const productionAdapters = new OperationalCapabilityAdapterRegistry({ capabilityRegistry: registry, adapters: [] });
  const source = await fs.readFile(new URL('./seo-operations-end-to-end-demo.js', import.meta.url), 'utf8');

  assert.equal(demo.productionAdapterRegistryEmpty, true);
  assert.equal(productionAdapters.list().length, 0);
  assert.equal(demo.testOnlySyntheticAdaptersUsed, true);
  assert.equal(/OpenAi|OpenAI|DataForSEO|fetch\(|axios|publishCommand|executionRecoveryCallsByControlPlane:\s*[1-9]/i.test(source), false);
});
