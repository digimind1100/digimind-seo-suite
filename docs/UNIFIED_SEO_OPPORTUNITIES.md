# Unified SEO Opportunities

Implementation validation is pending external acceptance.

## Seven Invariants

1. Source Evidence != Unified Opportunity.
2. Unified Opportunity != Task.
3. Priority Dimension != Strategy Decision.
4. Related Opportunities != Duplicate Opportunities.
5. Evidence Strength != Guaranteed Impact.
6. Accepted Opportunity != Approved Execution.
7. Opportunity Resolution != Proven Causal SEO Impact.

## Purpose

`UnifiedSeoOpportunity` is a decision-support record. It references existing intelligence from technical SEO, content SEO, search performance, continuous learning, site intelligence, and backlink/prospect evidence. Source systems remain independent sources of truth.

The opportunity layer does not replace source records, create strategy, calculate a universal score, approve execution, or prove causal impact.

## Core Records

- `UnifiedSeoOpportunity`: normalized actionable meaning, source/evidence/entity references, bounded priority dimensions, freshness, fingerprint, lifecycle status, optional task link, and recurrence pointer.
- `OpportunityCandidate`: transient normalized candidate returned by source adapters before persistence.
- `OpportunityRelationship`: bounded tenant-safe relationship between opportunities, such as `related_to`, `supports`, `duplicates`, `supersedes`, or `blocked_by`.

## Source Adapters

Adapters own source-specific eligibility and normalization:

- `TechnicalIssueOpportunityAdapter`
- `ContentOpportunitySourceAdapter`
- `SearchPerformanceSignalOpportunityAdapter`
- `OptimizationCandidateOpportunityAdapter`
- `SiteIntelligenceOpportunityAdapter`
- `BacklinkOpportunityAdapter`

Unsupported evidence and raw non-actionable observations are ignored with scan statistics. Source entities are not mutated.

## Fingerprints And Dedupe

`OpportunityFingerprintService` builds deterministic fingerprints from organization, project, category, opportunity type, primary entity, and action concept. Repeated scans refresh matching opportunities instead of creating duplicates.

Related opportunities that share an entity but represent different action concepts are preserved as distinct records and may be linked with `related_to`.

## Lifecycle

`OpportunityLifecycleService` validates transitions across `new`, `reviewing`, `accepted`, `dismissed`, `deferred`, `converted_to_task`, `resolved`, `superseded`, and `stale`.

Dismissal and deferral preserve reasons. Resolved means the opportunity was addressed by lifecycle semantics; it does not prove SEO impact.

## Priority Dimensions

Dimensions are deterministic classifications only:

- `impactPotential`
- `urgency`
- `effort`
- `evidenceStrength`
- `businessAlignment`
- `risk`
- `freshness`

There is no universal opportunity score, fake traffic forecast, or strategy decision.

## Task Conversion

Task creation is explicit and idempotent. Creating or accepting an opportunity does not create a task and does not approve or execute work. Conversion uses existing `TaskService` and the existing approval/execution lifecycle.

## Portfolio And Explanation

Portfolio summaries aggregate bounded counts by category, status, freshness, and source. `OpportunityExplanationService` assembles structured explanations from stored references and lifecycle history with no LLM calls and no causal claims.

## Tenant Security

All references must remain same-tenant and same-project. External backlink targets and domains do not automatically map to other DigiMind projects. Historical opportunities preserve unavailable references rather than erasing provenance.
