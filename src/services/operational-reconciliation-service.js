import { createOperationalReconciliationResult } from '../models/operational-reconciliation-result.js';

export const DEFAULT_OPERATIONAL_RECONCILIATION_POLICY = Object.freeze({
  maxReconciliationsPerRun: 10,
  maxReconciliationRefs: 5
});

export class OperationalReconciliationService {
  constructor({ authoritativeStateReader = null, clock = { now: () => new Date() }, policy = {} } = {}) {
    this.authoritativeStateReader = authoritativeStateReader;
    this.clock = clock;
    this.policy = { ...DEFAULT_OPERATIONAL_RECONCILIATION_POLICY, ...policy };
  }

  async reconcile(request) {
    ensureRequest(request);
    const authoritative = await this.readAuthoritativeState(request);
    ensureAuthoritativeScope(authoritative, request);
    const decision = decideReconciliation(authoritative);
    return createOperationalReconciliationResult({
      ...request,
      reconciledAt: toIso(this.clock.now()),
      state: decision.state,
      authoritativeRefs: authoritative.refs || [],
      reasonCodes: decision.reasonCodes,
      retryBehavior: decision.retryBehavior,
      policy: { maxRefs: this.policy.maxReconciliationRefs }
    });
  }

  async reconcileResults({ context, run, results = [] } = {}) {
    ensureContext(context);
    const uncertain = results.filter((result) => result.uncertainDispatch).slice(0, this.policy.maxReconciliationsPerRun);
    const reconciliations = [];
    for (const result of uncertain) {
      ensureResultScope(result, context);
      reconciliations.push(await this.reconcile({
        organizationId: context.organizationId,
        projectId: context.projectId,
        operationalRunId: run.id,
        nodeId: result.nodeId,
        capabilityId: result.capabilityId,
        idempotencyKey: result.idempotencyKey,
        inputFingerprint: result.inputFingerprint,
        uncertainReason: 'uncertain_dispatch'
      }));
    }
    return reconciliations;
  }

  async readAuthoritativeState(request) {
    if (!this.authoritativeStateReader) return { organizationId: request.organizationId, projectId: request.projectId, status: 'unknown', refs: [] };
    return this.authoritativeStateReader.read(request);
  }
}

export function decideReconciliation(authoritative = {}) {
  if (authoritative.conflict && authoritative.requiresHumanReview) {
    return { state: 'human_review_required', retryBehavior: 'no_retry_human_review_required', reasonCodes: ['authoritative_conflict_requires_human_review'] };
  }
  if (authoritative.conflict) {
    return { state: 'conflict_detected', retryBehavior: 'no_retry_conflict_detected', reasonCodes: ['authoritative_conflict_detected'] };
  }
  if (authoritative.completed || authoritative.status === 'completed') {
    return { state: 'confirmed_completed', retryBehavior: 'do_not_retry_completed_authoritative_state_exists', reasonCodes: ['authoritative_state_confirms_completed'] };
  }
  if (authoritative.activeEquivalent || authoritative.status === 'active' || authoritative.status === 'dispatched') {
    return { state: 'confirmed_dispatched', retryBehavior: 'do_not_retry_equivalent_work_active', reasonCodes: ['authoritative_state_confirms_dispatched'] };
  }
  if (authoritative.notStarted || authoritative.status === 'not_started') {
    return { state: 'confirmed_not_started', retryBehavior: 'no_retry_in_reconciliation_service', reasonCodes: ['authoritative_state_confirms_not_started'] };
  }
  return { state: 'still_uncertain', retryBehavior: 'no_retry_while_uncertain', reasonCodes: ['authoritative_state_ambiguous'] };
}

function ensureRequest(request = {}) {
  for (const field of ['organizationId', 'projectId', 'operationalRunId', 'nodeId', 'capabilityId', 'idempotencyKey', 'inputFingerprint', 'uncertainReason']) {
    if (!request[field]) throw new Error(`${field} is required`);
  }
}

function ensureContext(context = {}) {
  if (!context.organizationId) throw new Error('organizationId is required');
  if (!context.projectId) throw new Error('projectId is required');
}

function ensureResultScope(result, context) {
  if (result.organizationId !== context.organizationId) throw new Error('tenant_scope_violation: reconciliation result source');
  if (result.projectId !== context.projectId) throw new Error('project_scope_violation: reconciliation result source');
}

function ensureAuthoritativeScope(authoritative, request) {
  if (!authoritative) return;
  if (authoritative.organizationId && authoritative.organizationId !== request.organizationId) throw new Error('tenant_scope_violation: reconciliation authoritative state');
  if (authoritative.projectId && authoritative.projectId !== request.projectId) throw new Error('project_scope_violation: reconciliation authoritative state');
  for (const ref of authoritative.refs || []) {
    if (ref.organizationId && ref.organizationId !== request.organizationId) throw new Error('tenant_scope_violation: reconciliation ref');
    if (ref.projectId && ref.projectId !== request.projectId) throw new Error('project_scope_violation: reconciliation ref');
  }
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
