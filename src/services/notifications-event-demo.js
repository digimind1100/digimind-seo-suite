import { createNotificationsDemoRuntime, publishApprovalRequested, notificationDemoContext } from './notifications-demo-runtime.js';

async function main() {
  const runtime = await createNotificationsDemoRuntime('notifications-event-demo');
  const event = await publishApprovalRequested(runtime);
  const processed = await runtime.notificationService.processEvent(event, notificationDemoContext);
  const delivered = await runtime.dispatchService.dispatch(processed.deliveryJobs[0].id, 'notification-worker', { system: true, organizationId: 'demo-org', projectId: 'demo-project' });
  const result = {
    eventsPublished: await runtime.repositories.events.count(),
    notificationsCreated: processed.notificationsCreated,
    deliveryJobsCreated: processed.deliveryJobsCreated,
    delivered: delivered.success ? 1 : 0,
    duplicateNotifications: processed.duplicatesPrevented,
    warnings: processed.warnings,
    errors: processed.errors
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length || result.delivered !== 1) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
