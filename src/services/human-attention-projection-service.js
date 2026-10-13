import { createHumanAttentionItem, summarizeHumanAttentionItem } from '../models/human-attention-item.js';

export const DEFAULT_HUMAN_ATTENTION_PROJECTION_POLICY = Object.freeze({
  maxAttentionItems: 25,
  maxAttentionRefs: 5,
  maxWarnings: 20
});

const ATTENTION_SOURCE_MAP = Object.freeze({
  decision_human_review: ['decision_review', 'SEO Decision workflow', 'decision.review'],
  action_human_review: ['action_review', 'SEO Action workflow', 'action.review'],
  task_conversion_review: ['task_conversion_review', 'Action/Task conversion workflow', 'task.convert.review'],
  approval_attention: ['approval_required', 'Approval workflow', 'approval.review'],
  verification_review: ['verification_review', 'Verification workflow', 'verification.review'],
  impact_review: ['impact_review', 'Impact workflow', 'impact.review']
});

export class HumanAttentionProjectionService {
  constructor({ clock = { now: () => new Date() }, accessControl = null, policy = {} } = {}) {
    this.clock = clock;
    this.accessControl = accessControl;
    this.policy = { ...DEFAULT_HUMAN_ATTENTION_PROJECTION_POLICY, ...policy };
  }

  project({ context, assessment, results = [], previousItems = [] } = {}) {
    ensureContext(context);
    ensureSameScope(assessment, context, 'operational assessment');
    const warnings = [];
    const byId = new Map(previousItems.map((item) => [item.idempotencyKey, item]));
    const items = [];
    const observedAt = toIso(this.clock.now());

    for (const need of collectHumanNeeds(assessment, results)) {
      if (items.length >= this.policy.maxAttentionItems) {
        warnings.push('human_attention_item_bound_reached');
        break;
      }
      const descriptor = attentionDescriptor(need);
      if (!descriptor) continue;
      ensureNeedScope(need, context);
      const [attentionType, authoritativeWorkflow, fallbackPermission] = descriptor;
      const requiredPermission = this.requiredPermission({ attentionType, need, fallbackPermission });
      const item = createHumanAttentionItem({
        organizationId: context.organizationId,
        projectId: context.projectId,
        attentionType,
        sourceDomain: need.sourceDomain || need.capabilityId || need.needType,
        sourceRefs: need.sourceRefs || need.resultRefs || [],
        reasonCodes: [...(need.reasonCodes || []), need.needType || need.capabilityId || 'human_attention_required'],
        urgency: urgencyFor(need),
        authoritativeWorkflow,
        requiredPermission,
        firstObservedAt: byId.get(semanticProbeId(context, attentionType, need, authoritativeWorkflow))?.firstObservedAt || observedAt,
        lastObservedAt: observedAt,
        sourceStateVersion: need.sourceStateVersion || assessment.stateVersion || null,
        policy: { maxSourceRefs: this.policy.maxAttentionRefs }
      });
      const existing = byId.get(item.idempotencyKey);
      items.push(existing ? { ...item, firstObservedAt: existing.firstObservedAt } : item);
      byId.set(item.idempotencyKey, item);
    }

    return {
      organizationId: context.organizationId,
      projectId: context.projectId,
      projectedAt: observedAt,
      items: dedupe(items).slice(0, this.policy.maxAttentionItems),
      warnings: warnings.slice(0, this.policy.maxWarnings),
      summaries: dedupe(items).slice(0, this.policy.maxAttentionItems).map(summarizeHumanAttentionItem)
    };
  }

  requiredPermission({ attentionType, need, fallbackPermission }) {
    if (this.accessControl?.requiredPermissionForAttention) {
      return this.accessControl.requiredPermissionForAttention({ attentionType, need }) || fallbackPermission;
    }
    return fallbackPermission;
  }
}

export function humanAttentionSourceMap() {
  return { ...ATTENTION_SOURCE_MAP };
}

