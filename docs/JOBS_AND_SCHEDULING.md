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

Sequential local flows check active duplicates by `organizationId`, `projectId`, `jobType`, and `idempotencyKey`. Terminal jobs are not considered active duplicates. The current MongoDB compound index is **not unique**; service/CSV read checks do not enforce concurrent uniqueness.

Example keys:

- `workflow:{workflowId}:resume:{stage}`
- `task:{taskId}:attempt:{attemptNumber}`
- `project:{projectId}:report:{periodKey}`

## Scheduling Rules

Immediate jobs become `ready`. Future `scheduledFor` jobs become `scheduled`. Retry jobs with a future `availableAt` become `waiting_retry`. SchedulerService promotes due jobs only when explicitly called. Terminal jobs are never promoted.

There is no `setInterval`, polling process, cron daemon, or external scheduler in this milestone.

## Claims And Lease Expiry

The existing local runtime uses legacy `{ claimedBy, claimedAt, claimExpiresAt }` claims with a default 60000 ms lease. Sequential CSV checks restrict claims to ready/running jobs and block another worker before expiry. These checks are not distributed concurrency guarantees. The existing MongoDB job implementation reads before writing and does not atomically enforce eligibility, cancellation, or lease ownership. C2-A does not change that implementation.

### C2-A internal claim schema

The model additionally accepts the following future persisted structure:

```js
claim: {
  claimId: 'unique-acquisition-id',
  claimedBy: 'worker-identity',
  fencingToken: 7,
  leaseExpiresAt: '2026-10-15T10:01:00.000Z',
  scope: { scopeType: 'project', organizationId: 'org-a', projectId: 'project-a' }
}
```

`claimId` identifies one acquisition; uniqueness must be enforced by the future storage implementation, not model validation. IDs must be nonempty strings without surrounding whitespace. `fencingToken` must be a positive safe integer, independently of `attemptNumber`. Expiration must be a valid canonical UTC ISO timestamp with milliseconds. Partial credentials, mixed legacy/new fields, invalid scope, and mismatched claim/job tenants or projects are rejected. Normalization retains only the defined fenced fields, not caller assertions of authority.

`inspectJobClaim` distinguishes `unclaimed` (null), `legacy` (the complete old shape), `fenced` (complete new structure), `released` (new structure retaining scope/generation with claimId, claimedBy and leaseExpiresAt all null), and `malformed`. A supplied `referenceTime` can label a fenced structure `expired` or `not_expired`; without one, lease state is `unverified`. All classifications return `ownershipVerified:false` and `authorizesExecution:false`. Even a future-dated timestamp supplied by a caller proves no ownership. Released is a record shape, not a new job status or an implemented release operation.

Complete legacy claims use a separate timestamp validator: parseable nonempty timestamp strings are accepted, including UTC without milliseconds (`2026-10-15T10:00:00Z`), timezone offsets (`2026-10-15T15:00:00+05:00`), and canonical UTC (`2026-10-15T10:00:00.000Z`). Timestamp text and its represented instant are preserved; no canonicalization or CSV migration runs. Missing/unparseable timestamps and invalid ISO calendar dates remain rejected. The pre-C2-A baseline did not validate timestamp syntax; FIX1 restores valid legacy representations while retaining C2-A's rejection of malformed/incomplete claims. This compatibility rule does not relax the canonical UTC millisecond requirement for new fenced claims or referenceTime, and legacy claims never gain claimId, fencingToken, or verified ownership.

**Job claim ownership does not authorize external provider dispatch.**

### Internal scope and compatibility

`validateJobScope` requires an organization. Project scope requires a project ID; existing jobs with a project ID can derive `scopeType:'project'`. Organization-only scope requires explicit `scopeType:'organization'` and an empty project ID. A missing project never means unrestricted ownership access. Fenced claim scope must exactly match the job's scope.

Nullable-scope policy A: createJobModel normalizes scopeType:null to absence, matching missing scopeType and old empty CSV cells. This preserves baseline compatibility (the baseline had no scopeType field) and makes model/CSV round-trips consistent. Project IDs still determine project scope under strict validation; missing/null scopeType without a project ID cannot satisfy strict ownership scope. Organization-only fenced ownership still requires explicit scopeType:'organization'.

For compatibility only, old unclaimed/legacy-claimed jobs without project ID or scopeType still normalize and validate as legacy records. They fail strict ownership-scope validation until explicitly migrated to organization scope. No scope is inferred for them. C2-A does not change service/API authorization behavior, which remains a separate future concern.

The CSV header appends `scopeType`, preserving the positions of all existing columns; old rows read it as absent. The existing JSON claim column stores either complete legacy claims or the new structure without upgrading legacy claims. Malformed/partial claims fail validation rather than acquiring invented credentials; such existing records require owner-reviewed repair. No migration is run here.

CSV is local development storage for a single writer, with no distributed concurrency safety. It can round-trip the future schema, but its legacy claim, release, and status mutation paths reject fenced/released records with `job_fenced_runtime_not_implemented`. Existing complete legacy claims with valid timestamps retain their local behavior. No new fenced ownership operation is implemented or activated.

### Future storage requirements

The separate exported `futureJobOwnershipContract` is an optional, unimplemented specification. It is not added to the mandatory `jobRepositoryContract`, and current method signatures remain intact. Every future operation takes job/organization scope plus explicit project or organization-level scope. Success returns the updated persisted job; missing job, scope mismatch, stale credentials/state/version or expired lease returns null with no mutation. Invalid request structure throws a validation error. Storage errors propagate; an ambiguous write requires authoritative readback.

