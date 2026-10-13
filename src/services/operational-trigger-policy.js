export const TRIGGER_POLICY_DECISIONS = Object.freeze(['create_run', 'coalesce', 'defer', 'ignore']);

export class OperationalTriggerPolicy {
  constructor({ cooldownMs = 0 } = {}) {
    this.cooldownMs = cooldownMs;
  }

  evaluate({ trigger, project = null, activeRun = null, now = new Date() } = {}) {
    if (!trigger) throw new Error('trigger is required');
    if (project && project.organizationId && project.organizationId !== trigger.organizationId) throw new Error('tenant_scope_violation: trigger project');
    if (project && project.id && project.id !== trigger.projectId) throw new Error('project_scope_violation: trigger project');
    if (project && project.status && project.status !== 'active') return decision('defer', 'project_not_eligible');
    if (activeRun) return decision('coalesce', 'equivalent_active_run_exists', activeRun);
    if (this.cooldownMs > 0 && trigger.occurredAt && new Date(now).getTime() - new Date(trigger.occurredAt).getTime() < this.cooldownMs) {
      return decision('defer', 'trigger_cooldown_active');
    }
    return decision('create_run', 'trigger_authorized_for_evaluation');
  }
}

function decision(action, reason, run = null) {
  if (!TRIGGER_POLICY_DECISIONS.includes(action)) throw new Error(`Unsupported trigger policy decision: ${action}`);
  return { action, reasonCodes: [reason], run };
}
