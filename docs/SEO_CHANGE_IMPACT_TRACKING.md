# SEO Change & Impact Tracking

This foundation adds traceability from SEO work to recorded changes and later observations. It answers what changed, where, when, who or what initiated/performed it, which task/approval/execution/run/job produced it, what evidence existed before and after, and whether other overlapping changes occurred.

Observed post-change performance movement does not establish that the SEO change caused the movement.

## Core Records

`SeoChange` is an atomic domain-level change such as `title_change`, `content_update`, `internal_link_change`, `technical_fix`, `backlink_acquired`, or `other`. It preserves provenance separately from actor identity and stores references to affected entities rather than copying full objects.

`SeoChangeSet` groups related atomic changes, such as a landing-page refresh, while keeping each change independently inspectable.

`SeoImpactObservation` stores an explicit baseline window, observation window, before/after evidence references, deterministic comparisons, overlapping change IDs, temporal association, direction, and `causalAttribution: "not_established"`.

## Evidence

Impact tracking reuses existing evidence:

- `SearchPerformanceRecord`
- `TechnicalPageSnapshot`
- `ContentAnalysisSnapshot`
- `SerpSnapshot`
- Task, approval, execution, run, job, and audit references

Missing evidence is reported as missing or waiting for data. Missing data is not treated as zero traffic.

## Windows

The default baseline and observation periods are equal-length deterministic windows around the applied change date. Explicit custom windows are supported. Provider delay is respected before marking an observation complete.

## Overlaps

Overlapping changes on the same entity are detected and exposed through `overlappingChangeIds` and `overlappingChangeCount`. No confidence percentage or causal attribution is invented because overlaps exist.

## Jobs

`impact_observation_prepare` and `impact_observation_evaluate` are supported job types through the existing job processor architecture. There is no second queue, daemon, recurring scheduler, or uncontrolled polling loop.

## Status

This milestone is Started / implementation validation pending. It intentionally excludes AI causal analysis, automatic rollback, A/B testing, Google Search Console integration, GA4, CMS publishing, browser automation, and UI work.
