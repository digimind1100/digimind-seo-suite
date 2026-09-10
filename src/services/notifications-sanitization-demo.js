import { createNotificationsDemoRuntime, notificationDemoContext } from './notifications-demo-runtime.js';
import { containsSensitiveValue } from './notification-sanitizer.js';

async function main() {
  const runtime = await createNotificationsDemoRuntime('notifications-sanitization-demo');
  const event = (await runtime.domainEventService.publish({
    id: 'event-sensitive',
    organizationId: 'demo-org',
    projectId: 'demo-project',
    eventType: 'workflow_completed',
    sourceType: 'workflow',
    sourceId: 'workflow-sensitive',
    actorUserId: 'demo-actor',
    runId: 'run-sensitive',
    payload: { token: 'abc', password: 'pw', apiKey: 'key', authorization: 'Bearer x', nested: { secret: 's' } },
    metadata: { connectionString: 'mongodb://user:password@example' }
  })).event;
  const processed = await runtime.notificationService.processEvent(event, notificationDemoContext);
  const notification = processed.notifications[0];
  const result = {
    sensitiveValuesStored: containsSensitiveValue(event.payload) || containsSensitiveValue(event.metadata) || containsSensitiveValue(notification.metadata) ? 1 : 0,
    sensitiveValuesDelivered: /abc|pw|key|Bearer|mongodb|secret/i.test(`${notification.title} ${notification.message}`) ? 1 : 0,
    warnings: [],
    errors: []
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.sensitiveValuesStored !== 0 || result.sensitiveValuesDelivered !== 0) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
