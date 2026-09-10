import { createNotificationsDemoRuntime, publishApprovalRequested, notificationDemoContext } from './notifications-demo-runtime.js';

async function main() {
  const runtime = await createNotificationsDemoRuntime('notifications-idempotency-demo');
  const event = await publishApprovalRequested(runtime);
  const first = await runtime.notificationService.processEvent(event, notificationDemoContext);
  const second = await runtime.notificationService.processEvent(event, notificationDemoContext);
  await runtime.dispatchService.dispatch(first.deliveryJobs[0].id, 'notification-worker', { system: true, organizationId: 'demo-org', projectId: 'demo-project' });
  const secondDispatch = await runtime.dispatchService.dispatch(first.deliveryJobs[0].id, 'notification-worker', { system: true, organizationId: 'demo-org', projectId: 'demo-project' });
  const result = {
    notificationsCreated: await runtime.repositories.notifications.count(),
    deliveryJobsCreated: await runtime.repositories.jobs.count({ jobType: 'notification_delivery' }),
    duplicatesPrevented: second.duplicatesPrevented,
    duplicateDeliveries: secondDispatch.reason === 'terminal_job' ? 0 : 1,
    warnings: [],
    errors: []
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.notificationsCreated !== 1 || result.deliveryJobsCreated !== 1 || result.duplicateDeliveries !== 0) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
