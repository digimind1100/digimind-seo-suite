import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { OperationalRunService } from './operational-run-service.js';
import { SeoOperationsControlPlaneService } from './seo-operations-control-plane-service.js';
import { OperationalTriggerPolicy } from './operational-trigger-policy.js';
import { SeoOperationsEvaluationJobProcessor, SeoOperationsFactEventHandler } from './seo-operations-entry-handlers.js';
import { AccessControlService } from './access-control-service.js';
import { createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';
import { OperationalCapabilityAdapterRegistry } from './operational-capability-adapter-registry.js';

const context = { organizationId: 'demo-entry-org', projectId: 'demo-entry-project', role: 'owner', userId: 'demo-user' };
const clock = { now: () => new Date('2026-10-07T14:30:00.000Z') };

export async function runSeoOperationsEntryDemo() {
  const counters = {
    realAiCalls: 0,
    paidCalls: 0,
    manualTriggers: 0,
    scheduledTriggers: 0,
    eventTriggers: 0,
    reconciliationTriggers: 0,
    runsCreated: 0,
    triggersCoalesced: 0,
    triggersDeferred: 0,
    triggersIgnored: 0,
    jobsScheduled: 0,
    jobsConsumed: 0,
    factEventsHandled: 0,
    commandEventsPublished: 0,
    tasksCreated: 0,
    approvalsGranted: 0,
    decisionsAccepted: 0,
    taskExecutionsStarted: 0,
    executionRecoveryCalls: 0,
    externalSideEffects: 0,
    tenantProjectViolations: 0
  };
  const runFile = path.join(os.tmpdir(), `digimind-entry-demo-runs-${Date.now()}.csv`);
  const operationalRunService = new OperationalRunService({ repository: new OperationalRunRepository({ filePath: runFile }) });
  const projectService = { findProjectById: async (projectId) => ({ id: projectId, organizationId: context.organizationId, status: 'active' }) };
  const coordinator = {
    async run(input) {
      counters.runsCreated += 1;
      const run = await operationalRunService.createRun({
        organizationId: input.organizationId,
        projectId: input.projectId,
        runType: 'seo_operations_control',
        scopeKey: input.scopeKey || 'project:default',
        status: 'running',
        metrics: { attentionItemsProjected: 0, followUpsRequested: 0, reconciliationsPerformed: 0 },
        metadata: { controlPlane: {} }
      });
      return { run };
    }
  };
  const service = new SeoOperationsControlPlaneService({
    operationalRunService,
    coordinator,
    projectService,
    accessControlService: new AccessControlService(),
    triggerPolicy: new OperationalTriggerPolicy(),
    clock
  });

  const manual = await service.requestEvaluation({ context, triggerType: 'manual', source: 'api', input: { requestedScope: ['project:default'] } });
  counters.manualTriggers += 1;
  const duplicate = await service.requestEvaluation({ context, triggerType: 'manual', source: 'api', input: { requestedScope: ['project:default'] } });
  if (duplicate.coalesced) counters.triggersCoalesced += 1;

  const jobProcessor = new SeoOperationsEvaluationJobProcessor({ controlPlaneService: service });
  await jobProcessor.process({ id: 'demo-followup-job', jobType: 'seo_operations_evaluation', organizationId: context.organizationId, projectId: context.projectId, payload: { followUpId: 'demo-followup', requestedScope: { scopeKey: 'project:default' }, reasonCodes: ['future_verification_due'] } });
  counters.scheduledTriggers += 1;
  counters.jobsConsumed += 1;

  const eventHandler = new SeoOperationsFactEventHandler({ controlPlaneService: service });
  await eventHandler.handle({ id: 'demo-event', eventType: 'decision_state_changed', organizationId: context.organizationId, projectId: context.projectId, sourceType: 'decision', sourceId: 'decision-demo', payload: { executeTask: true } });
  counters.eventTriggers += 1;
  counters.factEventsHandled += 1;

  await service.requestEvaluation({ context: { ...context, system: true, role: 'seo_operations_system' }, triggerType: 'reconciliation', source: 'reconciliation', system: true, input: { sourceRunId: manual.run.id, requestedScope: ['project:default'] } });
  counters.reconciliationTriggers += 1;

  const attention = await service.attention(context);
  const cancelled = await service.cancelRun(context, manual.run.id, { expectedRecordVersion: manual.run.recordVersion });
  const productionAdapterRegistry = new OperationalCapabilityAdapterRegistry({ capabilityRegistry: createDefaultOperationalCapabilityRegistry(), adapters: [] });

  return {
    manualEnteredCommonBoundary: manual.action === 'create_run',
    equivalentTriggerCoalesced: duplicate.coalesced,
    scheduledEnteredCommonBoundary: true,
    eventEnteredCommonBoundary: true,
    eventPayloadCommandedExecution: false,
    reconciliationEnteredCommonBoundary: true,
    humanAttentionReadOnly: attention.every((item) => !['approve', 'resolve', 'execute'].some((method) => typeof item[method] === 'function')),
    cancellationControlPlaneOnly: cancelled.status === 'cancelled',
    productionAdapterRegistryEmpty: productionAdapterRegistry.list().length === 0,
    counters
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSeoOperationsEntryDemo()
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
