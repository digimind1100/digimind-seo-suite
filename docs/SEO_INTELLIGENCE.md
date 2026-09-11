# SEO Intelligence Foundation

## Purpose

The SEO Intelligence layer stores normalized keyword, market, page, competitor, SERP, and keyword-metric facts for a project. It is a deterministic foundation for future rank tracking, content planning, competitor monitoring, and analytics.

## Core Entities

- SearchMarket: project-scoped search context such as country, language, device, engine, and primary-market flag.
- SeoKeyword: normalized keyword record with intent, priority, status, market, target page, and source.
- ProjectPage: normalized project URL record with page type, primary keyword, status, and metadata.
- SeoCompetitor: normalized competitor domain record with tracking status, priority, type, and source.
- SerpSnapshot: provider-normalized ranking results for one keyword/market capture.
- KeywordMetricsSnapshot: provider metrics with provenance, captured timestamp, and project scope.

## Normalization

Keywords are trimmed, lowercased, whitespace collapsed, and deduplicated per organization, project, and market. Project pages normalize absolute URLs by lowercasing host names, removing hash fragments, dropping default ports, trimming trailing slashes, and sorting query parameters. Competitor domains are normalized from either domains or URLs by removing protocol, `www.`, path, query, and hash data.

SERP snapshots normalize result ranks, URLs, domains, titles, snippets, features, and provider metadata. Project position detection compares normalized project domains against normalized result domains. Tracked competitor detection compares SERP result domains against tracked competitor domains in the same project.

## Providers and Processors

SEO metrics providers implement a small contract for keyword metric snapshots and SERP snapshots. The mock provider is deterministic and local. Processors for `keyword_metrics_refresh` and `serp_snapshot_refresh` jobs resolve scoped keyword context, call the selected provider, and write normalized snapshots through `SeoIntelligenceService`.

## Tenant Isolation

All SEO intelligence entities include `organizationId` and `projectId`. Services reject cross-tenant or cross-project writes, repositories support scoped filters, API routes derive tenant context from the authenticated request path, and Mongo indexes include tenant/project read paths where appropriate.

## Legacy Competitor Compatibility

Legacy project `competitors` arrays are not rewritten automatically. `LegacyCompetitorImportService` supports dry-run analysis and controlled import into `SeoCompetitor` records while detecting duplicates and preserving project scope.

