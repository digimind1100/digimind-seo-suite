import { createCoordinationResult, summarizeCoordinationResult } from '../models/coordination-result.js';
import { OperationalRunService } from './operational-run-service.js';
import { ProjectOperationalStateBuilder } from './project-operational-state-builder.js';
import { OperationalAssessmentService } from './operational-assessment-service.js';
import { CoordinationPlanner } from './coordination-planner.js';
import { OperationalRevalidationService } from './operational-revalidation-service.js';
import { createDefaultOperationalCapabilityRegistry } from './operational-capability-registry.js';
import { OperationalCapabilityAdapterRegistry } from './operational-capability-adapter-registry.js';
import { HumanAttentionProjectionService } from './human-attention-projection-service.js';
import { OperationalFollowUpService } from './operational-follow-up-service.js';
import { OperationalReconciliationService } from './operational-reconciliation-service.js';

export const DEFAULT_CONTROL_PLANE_COORDINATION_POLICY = Object.freeze({
  maxPasses: 2,
  maxNodesPerPass: 25,
  maxCapabilitiesPerRun: 20,
  maxCoordinationResults: 50,
  maxRevalidations: 10,
  maxAttentionItems: 25,
  maxFollowUpsPerRun: 25,
  maxReconciliationsPerRun: 10,
  maxFollowUpRefs: 5,
  maxReconciliationRefs: 5,
  maxMetadataEntries: 20,
  maxWarnings: 25,
  maxErrors: 10,
  maxResultRefs: 5
});

export class ControlPlaneCoordinator {
  constructor({
    operationalRunService = new OperationalRunService(),
    stateBuilder = new ProjectOperationalStateBuilder(),
    assessmentService = new OperationalAssessmentService(),
    planner,
    capabilityRegistry = createDefaultOperationalCapabilityRegistry(),
    adapterRegistry,
    revalidationService,
    attentionProjectionService,
    followUpService,
    reconciliationService,
    jobService,
    projectService,
    clock = { now: () => new Date() },
    policy = {}
  } = {}) {
    this.operationalRunService = operationalRunService;
    this.stateBuilder = stateBuilder;
    this.assessmentService = assessmentService;
    this.capabilityRegistry = capabilityRegistry;
    this.planner = planner || new CoordinationPlanner({ registry: capabilityRegistry, clock });
    this.adapterRegistry = adapterRegistry || new OperationalCapabilityAdapterRegistry({ capabilityRegistry, adapters: [] });
    this.revalidationService = revalidationService || new OperationalRevalidationService({ stateBuilder, assessmentService, clock });
    this.attentionProjectionService = attentionProjectionService || new HumanAttentionProjectionService({ clock, policy });
    this.followUpService = followUpService || new OperationalFollowUpService({ jobService, clock, policy });
    this.reconciliationService = reconciliationService || new OperationalReconciliationService({ clock, policy });
    this.projectService = projectService;
    this.clock = clock;
    this.policy = { ...DEFAULT_CONTROL_PLANE_COORDINATION_POLICY, ...policy };
  }

