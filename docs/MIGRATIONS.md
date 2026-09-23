# DigiMind Migrations

## Lifecycle

Migrations live in `src/storage/migrations/` and export:

- `id`
- `description`
- `up(database)`
- optional `verify(database)`

Applied migrations are recorded in `digimind_migrations` with `id`, `description`, checksum, and `appliedAt`.

## Dry Run

Migration runners and import services support dry-run behavior where practical. Dry runs report what would happen without writing production data.

Legacy import dry-run reports include:

```json
{
  "entityType": "projects",
  "totalRead": 0,
  "valid": 0,
  "invalid": 0,
  "duplicates": 0,
  "conflicts": 0,
  "wouldInsert": 0,
  "wouldSkip": 0,
  "warnings": [],
  "errors": []
}
```

## Apply

Apply migrations intentionally during storage bootstrap or an explicit maintenance command. Do not run irreversible production data migrations automatically as a side effect of ordinary API requests.

## Verification

Each migration may verify indexes, collection readiness, or transformed data. Verification should use sanitized errors and should not expose secrets.

## Conflict Handling

Legacy CSV import uses repository contracts and never overwrites silently. It preserves DigiMind IDs and timestamps where valid, validates tenant/project scope, detects duplicate source IDs, checks target conflicts, and reports skipped records.

## CSV Import

CSV import flow:

CSV Storage Provider -> Repository Contract -> MongoDB-compatible Target Provider

Use `npm run demo:migration-dry-run` to exercise deterministic dry-run behavior without live MongoDB writes.

## Jobs Collection

The jobs foundation adds a `jobs` collection and supporting index metadata through the Mongo index manager. This prepares storage for job IDs, tenant/project scoped reads, status scheduling queries, retry eligibility, idempotency lookup, and workflow/run/task relationships.

No production job data migration is automatic in this milestone. Any future CSV-to-Mongo job import should use repository contracts and dry-run reporting before writes.

## Events and Notifications Collections

The notification foundation adds migration metadata for `domain_events`, `notifications`, and `notification_preferences` through the Mongo index manager. The initial migration creates indexes only; it does not transform live production data and does not delete existing records.

Future CSV-to-Mongo imports for these entities should preserve application `id` values, ISO date strings, nested payload/metadata objects, deduplication keys, event relationships, delivery/read status, and preference uniqueness. Import dry-runs should report conflicts before writes.

## Report Snapshots Collection

The reporting analytics foundation adds migration metadata for `report_snapshots`. The initial migration creates indexes for snapshot identity, organization/project generated-at reads, and report-type generated-at reads.

Report snapshots are immutable saved read models. Future imports should preserve generated period bounds, generation actor, sanitized report data, metadata, and application IDs. No destructive migration or automatic snapshot backfill is included.

## SEO Intelligence Collections

The SEO intelligence foundation adds Mongo index metadata for `search_markets`, `seo_keywords`, `project_pages`, `seo_competitors`, `serp_snapshots`, and `keyword_metrics_snapshots`. The initial foundation creates collection/index readiness only; it does not backfill historical keyword, page, competitor, SERP, or metrics data.

Legacy project competitor arrays can be analyzed with `LegacyCompetitorImportService` dry runs before importing into `seo_competitors`. Dry runs report totals, duplicates, skipped records, and warnings without writing data.

## Content SEO Collections

The Content SEO foundation adds Mongo index metadata for `content_items`, `content_analysis_snapshots`, `content_opportunities`, and `content_briefs`. The initial migration creates collection/index readiness only. It does not backfill content inventory, rewrite project pages, rewrite SEO keywords, generate briefs, or create opportunities automatically.

Future CSV-to-Mongo imports should preserve application IDs, organization/project scope, content/page/keyword relationships, append-only analysis history, open-opportunity dedupe behavior, structured brief evidence, and timestamps. Dry-runs should report duplicate content mappings, cross-project relationships, invalid statuses, and conflicts before writes.

