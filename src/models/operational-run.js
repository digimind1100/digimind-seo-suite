export const OPERATIONAL_RUN_STATUSES = ['pending', 'running', 'waiting_approval', 'completed', 'completed_with_warnings', 'failed', 'cancelled'];
export const OPERATIONAL_RUN_TYPES = ['full_seo_cycle', 'discovery_cycle', 'prospect_cycle', 'execution_cycle', 'reporting_cycle', 'seo_operations_control'];
export const OPERATIONAL_STAGE_STATUSES = ['pending', 'running', 'completed', 'skipped', 'waiting', 'failed'];
export const OPERATIONAL_STAGES = ['planning', 'discovery', 'qualification', 'scoring', 'task_generation', 'approval', 'execution', 'recovery', 'monitoring', 'reporting'];
export const SEO_OPERATIONS_CONTROL_STAGES = ['observe', 'assess', 'coordinate', 'revalidate', 'surface_attention', 'schedule_followup', 'summarize'];
export const OPERATIONAL_STAGE_PLANS = Object.freeze({
  full_seo_cycle: OPERATIONAL_STAGES,
  discovery_cycle: OPERATIONAL_STAGES,
  prospect_cycle: OPERATIONAL_STAGES,
  execution_cycle: OPERATIONAL_STAGES,
  reporting_cycle: OPERATIONAL_STAGES,
  seo_operations_control: SEO_OPERATIONS_CONTROL_STAGES
});

function now() {
  return new Date().toISOString();
}

export function createOperationalRun(input = {}) {
  const timestamp = now();
  const runType = OPERATIONAL_RUN_TYPES.includes(input.runType) ? input.runType : 'full_seo_cycle';
  const stagePlan = getOperationalStagePlan(runType);
  return {
    id: input.id || `run-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    projectId: input.projectId || '',
    organizationId: input.organizationId || '',
    workflowId: input.workflowId || '',
    runType,
    scopeKey: input.scopeKey || '',
    recordVersion: Number(input.recordVersion || 1),
    status: OPERATIONAL_RUN_STATUSES.includes(input.status) ? input.status : 'pending',
    currentStage: input.currentStage || null,
    startedAt: input.startedAt || null,
    completedAt: input.completedAt || null,
    durationMs: Number(input.durationMs) || 0,
    stages: input.stages || Object.fromEntries(stagePlan.map((stage) => [stage, createStage(stage)])),
    warnings: Array.isArray(input.warnings) ? input.warnings : [],
    errors: Array.isArray(input.errors) ? input.errors : [],
    timeline: Array.isArray(input.timeline) ? input.timeline : [],
    metrics: input.metrics || {},
    metadata: input.metadata && typeof input.metadata === 'object' ? input.metadata : {},
    createdAt: input.createdAt || timestamp,
    updatedAt: input.updatedAt || timestamp
  };
}

export function getOperationalStagePlan(runType = 'full_seo_cycle') {
  return OPERATIONAL_STAGE_PLANS[runType] || OPERATIONAL_STAGES;
}

export function createStage(stage, input = {}) {
  return {
    stage,
    status: OPERATIONAL_STAGE_STATUSES.includes(input.status) ? input.status : 'pending',
    startedAt: input.startedAt || null,
    completedAt: input.completedAt || null,
    durationMs: Number(input.durationMs) || 0,
    inputCount: Number(input.inputCount) || 0,
    outputCount: Number(input.outputCount) || 0,
    warnings: Array.isArray(input.warnings) ? input.warnings : [],
    errors: Array.isArray(input.errors) ? input.errors : []
  };
}
