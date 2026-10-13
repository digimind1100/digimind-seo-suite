import { createOperationalTrigger, summarizeOperationalTrigger } from '../models/operational-trigger.js';
import { ControlPlaneCoordinator } from './control-plane-coordinator.js';
import { HumanAttentionProjectionService } from './human-attention-projection-service.js';
import { OperationalRunService } from './operational-run-service.js';
import { OperationalTriggerPolicy } from './operational-trigger-policy.js';

export const DEFAULT_SEO_OPERATIONS_ENTRY_POLICY = Object.freeze({
  maxRequestedScopes: 3,
  maxTriggerReasonCodes: 10,
  maxTriggerMetadataEntries: 10,
  maxRunsPerResponse: 50,
  maxWarningsPerRun: 10,
  maxErrorsPerRun: 5,
  maxAttentionItemsPerResponse: 50
});

export const SEO_OPERATIONS_SYSTEM_ACTOR = Object.freeze({
  actorType: 'system',
  role: 'seo_operations_system',
  permissions: ['seo_operations.run']
});

export class SeoOperationsControlPlaneService {
  constructor({
    operationalRunService = new OperationalRunService(),
    coordinator,
    stateBuilder,
    assessmentService,
    attentionProjectionService,
    projectService,
    accessControlService,
    triggerPolicy = new OperationalTriggerPolicy(),
    entryPolicy = DEFAULT_SEO_OPERATIONS_ENTRY_POLICY,
    atomicRunClaimEnabled = !coordinator,
    clock = { now: () => new Date() }
  } = {}) {
    this.operationalRunService = operationalRunService;
    this.coordinator = coordinator || new ControlPlaneCoordinator({ operationalRunService, stateBuilder, assessmentService, projectService, clock });
    this.stateBuilder = stateBuilder;
    this.assessmentService = assessmentService;
    this.attentionProjectionService = attentionProjectionService || new HumanAttentionProjectionService({ clock });
    this.projectService = projectService;
    this.accessControlService = accessControlService;
    this.triggerPolicy = triggerPolicy;
    this.entryPolicy = entryPolicy;
    this.atomicRunClaimEnabled = atomicRunClaimEnabled;
    this.clock = clock;
  }

  async requestEvaluation({ context, triggerType = 'manual', source = 'api', input = {}, system = false } = {}) {
    this.authorizeEntry(context, system);
    await this.assertProjectScope(context);
    const trigger = createOperationalTrigger({
      organizationId: context.organizationId,
      projectId: context.projectId,
      triggerType,
      source,
      sourceEventId: input.sourceEventId,
      sourceJobId: input.sourceJobId,
      sourceRunId: input.sourceRunId,
      sourceFollowUpId: input.sourceFollowUpId,
      requestedScope: input.requestedScope || ['project:default'],
      reasonCodes: input.reason ? [input.reason] : input.reasonCodes || [],
      occurredAt: input.occurredAt,
      requestedAt: toIso(this.clock.now()),
      correlationId: input.correlationId,
      metadata: input.metadata || {},
      policy: {
        maxRequestedScopes: this.entryPolicy.maxRequestedScopes,
        maxReasonCodes: this.entryPolicy.maxTriggerReasonCodes,
        maxMetadataEntries: this.entryPolicy.maxTriggerMetadataEntries
      }
    });
    const scopeKey = trigger.requestedScope[0] || 'project:default';
    const activeRun = await this.operationalRunService.repository.findActiveEquivalent({
      organizationId: trigger.organizationId,
      projectId: trigger.projectId,
      runType: 'seo_operations_control',
      scopeKey
    });
    const project = this.projectService?.findProjectById ? await this.projectService.findProjectById(context.projectId) : null;
    const policy = this.triggerPolicy.evaluate({ trigger, project, activeRun, now: this.clock.now() });
    if (policy.action === 'create_run') {
      if (!this.atomicRunClaimEnabled) {
        const result = await this.coordinator.run({ organizationId: context.organizationId, projectId: context.projectId, scopeKey });
        return { accepted: true, action: 'create_run', trigger: summarizeOperationalTrigger(trigger), run: serializeSeoOperationsRun(result.run, this.entryPolicy), coalesced: false, reasonCodes: policy.reasonCodes };
      }
      const claimed = await this.operationalRunService.createOrFindActiveRun({
        organizationId: context.organizationId,
        projectId: context.projectId,
        runType: 'seo_operations_control',
        scopeKey,
        metadata: { trigger: summarizeOperationalTrigger(trigger) }
      });
      if (claimed.coalesced) {
        return { accepted: true, action: 'coalesce', trigger: summarizeOperationalTrigger(trigger), run: serializeSeoOperationsRun(claimed.run, this.entryPolicy), coalesced: true, reasonCodes: ['active_run_exists'] };
      }
      const result = await this.coordinator.run({ organizationId: context.organizationId, projectId: context.projectId, operationalRunId: claimed.run.id, scopeKey });
      return { accepted: true, action: 'create_run', trigger: summarizeOperationalTrigger(trigger), run: serializeSeoOperationsRun(result.run, this.entryPolicy), coalesced: false, reasonCodes: policy.reasonCodes };
    }
    return {
      accepted: policy.action !== 'ignore',
      action: policy.action,
      trigger: summarizeOperationalTrigger(trigger),
      run: policy.run ? serializeSeoOperationsRun(policy.run, this.entryPolicy) : null,
      coalesced: policy.action === 'coalesce',
      reasonCodes: policy.reasonCodes
    };
  }

