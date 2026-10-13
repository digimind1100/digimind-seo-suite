# DigiMind Database

## Production Persistence

DigiMind persistence follows:

Domain Services -> Repository Contracts -> Storage Provider -> MongoDB Adapter

MongoDB is infrastructure, not domain architecture. Domain services continue to use DigiMind application IDs such as `project-...`, not MongoDB `_id` values.

## Collections

- `organizations`
- `users`
- `external_identities`
- `organization_memberships`
- `projects`
- `prospects`
- `tasks`
- `approvals`
- `execution_records`
- `operational_runs`
- `audit_events`
- `jobs`
- `domain_events`
- `notifications`
- `notification_preferences`
- `report_snapshots`
- `search_markets`
- `seo_keywords`
- `project_pages`
- `seo_competitors`
- `serp_snapshots`
- `keyword_metrics_snapshots`
- `technical_page_snapshots`
- `technical_seo_issues`
- `technical_crawl_runs`
- `project_internal_links`
- `content_items`
- `content_analysis_snapshots`
- `content_opportunities`
- `content_briefs`
- `search_performance_sources`
- `performance_sync_runs`
- `search_performance_records`
- `search_performance_signals`
- `seo_changes`
- `seo_change_sets`
- `seo_impact_observations`
- `seo_learning_evidence`
- `seo_learning_patterns`
- `seo_optimization_candidates`
- `digimind_migrations`

`seo_goals` are currently embedded in project records and are not separately persisted.

## Indexes

Core indexes are defined in `src/storage/mongo-index-manager.js`.

- `organizations`: unique `id`, unique `slug`
- `users`: unique `id`, unique `email`
- `external_identities`: unique `id`, unique `provider + providerUserId`, `userId`
- `organization_memberships`: unique `id`, unique `organizationId + userId`, `organizationId + role`, `userId`
- `projects`: unique `id`, `organizationId`, `organizationId + status`, unique `organizationId + domain`
- `prospects`: unique `id`, `projectId`, `projectId + domain`, `projectId + status`
- `tasks`: unique `id`, `projectId + status`, `projectId + category`, `projectId + createdAt`
- `approvals`: unique `id`, `projectId + status`, `payload.taskId`, `projectId + createdAt`
- `execution_records`: unique `id`, `projectId + taskId`, `taskId + attemptNumber`, `projectId + executionStatus`, `projectId + createdAt`
- `operational_runs`: unique `id`, unique `organizationId + projectId + id`, `projectId + status`, `projectId + createdAt`, `organizationId + projectId + runType + scopeKey + status`, unique partial active Control Plane guard on `organizationId + projectId + runType + scopeKey` where `runType = seo_operations_control` and `status in [pending, running]`, `id + recordVersion`
- `audit_events`: unique `id`, `organizationId + createdAt`, `projectId + createdAt`, `actorUserId + createdAt`, `action + createdAt`, `category + createdAt`, `targetType + targetId`, `requestId`, `workflowId`, `runId`
- `jobs`: unique `id`, `organizationId + createdAt`, `projectId + status + createdAt`, `status + availableAt`, `scheduledFor + status`, `organizationId + projectId + jobType + idempotencyKey`, `workflowId`, `runId`, `taskId`
- `domain_events`: unique `id`, `organizationId + occurredAt`, `projectId + occurredAt`, `eventType + occurredAt`, `sourceType + sourceId`, `workflowId`, `runId`, `taskId`
- `notifications`: unique `id`, `organizationId + createdAt`, `projectId + createdAt`, `recipientUserId + createdAt`, `recipientUserId + readStatus + createdAt`, `deliveryStatus + createdAt`, `channel + deliveryStatus`, unique `organizationId + recipientUserId + channel + deduplicationKey`, `eventId`
- `notification_preferences`: unique `id`, unique `organizationId + userId + eventType + channel`, `userId`
- `report_snapshots`: unique `id`, `organizationId + generatedAt`, `projectId + generatedAt`, `reportType + generatedAt`
- `search_markets`: unique `id`, unique `organizationId + projectId + countryCode + languageCode + device + searchEngine`, `organizationId + projectId + isPrimary`
- `seo_keywords`: unique `id`, unique `organizationId + projectId + marketId + normalizedKeyword`, `organizationId + projectId + status`, `organizationId + projectId + priority`, `targetPageId`
- `project_pages`: unique `id`, unique `organizationId + projectId + normalizedUrl`, `organizationId + projectId + status`, `primaryKeywordId`
- `seo_competitors`: unique `id`, unique `organizationId + projectId + normalizedDomain`, `organizationId + projectId + status`, `organizationId + projectId + priority`
- `serp_snapshots`: unique `id`, `organizationId + projectId + capturedAt`, `keywordId + capturedAt`, `marketId + capturedAt`, `provider`
- `keyword_metrics_snapshots`: unique `id`, `organizationId + projectId + capturedAt`, `keywordId + capturedAt`, `marketId + capturedAt`, `provider`
- `content_items`: unique `id`, `organizationId + projectId`, `projectId + status`, `projectPageId`, `primaryKeywordId`
- `content_analysis_snapshots`: unique `id`, `projectId + contentItemId + capturedAt`
- `content_opportunities`: unique `id`, `projectId + status + opportunityType`, `keywordId`, `contentItemId`
- `content_briefs`: unique `id`, `projectId + status`, `keywordId`, `contentItemId`
- `search_performance_sources`: unique `id`, `organizationId + projectId`, unique `projectId + provider`
- `performance_sync_runs`: unique `id`, `organizationId + projectId`, `projectId + startedAt`, `sourceId + startedAt`
- `search_performance_records`: unique `id`, `organizationId + projectId + date`, `projectId + normalizedQuery + date`, `projectId + normalizedPageUrl + date`, `projectId + syncRunId`, unique `observationKey`
- `search_performance_signals`: unique `id`, `projectId + signalType + status`, `keywordId`, `projectPageId`
- `seo_changes`: unique `id`, `organizationId + projectId`, `projectId + appliedAt`, `projectId + changeType + appliedAt`, `changeSetId`, affected entity lookup
- `seo_change_sets`: unique `id`, `organizationId + projectId`, `projectId + appliedAt`
- `seo_impact_observations`: unique `id`, `organizationId + projectId`, `changeId`, `changeSetId`, affected entity lookup, `projectId + observedAt`, `status`, unique `dedupeKey`
- `seo_learning_evidence`: unique `id`, `organizationId + projectId`, `projectId + observedAt`, `projectId + evidenceType`, `impactObservationId`, unique `dedupeKey`
- `seo_learning_patterns`: unique `id`, `organizationId + projectId`, `projectId + patternType`, `projectId + evidenceStrength`, unique `organizationId + projectId + patternType + patternKey`
- `seo_optimization_candidates`: unique `id`, `organizationId + projectId`, `projectId + status`, `projectId + candidateType`, `learningPatternId`, `dedupeKey`

