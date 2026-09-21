# Site Intelligence Foundation

Implementation validation is pending external acceptance.

## Five Invariants

1. Discovered URL != ProjectPage.
2. Crawlable != Indexable.
3. Indexable != Indexed.
4. Declared canonical != search-engine-selected canonical.
5. Incomplete crawl != complete site knowledge.

## Domain Records

- `SiteDiscoveryRun` records bounded discovery execution, sources, limits, counts, coverage status, and metadata.
- `DiscoveredUrl` records URL knowledge for a project. It preserves original and normalized URLs, source provenance, depth, scope status, and optional explicit `projectPageId`. It does not create or replace `ProjectPage`.
- `SitemapSource` records sitemap URL, type, parent/child relationships, content hash, counts, and processing evidence.
- `RobotsSnapshot` records historical robots evidence, fetch status, declared sitemaps, parser status, and the evaluated user-agent context.
- `SiteCrawlRun` records bounded crawl orchestration, budget, counts, depth, coverage status, and deterministic failure evidence.

## Services

- `UrlNormalizationService` normalizes scheme/host casing, fragments, default ports, and safe path syntax. It rejects unsupported protocols and does not collapse query parameter variants.
- `SitemapService` supports URL sets and sitemap indexes, child sitemap traversal, loop prevention, URL provenance, and bounded processing.
- `RobotsPolicyService` parses deterministic allow/disallow rules and extracts sitemap declarations. Robots evidence is crawl permission evidence only.
- `CrawlFrontier` manages deterministic queued/visited URL state, depth, source, dedupe, scope checks, and budget rejection evidence.
- `CrawlabilityAssessmentService` reports crawl permission/fetch states such as `crawlable`, `blocked_by_robots`, `out_of_scope`, `fetch_failed`, `unsupported`, and `unknown`.
- `IndexabilityAssessmentService` reports technical indexability states such as `indexable`, `noindex`, `canonicalized_elsewhere`, `redirected`, `not_found`, `gone`, `server_error`, `blocked_or_unverifiable`, and `unknown`. It never reports search index membership.

## Safety And Boundaries

Site crawl uses the existing `PageFetchProvider` registry and the existing technical page snapshot and issue pipeline. It does not introduce a second fetch subsystem, a second technical issue system, live network validation, headless browser rendering, AI calls, or automatic SEO changes.

Discovery and crawl are bounded by maximum URLs, depth, protocols, redirect limits, response size, and allowed hosts. External URLs may be recorded as observations but do not automatically enter the crawl frontier.

Tenant boundaries are enforced through scoped repositories and tenant-safe API routes. Cross-project external links do not create cross-project relationships.

## Read Models And API

The foundation exposes bounded summary/read data for discovery runs, sitemaps, robots snapshots, crawl runs, coverage, declared canonicals, and internal links. Coverage completeness is reported explicitly; partial crawls are not represented as complete site knowledge or Google index coverage.
