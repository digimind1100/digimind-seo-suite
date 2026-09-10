import assert from 'node:assert/strict';
import test from 'node:test';
import { createDomainEvent, validateDomainEvent } from '../models/domain-event.js';
import { createNotification, validateNotification } from '../models/notification.js';
import { createNotificationPreference } from '../models/notification-preference.js';
import { DomainEventRepository } from '../data/domain-event-repository.js';
import { NotificationRepository } from '../data/notification-repository.js';
import { NotificationPreferenceRepository } from '../data/notification-preference-repository.js';
import { NotificationDeliveryProviderRegistry } from '../notifications/notification-delivery-provider-registry.js';
import { InAppNotificationProvider } from '../notifications/in-app-notification-provider.js';
import { NotificationTemplateService } from './notification-template-service.js';
import { containsSensitiveValue } from './notification-sanitizer.js';
import { createNotificationsDemoRuntime, publishApprovalRequested, notificationDemoContext } from './notifications-demo-runtime.js';

test('DomainEvent and Notification models validate stable categories, statuses, and append-only repositories', async () => {
  const runtime = await createNotificationsDemoRuntime('notification-model-test');
  const event = createDomainEvent({ id: 'event-model', organizationId: 'demo-org', eventType: 'approval_requested', sourceType: 'approval', sourceId: 'approval-model' });
  const notification = createNotification({ organizationId: 'demo-org', eventId: 'event-model', eventType: 'approval_requested', recipientUserId: 'demo-owner', channel: 'in_app', title: 'Approval required', message: 'A pending action requires your approval.', deduplicationKey: 'approval:approval-model:requested:demo-owner' });

  assert.equal(validateDomainEvent(event), true);
  assert.equal(validateNotification(notification), true);
  await runtime.repositories.events.append(event);
  await assert.rejects(() => runtime.repositories.events.append(event), /already exists/);
  assert.equal(await runtime.repositories.events.count({ eventType: 'approval_requested' }), 1);
  assert.equal(typeof runtime.repositories.events.update, 'undefined');
});

test('policy matching, recipient resolution, disabled users, suspended memberships, preferences, force delivery, and dedupe are deterministic', async () => {
  const runtime = await createNotificationsDemoRuntime('notification-policy-test');
  await runtime.repositories.users.create({ id: 'disabled-owner', email: 'disabled-owner@demo.local', status: 'disabled' });
  await runtime.repositories.memberships.create({ id: 'member-disabled-owner', organizationId: 'demo-org', userId: 'disabled-owner', role: 'owner', status: 'active' });
  await runtime.repositories.users.create({ id: 'suspended-owner', email: 'suspended-owner@demo.local', status: 'active' });
  await runtime.repositories.memberships.create({ id: 'member-suspended-owner', organizationId: 'demo-org', userId: 'suspended-owner', role: 'owner', status: 'suspended' });

  const event = await publishApprovalRequested(runtime);
  const first = await runtime.notificationService.processEvent(event, notificationDemoContext);
  const second = await runtime.notificationService.processEvent(event, notificationDemoContext);
  assert.equal(first.notificationsCreated, 1);
  assert.equal(first.notifications[0].recipientUserId, 'demo-owner');
  assert.equal(second.notificationsCreated, 0);
  assert.equal(second.duplicatesPrevented, 1);

  await runtime.repositories.preferences.setPreference(createNotificationPreference({ organizationId: 'demo-org', userId: 'demo-actor', eventType: 'workflow_completed', channel: 'in_app', enabled: false }));
  const workflow = (await runtime.domainEventService.publish({ id: 'event-pref', organizationId: 'demo-org', projectId: 'demo-project', eventType: 'workflow_completed', sourceType: 'workflow', sourceId: 'wf', actorUserId: 'demo-actor', runId: 'run-pref' })).event;
  const suppressed = await runtime.notificationService.processEvent(workflow, notificationDemoContext);
  assert.equal(suppressed.suppressed, 1);

  const security = (await runtime.domainEventService.publish({ id: 'event-force', organizationId: 'demo-org', projectId: 'demo-project', eventType: 'security_access_denied', sourceType: 'access-control', sourceId: 'denial', actorUserId: 'demo-actor' })).event;
  await runtime.repositories.preferences.setPreference({ organizationId: 'demo-org', userId: 'demo-actor', eventType: 'security_access_denied', channel: 'in_app', enabled: false });
  const forced = await runtime.notificationService.processEvent(security, notificationDemoContext);
  assert.equal(forced.notificationsCreated, 1);
});