  async run({ organizationId, projectId, operationalRunId = null, scopeKey = 'project:default' } = {}) {
    if (!organizationId) throw new Error('organizationId is required');
    if (!projectId) throw new Error('projectId is required');
    const run = operationalRunId
      ? await this.operationalRunService.requireRun({ organizationId, projectId, runId: operationalRunId })
      : await this.operationalRunService.createRun({ organizationId, projectId, runType: 'seo_operations_control', scopeKey });
    if (run.runType !== 'seo_operations_control') throw new Error('control_plane_requires_seo_operations_control_run');
    const context = { organizationId, projectId, operationalRunId: run.id };
    ensureRunScope(run, context);

    let activeRun = await this.operationalRunService.startRun({ organizationId, projectId, runId: run.id });
    const warnings = [];
    const errors = [];
    const results = [];
    const revalidations = [];
    let attentionProjection = emptyAttentionProjection(context);
    let followUpSummary = emptyFollowUpSummary(context);
    let reconciliations = [];
    const invokedNodeKeys = new Set();
    let capabilityInvocations = 0;
    let passCount = 0;
    let latestState = null;
    let latestAssessment = null;
    let latestPlan = null;

    try {
      await this.ensureProjectEligible(context, { material: false });

      activeRun = await this.operationalRunService.startStage(scope(activeRun), 'observe');
      latestState = await this.stateBuilder.build(context);
      ensureSameScope(latestState, context, 'project operational state');
      activeRun = await this.operationalRunService.completeStage(scope(activeRun), 'observe', { outputCount: 1 });

      activeRun = await this.operationalRunService.startStage(scope(activeRun), 'assess');
      latestAssessment = this.assessmentService.assess(latestState, { operationalRunId: activeRun.id });
      ensureSameScope(latestAssessment, context, 'operational assessment');
      activeRun = await this.operationalRunService.completeStage(scope(activeRun), 'assess', { inputCount: 1, outputCount: countAssessmentNeeds(latestAssessment) });

      activeRun = await this.operationalRunService.startStage(scope(activeRun), 'coordinate');
      while (passCount < this.policy.maxPasses) {
        passCount += 1;
        latestPlan = this.planner.plan(latestAssessment);
        ensureSameScope(latestPlan, context, 'coordination plan');
        if (latestPlan.nodes.length > this.policy.maxNodesPerPass) throw new Error('control_plane_nodes_per_pass_exceeded');

        const passResult = await this.processPlan({ context, run: activeRun, plan: latestPlan, results, revalidations, invokedNodeKeys, originalState: latestState, originalAssessment: latestAssessment });
        capabilityInvocations += passResult.capabilityInvocations;
        warnings.push(...passResult.warnings);
        errors.push(...passResult.errors);

        if (!passResult.materialChange || passCount >= this.policy.maxPasses) break;
        if (revalidations.length >= this.policy.maxRevalidations) {
          warnings.push('control_plane_revalidation_bound_reached');
          break;
        }
        const lastRevalidation = revalidations[revalidations.length - 1];
        if (!lastRevalidation || lastRevalidation.skipped) break;
        latestState = { ...latestState, stateVersion: lastRevalidation.stateVersion || latestState.stateVersion };
        break;
      }
      if (passCount >= this.policy.maxPasses) warnings.push('control_plane_max_passes_reached');
      if (capabilityInvocations >= this.policy.maxCapabilitiesPerRun) warnings.push('control_plane_capability_bound_reached');

      activeRun = await this.operationalRunService.completeStage(scope(activeRun), 'coordinate', { inputCount: latestPlan?.nodes.length || 0, outputCount: results.length, warnings });

      activeRun = await this.operationalRunService.startStage(scope(activeRun), 'revalidate');
      activeRun = await this.operationalRunService.completeStage(scope(activeRun), 'revalidate', { inputCount: results.length, outputCount: revalidations.length });

      activeRun = await this.operationalRunService.startStage(scope(activeRun), 'surface_attention');
      attentionProjection = this.attentionProjectionService.project({ context, assessment: latestAssessment, results });
      warnings.push(...attentionProjection.warnings);
      activeRun = await this.operationalRunService.completeStage(scope(activeRun), 'surface_attention', { inputCount: results.length, outputCount: attentionProjection.items.length });

      activeRun = await this.operationalRunService.startStage(scope(activeRun), 'schedule_followup');
      reconciliations = await this.reconciliationService.reconcileResults({ context, run: activeRun, results });
      followUpSummary = await this.followUpService.requestFollowUps({ context, run: activeRun, assessment: latestAssessment, results, attentionItems: attentionProjection.items });
      warnings.push(...followUpSummary.warnings);
      activeRun = await this.operationalRunService.completeStage(scope(activeRun), 'schedule_followup', { inputCount: results.length + attentionProjection.items.length, outputCount: followUpSummary.requests.length + reconciliations.length });

      activeRun = await this.operationalRunService.startStage(scope(activeRun), 'summarize');
      activeRun = await this.operationalRunService.completeStage(scope(activeRun), 'summarize', { inputCount: results.length, outputCount: 1 });

      const finalRun = await this.operationalRunService.completeRun(scope(activeRun), {
        status: warnings.length || errors.length ? 'completed_with_warnings' : 'completed',
        warnings: warnings.slice(0, this.policy.maxWarnings),
        metrics: metricsFor(results, revalidations, passCount, capabilityInvocations, attentionProjection, followUpSummary, reconciliations),
        metadata: boundedRunMetadata({ state: latestState, assessment: latestAssessment, plan: latestPlan, results, revalidations, passCount, attentionProjection, followUpSummary, reconciliations, policy: this.policy })
      });
      return { run: finalRun, state: latestState, assessment: latestAssessment, plan: latestPlan, results, revalidations, attentionProjection, followUpSummary, reconciliations, warnings, errors };
    } catch (error) {
      await this.operationalRunService.failRun(scope(activeRun), error.message, { phase: 'seo_operations_control' });
      throw error;
    }
  }