| Future operation | Credentials / expected state | Lease and authority requirement |
|---|---|---|
| acquireClaim | Fresh claimId and claimedBy; expected ready/running status and expectedVersion | Atomic eligibility and version match; due ready work must be unowned/expired, running reclaim expired/released; storage assigns next generation and expiry |
| heartbeat | Matching claimId, claimedBy, fencingToken; running and expectedVersion | Active lease at atomic mutation; storage computes extension |
| complete | Same complete credentials; running and expectedVersion | Active lease at mutation; clear ownership while retaining generation; local completion is not provider evidence |
| fail | Same complete credentials; running and expectedVersion | Active lease at mutation; existing local retry policy only; uncertainty cannot authorize resend |
| release | Same complete credentials; running and expectedVersion | Active lease at mutation; retain scope/generation, clear credentials, leave running; no automatic enqueue or dispatch |
| cancel | Nonterminal expected status/version and separate cancellation authorization; worker-initiated calls also require full matching credentials | Authorized cancellation may invalidate active/expired ownership; worker-initiated cancellation requires active lease; already-sent provider work cannot be recalled by a local write |

`expectedVersion` specifies a future persisted job concurrency version; no version mutation or runtime CAS is introduced in C2-A. Future MongoDB ownership must use one conditional mutation, server-authoritative time, atomic generation increments, tenant predicates and stale-owner rejection. Caller timestamps cannot establish or extend production leases. Broad updates must not bypass the predicates. Unsupported server-time capabilities must fail closed. PH-02C1 attempt fencing remains separate and unchanged.

## Retry Rules

`attemptNumber` starts at `0` and increments when a job is claimed for execution. Retryable failure with remaining attempts transitions to `waiting_retry`; otherwise the job becomes terminal `failed`.

Supported backoff types:

- `fixed`: `availableAt = failedAt + baseDelayMs`
- `exponential`: `delay = baseDelayMs * 2^(attemptNumber - 1)`, capped by `maxDelayMs`

Completed, cancelled, approval-rejected, permission-denied, and cross-tenant-denied work should not be retried.

### Identity and uncertainty policy

| Identity | Meaning |
|---|---|
| jobId | Local scheduling/work record identity (`job.id`) |
| taskId | Referenced domain task |
| logicalOperationId | Stable semantic external operation across retries and replacement jobs; documented here, not added to the Job model |
| claimId | One ownership acquisition identity |
| fencingToken | Durable ownership generation, incremented on future reclaim |
| attemptNumber | Existing local claim/retry counter; not an ownership credential or provider execution counter |
| executionAttemptId | One separately authorized execution attempt; PH-02C1 stores this as `attemptId` |

The current runtime increments attemptNumber when claiming; C2-A preserves that behavior. Future reclaim must increment ownership generation without silently spending provider execution retry budget. Changing a job or claim ID must not create a fresh logical operation. New execution attempts require separate authorization; a completed job does not prove provider completion, and worker failure does not prove provider failure. Unknown provider outcome blocks automatic resend and requires authoritative reconciliation.

**Uncertainty reduces automation; it never expands authority.**

### Proposed C2-B idempotency migration policy (not implemented)

Use a unique active-equivalent key over organizationId, explicit scopeType, canonical projectId (empty for explicit organization scope), jobType and a nonempty normalized idempotencyKey. Active means pending, scheduled, ready, running, waiting_retry or blocked; completed, failed and cancelled history is excluded. Empty/missing keys opt out of deduplication and must be excluded from the partial unique index, rather than colliding as one key. Decide and validate the exact supported Mongo partial-filter representation in C2-B.

Before index creation, inventory duplicates, missing/ambiguous scope and inconsistent keys. Resolve them through owner-reviewed migration; do not silently delete jobs, merge execution histories, infer organization scope, or promote uncertain work. Index creation/readiness failure must fail closed for the future ownership capability; no fallback to application read checks or alternate storage. Existing terminal history is retained. No MongoDB index or migration is changed in C2-A, and uniqueness is not currently enforced or proven.

### Deferred phases

- C2-B: MongoDB atomic claiming, generation persistence, server time and uniqueness indexes.
- C2-C: Runtime heartbeat, completion, failure and release fencing, including bypass prevention.
- C2-D: Runtime cancellation and tenant isolation enforcement.
- C2-E: Real MongoDB independent-process concurrency and persistence tests.
- C2-F: Dispatch integration assessment and separately authorized integration, including job-to-attempt ownership handoff.

No scheduler, worker loop, recovery engine, provider adapter, automatic retry authority, execution-attempt integration, public status or Control Plane lifecycle is introduced by this foundation.

## Contracts

QueueProvider exposes `enqueue`, `remove`, `get`, `listReady`, `claim`, `acknowledge`, `fail`, and `release`.

SchedulerProvider exposes `schedule`, `cancel`, `getDueJobs`, and `reschedule`.

JobProcessor exposes `processorName`, `supportedJobTypes`, `canProcess(job)`, and `process(job, context)`.

JobDispatchService performs one explicit dispatch at a time: ready job -> claim -> processor -> complete or fail. It does not run continuously.

## Audit Integration

JobService emits high-level audit events for `job_created`, `job_scheduled`, `job_ready`, `job_claimed`, `job_completed`, `job_failed`, `job_retry_scheduled`, and `job_cancelled`. Full sensitive payloads are not copied into audit metadata.

## Future Adapters

Future QueueProvider or SchedulerProvider adapters may target Redis/BullMQ, SQS, Cloud Scheduler, Temporal, or other infrastructure. Those adapters must remain replaceable without rewriting JobService, SchedulerService, or domain services.
