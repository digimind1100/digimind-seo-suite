export const notificationPolicies = [
  { id: 'approval-requested-owner', eventType: 'approval_requested', channel: 'in_app', recipientStrategy: 'organization_owner', enabled: true, priority: 'high', templateKey: 'approval_requested', forceDelivery: false },
  { id: 'approval-approved-actor', eventType: 'approval_approved', channel: 'in_app', recipientStrategy: 'actor', enabled: true, priority: 'normal', templateKey: 'approval_approved', forceDelivery: false },
  { id: 'approval-rejected-actor', eventType: 'approval_rejected', channel: 'in_app', recipientStrategy: 'actor', enabled: true, priority: 'high', templateKey: 'approval_rejected', forceDelivery: false },
  { id: 'workflow-completed-actor', eventType: 'workflow_completed', channel: 'in_app', recipientStrategy: 'actor', enabled: true, priority: 'normal', templateKey: 'workflow_completed', forceDelivery: false },
  { id: 'workflow-failed-actor', eventType: 'workflow_failed', channel: 'in_app', recipientStrategy: 'actor', enabled: true, priority: 'high', templateKey: 'workflow_failed', forceDelivery: false },
  { id: 'workflow-failed-owner', eventType: 'workflow_failed', channel: 'in_app', recipientStrategy: 'organization_owner', enabled: true, priority: 'high', templateKey: 'workflow_failed', forceDelivery: false },
  { id: 'job-failed-actor', eventType: 'job_failed', channel: 'in_app', recipientStrategy: 'actor', enabled: true, priority: 'high', templateKey: 'job_failed', forceDelivery: false },
  { id: 'technical-crawl-failed-actor', eventType: 'technical_crawl_failed', channel: 'in_app', recipientStrategy: 'actor', enabled: true, priority: 'high', templateKey: 'technical_crawl_failed', forceDelivery: false },
  { id: 'report-ready-actor', eventType: 'report_ready', channel: 'in_app', recipientStrategy: 'actor', enabled: true, priority: 'normal', templateKey: 'report_ready', forceDelivery: false },
  { id: 'security-access-denied-actor', eventType: 'security_access_denied', channel: 'in_app', recipientStrategy: 'actor', enabled: true, priority: 'high', templateKey: 'security_access_denied', forceDelivery: true }
];

export const RECIPIENT_STRATEGIES = ['actor', 'project_owner', 'organization_owner', 'project_members', 'organization_admins', 'explicit_user'];
