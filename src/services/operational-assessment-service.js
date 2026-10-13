import {
  DEFAULT_OPERATIONAL_ASSESSMENT_POLICY,
  OPERATIONAL_NEED_TYPES,
  NEED_CLASSIFICATIONS,
  createOperationalAssessment,
  normalizeNeeds
} from '../models/operational-assessment.js';
import { createOperationalNeedDetectors } from './operational-need-detectors.js';

export class OperationalAssessmentService {
  constructor({ clock = { now: () => new Date() }, policy = {} } = {}) {
    this.detectors = createOperationalNeedDetectors();
    this.clock = clock;
    this.policy = { ...DEFAULT_OPERATIONAL_ASSESSMENT_POLICY, ...policy };
  }

  assess(projectOperationalState, { operationalRunId = null } = {}) {
    validateProjectOperationalState(projectOperationalState);
    const assessedAt = toIso(this.clock.now());
    const warnings = [];
    const reasonCodes = [];
    const detected = [];

    for (const detector of this.detectors) {
      if (!detector || typeof detector.detect !== 'function') throw new Error('detector must expose detect(projectOperationalState)');
      const detectorNeeds = detector.detect(projectOperationalState, {
        assessedAt,
        detectedAt: assessedAt,
        policy: this.policy
      }) || [];
      for (const need of detectorNeeds) detected.push(validateNeedScope(need, projectOperationalState));
    }

    const noActionNeeds = detected.filter((need) => need.classification === 'no_action_needed');
    const actionableNeeds = detected.filter((need) => need.classification !== 'no_action_needed');
    const boundedNoAction = noActionNeeds.slice(0, this.policy.maxNoActionEntries);
    if (noActionNeeds.length > boundedNoAction.length) {
      warnings.push('no_action_needed_truncated');
      reasonCodes.push('no_action_needed_bound_applied');
    }

    const normalized = normalizeNeeds([...actionableNeeds, ...boundedNoAction], this.policy);
    if (normalized.truncated) {
      warnings.push('operational_assessment_truncated');
      reasonCodes.push('max_needs_per_assessment_applied');
    }

    return createOperationalAssessment({
      organizationId: projectOperationalState.organizationId,
      projectId: projectOperationalState.projectId,
      operationalRunId,
      stateVersion: projectOperationalState.stateVersion,
      stateCapturedAt: projectOperationalState.capturedAt,
      assessedAt,
      needs: normalized.needs,
      warnings,
      reasonCodes,
      policy: this.policy,
      truncated: normalized.truncated,
      totalNeeds: normalized.totalNeeds
    });
  }
}

export function validateProjectOperationalState(state = {}) {
  if (!state.organizationId) throw new Error('ProjectOperationalState organizationId is required');
  if (!state.projectId) throw new Error('ProjectOperationalState projectId is required');
  if (!state.stateVersion) throw new Error('ProjectOperationalState stateVersion is required');
  if (!state.capturedAt) throw new Error('ProjectOperationalState capturedAt is required');
  for (const [key, value] of Object.entries(state)) {
    if (!key.endsWith('State') || !value?.refs) continue;
    for (const ref of value.refs) {
      if (ref.organizationId && ref.organizationId !== state.organizationId) throw new Error(`tenant_scope_violation: ${key} ref organization mismatch`);
      if (ref.projectId && ref.projectId !== state.projectId) throw new Error(`project_scope_violation: ${key} ref project mismatch`);
    }
  }
  return true;
}

function validateNeedScope(need, state) {
  if (!OPERATIONAL_NEED_TYPES.includes(need.needType)) throw new Error(`Unsupported operational need type: ${need.needType}`);
  if (!NEED_CLASSIFICATIONS.includes(need.classification)) throw new Error(`Unsupported need classification: ${need.classification}`);
  for (const ref of need.sourceRefs || []) {
    if (ref.organizationId && ref.organizationId !== state.organizationId) throw new Error(`tenant_scope_violation: ${need.needType} ref organization mismatch`);
    if (ref.projectId && ref.projectId !== state.projectId) throw new Error(`project_scope_violation: ${need.needType} ref project mismatch`);
  }
  return need;
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
