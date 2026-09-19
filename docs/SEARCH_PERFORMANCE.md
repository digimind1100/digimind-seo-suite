# Search Performance Intelligence

The Search Performance foundation adds provider-neutral organic search performance monitoring for DigiMind SEO Suite. It measures clicks, impressions, CTR, and average position by query, page, date, country, device, and search engine while staying deterministic and local by default.

## Scope

Included:

- Search performance source records
- Sync run lifecycle tracking
- Provider contract and registry
- Deterministic mock provider
- CSV, in-memory, and Mongo repository support
- Idempotent performance record storage
- Query, page, and project analytics
- Tracked keyword and project page matching
- Zero-safe trend comparison math
- Freshness and completeness metadata
- Deterministic opportunity signals
- Signal-to-task conversion through `TaskService`
- API endpoints, demos, tests, and docs

Excluded:

- Google Search Console coupling
- OAuth or credential flows
- Live provider network calls
- Browser automation or scraping
- AI-generated explanations or recommendations
- Causal attribution claims
- Automated publishing or external actions

## Data Flow

SearchPerformanceProvider
-> SearchPerformanceProviderRegistry
-> SearchPerformanceIngestionService
-> PerformanceSyncRun
-> SearchPerformanceRecord
-> SearchPerformanceAnalyticsService
-> SearchPerformanceSignalDetectionService
-> TaskService

Providers return normalized rows. The ingestion service validates finite metrics, normalizes queries and URLs, links rows to known keywords/pages/content where possible, stores canonical observations, and records sync status. Analytics reads stored records only.

## Metrics

CTR is recalculated as `clicks / impressions` and returns `0` when impressions are zero. Average position is interpreted as lower is better. Comparison results expose both absolute and percentage changes; percentage is `null` when the baseline is zero so reports never emit `NaN` or `Infinity`.

## Signals

The first deterministic signal types are:

- `ctr_review_opportunity`
- `near_ranking_opportunity`
- `untracked_query_opportunity`
- `query_decline`
- `new_query_detected`
- `new_page_search_traffic`

Signals include evidence and remain advisory. They can be accepted, dismissed, resolved, or converted into local tasks.

## Validation

Run:

```text
npm test
npm run demo:performance-ingestion
npm run demo:performance-query-analytics
npm run demo:performance-page-analytics
npm run demo:performance-trends
npm run demo:performance-signals
npm run demo:performance-tenant-security
npm run demo:performance-storage-parity
npm run demo:performance-job
```