test('delivery jobs reuse JobService idempotency, providers normalize results, and read access is tenant/user scoped', async () => {
  const runtime = await createNotificationsDemoRuntime('notification-delivery-test');
  const event = await publishApprovalRequested(runtime);
  const processed = await runtime.notificationService.processEvent(event, notificationDemoContext);
  const notification = processed.notifications[0];

  assert.equal(processed.deliveryJobsCreated, 1);
  assert.equal((await runtime.notificationService.queueDelivery(notification, notificationDemoContext)).duplicate, true);
  const delivered = await runtime.dispatchService.dispatch(processed.deliveryJobs[0].id, 'notification-worker', { system: true, organizationId: 'demo-org', projectId: 'demo-project' });
  assert.equal(delivered.success, true);
  assert.equal((await runtime.repositories.notifications.findById(notification.id)).deliveryStatus, 'delivered');

  const registry = new NotificationDeliveryProviderRegistry({ providers: [new InAppNotificationProvider()] });
  assert.equal(registry.resolve('in_app').isAvailable(), true);
  const unavailable = await registry.resolve('email').deliver(notification);
  assert.equal(unavailable.success, false);
  assert.equal(unavailable.failure.code, 'notification_provider_unavailable');

  assert.equal((await runtime.notificationService.getNotification(notification.id, { userId: 'other-user', organizationId: 'other-org' })).success, false);
  assert.equal((await runtime.notificationService.listNotifications({}, { userId: 'other-user', organizationId: 'other-org' })).notifications.length, 0);
  assert.equal((await runtime.notificationService.markRead(notification.id, { userId: 'other-user', organizationId: 'other-org' })).success, false);
  const read = await runtime.notificationService.markRead(notification.id, { userId: 'demo-owner', organizationId: 'demo-org' });
  const readAgain = await runtime.notificationService.markRead(notification.id, { userId: 'demo-owner', organizationId: 'demo-org' });
  assert.equal(read.notification.readStatus, 'read');
  assert.equal(readAgain.notification.readStatus, 'read');
});

test('templates avoid raw payload details and nested sensitive event metadata is sanitized', async () => {
  const runtime = await createNotificationsDemoRuntime('notification-sanitizer-test');
  const event = (await runtime.domainEventService.publish({ id: 'event-secret-test', organizationId: 'demo-org', projectId: 'demo-project', eventType: 'workflow_completed', sourceType: 'workflow', sourceId: 'wf-secret', actorUserId: 'demo-actor', runId: 'run-secret', payload: { password: 'pw', nested: { apiKey: 'key' } }, metadata: { authorization: 'Bearer token' } })).event;
  const processed = await runtime.notificationService.processEvent(event, notificationDemoContext);
  assert.equal(containsSensitiveValue(event.payload), false);
  assert.equal(containsSensitiveValue(event.metadata), false);
  assert.equal(containsSensitiveValue(processed.notifications[0].metadata), false);
  assert.deepEqual(new NotificationTemplateService().render('workflow_completed', event).message, 'The SEO workflow completed successfully.');
});

test('CSV repositories preserve nested values and preference semantics', async () => {
  const runtime = await createNotificationsDemoRuntime('notification-csv-test');
  assert.ok(runtime.repositories.events instanceof DomainEventRepository);
  assert.ok(runtime.repositories.notifications instanceof NotificationRepository);
  assert.ok(runtime.repositories.preferences instanceof NotificationPreferenceRepository);
  const event = await publishApprovalRequested(runtime, 'event-csv');
  const processed = await runtime.notificationService.processEvent(event, notificationDemoContext);
  assert.equal((await runtime.repositories.notifications.findByDeduplicationKey({ organizationId: 'demo-org', recipientUserId: 'demo-owner', channel: 'in_app', deduplicationKey: processed.notifications[0].deduplicationKey })).id, processed.notifications[0].id);
  await runtime.repositories.preferences.setPreference({ organizationId: 'demo-org', userId: 'demo-owner', eventType: 'approval_requested', channel: 'in_app', enabled: false });
  assert.equal((await runtime.repositories.preferences.getPreference({ organizationId: 'demo-org', userId: 'demo-owner', eventType: 'approval_requested', channel: 'in_app' })).enabled, false);
});
