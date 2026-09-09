export function createAuditEventFromContext({
  context = {},
  action,
  category,
  target = {},
  outcome = 'success',
  summary = '',
  metadata = {}
} = {}) {
  return {
    organizationId: context.organizationId || '',
    projectId: context.projectId || '',
    actorUserId: context.userId || context.actorUserId || '',
    actorRole: context.role || context.actorRole || '',
    requestId: context.requestId || '',
    workflowId: context.workflowId || '',
    runId: context.runId || '',
    action,
    category,
    targetType: target.type || target.targetType || '',
    targetId: target.id || target.targetId || '',
    outcome,
    summary,
    metadata
  };
}
