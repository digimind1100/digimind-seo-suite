# Strategy Prioritization Engine

The Strategy Prioritization Engine converts same-project `UnifiedSeoOpportunity` records, explicit SEO goals, explicit constraints, evidence freshness, and bounded operational context into explainable `SeoStrategyPlan` records.

It is deterministic decision support. It does not create execution authority, approve work, execute work, claim proven impact, or call AI providers.

## Separation

The permanent boundary is:

Observation != Opportunity != Strategic Recommendation != Task != Approval != Execution != Proven SEO Impact.

Strategic priority is not an automatic decision. Strategy acceptance is not task approval. Task completion is not SEO success.

## Core Records

`SeoStrategyPlan` is a versioned strategy artifact with organization/project scope, strategy type, lifecycle status, planning horizon, referenced goals/opportunities/constraints, themes, recommendation references, policy id/version, generation timestamp, optional superseded plan id, creator, input snapshot fingerprint, and metadata.

`StrategicRecommendation` is a strategic interpretation of one or more same-project unified opportunities. It preserves opportunity provenance, goal references, priority band, rationale, dimensions, dependencies, constraints, sequence stage, horizon, status, explanation, and metadata.

`StrategyConstraint` stores explicit constraints only. Classifications are `hard`, `soft`, and `informational`; statuses are `active`, `inactive`, `expired`, and `unknown`.

`StrategyReview` preserves human review and override history separately from the original system recommendation.

## Input Context

`StrategyInputContextService` assembles a bounded project-scoped context:

- project identity
- SEO goals supplied by explicit input/read models
- unified opportunity portfolio
- active/unknown explicit constraints
- bounded historical strategy plans
- operational counts from existing task/approval/execution sources of truth
- evidence freshness
- strategy policy

It does not scan raw SEO source records to bypass the opportunity layer.

## Priority

`StrategyPriorityService` emits bands:

- `critical_attention`
- `high`
- `medium`
- `low`
- `monitor`
- `insufficient_evidence`

There is no universal strategy score or opaque weighted total. Unknown values remain unknown. Missing evidence is not negative evidence, and high priority is not a guaranteed impact claim.

## Goals

`GoalAlignmentService` supports `direct`, `supporting`, `indirect`, `none`, `unknown`, and `conflicted`. Goal alignment is a relationship to explicit goals, not goal achievement.

## Dependencies And Sequencing

`StrategyDependencyService` supports `requires`, `recommended_before`, `blocks`, `unblocks`, `supports`, and `conflicts_with`. It separates hard blockers from advisory sequencing and detects cycles safely.

`StrategySequencingService` emits stages rather than fake precise rankings: `foundations`, `high_attention`, `growth`, `authority`, `monitoring`, and `blocked`. Priority and sequence remain separate.

## Themes And Horizon

Strategic themes are deterministic taxonomy labels such as technical accessibility, indexability, content growth, internal linking, authority building, CTR improvement, content refresh, site architecture, and monitoring. Empty themes are not persisted.

Planning horizons are `immediate`, `short_term`, `medium_term`, `long_term`, `monitoring`, and `blocked`. Horizons are not deadlines.

## Policy

Policies are deterministic configuration profiles such as `balanced`, `growth`, `technical_recovery`, `content_growth`, and `authority_growth`. Plans record policy id and version for reproducibility.

Policies cannot fabricate evidence, bypass tenant safety, bypass hard constraints, bypass approvals, or create execution authority.

## Explanation

`StrategyExplanationService` stores structured explanations answering why a recommendation exists, which opportunities and goals support it, why the priority band and sequence were chosen, blockers, prerequisites, unknowns, and conflicts.

LLM calls, causal claims, and invented traffic/ranking/revenue forecasts are excluded.

## Human Review

Review actions include accept, partial accept, reject, priority override, sequence override, and defer recommendation. Overrides require a reason and preserve the original system recommendation.

Accepted strategy is not approved execution.

## Task Boundary

Recommendation-to-task conversion is explicit and authorized through `StrategyEngineService.convertRecommendationToTask`. It reuses `TaskService`, prevents duplicate logical tasks, and preserves provenance through workflow id, dependencies, source agent, and task description.

No task is created during strategy generation or strategy acceptance.

## History

Plans are historical artifacts. New evidence or forced regeneration creates a new version and supersedes the previous current plan without deleting it. Comparison reports added/removed recommendations, priority changes, sequence changes, and human overrides without implying SEO causation.

## Tenant Safety

All operations require tenant/project context. Cross-tenant and cross-project plan reads, opportunity references, goal references, constraints, dependencies, comparisons, and task conversions are blocked.

## Storage

CSV repositories support local deterministic storage for:

- `seo_strategy_plans`
- `strategy_recommendations`
- `strategy_constraints`
- `strategy_reviews`

Mongo repositories and indexes mirror those concepts for production persistence. Application ids remain public identities; Mongo ObjectIds are not core identity.

## Jobs

`StrategyGenerationJobProcessor` reuses the existing job processor registry for `strategy_generate`, `strategy_refresh`, and `strategy_expiry_check`. It does not introduce a scheduler, queue, retry loop, or autonomous regeneration loop.

## API

The v1 API exposes current strategy, history, plan detail, explanation, comparison, generation, review, override, and recommendation-to-task conversion endpoints. Controllers are thin and delegate logic to `StrategyEngineService`.

## Reporting

Strategy reporting is descriptive: active recommendations, themes, priority bands, blocked recommendations, accepted recommendations, converted recommendations, goal coverage, and evidence freshness distribution.

Goal coverage is not achievement. Accepted is not executed. Completed tasks are not SEO impact.

## Future AI Boundary

The deterministic engine is fully functional without AI. Future AI may consume structured strategy context, but it must remain replaceable and outside the core decision/authorization boundary.

## Explicit Exclusions

No AI strategy generation, no LLM explanations, no universal SEO score, no forecasts, no automatic execution, no automatic bulk tasks, no automatic approvals, no browser automation, no crawler, no workflow engine, no scheduler, no queue, no cross-customer learning, and no reinforcement learning.