## Search Performance Collections

The Search Performance foundation adds Mongo index metadata for `search_performance_sources`, `performance_sync_runs`, `search_performance_records`, and `search_performance_signals`. The initial foundation creates collection/index readiness only. It does not connect to Google Search Console, import historical vendor data, request OAuth credentials, or backfill performance records automatically.

Future CSV-to-Mongo imports should preserve application IDs, organization/project scope, source provenance, sync-run lifecycle, canonical observation keys, normalized query/page fields, finite metric values, query/page/keyword/content relationships, open-signal dedupe behavior, and timestamps. Dry-runs should report duplicate observations, cross-project links, invalid metric values, unsupported statuses, and conflicts before writes.

## SEO Change & Impact Collections

The SEO Change & Impact foundation adds Mongo index metadata for `seo_changes`, `seo_change_sets`, and `seo_impact_observations`. The initial foundation creates collection/index readiness only. It does not rewrite tasks, approvals, executions, project pages, content items, technical snapshots, SERP snapshots, or search performance records.

Future imports should preserve application IDs, organization/project scope, provenance fields, affected-entity references, reversal links, explicit baseline and observation windows, evidence references, dedupe keys, lifecycle statuses, overlapping change IDs, and `causalAttribution: not_established`. Dry-runs should report cross-project references, duplicate observations, invalid transitions, unsupported change types, and invalid numeric comparison data before writes.

## Continuous Learning Collections

The Continuous Learning foundation adds Mongo index metadata for `seo_learning_evidence`, `seo_learning_patterns`, and `seo_optimization_candidates`. The initial foundation creates collection/index readiness only. It does not rewrite impact observations, search performance records, technical issues, content opportunities, tasks, projects, pages, or keywords.

Future imports should preserve application IDs, organization/project scope, source references, dedupe keys, evidence completeness, freshness, direction distributions, contradictory evidence, candidate lifecycle state, task links, and the non-causal `not_established` boundary. Dry-runs should report cross-project references, duplicate evidence, duplicate patterns, duplicate candidates, invalid strengths, invalid transitions, and fake confidence fields before writes.

## Rollback Philosophy

Downgrades are not implemented by default. A rollback should normally restore a verified database backup. Destructive rollback scripts require separate architecture review, migration planning, and regression tests.
# Site Intelligence Migration Notes

The site intelligence milestone adds only new records and indexes. It does not rewrite `Project`, `ProjectPage`, `TechnicalPageSnapshot`, `TechnicalSeoIssue`, search performance, SEO change, impact, learning, or optimization records.

Mongo index initialization now includes `site_discovery_runs`, `discovered_urls`, `sitemap_sources`, `robots_snapshots`, and `site_crawl_runs`.

# Unified Opportunity Migration Notes

The opportunity milestone adds `unified_seo_opportunities` and `opportunity_relationships` only. It does not rewrite source collections, task records, learning records, site intelligence evidence, or historical report snapshots.
## Strategy Prioritization Engine

Additive storage only:

- Create CSV/Mongo-backed repositories for strategy plans, recommendations, constraints, and reviews.
- Add Mongo indexes for `seo_strategy_plans`, `strategy_recommendations`, `strategy_constraints`, and `strategy_reviews`.
- Do not rewrite existing opportunities, tasks, approvals, executions, learning evidence, or impact observations.

Historical strategy plans are preserved when new versions are generated; previous current plans are marked `superseded` rather than deleted.
# AI Intelligence Foundation v1

Mongo index definitions now include AI collections for request, result, usage, and review records. The existing migration runner initializes indexes from `MONGO_INDEX_DEFINITIONS`, so AI indexes participate in the same production-index bootstrap path as the rest of the platform.

The OpenAI adapter foundation does not add a new collection. AI usage records gained provider-neutral cached input unit support and preserve unknown actual cost semantics.