## Connection Management

`MongoConnectionManager` owns a reusable `MongoClient`, one connection pool, safe connect/disconnect behavior, health ping, missing-config handling, reconnect-safe connect reuse, and sanitized errors.

Configuration:

```text
DIGIMIND_STORAGE_PROVIDER=mongodb
MONGODB_URI=
MONGODB_DB_NAME=digimind_seo_suite
MONGODB_CONNECT_TIMEOUT_MS=10000
MONGODB_SERVER_SELECTION_TIMEOUT_MS=10000
```

Never log connection strings, usernames, passwords, tokens, or raw credential-bearing errors.

## Tenant Scoping

Mongo repositories support `organizationId` and `projectId` filters where appropriate. Repository filtering is data isolation support, not authorization.

Authorization remains:

Verified Identity -> Membership -> TenantContext -> AccessControl -> Scoped Repository

## Serialization

Mongo repository output must match CSV repository output for domain use:

- Application `id` fields are preserved.
- Mongo `_id` is removed before returning entities.
- Arrays, metadata, approval payloads, execution `resultData`, operational run stages, metrics, warnings, errors, and timeline remain plain JavaScript values.
- Date/timestamp fields remain ISO strings at the service boundary.

## Audit Rules

Execution records are append-oriented:

- New execution attempts create new records.
- `started` to `executed` or `failed` updates the same attempt record.
- Blocked approval checks may use `attemptNumber: 0`.
- History must not be destructively rewritten.

Operational runs preserve stage/timeline metadata and should remain audit-safe.

Audit events preserve trusted actor/activity/security history and are append-oriented.

Jobs preserve scheduling and execution envelope state. Job payload, retry policy, ownership, claim, error, and metadata fields should remain plain JavaScript values at the repository boundary, with no MongoDB `_id` leakage.

Domain events are append-oriented and stored in `domain_events`. Notifications are per recipient and preserve delivery/read status separately. Notification preferences are simple per-user, per-event, per-channel records.

Report snapshots are immutable saved read models. Analytics queries read authoritative collections directly through repository contracts; future specialized analytics storage can add adapter-level indexes or aggregate helpers without coupling services to a database vendor.

