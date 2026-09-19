# Continuous Learning & Optimization

The Continuous Learning foundation turns existing impact observations into project-specific historical learning context. It is deterministic, traceable, tenant-safe, and human-controlled.

Learning patterns summarize historical observational evidence. They do not establish that an SEO action caused an observed performance outcome.

## Core Records

`SeoLearningEvidence` is a traceable evidence row derived from sources such as `SeoImpactObservation`, `SeoChange`, tasks, execution records, search performance evidence, technical evidence, content evidence, or SERP evidence. It preserves source IDs and does not copy full source objects.

`SeoLearningPattern` aggregates compatible evidence records inside one project. It stores sample size, direction distribution, completeness counts, contradictory evidence count, overlapping evidence count, evidence strength, freshness, and bounded evidence references.

`SeoOptimizationCandidate` means "worth reviewing." It is not an automatic recommendation or execution command. Candidates can be accepted, dismissed, or converted to existing `TaskService` tasks.

## Evidence Strength

Supported states are:

- `insufficient`
- `limited`
- `developing`
- `established`
- `conflicted`

Evidence strength is based on deterministic inputs such as sample count, completeness, contradictory evidence, overlap prevalence, and freshness. It is not a probability and not causal confidence.

## Freshness

Freshness states are:

- `current`
- `aging`
- `stale`
- `unknown`

Stale evidence is not deleted. Historical evidence remains immutable and inspectable.

## Feedback Loop

LearningPattern
-> OptimizationCandidate
-> Task
-> Approval / Execution
-> SeoChange
-> SeoImpactObservation
-> SeoLearningEvidence

This foundation preserves the feedback loop as traceability. It does not approve work, execute work, publish content, change websites, or update strategy automatically.

## Boundaries

Excluded from this milestone:

- AI or LLM recommendations
- causal reasoning
- fake confidence scores
- global or cross-customer learning
- automatic SEO optimization
- automatic approval or execution
- A/B testing
- live vendor integrations
- UI/dashboard work

Status: Started / implementation validation pending.