function collectHumanNeeds(assessment, results) {
  const needs = [...(assessment.humanAttention || [])];
  const assessmentNeedIds = new Set(needs.map((need) => need.needId).filter(Boolean));
  for (const result of results) {
    if (assessmentNeedIds.has(result.needId)) continue;
    if (result.outcome === 'human_gated') {
      needs.push({
        needType: capabilityNeedType(result.capabilityId),
        sourceDomain: result.capabilityId,
        sourceRefs: result.resultRefs || [],
        reasonCodes: result.reasonCodes || [],
        sourceStateVersion: result.inputFingerprint
      });
    }
    if (result.outcome === 'failed' && (result.reasonCodes || []).includes('requires_human_intervention')) {
      needs.push({
        needType: 'operational_failure',
        sourceDomain: result.capabilityId,
        sourceRefs: result.resultRefs || [],
        reasonCodes: result.reasonCodes || [],
        sourceStateVersion: result.inputFingerprint
      });
    }
  }
  return needs;
}

function attentionDescriptor(need) {
  if (ATTENTION_SOURCE_MAP[need.needType]) return ATTENTION_SOURCE_MAP[need.needType];
  if (need.needType === 'operational_failure') return ['operational_failure_review', 'SEO Operations workflow', 'operations.review'];
  if ((need.reasonCodes || []).includes('unresolved_conflict')) return ['conflict_resolution', 'Owning domain conflict workflow', 'conflict.review'];
  if ((need.reasonCodes || []).includes('evidence_integrity_issue')) return ['evidence_review', 'SEO Evidence workflow', 'evidence.review'];
  return null;
}

function capabilityNeedType(capabilityId) {
  return ({
    'seo.decision.human_review': 'decision_human_review',
    'seo.action.human_review': 'action_human_review',
    'seo.action.task_conversion_review': 'task_conversion_review',
    'seo.approval.attention': 'approval_attention',
    'seo.verification.review': 'verification_review',
    'seo.impact.review': 'impact_review'
  })[capabilityId] || capabilityId;
}

function urgencyFor(need) {
  if ((need.reasonCodes || []).includes('integrity_risk') || need.needType === 'operational_failure') return 'high';
  if ((need.reasonCodes || []).includes('security_risk')) return 'critical';
  return 'normal';
}

function dedupe(items) {
  return [...new Map(items.map((item) => [item.idempotencyKey, item])).values()].sort((a, b) => a.idempotencyKey.localeCompare(b.idempotencyKey));
}

function semanticProbeId(context, attentionType, need, authoritativeWorkflow) {
  return createHumanAttentionItem({
    organizationId: context.organizationId,
    projectId: context.projectId,
    attentionType,
    sourceDomain: need.sourceDomain || need.capabilityId || need.needType,
    sourceRefs: need.sourceRefs || need.resultRefs || [],
    authoritativeWorkflow,
    firstObservedAt: '2000-01-01T00:00:00.000Z',
    lastObservedAt: '2000-01-01T00:00:00.000Z',
    sourceStateVersion: need.sourceStateVersion || null
  }).idempotencyKey;
}

function ensureContext(context = {}) {
  if (!context.organizationId) throw new Error('organizationId is required');
  if (!context.projectId) throw new Error('projectId is required');
}

function ensureNeedScope(need, context) {
  for (const ref of need.sourceRefs || need.resultRefs || []) {
    if (ref.organizationId && ref.organizationId !== context.organizationId) throw new Error('tenant_scope_violation: attention source ref');
    if (ref.projectId && ref.projectId !== context.projectId) throw new Error('project_scope_violation: attention source ref');
  }
}

function ensureSameScope(value, context, label) {
  if (!value) throw new Error(`${label} is required`);
  if (value.organizationId !== context.organizationId) throw new Error(`tenant_scope_violation: ${label}`);
  if (value.projectId !== context.projectId) throw new Error(`project_scope_violation: ${label}`);
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