SEO intelligence records preserve normalized keyword, URL, domain, SERP result, and metric provenance fields as plain JavaScript values at the repository boundary. SERP snapshots and keyword metric snapshots are append-oriented history records; later refreshes create new snapshots instead of mutating historical captures.

Content SEO records preserve content inventory, analysis snapshots, opportunities, and content briefs as plain JavaScript values. Content analysis snapshots are append-only. Content opportunities dedupe repeated open findings for the same project/entity/type/evidence context. Content briefs store structured planning data only and do not store generated article prose.

Search performance records preserve normalized organic search observations as plain JavaScript values. Provider sources and sync runs track ingestion provenance, while records store canonical query/page/date/dimension observations with idempotent `observationKey` dedupe. Metrics are stored as finite numbers only; CTR is recalculated from clicks and impressions. Signals dedupe repeated open findings and can be accepted, dismissed, resolved, or converted into existing tasks.

SEO impact records preserve change traceability and observation evidence as plain JavaScript values. `seo_changes` and `seo_change_sets` store provenance and affected-entity references. `seo_impact_observations` store baseline/observation windows, evidence references, comparisons, overlapping change IDs, temporal association, and `causalAttribution: not_established`. They do not store raw crawl bodies, raw provider payloads, secrets, or subjective impact scores.

Continuous learning records preserve project-specific observational evidence and review candidates. `seo_learning_evidence` stores source references and normalized observational metrics, `seo_learning_patterns` stores repeated-evidence aggregates and deterministic strength/freshness states, and `seo_optimization_candidates` stores human-review candidates with traceable evidence. These collections do not store causal claims, confidence percentages, automatic actions, or global cross-project learning.

## Schema Version

Current entities do not require a mass schema change. Future persisted entities may add `schemaVersion: 1` when a migration needs explicit version tracking. Migration code should be able to detect legacy documents without `schemaVersion` and upgrade them deliberately.

## Backups

Backups should include all domain collections and `digimind_migrations`. Restore validation should check application IDs, unique indexes, tenant-scoped reads, and migration metadata before serving production traffic.

## Transaction Candidates

Transactions are not applied broadly yet. Future atomicity may matter for:

- Organization creation plus owner membership.
- Approval decision plus task transition.
- Workflow run creation plus stage metadata initialization.

These should be reviewed case by case before adding transaction complexity.
# Site Intelligence Collections

New persistence records are additive and non-destructive:

- `site_discovery_runs`
- `discovered_urls`
- `sitemap_sources`
- `robots_snapshots`
- `site_crawl_runs`

CSV repositories are available for deterministic development and tests. MongoDB adapters keep `_id` internal and expose public IDs. Useful scoped indexes are defined for tenant/project lookups, normalized URL dedupe, sitemap URL dedupe, robots history, and crawl/discovery run listing.

# Unified Opportunity Collections

Additive persistence:

- `unified_seo_opportunities`
- `opportunity_relationships`

Indexes cover public `id`, tenant/project fingerprint idempotency, project status/category portfolio reads, primary entity lookup, and bounded relationship traversal.
## Strategy Prioritization Engine Collections

The strategy foundation adds four project-scoped persistence concepts:

- `seo_strategy_plans`: versioned strategy artifacts with policy version, lifecycle status, input fingerprint, referenced opportunities/goals/constraints, themes, and recommendation references.
- `strategy_recommendations`: strategic interpretations of unified opportunities with priority band, rationale, sequence stage, explanation, status, and provenance.
- `strategy_constraints`: explicit hard/soft/informational constraints.
- `strategy_reviews`: human review and override history preserving system recommendation and human decision separately.

All records include application-generated ids, `organizationId`, and `projectId`. Production Mongo indexes cover tenant/project scope, status, strategy type, policy/version, plan/recommendation lookup, and review history.
# AI Intelligence Foundation v1

AI persistence adds repository-backed records for `ai_intelligence_requests`, `ai_intelligence_results`, `ai_usage_records`, and `ai_review_records`. CSV repositories are available for deterministic local operation, and Mongo index definitions cover organization, project, request, capability, status, generated date, and freshness lookup patterns.

Stored results preserve prompt version, model policy version, provider, model reference, context fingerprint, evidence references, grounding status, freshness, usage, and review provenance. Raw provider payloads are not required for normal persistence.

Usage records preserve provider-neutral units, including cached input units when a real provider reports them. Unknown actual monetary cost is stored as unknown/null rather than zero, while estimated cost can preserve pricing policy provenance in metadata.
