# Audit Logging

## Purpose

The audit layer records meaningful server-generated activity for DigiMind SEO Suite without becoming event sourcing or request logging.

Trusted Actor -> Tenant Context -> Domain Action -> AuditService -> AuditRepository -> Storage Adapter

## Event Model

Audit events include stable fields such as `id`, `organizationId`, `projectId`, `actorUserId`, `actorRole`, `action`, `category`, `targetType`, `targetId`, `outcome`, `requestId`, `workflowId`, `runId`, `timestamp`, `summary`, `metadata`, and `createdAt`. Optional fields are populated only when relevant.

## Categories And Outcomes

Categories are deterministic and intentionally small: `authentication`, `organization`, `membership`, `project`, `workflow`, `task`, `approval`, `execution`, `recovery`, `configuration`, `security`, and `system`.

Outcomes describe the result of the audited action: `success`, `failure`, `denied`, `blocked`, `pending`, or `cancelled`.

## Tenant Scoping

Audit repository filters provide data scoping only. API-facing activity reads must still pass through AuthenticationProvider, TenantContextService, and AccessControlService. Project activity verifies that the project belongs to the resolved organization before events are returned.

Actor fields come from trusted server context: `userId`, `organizationId`, `projectId`, `role`, and `requestId`. Request bodies, headers, or client-supplied fields such as `actorRole`, `performedBy`, ownership, or permissions are never authoritative.

## Immutability

Audit repositories are append-oriented and expose `append`, `findById`, `list`, and `count`. Normal application services do not update or delete audit records. Future retention, deletion, export, or legal hold behavior should be added as a separate compliance/admin capability.

## Sanitization

Audit metadata is sanitized recursively. Sensitive keys such as `password`, `secret`, `token`, `authorization`, `cookie`, `apiKey`, `api_key`, `mongodbUri`, `connectionString`, `clerkSecret`, and `hashKey` are redacted before persistence. Request bodies are not stored automatically.

## Security Events

Significant authorization failures are audited with safe metadata only. Current examples include `authentication_failed`, `cross_tenant_access_blocked`, `permission_denied`, and `access_denied`. Credentials, authorization headers, JWTs, cookies, API keys, Clerk secrets, MongoDB URIs, and full credential payloads must never be stored.

## Operational Boundaries

ExecutionTrackingService stores detailed execution records, including worker attempt lifecycle and result summaries. AuditService stores high-level actor/action history such as approval decisions, workflow lifecycle milestones, worker execution outcomes, recovery decisions, and security denials.

Audit write failures are reported as audit warnings and should not automatically fail ordinary non-security business actions. Critical workflows should preserve strong observability, but transaction semantics are not redesigned in this foundation milestone.

## Future Considerations

Future compliance work may add retention policies, administrative export, legal hold, tamper-evident hashes, external audit sinks, or stricter transactional behavior. Those additions should preserve the AuditRepository contract and not couple domain services to a vendor.
