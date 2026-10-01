export const DOMAIN_EVENT_CATEGORIES = ['approval', 'workflow', 'task', 'job', 'execution', 'reporting', 'technical_seo', 'security', 'system'];

export const DOMAIN_EVENT_TYPES = [
  'approval_requested',
  'approval_approved',
  'approval_rejected',
  'workflow_completed',
  'workflow_failed',
  'task_failed',
  'job_failed',
  'report_ready',
  'security_access_denied',
  'keyword_tracking_started',
  'competitor_tracking_started',
  'serp_snapshot_recorded',
  'technical_crawl_completed',
  'technical_crawl_failed',
  'content_opportunity_created',
  'content_brief_approved',
  'search_performance_sync_completed',
  'search_performance_sync_failed',
  'seo_change_applied',
  'seo_change_reverted',
  'impact_observation_completed',
  'impact_observation_failed',
  'learning_pattern_established',
  'learning_pattern_conflicted',
  'optimization_candidate_created',
  'seo_decision_proposed',
  'seo_decision_accepted',
  'action_task_linked'
];

export function createDomainEvent(input = {}, { now = new Date().toISOString() } = {}) {
  return {
    id: stringOr(input.id, `event-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    eventType: stringOr(input.eventType),
    category: stringOr(input.category || categoryFor(input.eventType)),
    sourceType: stringOr(input.sourceType),
    sourceId: stringOr(input.sourceId),
    actorUserId: stringOr(input.actorUserId),
    workflowId: stringOr(input.workflowId),
    runId: stringOr(input.runId),
    taskId: stringOr(input.taskId),
    occurredAt: input.occurredAt || now,
    payload: objectOr(input.payload),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now
  };
}

export function validateDomainEvent(event) {
  const missing = ['id', 'organizationId', 'eventType', 'category', 'sourceType', 'sourceId', 'occurredAt'].filter((field) => !event[field]);
  if (missing.length > 0) throw new Error(`Missing domain event fields: ${missing.join(', ')}`);
  if (!DOMAIN_EVENT_CATEGORIES.includes(event.category)) throw new Error(`Invalid domain event category: ${event.category}`);
  if (!DOMAIN_EVENT_TYPES.includes(event.eventType)) throw new Error(`Invalid domain event type: ${event.eventType}`);
  return true;
}

export function categoryFor(eventType = '') {
  if (eventType.startsWith('approval_')) return 'approval';
  if (eventType.startsWith('workflow_')) return 'workflow';
  if (eventType.startsWith('task_')) return 'task';
  if (eventType.startsWith('job_')) return 'job';
  if (eventType.startsWith('report_')) return 'reporting';
  if (eventType.startsWith('technical_')) return 'technical_seo';
  if (eventType.startsWith('content_')) return 'system';
  if (eventType.startsWith('security_')) return 'security';
  return 'system';
}

function objectOr(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function stringOr(value, fallback = '') {
  if (value === undefined || value === null || value === '') return fallback;
  return String(value).trim();
}
