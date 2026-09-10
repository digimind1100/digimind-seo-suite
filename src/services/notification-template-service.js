const TEMPLATES = {
  approval_requested: { title: 'Approval required', message: 'A pending action requires your approval.' },
  approval_approved: { title: 'Approval approved', message: 'A pending action was approved.' },
  approval_rejected: { title: 'Approval rejected', message: 'A pending action was rejected.' },
  workflow_completed: { title: 'Workflow completed', message: 'The SEO workflow completed successfully.' },
  workflow_failed: { title: 'Workflow failed', message: 'The SEO workflow needs attention.' },
  job_failed: { title: 'Job failed', message: 'A background job failed after its retry policy was exhausted.' },
  report_ready: { title: 'Report ready', message: 'A saved SEO report is ready to view.' },
  security_access_denied: { title: 'Access denied', message: 'An access attempt was blocked by security policy.' }
};

export class NotificationTemplateService {
  render(templateKey, event, recipient = {}) {
    const template = TEMPLATES[templateKey] || TEMPLATES[event.eventType] || { title: 'Notification', message: 'There is a new notification.' };
    return {
      title: template.title,
      message: template.message,
      metadata: {
        templateKey: templateKey || event.eventType,
        recipientUserId: recipient.userId || recipient.id || ''
      }
    };
  }
}