  async processPlan({ context, run, plan, results, revalidations, invokedNodeKeys, originalState, originalAssessment }) {
    const warnings = [];
    const errors = [];
    let materialChange = false;
    let capabilityInvocations = 0;
    const byNodeId = new Map(plan.nodes.map((node) => [node.nodeId, node]));
    const resultByNodeId = new Map();
    for (const node of topologicalNodes(plan)) {
      if (results.length >= this.policy.maxCoordinationResults) {
        warnings.push('control_plane_result_bound_reached');
        break;
      }
      ensureSameScope(node, context, 'coordination node');
      const dependencyStatus = dependencyBlock(node, plan, resultByNodeId);
      if (dependencyStatus) {
        const result = this.makeResult({ context, run, plan, node, outcome: 'blocked', reasonCodes: [dependencyStatus] });
        results.push(result);
        resultByNodeId.set(node.nodeId, result);
        continue;
      }
      const duplicateKey = `${run.id}:${node.idempotencyKey}`;
      if (invokedNodeKeys.has(duplicateKey)) {
        const result = this.makeResult({ context, run, plan, node, outcome: 'already_in_progress', reasonCodes: ['same_run_duplicate_node_suppressed'] });
        results.push(result);
        resultByNodeId.set(node.nodeId, result);
        continue;
      }

      const plannedResult = await this.coordinateNode({ context, run, plan, node });
      results.push(plannedResult);
      resultByNodeId.set(node.nodeId, plannedResult);
      invokedNodeKeys.add(duplicateKey);
      if (['completed', 'dispatched'].includes(plannedResult.outcome)) {
        capabilityInvocations += 1;
        materialChange = materialChange || plannedResult.resultRefs.length > 0;
        if (this.capabilityRegistry.require(node.capabilityId).requiresRevalidation) {
          if (revalidations.length >= this.policy.maxRevalidations) {
            warnings.push('control_plane_revalidation_bound_reached');
          } else {
            const revalidation = await this.revalidationService.revalidate({ context, originalState, originalAssessment, plan, result: plannedResult });
            revalidations.push(revalidation);
          }
        }
      }
      if (capabilityInvocations >= this.policy.maxCapabilitiesPerRun) {
        warnings.push('control_plane_capability_bound_reached');
        break;
      }
      if (!byNodeId.has(node.nodeId)) errors.push('coordination_node_missing_after_processing');
    }
    return { warnings, errors, materialChange, capabilityInvocations };
  }

