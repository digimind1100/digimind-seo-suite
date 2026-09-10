# Notifications

## Flow

DomainEvent -> Notification Policy -> Recipient Resolution -> Notification -> Existing JobService -> NotificationDeliveryProcessor -> NotificationDeliveryProvider -> Channel Adapter

The foundation is server-generated only. It does not include UI, SMTP, Gmail, WhatsApp, Slack API, SMS, webhooks, Redis, a new queue, a daemon, browser automation, or AI-generated notification text.

## Models

DomainEvent records business/system lifecycle facts with `organizationId`, optional `projectId`, `eventType`, deterministic `category`, source, actor, workflow/run/task links, sanitized `payload`, sanitized `metadata`, and timestamps.

Notification records per-recipient awareness with event linkage, `recipientUserId`, `channel`, deterministic title/message, `deliveryStatus`, `readStatus`, priority, deduplication key, optional delivery job ID, metadata, and timestamps.

NotificationPreference stores simple per-user opt-in/out by `organizationId`, `userId`, `eventType`, and `channel`.

## Policies and Recipients

Policies are configuration-driven in `src/config/notifications.config.js`. Supported recipient strategies are `actor`, `project_owner`, `organization_owner`, `project_members`, `organization_admins`, and `explicit_user`.

Recipient resolution uses persisted organization memberships, projects, and users. It respects organization/project scope, active membership, and active user status. Suspended memberships and suspended/disabled users are excluded by default.

`forceDelivery` defaults to `false` and is reserved for critical security/account-access cases.

## Delivery and Idempotency

NotificationService never calls external providers. It creates notifications and schedules `notification_delivery` jobs through the existing JobService. Delivery jobs use idempotency keys shaped like `notification:{notificationId}:delivery:{channel}`.

Deduplication is scoped by `organizationId`, `recipientUserId`, `channel`, and `deduplicationKey`, so processing the same event twice does not create duplicate notifications or delivery jobs.

Retries are owned by the existing job retry framework. The in-app provider is deterministic and normally succeeds. Unavailable future channels return `notification_provider_unavailable` with `retryable: false`.

## Security

Tenant isolation is conservative: users can read and mark only their own notifications. Admins and owners do not automatically read other users' notifications.

Payload and metadata sanitization redacts nested sensitive keys such as password, token, authorization, cookie, secret, apiKey, database URI, connection string, Clerk secrets, and DataForSEO credentials. Notification templates do not copy raw event payload details into messages.

## Future Adapters

Future email, webhook, Slack, and SMS adapters should implement `NotificationDeliveryProvider` and register through `NotificationDeliveryProviderRegistry`. NotificationService should not change for vendor-specific delivery.
