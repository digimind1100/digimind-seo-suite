export const AUDIT_CATEGORIES = [
  'authentication',
  'organization',
  'membership',
  'project',
  'workflow',
  'task',
  'approval',
  'execution',
  'recovery',
  'technical_seo',
  'configuration',
  'security',
  'system'
];

export const AUDIT_OUTCOMES = ['success', 'failure', 'denied', 'blocked', 'pending', 'cancelled'];

export function createAuditEvent(event = {}) {
  const now = new Date().toISOString();
  return {
    id: event.id || `audit-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    organizationId: stringOrEmpty(event.organizationId),
    projectId: stringOrEmpty(event.projectId),
    actorUserId: stringOrEmpty(event.actorUserId),
    actorRole: stringOrEmpty(event.actorRole),
    action: stringOrEmpty(event.action),
    category: stringOrEmpty(event.category),
    targetType: stringOrEmpty(event.targetType),
    targetId: stringOrEmpty(event.targetId),
    outcome: stringOrEmpty(event.outcome || 'success'),
    requestId: stringOrEmpty(event.requestId),
    workflowId: stringOrEmpty(event.workflowId),
    runId: stringOrEmpty(event.runId),
    timestamp: event.timestamp || now,
    summary: stringOrEmpty(event.summary),
    metadata: event.metadata && typeof event.metadata === 'object' && !Array.isArray(event.metadata) ? event.metadata : {},
    createdAt: event.createdAt || now
  };
}

function stringOrEmpty(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}