  async coordinateNode({ context, run, plan, node }) {
    const capability = this.capabilityRegistry.require(node.capabilityId);
    if (node.mode === 'human_gated') return this.makeResult({ context, run, plan, node, outcome: 'human_gated', reasonCodes: ['human_authority_required'], authorityState: 'required' });
    if (node.mode === 'observation_only') return this.makeResult({ context, run, plan, node, outcome: observationOutcome(node), reasonCodes: ['observation_only_not_invoked'] });

    await this.ensureProjectEligible(context, { material: true });
    if (!capability.allowedForSystemActor || capability.authorityClass === 'human_authority_required') {
      return this.makeResult({ context, run, plan, node, outcome: 'blocked', reasonCodes: ['capability_not_system_actor_eligible'], authorityState: 'blocked' });
    }
    const adapter = this.adapterRegistry.get(node.capabilityId);
    if (!adapter) return this.makeResult({ context, run, plan, node, outcome: 'skipped', reasonCodes: ['capability_adapter_unavailable'] });
    try {
      const adapterResult = await adapter.coordinate({ ...context, operationalRunId: run.id, capabilityId: node.capabilityId, node });
      ensureAdapterResultScope(adapterResult, context);
      const outcome = adapterResult.asyncDispatch ? 'dispatched' : 'completed';
      return this.makeResult({
        context,
        run,
        plan,
        node,
        outcome,
        resultRefs: adapterResult.resultRefs,
        warnings: adapterResult.warnings,
        reasonCodes: adapterResult.reasonCodes,
        uncertainDispatch: Boolean(adapterResult.uncertainDispatch)
      });
    } catch (error) {
      return this.makeResult({ context, run, plan, node, outcome: 'failed', reasonCodes: ['capability_adapter_failed'], warnings: [error.message || 'capability adapter failed'] });
    }
  }

  makeResult({ context, run, plan, node, outcome, resultRefs = [], warnings = [], reasonCodes = [], authorityState = 'not_required', revalidationState = 'pending', uncertainDispatch = false }) {
    const now = toIso(this.clock.now());
    return createCoordinationResult({
      organizationId: context.organizationId,
      projectId: context.projectId,
      operationalRunId: run.id,
      planId: plan.planId,
      nodeId: node.nodeId,
      capabilityId: node.capabilityId,
      needId: node.needId,
      mode: node.mode,
      outcome,
      startedAt: now,
      completedAt: now,
      inputFingerprint: node.inputFingerprint,
      resultRefs,
      warnings,
      reasonCodes,
      authorityState,
      revalidationState,
      uncertainDispatch,
      policy: { maxResultRefs: this.policy.maxResultRefs }
    });
  }

  async ensureProjectEligible(context, { material }) {
    if (!this.projectService?.findProjectById) return true;
    const project = await this.projectService.findProjectById(context.projectId);
    if (!project) throw new Error('control_plane_project_not_found');
    if (project.organizationId && project.organizationId !== context.organizationId) throw new Error('tenant_scope_violation: project eligibility');
    if (material && project.status && project.status !== 'active') throw new Error('control_plane_project_not_eligible');
    return true;
  }
}

function topologicalNodes(plan) {
  const nodes = new Map(plan.nodes.map((node) => [node.nodeId, node]));
  const indegree = new Map(plan.nodes.map((node) => [node.nodeId, 0]));
  const outgoing = new Map(plan.nodes.map((node) => [node.nodeId, []]));
  for (const edge of plan.edges) {
    indegree.set(edge.toNodeId, (indegree.get(edge.toNodeId) || 0) + 1);
    outgoing.get(edge.fromNodeId).push(edge.toNodeId);
  }
  const ready = [...indegree.entries()].filter(([, count]) => count === 0).map(([nodeId]) => nodeId).sort();
  const ordered = [];
  while (ready.length) {
    const nodeId = ready.shift();
    ordered.push(nodes.get(nodeId));
    for (const next of outgoing.get(nodeId) || []) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) ready.push(next);
    }
    ready.sort();
  }
  return ordered;
}

function dependencyBlock(node, plan, resultByNodeId) {
  for (const edge of plan.edges.filter((item) => item.toNodeId === node.nodeId)) {
    const result = resultByNodeId.get(edge.fromNodeId);
    if (!result) return 'dependency_not_completed';
    if (edge.dependencyType === 'authority_dependency' && result.outcome === 'human_gated') return 'authority_dependency_unsatisfied';
    if (['failed', 'blocked', 'deferred'].includes(result.outcome)) return 'dependency_unsatisfied';
  }
  return null;
}

function observationOutcome(node) {
  if (node.reasonCodes.includes('classification_deferred')) return 'deferred';
  if (node.reasonCodes.includes('classification_already_in_progress')) return 'already_in_progress';
  if (node.reasonCodes.includes('classification_blocked')) return 'blocked';
  return 'skipped';
}

