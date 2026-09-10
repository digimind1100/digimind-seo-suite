import { createNotificationsDemoRuntime, publishApprovalRequested, notificationDemoContext } from './notifications-demo-runtime.js';

async function main() {
  const runtime = await createNotificationsDemoRuntime('notifications-tenant-security-demo');
  const event = await publishApprovalRequested(runtime);
  const processed = await runtime.notificationService.processEvent(event, notificationDemoContext);
  const notification = processed.notifications[0];
  const list = await runtime.notificationService.listNotifications({}, { userId: 'other-user', organizationId: 'other-org' });
  const mark = await runtime.notificationService.markRead(notification.id, { userId: 'other-user', organizationId: 'other-org' });
  const result = {
    crossTenantLeaks: list.notifications.length,
    authorizationBypasses: mark.success ? 1 : 0,
    warnings: [],
    errors: []
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.crossTenantLeaks !== 0 || result.authorizationBypasses !== 0) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