  async listRuns(context, filters = {}) {
    this.authorizeRead(context);
    await this.assertProjectScope(context);
    const runs = await this.operationalRunService.repository.list({
      organizationId: context.organizationId,
      projectId: context.projectId,
      runType: 'seo_operations_control',
      ...filters
    });
    return runs
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, this.entryPolicy.maxRunsPerResponse)
      .map((run) => serializeSeoOperationsRun(run, this.entryPolicy));
  }

  async getRun(context, runId) {
    this.authorizeRead(context);
    await this.assertProjectScope(context);
    const run = await this.operationalRunService.repository.findById({ organizationId: context.organizationId, projectId: context.projectId, runId });
    if (!run || run.runType !== 'seo_operations_control') return null;
    return serializeSeoOperationsRun(run, this.entryPolicy);
  }

  async overview(context) {
    this.authorizeRead(context);
    await this.assertProjectScope(context);
    const runs = await this.listRuns(context);
    const latest = runs[0] || null;
    return {
      organizationId: context.organizationId,
      projectId: context.projectId,
      latestRun: latest,
      counts: {
        runs: runs.length,
        attention: latest?.metrics?.attentionItemsProjected || 0,
        followUps: latest?.metrics?.followUpsRequested || 0,
        reconciliations: latest?.metrics?.reconciliationsPerformed || 0,
        blocked: latest?.metrics?.blockedCount || 0,
        deferred: latest?.metrics?.deferredCount || 0
      },
      health: latest?.status === 'failed' ? 'attention' : 'healthy'
    };
  }

  async attention(context) {
    this.authorizeRead(context);
    await this.assertProjectScope(context);
    if (!this.stateBuilder || !this.assessmentService) return [];
    const state = await this.stateBuilder.build(context);
    const assessment = this.assessmentService.assess(state);
    const projection = this.attentionProjectionService.project({ context, assessment, results: [] });
    return projection.items.slice(0, this.entryPolicy.maxAttentionItemsPerResponse).map(serializeSeoOperationsAttentionItem);
  }

  async cancelRun(context, runId, { expectedRecordVersion } = {}) {
    this.authorizeRun(context);
    await this.assertProjectScope(context);
    const run = await this.operationalRunService.repository.findById({ organizationId: context.organizationId, projectId: context.projectId, runId });
    if (!run || run.runType !== 'seo_operations_control') return null;
    return serializeSeoOperationsRun(await this.operationalRunService.cancelRun({ organizationId: context.organizationId, projectId: context.projectId, runId, expectedRecordVersion }), this.entryPolicy);
  }

  authorizeEntry(context, system = false) {
    if (system) return true;
    this.authorizeRun(context);
    return true;
  }

  authorizeRun(context = {}) {
    if (!context.organizationId || !context.projectId) throw new Error('tenant_context_required');
    if (context.system) return true;
    if (!this.accessControlService?.hasPermission(context.role, 'seo_operations.run')) throw new Error('forbidden');
    return true;
  }

  authorizeRead(context = {}) {
    if (!context.organizationId || !context.projectId) throw new Error('tenant_context_required');
    if (context.system) return true;
    if (!this.accessControlService?.hasPermission(context.role, 'seo_operations.read') && !this.accessControlService?.hasPermission(context.role, 'view_project')) throw new Error('forbidden');
    return true;
  }

  async assertProjectScope(context) {
    if (!this.projectService?.findProjectById) return true;
    const project = await this.projectService.findProjectById(context.projectId);
    if (!project || project.organizationId !== context.organizationId) throw new Error('project_not_found');
    return true;
  }
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function serializeSeoOperationsRun(run, entryPolicy = DEFAULT_SEO_OPERATIONS_ENTRY_POLICY) {
  if (!run) return null;
  const control = run.metadata?.controlPlane || {};
  return {
    id: run.id,
    organizationId: run.organizationId,
    projectId: run.projectId,
    runType: run.runType,
    scopeKey: run.scopeKey,
    status: run.status,
    currentStage: run.currentStage,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    durationMs: run.durationMs,
    recordVersion: run.recordVersion,
    metrics: {
      controlPlanePasses: run.metrics?.controlPlanePasses || 0,
      coordinationResults: run.metrics?.coordinationResults || 0,
      attentionItemsProjected: run.metrics?.attentionItemsProjected || 0,
      followUpsRequested: run.metrics?.followUpsRequested || 0,
      reconciliationsPerformed: run.metrics?.reconciliationsPerformed || 0,
      jobsScheduled: run.metrics?.jobsScheduled || 0,
      jobsReused: run.metrics?.jobsReused || 0,
      humanGatedCount: run.metrics?.humanGatedCount || 0,
      blockedCount: run.metrics?.blockedCount || 0,
      deferredCount: run.metrics?.deferredCount || 0
    },
    warnings: (run.warnings || []).slice(0, entryPolicy.maxWarningsPerRun),
    errors: (run.errors || []).slice(0, entryPolicy.maxErrorsPerRun),
    controlPlane: {
      stateVersion: control.stateVersion || null,
      assessmentId: control.assessmentId || null,
      planId: control.planId || null,
      passCount: control.passCount || 0,
      revalidationCount: control.revalidationCount || 0,
      attentionItemCount: control.attentionItemCount || 0,
      followUpCount: control.followUpCount || 0,
      reconciliationCount: control.reconciliationCount || 0,
      resultSummaries: control.resultSummaries || [],
      attentionSummaries: control.attentionSummaries || [],
      followUpSummaries: control.followUpSummaries || [],
      reconciliationSummaries: control.reconciliationSummaries || []
    },
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
}

function serializeSeoOperationsAttentionItem(item) {
  if (!item) return null;
  return {
    attentionId: item.attentionId,
    organizationId: item.organizationId,
    projectId: item.projectId,
    attentionType: item.attentionType,
    sourceDomain: item.sourceDomain,
    sourceRefs: item.sourceRefs || [],
    reasonCodes: item.reasonCodes || [],
    urgency: item.urgency,
    authoritativeWorkflow: item.authoritativeWorkflow,
    requiredPermission: item.requiredPermission,
    firstObservedAt: item.firstObservedAt,
    lastObservedAt: item.lastObservedAt,
    sourceStateVersion: item.sourceStateVersion,
    idempotencyKey: item.idempotencyKey
  };
}