function scope(run) {
  return { organizationId: run.organizationId, projectId: run.projectId, runId: run.id };
}

function ensureRunScope(run, context) {
  ensureSameScope(run, context, 'operational run');
}

function ensureSameScope(value, context, label) {
  if (value.organizationId !== context.organizationId) throw new Error(`tenant_scope_violation: ${label}`);
  if (value.projectId !== context.projectId) throw new Error(`project_scope_violation: ${label}`);
}

function ensureAdapterResultScope(adapterResult, context) {
  for (const ref of adapterResult.resultRefs || []) {
    if (ref.organizationId && ref.organizationId !== context.organizationId) throw new Error('tenant_scope_violation: adapter result');
    if (ref.projectId && ref.projectId !== context.projectId) throw new Error('project_scope_violation: adapter result');
  }
}

function countAssessmentNeeds(assessment = {}) {
  return ['workNow', 'humanAttention', 'blocked', 'deferred', 'followUpRequired', 'alreadyInProgress', 'noActionNeeded']
    .reduce((sum, key) => sum + (Array.isArray(assessment[key]) ? assessment[key].length : 0), 0);
}

function metricsFor(results, revalidations, passCount, capabilityInvocations, attentionProjection, followUpSummary, reconciliations) {
  const byOutcome = results.reduce((acc, result) => {
    acc[result.outcome] = (acc[result.outcome] || 0) + 1;
    return acc;
  }, {});
  return {
    controlPlanePasses: passCount,
    coordinationResults: results.length,
    safeInternalCapabilityInvocations: capabilityInvocations,
    revalidationCount: revalidations.length,
    humanGatedCount: byOutcome.human_gated || 0,
    blockedCount: byOutcome.blocked || 0,
    deferredCount: byOutcome.deferred || 0,
    dispatchedCount: byOutcome.dispatched || 0,
    completedCapabilityCount: byOutcome.completed || 0,
    attentionItemsProjected: attentionProjection.items.length,
    followUpsRequested: followUpSummary.requests.length,
    jobsScheduled: followUpSummary.jobsScheduled || 0,
    jobsReused: followUpSummary.jobsReused || 0,
    reconciliationsPerformed: reconciliations.length
  };
}

function boundedRunMetadata({ state, assessment, plan, results, revalidations, passCount, attentionProjection, followUpSummary, reconciliations, policy }) {
  const maxEntries = policy.maxMetadataEntries || 20;
  return {
    controlPlane: {
      stateVersion: state?.stateVersion || null,
      assessmentId: assessment?.assessmentId || null,
      planFingerprint: plan?.planFingerprint || null,
      planId: plan?.planId || null,
      passCount,
      revalidationCount: revalidations.length,
      attentionItemCount: attentionProjection.items.length,
      followUpCount: followUpSummary.requests.length,
      reconciliationCount: reconciliations.length,
      resultSummaries: results.slice(0, maxEntries).map(summarizeCoordinationResult),
      resultsTruncated: results.length > maxEntries,
      attentionSummaries: attentionProjection.summaries.slice(0, maxEntries),
      attentionTruncated: attentionProjection.summaries.length > maxEntries,
      followUpSummaries: followUpSummary.summaries.slice(0, maxEntries),
      followUpsTruncated: followUpSummary.summaries.length > maxEntries,
      reconciliationSummaries: reconciliations.slice(0, maxEntries).map((result) => ({
        reconciliationId: result.reconciliationId,
        capabilityId: result.capabilityId,
        state: result.state,
        retryBehavior: result.retryBehavior
      })),
      reconciliationsTruncated: reconciliations.length > maxEntries
    }
  };
}

function emptyAttentionProjection(context) {
  return { organizationId: context.organizationId, projectId: context.projectId, items: [], summaries: [], warnings: [] };
}

function emptyFollowUpSummary(context) {
  return { organizationId: context.organizationId, projectId: context.projectId, requests: [], jobs: [], jobsScheduled: 0, jobsReused: 0, summaries: [], warnings: [] };
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
