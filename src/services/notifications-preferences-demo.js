import { createNotificationsDemoRuntime, notificationDemoContext } from './notifications-demo-runtime.js';

async function main() {
  const runtime = await createNotificationsDemoRuntime('notifications-preferences-demo');
  await runtime.repositories.preferences.setPreference({ organizationId: 'demo-org', userId: 'demo-actor', eventType: 'workflow_completed', channel: 'in_app', enabled: false });
  const event = (await runtime.domainEventService.publish({ id: 'event-workflow-completed', organizationId: 'demo-org', projectId: 'demo-project', eventType: 'workflow_completed', sourceType: 'workflow', sourceId: 'workflow-1', actorUserId: 'demo-actor', runId: 'run-1' })).event;
  const suppressed = await runtime.notificationService.processEvent(event, notificationDemoContext);
  const forceRuntime = await createNotificationsDemoRuntime('notifications-preferences-force-demo', { policies: [{ id: 'force-security', eventType: 'security_access_denied', channel: 'in_app', recipientStrategy: 'actor', enabled: true, priority: 'critical', templateKey: 'security_access_denied', forceDelivery: true }] });
  await forceRuntime.repositories.preferences.setPreference({ organizationId: 'demo-org', userId: 'demo-actor', eventType: 'security_access_denied', channel: 'in_app', enabled: false });
  const securityEvent = (await forceRuntime.domainEventService.publish({ id: 'event-security', organizationId: 'demo-org', projectId: 'demo-project', eventType: 'security_access_denied', sourceType: 'access-control', sourceId: 'denial-1', actorUserId: 'demo-actor' })).event;
  const forced = await forceRuntime.notificationService.processEvent(securityEvent, notificationDemoContext);
  const result = {
    notificationsCreated: suppressed.notificationsCreated,
    suppressed: suppressed.suppressed,
    deliveryJobsCreated: suppressed.deliveryJobsCreated,
    forceDeliveryCreated: forced.notificationsCreated,
    warnings: [],
    errors: []
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.notificationsCreated !== 0 || result.suppressed !== 1 || result.deliveryJobsCreated !== 0 || result.forceDeliveryCreated !== 1) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
