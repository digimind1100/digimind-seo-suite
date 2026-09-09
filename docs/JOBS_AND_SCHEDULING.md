# Jobs And Scheduling

## Purpose

The jobs layer provides a deterministic foundation for future background execution without introducing a production queue, scheduler, daemon, or worker loop.

Business Operation -> JobService -> SchedulerService -> Queue/Scheduler Contracts -> Adapters -> JobProcessor -> Existing Domain Services

## Job Model

Jobs include scope, lifecycle, retry, idempotency, ownership, claim, and metadata fields: `id`, `organizationId`, `projectId`, `jobType`, `jobName`, `payload`, `status`, `priority`, `scheduledFor`, `availableAt`, `startedAt`, `completedAt`, `failedAt`, `cancelledAt`, `attemptNumber`, `maxAttempts`, `retryPolicy`, `idempotencyKey`, `ownership`, `source`, `createdByUserId`, `workflowId`, `runId`, `taskId`, `lastError`, `claim`, `metadata`, `createdAt`, and `updatedAt`.

Statuses are deterministic: `pending`, `scheduled`, `ready`, `running`, `waiting_retry`, `completed`, `failed`, `cancelled`, and `blocked`.

Priority is simple: `low`, `normal`, `high`, or `critical`. The default is `normal`.

## Ownership And Tenant Scope

Job ownership identifies who or what owns the job lifecycle, using `{ ownerType, ownerId }`. Supported owner types include `system`, `user`, `workflow`, `project`, and `task`.

Ownership is not authorization. Tenant scope still comes from `organizationId`, `projectId`, TenantContext, and AccessControl for external/API-facing reads. Org A jobs must never be visible, cancellable, claimable, or dispatchable by Org B.

## Idempotency

Active duplicate jobs are prevented by logical scope: `organizationId`, `projectId`, `jobType`, and `idempotencyKey`. Terminal jobs are not considered active duplicates. Repository/service checks protect CSV/local flows, and MongoDB includes a supporting compound index for production adapter work.

Example keys:

- `workflow:{workflowId}:resume:{stage}`
- `task:{taskId}:attempt:{attemptNumber}`
- `project:{projectId}:report:{periodKey}`

## Scheduling Rules

Immediate jobs become `ready`. Future `scheduledFor` jobs become `scheduled`. Retry jobs with a future `availableAt` become `waiting_retry`. SchedulerService promotes due jobs only when explicitly called. Terminal jobs are never promoted.

There is no `setInterval`, polling process, cron daemon, or external scheduler in this milestone.

## Claims And Lease Expiry

Claims use `{ claimedBy, claimedAt, claimExpiresAt }`. Ready jobs can be claimed. An active unexpired claim blocks other workers. Expired claims can be reclaimed. Completed, failed, and cancelled jobs cannot be claimed. The default lease is 60000 ms. Future heartbeat behavior should extend claim leases without changing the JobRepository contract.

## Retry Rules

`attemptNumber` starts at `0` and increments when a job is claimed for execution. Retryable failure with remaining attempts transitions to `waiting_retry`; otherwise the job becomes terminal `failed`.

Supported backoff types:

- `fixed`: `availableAt = failedAt + baseDelayMs`
- `exponential`: `delay = baseDelayMs * 2^(attemptNumber - 1)`, capped by `maxDelayMs`

Completed, cancelled, approval-rejected, permission-denied, and cross-tenant-denied work should not be retried.

## Contracts

QueueProvider exposes `enqueue`, `remove`, `get`, `listReady`, `claim`, `acknowledge`, `fail`, and `release`.

SchedulerProvider exposes `schedule`, `cancel`, `getDueJobs`, and `reschedule`.

JobProcessor exposes `processorName`, `supportedJobTypes`, `canProcess(job)`, and `process(job, context)`.

JobDispatchService performs one explicit dispatch at a time: ready job -> claim -> processor -> complete or fail. It does not run continuously.

## Audit Integration

JobService emits high-level audit events for `job_created`, `job_scheduled`, `job_ready`, `job_claimed`, `job_completed`, `job_failed`, `job_retry_scheduled`, and `job_cancelled`. Full sensitive payloads are not copied into audit metadata.

## Future Adapters

Future QueueProvider or SchedulerProvider adapters may target Redis/BullMQ, SQS, Cloud Scheduler, Temporal, or other infrastructure. Those adapters must remain replaceable without rewriting JobService, SchedulerService, or domain services.
