export const AUTHORITY_CLASSES = Object.freeze([
  'read_only',
  'deterministic_evaluation',
  'advisory_request',
  'domain_mutation_request',
  'human_authority_required',
  'forbidden'
]);

export const MUTABILITY_CLASSES = Object.freeze([
  'read_only',
  'internal_state_refresh',
  'authoritative_domain_write',
  'external_side_effect'
]);

const FORBIDDEN_CAPABILITY_PATTERNS = Object.freeze([
  /runFullSeoCycle/i,
  /executeRun/i,
  /executeTasks/i,
  /resumeRun/i,
  /legacy.*orchestrator/i,
  /TaskExecutionService\.executeTask/i,
  /RecoveryService/i,
  /Approval.*grant/i,
  /approve.*approval/i,
  /Decision.*accept/i,
  /accept.*decision/i,
  /OpenAi|OpenAI/i,
  /DataForSEO/i,
  /external.*mutation/i,
  /site.*edit|publish|outreach|backlink|payment|billing|credential|permission|policy/i,
  /worker\.execute|mongo[^a-z0-9]*update|sendEmail/i
]);

const DEFAULT_CAPABILITIES = Object.freeze([
  capability('seo.evidence.evaluate_refresh', ['evidence_refresh'], 'synchronous', 'seo_intelligence', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.opportunity.evaluate_refresh', ['opportunity_refresh'], 'synchronous', 'opportunity', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.strategy.evaluate_refresh', ['strategy_refresh'], 'synchronous', 'strategy', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.ai.evaluate_advisory_refresh', ['ai_advisory_refresh'], 'asynchronous', 'ai_intelligence', 'advisory_request', 'internal_state_refresh', true, true),
  capability('seo.decision.evaluate_proposals', ['decision_proposal_evaluation'], 'synchronous', 'decision_action', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.decision.human_review', ['decision_human_review'], 'human_gated', 'decision_action', 'human_authority_required', 'read_only', false, true),
  capability('seo.action.evaluate_generation', ['action_generation'], 'synchronous', 'decision_action', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.action.revalidate', ['action_revalidation'], 'synchronous', 'decision_action', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.action.human_review', ['action_human_review'], 'human_gated', 'decision_action', 'human_authority_required', 'read_only', false, true),
  capability('seo.action.task_conversion_review', ['task_conversion_review'], 'human_gated', 'decision_action', 'human_authority_required', 'read_only', false, true),
  capability('seo.approval.attention', ['approval_attention'], 'human_gated', 'approval', 'human_authority_required', 'read_only', false, true),
  capability('seo.verification.evaluate', ['verification_assessment'], 'synchronous', 'verification', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.verification.review', ['verification_review'], 'human_gated', 'verification', 'human_authority_required', 'read_only', false, true),
  capability('seo.change.evaluate_qualification', ['change_qualification'], 'synchronous', 'impact', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.impact.evaluate_observation', ['impact_observation'], 'synchronous', 'impact', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.impact.review', ['impact_review'], 'human_gated', 'impact', 'human_authority_required', 'read_only', false, true),
  capability('seo.learning.evaluate_refresh', ['learning_refresh'], 'synchronous', 'learning', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.reporting.evaluate_refresh', ['reporting_refresh'], 'synchronous', 'reporting', 'deterministic_evaluation', 'internal_state_refresh', true, true),
  capability('seo.operations.reconcile', ['operational_reconciliation'], 'observation_only', 'operations', 'read_only', 'read_only', false, true)
]);

export class OperationalCapabilityRegistry {
  constructor(definitions = DEFAULT_CAPABILITIES) {
    const byId = new Map();
    for (const definition of definitions) {
      const normalized = validateCapabilityDefinition(definition);
      if (byId.has(normalized.capabilityId)) throw new Error(`Duplicate capability: ${normalized.capabilityId}`);
      byId.set(normalized.capabilityId, Object.freeze(normalized));
    }
    this.capabilities = Object.freeze([...byId.values()]);
    this.byId = byId;
    Object.freeze(this);
  }

  get(capabilityId) {
    return this.byId.get(capabilityId) || null;
  }

  require(capabilityId) {
    const capability = this.get(capabilityId);
    if (!capability) throw new Error(`Unknown capability: ${capabilityId}`);
    return capability;
  }

  findForNeedType(needType, mode = null) {
    return this.capabilities.find((capability) => capability.supportedNeedTypes.includes(needType) && (!mode || capability.mode === mode)) || null;
  }

  list() {
    return [...this.capabilities];
  }
}

export function createDefaultOperationalCapabilityRegistry() {
  return new OperationalCapabilityRegistry(DEFAULT_CAPABILITIES);
}

export function validateCapabilityDefinition(definition = {}) {
  const capabilityId = String(definition.capabilityId || '');
  if (!capabilityId) throw new Error('capabilityId is required');
  if (FORBIDDEN_CAPABILITY_PATTERNS.some((pattern) => pattern.test(capabilityId))) throw new Error(`Forbidden capability: ${capabilityId}`);
  if (definition.authorityClass === 'forbidden') throw new Error(`Forbidden authority class: ${capabilityId}`);
  if (definition.mutabilityClass === 'external_side_effect') throw new Error(`External side-effect capability is not allowed: ${capabilityId}`);
  if (!AUTHORITY_CLASSES.includes(definition.authorityClass)) throw new Error(`Unsupported authority class: ${definition.authorityClass}`);
  if (!MUTABILITY_CLASSES.includes(definition.mutabilityClass)) throw new Error(`Unsupported mutability class: ${definition.mutabilityClass}`);
  if (!COORDINATION_MODES.includes(definition.mode)) throw new Error(`Unsupported coordination mode: ${definition.mode}`);
  if (!Array.isArray(definition.supportedNeedTypes) || definition.supportedNeedTypes.length === 0) throw new Error('supportedNeedTypes are required');
  for (const needType of definition.supportedNeedTypes) if (!OPERATIONAL_NEED_TYPES.includes(needType)) throw new Error(`Unsupported operational need type: ${needType}`);
  return {
    capabilityId,
    supportedNeedTypes: [...definition.supportedNeedTypes].sort(),
    mode: definition.mode,
    domainOwner: String(definition.domainOwner || ''),
    authorityClass: definition.authorityClass,
    mutabilityClass: definition.mutabilityClass,
    allowedForSystemActor: Boolean(definition.allowedForSystemActor),
    requiresRevalidation: Boolean(definition.requiresRevalidation),
    inputContractVersion: definition.inputContractVersion || 'coordination-input:v1',
    outputContractVersion: definition.outputContractVersion || 'coordination-output:v1'
  };
}

function capability(capabilityId, supportedNeedTypes, mode, domainOwner, authorityClass, mutabilityClass, allowedForSystemActor, requiresRevalidation) {
  return {
    capabilityId,
    supportedNeedTypes,
    mode,
    domainOwner,
    authorityClass,
    mutabilityClass,
    allowedForSystemActor,
    requiresRevalidation,
    inputContractVersion: 'coordination-input:v1',
    outputContractVersion: 'coordination-output:v1'
  };
}
import { OPERATIONAL_NEED_TYPES } from '../models/operational-assessment.js';
import { COORDINATION_MODES } from '../models/coordination-plan.js';
