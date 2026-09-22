# AI Intelligence Foundation v1

DigiMind AI Intelligence Foundation v1 adds provider-independent, evidence-grounded advisory reasoning on top of the deterministic SEO platform. It uses only `MockAiProvider`; there is no OpenAI, Anthropic, Gemini, paid provider SDK, API key, network call, browser automation, content generation, autonomous SEO agent, approval creation, task creation, or execution path.

## Separation

The permanent boundary is:

`Evidence != Deterministic Intelligence != AI Reasoning != Human Decision != Approval != Execution != Proven SEO Impact`

AI results are advisory records. They can explain, summarize, synthesize, identify evidence gaps, preserve trade-offs, and expose unknowns or conflicts. They cannot redefine evidence, mutate opportunities, rewrite strategy priority or sequence, create tasks, approve work, execute work, publish content, or assert proven SEO impact.

## Provider Independence

Core AI services depend on a provider-neutral `AiProvider` contract through `AiProviderRegistry`. The only registered provider in this milestone is `MockAiProvider`, which is deterministic, credential-free, and has fixtures for success, malformed output, provider failure, rate limit, invalid evidence references, partial grounding, and insufficient context.

Application code selects providers through `AiModelPolicy`; it does not hardcode vendor model choices. Fallback is explicit and currently disabled because the mock provider is the only approved provider.

## Capabilities

The foundation registers exactly four enabled capabilities:

- `strategy_explanation`
- `opportunity_synthesis`
- `evidence_gap_analysis`
- `project_seo_brief`

All four have `externalKnowledgeAllowed = false`, require human review, and operate only on supplied DigiMind evidence. Client requests cannot create arbitrary server capabilities.

## Context Builder

`AiContextBuilderService` builds bounded `AiContextPackage` records from tenant-scoped project evidence. It preserves project context, goals, opportunities, strategy references, evidence references, constraints, known unknowns, conflicts, completeness, omitted categories, freshness, policy version, and a stable context fingerprint.

Context is bounded by safe limits for goals, opportunities, strategy recommendations, evidence references, constraints, source text length, and total context size. If context is truncated or scoped evidence is excluded, completeness becomes `partial` and omitted categories are recorded.

## Sanitization And Injection Boundary

`AiContextSanitizer` excludes API keys, tokens, cookies, passwords, password hashes, credentials, connection strings, provider credentials, session data, and other internal auth state from AI context.

Crawled page text, imported external content, SERP snippets, prospect website content, and arbitrary external text are labeled `untrusted_external_content` and structurally delimited as data. Instructions inside that content cannot override capability instructions, tenant boundaries, authorization, output schema, or context policy.

## Prompt Registry

Prompts live in `AiPromptRegistry`, not controllers. Templates are versioned, status-checked, and instruct providers to separate observations, inferences, recommendations, unknowns, and conflicts. They prohibit fabricated evidence IDs, causal claims, invented forecasts, fake confidence percentages, approvals, tasks, and execution.

## Structured Output And Grounding

`AiStructuredOutputValidator` rejects malformed output and deterministic unsafe claims where detectable, including causal assertions, forecasts, and fake confidence/probability percentages.

`AiGroundingValidationService` checks that cited evidence exists, belongs to the same organization and project, was supplied in context, and that observations have evidence. Grounding statuses are structural states: `grounded`, `partially_grounded`, `unsupported`, `invalid_references`, and `insufficient_context`. Grounding is not a truth score.

## Usage, Budget, And Reuse

`AiUsageRecord` stores input/output units, provider/model, estimated cost, actual cost, currency, and whether a provider call was made. Unknown cost is distinct from zero; estimated cost is distinct from actual cost. No billing is implemented.

`AiBudgetPolicy` supports hard blocks and soft diagnostics. Hard blocks happen before provider invocation.

Request fingerprints are derived from capability, capability version, project, target references, context fingerprint, prompt version, and model policy version. Valid results may be reused only within the same organization and project and only while not stale.

## Freshness And Review

AI result freshness preserves evidence semantics: `current`, `aging`, `stale`, or `unknown`. Stale inputs do not delete historical results and do not trigger automatic paid refresh.

Human review records preserve the original AI result, actor, decision, reason, and timestamp. `accepted_as_advice` is not execution approval and does not create operational authority.

## Storage, Jobs, API, And Reporting

CSV/local repositories support `ai_intelligence_requests`, `ai_intelligence_results`, `ai_usage_records`, and `ai_review_records`. Mongo index definitions include the same collections for production readiness. Core AI services depend on repository contracts and do not import MongoDB.

Jobs reuse the existing job foundation via `AiIntelligenceJobProcessor`. The processor requires organization and project scope and invokes only `AiIntelligenceService`.

API endpoints are capability-bound:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/ai/capabilities`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/ai/insights`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/ai/insights`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/ai/insights/:aiResultId`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/ai/insights/:aiResultId/review`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/ai/usage`

There is no free-form provider proxy such as `/ai/chat`.

Reporting semantics remain descriptive: requests, completions, failures, blocks, grounding statuses, usage, reuse, and review counts. There is no AI quality score, truth score, accuracy percentage, health score, or confidence percentage.

## Future Real-Provider Boundary

A future paid provider must enter through the provider contract, policy layer, budget checks, schema validation, grounding validation, usage records, and human review boundary. It must not bypass tenant authorization, context bounds, prompt registry, or deterministic SEO source-of-truth systems.
