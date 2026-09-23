# OpenAI Provider Integration v1

OpenAI is an adapter, not DigiMind architecture. The core path remains:

`AiIntelligenceService -> AiProviderRegistry -> OpenAiProvider -> OpenAI Responses API -> normalized structured response -> schema validation -> grounding validation -> AiIntelligenceResult -> human review`

## Six Invariants

1. OpenAI is an adapter, never DigiMind's architecture.
2. A real model receives only authorized, bounded, sanitized project context.
3. Real provider responses remain untrusted until schema and grounding validation pass.
4. Provider intelligence never grants operational authority.
5. Cost, usage, retries, and model selection remain controlled by DigiMind policy.
6. DigiMind continues functioning when OpenAI is unavailable.

## Boundary

`OpenAiProvider` is the only code that understands OpenAI authentication, Responses API request shape, structured-output request format, model identifiers, usage fields, provider request IDs, timeout, rate-limit, and authentication errors. Controllers, SEO services, strategy services, opportunity services, jobs, and domain models do not call OpenAI directly.

The adapter uses injected transport for deterministic validation. No OpenAI SDK dependency is introduced.

## Secrets And Enablement

The infrastructure secret is `OPENAI_API_KEY`. It must never be persisted to repositories, requests, results, usage records, audit events, logs, API responses, or job payloads.

Real provider execution requires all of:

- `OPENAI_API_KEY`
- `AI_REAL_PROVIDER_ENABLED=true`
- an explicit network-capable live path

A valid API key alone does not enable paid calls. In tests, the provider is mock-transport only and cannot make live calls through the default constructor.

## Capability And Model Policy

Only `strategy_explanation` is eligible for OpenAI in v1. `opportunity_synthesis`, `evidence_gap_analysis`, and `project_seo_brief` remain mock-only.

Users do not select OpenAI model identifiers. Model selection belongs to `AiModelPolicy` metadata and adapter configuration. User-supplied model fields are ignored.

## Structured Output And Grounding

The adapter requests Responses API JSON-schema structured output with tools disabled. Normalized output maps into existing DigiMind fields:

- `summary`
- `observations[]`
- `inferences[]`
- `recommendations[]`
- `unknowns[]`
- `conflicts[]`
- `evidenceReferences[]`

Transport success is not trusted intelligence success. Malformed output, fabricated evidence references, causal claims, forecasts, and fake confidence percentages remain blocked by existing validators.

## Usage, Pricing, And Budget

Provider usage is normalized into `AiUsageRecord`, including `cachedInputUnits` where supplied. Unknown actual monetary cost remains `null`, not zero. Estimated cost uses a versioned pricing policy and preserves `pricingPolicyVersion` in usage metadata.

Budget evaluation happens before transport invocation. Hard budget blocks result in zero transport calls.

## Errors, Telemetry, And Audit

Adapter-specific failures normalize into DigiMind taxonomy:

- `ai_provider_unavailable`
- `ai_provider_timeout`
- `ai_provider_rate_limited`
- `ai_provider_authentication_failed`

Telemetry is bounded and non-secret: provider, model, status, latency, request ID, and normalized usage. Raw OpenAI responses and complete prompts are not persisted.

`AiIntelligenceService` emits meaningful real-provider audit events without storing secrets or raw prompts.

## Live Demo Safety

`npm run demo:ai-openai-live` is the only live boundary. It uses synthetic evidence only, allows one `strategy_explanation` request, disables tools and external knowledge, and creates no tasks, approvals, or executions. Missing prerequisites return safely before transport.

Successful live demo does not mean production rollout.

## Rollout Phases

1. Mock AI foundation: done.
2. OpenAI adapter implementation: current.
3. One explicit synthetic live request.
4. Review usage, cost, grounding, and errors.
5. Enable `strategy_explanation` internally.
6. Observe.
7. Enable additional capabilities individually.
8. Commercial AI policy later.

## Strict Exclusions

No web search, tools, function calling, agents, browser automation, content writing, metadata generation, keyword generation, outreach, publishing, website editing, BYOK, billing, UI, chat, vector database, fine-tuning, cross-customer learning, automatic tasks, approvals, or executions are part of this milestone.
