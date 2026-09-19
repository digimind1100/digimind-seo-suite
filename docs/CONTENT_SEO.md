# Content SEO Intelligence

Content SEO Intelligence is a deterministic foundation for organizing project content, measuring on-page content signals, aligning content with tracked keywords, detecting planning opportunities, and preparing structured briefs.

It does not generate articles, rewrite content, publish to a CMS, crawl the live web in tests, score subjective quality, scrape competitor articles, call AI providers, or use paid APIs.

## ContentItem

`ContentItem` represents a piece of SEO content owned by an organization and project. Published content can map to `ProjectPage`; planned or draft content can exist without a live page.

Core fields include `organizationId`, `projectId`, optional `projectPageId`, `contentType`, `title`, `slug`, `status`, keyword assignments, `searchIntent`, `topic`, `language`, word count, review timestamps, source, metadata, and timestamps. Full article body is intentionally not stored.

## Inventory

`ContentInventoryService` creates content items, imports from project pages, lists content, maps content to pages, assigns keywords, updates status, and returns zero-safe inventory summaries.

The summary includes totals by status, mapped/unmapped counts, primary-keyword coverage, type counts, and intent counts.

## Analysis Snapshots

`ContentAnalysisSnapshot` is append-only. It may reference a `TechnicalPageSnapshot` through `sourceSnapshotId` when analysis is derived from existing fetched page data.

Normalized analysis stores title, title length, headings, text length, word count, paragraph count, internal/external link counts, image count, keyword usage, and structural signals. Raw HTML is not stored.

## Keyword Usage

`KeywordUsageAnalysisService` checks explicitly assigned primary and secondary keywords against title, H1, other headings, and normalized text. It reports occurrences and boolean presence. It does not recommend keyword density or stuffing scores.

## Alignment

`KeywordContentAlignmentService` detects deterministic issues:

- tracked keyword without target content
- content without primary keyword
- keyword targeted by multiple active/published content items
- content mapped to a missing or wrong-project page
- keyword mapped to a missing page
- primary keyword missing from important elements when analysis exists

Search intent is reused from `SeoKeyword.intent`; mismatches are surfaced as signals and not auto-fixed.

## Cannibalization

Content cannibalization extends the existing keyword foundation by detecting the same tracked keyword explicitly targeted by multiple published/updating content items. Output uses `potentialConflict: true` and does not claim ranking damage.

## Opportunities

`ContentOpportunity` records deterministic findings such as missing content, keyword without page/content, content without keyword, review_due refresh candidates, potential keyword cannibalization, competitor content gap, SERP content gap, metadata alignment, and internal link opportunities.

Open duplicate opportunities for the same project/entity/type/evidence context are deduped.

## Refresh State

Freshness is deterministic and based on `publishedAt`, `lastReviewedAt`, and latest content analysis date. States are `fresh`, `review_due`, `stale`, and `unknown`. The foundation uses `review_due` language and does not declare content bad or outdated based only on age.

## Briefs

`ContentBrief` stores structured brief data: keyword, market, content item, title, objective, search intent, target page type, deterministic recommended sections, supporting keywords, competitor evidence, SERP evidence, status, and metadata.

`ContentBriefService` builds draft briefs from tracked keyword, market, SERP snapshot, tracked competitor matches, project pages, and secondary keywords. It does not fabricate headings or write prose. Missing evidence returns empty evidence structures.

## SERP And Competitor Evidence

SERP evidence contains normalized result titles, domains, positions, project position, and tracked competitor flags. Competitor content gaps require existing SERP evidence where a tracked competitor ranks, the project domain does not rank, and no mapped target content exists.

The foundation does not fetch or copy competitor article bodies.

## Task Conversion

Accepted opportunities can convert into existing `TaskService` tasks. Content and refresh opportunities map to `content`; metadata and internal-link opportunities map to `optimization` where available. Duplicate tasks are prevented through the existing project/title/workflow duplicate guard.

## Tenant Security

All repositories and services scope by organization and project. Content cannot map to pages, keywords, opportunities, briefs, or task conversions from another organization or project.

Expected validation targets remain:

- `crossTenantLeaks: 0`
- `authorizationBypasses: 0`
- `crossProjectMappings: 0`

## Future AI Boundary

Future AI, CMS, plagiarism, grammar, publishing, or external content providers must plug in through adapters and approval workflows. The current Content SEO core is independent from OpenAI, Anthropic, Gemini, DataForSEO, Semrush, Ahrefs, WordPress, Webflow, Shopify, any specific database, and any specific queue.
