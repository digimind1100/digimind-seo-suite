# DigiMind SEO Suite Architecture

## 1. Architecture Purpose

This document defines the technical structure of DigiMind SEO Suite. It provides a clear reference for how the platform is organized today and how it should evolve as a commercial SaaS system.

## 2. High-Level Architecture

Organization

↓

Projects

↓

SEO Orchestrator

↓

Agents

↓

Services

↓

Repositories

↓

Storage

## 3. Core Layers

### Organization
The platform is designed around organizations that manage one or more SEO projects. This allows the system to support multi-client and multi-business use cases.

### Projects
Every website is treated as a Project. Each project carries its own context, strategy, and execution state.

### SEO Orchestrator
The orchestrator is the central coordinator. It receives project input, provides a shared context, and routes execution to the appropriate agent.

### Agents
Agents contain specialized workflow logic for each SEO capability. They operate within the context of a project and follow a consistent interface.

### Services
Services contain reusable business rules and workflow logic. They support agents without coupling them to storage details.

### Repositories
Repositories handle persistence concerns only. They expose simple operations such as create, list, find, and update.

### Storage
The current storage layer uses local CSV files. This keeps the system simple and deterministic while remaining easy to replace later with a database.

## 4. Project Model

Every project should contain:

- projectName
- domain
- industry
- language
- target country
- competitors
- goals
- SEO configuration

This model keeps project-level context explicit and reusable across agents and services.

## 5. Current Implemented Components

The current implementation includes:

- Agent Framework
- Backlink Agent
- SEO Orchestrator
- Prospect Repository
- Prospect Service
- CSV Storage
- Seed Importer
- Prospect Scoring Service
- Opportunity Discovery Engine foundation

## 6. Design Principles

The architecture follows these principles:

- Architecture before implementation
- Separation of concerns
- Single responsibility
- Services should not depend on UI
- Agents should not directly access repositories
- Repositories should only handle persistence
- CSV can be replaced by database later

## 7. Data Flow

Input → Orchestrator → Agent → Context Services → Service Layer → Repository → CSV Storage

This flow keeps responsibilities clear and makes future extension easier.

## 8. Human Approval Points

Human approval remains important for any action that affects the outside world. The current architecture assumes review is required for:

- Outreach emails
- Browser automation submissions
- Guest post publication
- Directory submissions
- Any external action

## 9. Future Architecture

The next architecture layers are expected to include:

- Organization Management
- Project Management
- Agent Collaboration
- Multi-project execution
- Workflow Engine
- Dashboard
- Reporting

These layers will be introduced gradually and should fit into the existing modular structure.

## 10. Architecture Freeze Rule

After each milestone, the architecture should be reviewed and frozen before implementation continues. This helps preserve consistency and reduces rework as the system grows.

## 11. Access Control Foundation

A local role-based access model has been introduced to prepare the platform for future owner control, premium-user access, and team collaboration workflows. The foundation is intentionally deterministic and does not add authentication, UI, persistence, or external integrations.

The current access model defines the following roles:

- owner
- admin
- manager
- editor
- viewer
- premium_user

It also defines permission checks for project operations, agent execution, prospect management, approvals, team coordination, billing controls, and reporting exports. This layer will support future SaaS expansion without changing unrelated business logic.

## 12. Project Model Foundation

A generic project model has been introduced to support multi-project SEO workflows for any website or company. The model is intentionally local and deterministic, with a service layer and CSV-backed repository that can later be replaced by a database-backed implementation without changing the public service interface.

The current project model includes fields for organization, project identity, domain, URL, market context, competitors, goals, status, and timestamps. This foundation keeps project management modular and reusable across future commercial and team-oriented use cases.

## 13. Project Context Flow

A Project Context flow has been added so orchestrated agents can receive a normalized saved project from the Project Service. The orchestrator resolves a project by domain or identifier, attaches it to the agent context, and passes that context into the agent run. This keeps multi-project execution modular and makes future workflow expansion straightforward without hardcoding specific customers or projects.

## 14. Configuration System Foundation

A centralized configuration layer has been introduced to keep platform settings modular and easy to expand. The initial foundation includes project, agent, scoring, access-control, and discovery configuration files, plus a ConfigService that can load sections, retrieve values by key, validate required sections, and return structured errors for missing configuration.

The first concrete integration connects ProspectScoringService to scoring configuration defaults so scoring behavior can be adjusted without changing business logic.

## 15. Project SEO Goals Foundation

A measurable SEO goals layer has been added so every Project can carry structured targets for traffic, backlinks, authority, keywords, country, and timeframe. The goals are validated and normalized when a project is created, and the service is kept modular so future Planner Agent and Reporting Engine workflows can reuse it without changing unrelated business logic.

## 16. Planner Agent + Project Goals Flow

The Planner Agent now uses Project Context and measurable SEO goals to generate a strategy based on the saved project record rather than loose input only. It reads project identity and goal data, builds a structured planning output with monthly targets, weekly execution steps, discovery categories, backlink and keyword plans, and a recommended next agent, while also surfacing structured warnings when goals are missing.

## 17. Reporting Engine Foundation

A deterministic reporting layer has been added so project status, SEO goals, prospects, scoring, and planner output can be composed into structured JSON and plain-text summaries. The service is intentionally independent so it can later support dashboards, PDF reports, and client-ready email reports without changing the underlying business logic.

## 18. Workflow Engine Foundation

A deterministic workflow layer has been added so multiple SEO steps can run in sequence for a project while sharing context, recording skipped steps, stopping on failure, and returning structured results. The engine is modular so future workflows can support browser automation, AI planning, outreach approval, and scheduled reporting without changing the core orchestration model.

## 19. Human Approval Foundation

A deterministic approval layer has been added so sensitive SEO actions can be gated by local approval requests before any external or risky automation proceeds. The service stores requests in a local CSV-backed repository, validates required permissions via the existing access-control model, and supports pending, approved, rejected, and cancelled states for future UI, browser automation, or outreach orchestration flows.

## 20. Milestone Planner Foundation

A deterministic milestone planner service has been added so the platform can recommend the next implementation milestone from lifecycle stage status data. The service is independent from project data and can later consume lifecycle reports, project goals, and workflow results without changing its core logic.

## 21. First Working Vertical Slice

A deterministic vertical slice workflow has been added so the platform can exercise a complete local SEO flow for any project: create or load a project, validate goals, run the planner, run discovery, save and score prospects, and generate a report. The workflow is modular so it can later be reused by CLI, dashboard, API, or scheduled automation.

## 22. Task Management Foundation

A deterministic task management layer has been introduced so SEO workflows can be translated into actionable local work items without introducing UI, authentication, databases, or external services. The foundation is modular and reusable so future Planner Agent, Discovery Engine, Browser Automation, Dashboard, and Reporting Engine components can all create, update, and track work items through a shared TaskService.

The initial task model includes fields for project ownership, workflow linkage, task title and description, category, priority, status, assignee role, estimate, due date, dependencies, source agent, and timestamps. The service validates input locally, prevents duplicate work items for the same project, supports filtering by status or category, updates task state, and calculates completion percentages for a project.

The workflow engine can now optionally create tasks as part of workflow execution, which keeps task generation coupled to workflow execution without forcing unrelated services to depend on UI or external systems.

## 23. Worker Layer Foundation

A deterministic worker layer has been introduced so task execution can be delegated to specialized local workers without adding browser automation, external APIs, AI services, or UI. The foundation is intentionally simple and modular so future automation and orchestration layers can route work to the correct worker based on task category.

The worker layer defines a common interface with worker name, supported categories, task validation, execution, and result reporting. A WorkerRegistry supports registration, listing, category lookup, and task dispatch. The initial sample workers cover planning, discovery, and reporting tasks and simulate execution locally for future expansion.

## 24. Task Approval Flow

### Task Approval Flow

A local approval workflow has been added so sensitive SEO tasks cannot execute directly. Before a worker is allowed to run a task in categories such as outreach, directory submission, guest post, browser automation, or external API action, the system creates a local approval request, marks the task as waiting for approval, and blocks worker execution. This keeps the flow deterministic and modular while preparing the platform for future UI approval or rejection steps without changing the core service interfaces.

Task → Approval Check → Human Approval (when required) → Worker → Result

TaskService owns the approval decision and request lifecycle. WorkerRegistry rejects sensitive dispatches unless TaskService has confirmed an approved request, so future Browser, Outreach, Guest Post, Directory, and external-action workers cannot bypass ApprovalService.

### Approval-Gated Execution Flow

The execution layer is explicitly separated from the authorization layer:

Task → Approval Requirement Check → ApprovalService → Approved? → TaskExecutionService → WorkerRegistry → Worker

- ApprovalService decides whether the task may proceed.
- TaskExecutionService coordinates the task lookup, approval-state evaluation, and execution handoff.
- WorkerRegistry selects the matching local worker for the category.
- Worker performs the deterministic, local task execution.
- No worker may bypass approval.

This creates a clear gate: pending, rejected, or cancelled approval requests never reach execution, while approved sensitive tasks and non-sensitive tasks are dispatched only after the task is validated and the correct worker is selected.

### Execution Tracking Layer

Execution history is captured as append-only audit records so operational monitoring can observe what happened without overwriting earlier events:

TaskExecutionService → ExecutionTrackingService → ExecutionRepository → ExecutionMonitoringService → ReportingService

- TaskService = operational task state
- ApprovalService = authorization state
- TaskExecutionService = execution coordinator
- Worker = action executor
- ExecutionTrackingService = execution audit/history
- ExecutionMonitoringService = interpretation and health monitoring

Execution records preserve a durable timeline of attempts, outcomes, durations, retry metadata, and decision reasons for later debugging and reporting. They are deliberately append-oriented and never replace past execution history when a later attempt occurs.

Blocked authorization checks are recorded as non-worker audit events with a neutral attempt representation of 0 so they remain distinct from real worker dispatch attempts. Real worker attempts begin at 1, update the same record from started to failed or executed, and remain append-oriented across attempts without creating orphan started records.

### Retry & Recovery Layer

The retry and recovery layer sits directly above the execution audit trail and below the worker executor boundary:

ExecutionTrackingService
        ↓
RetryPolicyService
        ↓
RecoveryService
        ↓
TaskExecutionService
        ↓
ExecutionTrackingService

- RetryPolicyService decides whether a retry is permitted and calculates deterministic backoff metadata.
- RecoveryService coordinates the recovery decision, manual retry workflow, and approval-aware retry gating.
- TaskExecutionService remains the only service allowed to dispatch workers.
- ExecutionTrackingService preserves the audit history for every worker attempt and recovery decision.
- ExecutionMonitoringService interprets current execution health and recovery opportunities without duplicating retry policy logic.

Manual control remains central: no automatic scheduler, cron, queue, or background retry loop is introduced in this milestone.

## 25. Project-Driven Discovery Flow

Project-driven discovery is handled through a dedicated query layer that translates project context, SEO goals, and planner output into structured search requests before any provider is invoked. The discovery flow stays vendor-independent by routing every request through the SearchProviderRegistry and normalizing provider results into project opportunities.

Project → SEO Goals → Planner → Discovery Query Service → Search Provider Registry → DataForSEO/Other Provider → Discovery Opportunities

The query service generates deduplicated discovery queries with category, priority, country, source, and project metadata, while the Discovery Engine applies provider mode limits such as maxQueries and maxLiveQueries. Live providers are intentionally capped so a single real DataForSEO request is the default unless a conscious configuration override is made.

## 26. Qualification Layer

The qualification layer sits between raw discovery output and prospect persistence. It evaluates whether a discovery opportunity is relevant, actionable, and trustworthy enough to become a prospect before data is saved through ProspectService. This keeps qualification separate from scoring: qualification answers whether an opportunity should become a prospect, while ProspectScoringService answers how valuable a saved prospect is after qualification.

Discovery Opportunities → Qualification Service → Qualified / Review / Rejected → Prospect Service → Prospect Scoring

The QualificationService validates required opportunity fields, normalizes URL and domain variants, prevents duplicates across stored prospects and normalized values, scores relevance, actionability, authority potential, and spam risk, and returns structured acceptance reasons plus warnings. Only qualified opportunities are auto-saved to ProspectService in the default flow; review and rejected quality items remain in the pipeline for human review or future refinement.

## Prospect-to-Task Generation Flow

Discovery → Qualification → Prospect → Prospect Scoring → Task Generation → Approval → Worker

Qualified prospects are transformed into deterministic task recommendations by a dedicated ProspectTaskGenerationService. The service consumes the existing prospect and scoring data, maps categories into task types such as guest_post, outreach, and directory_submission, prevents duplicate actions for the same project/prospect/action combination, and passes generated tasks through the existing TaskService. Sensitive task categories are then routed through the approval layer and remain in waiting_approval until an approval decision is recorded. This keeps execution deterministic without bypassing the existing approval and worker architecture.

## End-to-End Vertical Slice Flow

Project → SEO Goals → Planner Agent → Discovery Engine → Qualification Service → Prospect Service → Prospect Scoring → Task Generation → Approval → Worker → Reporting

The vertical-slice workflow composes the existing services with temporary local repositories. Planner and discovery outputs generate tasks and sample prospects; non-sensitive tasks execute immediately, sensitive tasks wait for ApprovalService, and approved or rejected decisions determine whether workers run. ProspectService saves only qualified discovery results, ProspectScoringService ranks them, ProspectTaskGenerationService creates work items from qualified prospects, and ReportingService produces the final structured report.

## Search Provider Layer

Planner
→ Discovery Engine
→ Search Provider Registry
→ Search Provider
→ Normalized Search Results

Discovery Engine depends on the SearchProviderRegistry abstraction rather than a vendor. Providers expose availability, query validation, search, and result normalization through the SearchProvider contract. The current MockSearchProvider supplies deterministic local data; future Serper, Google, Bing, Brave Search, DataForSEO, or other providers can be registered without changing discovery logic.

DataForSEO is the first adapter foundation:

Discovery Engine
→ SearchProviderRegistry
→ DataForSeoSearchProvider
→ normalized DigiMind results

The DataForSeoSearchProvider currently supports deterministic mock mode and a live/standard placeholder that validates configuration without making network requests. Credentials are supplied through environment configuration when live integration is implemented; they are never hardcoded.

The controlled live path is isolated inside DataForSeoSearchProvider:

Discovery Engine
→ SearchProviderRegistry
→ DataForSeoSearchProvider
→ DataForSEO SERP API
→ normalized DigiMind results

Live requests use the synchronous SERP endpoint with one task, explicit search engine, location, language, device, and depth settings. The adapter handles configuration, HTTP, API, timeout, malformed-response, and empty-result states without exposing credentials. Mock mode remains the default and live integration is opt-in.

## 25. Current Status

v0.1 Foundation is complete.
v0.2 Opportunity Discovery Engine is in progress.
v0.3 Task Management Foundation is in progress.

## 27. Persistence Layer

Services
↓
Repository Contracts
↓
Storage Provider
↓
CSV / MongoDB

Business services depend on injected repository contracts and do not read storage configuration or call MongoDB APIs. CSV remains the deterministic development and test adapter. MongoDB is an optional production-capable adapter selected by the storage bootstrap. Application-level entity `id` values remain stable across providers.

Repository filters provide project and optional organization scoping; this is data isolation, not authorization. AccessControlService remains responsible for permissions. Execution records and operational runs remain append/update-oriented audit data, while semantic duplicate rules remain in their existing domain services.

## 28. Multi-Tenancy Layer

User
↓
Organization Membership
↓
Organization
↓
Projects
↓
Operational Data

Authenticated Identity (future)
↓
TenantContextService
↓
AccessControlService
↓
TenantGuardService
↓
Domain Services
↓
Scoped Repositories

Membership defines a user's organization role. AccessControlService defines permissions. Repository filters limit data scope. These are separate security responsibilities: tenant context must resolve persisted membership and verify project ownership, and no future client-supplied organizationId, projectId, or role is authoritative by itself.

## 26. Operational Orchestration Layer

OperationalOrchestratorService
        ↓
Existing Domain Services
        ↓
OperationalRunRepository / OperationalRun
        ↓
Monitoring / Reporting

OperationalOrchestratorService coordinates the SEO lifecycle and records stage state, metrics, warnings, errors, and timeline events. Domain services remain responsible for qualification, scoring, task generation, approval decisions, worker execution, retry policy, monitoring calculations, and report construction. WorkflowEngine remains the generic workflow primitive; the operational orchestrator is the DigiMind SEO-specific lifecycle coordinator.
## API & Authentication Boundary

The production API foundation introduces a vendor-neutral HTTP boundary without changing existing domain ownership:

HTTP client
-> AuthenticationProvider
-> TenantContextService
-> AccessControlService
-> API Controller
-> Domain Service
-> Scoped Repository

Authentication only verifies identity. It returns a trusted `userId` and provider name, but it does not decide organization access, project ownership, roles, or permissions.

TenantContextService resolves the authenticated user against persisted organization membership and verifies that any requested project belongs to the requested organization. It derives role and permissions from server-side membership and AccessControlService.

AccessControlService remains the single place for permission checks. TenantContext does not duplicate RBAC rules, and controllers call reusable permission middleware instead of reimplementing role logic.

Controllers validate request shape, reject client-supplied authorization fields, call domain services, and serialize public API responses. They do not contain domain workflow logic.

Repositories continue to provide persistence and scoped filters only. They do not authorize users and must not be treated as the security boundary.

## Architecture Flexibility & Dependency Direction

DigiMind follows a replaceable infrastructure pattern:

UI/API
-> Application Layer
-> Domain Services
-> Contracts
-> Infrastructure Adapters

Infrastructure adapters are replaceable. Authentication, storage, search providers, workers, HTTP frameworks, UI frameworks, queues, schedulers, and external APIs must sit behind contracts or bootstrap wiring rather than leaking into domain services.

The allowed direction is inward from delivery mechanisms toward stable business logic. API controllers may depend on domain/application services. Bootstrap code may choose adapters from configuration. Adapters may implement contracts. Domain services should receive plain JavaScript objects and injected repositories/providers/registries.

Examples:

- AuthenticationProvider can use local development auth today and a vendor auth adapter later without changing TenantContextService or AccessControlService.
- Repository contracts can be backed by CSV, MongoDB, or future PostgreSQL adapters without rewriting ProjectService, TaskService, ApprovalService, or operational services.
- SearchProvider can be backed by MockSearchProvider, DataForSEO, or another provider without changing OpportunityDiscoveryEngine.
- Task execution depends on WorkerRegistry behavior so future workers can be registered without changing orchestration logic.

Major contract changes follow `docs/ARCHITECTURE_CHANGE_POLICY.md`.

## Authentication Infrastructure

Clerk is an authentication infrastructure adapter, not a DigiMind authorization authority:

Clerk
-> ClerkAuthenticationProvider
-> AuthenticationProvider Contract
-> ExternalIdentityService
-> DigiMind User
-> TenantContextService
-> Organization Membership
-> AccessControlService

Clerk authenticates identity. DigiMind authorizes access.

The Clerk adapter verifies Clerk session/token state and extracts the trusted external Clerk user ID. ExternalIdentityService maps that external identity to a DigiMind User record. After that point, the existing tenant flow remains authoritative: TenantContextService resolves membership, validates requested organization and project scope, and AccessControlService derives permissions from the DigiMind membership role.

Clerk organization claims, role-like claims, request headers, and token metadata must not grant DigiMind organization access, project access, roles, or permissions. Clerk can be replaced by another AuthenticationProvider adapter without changing TenantContextService, AccessControlService, OrganizationService, OrganizationMembershipService, ProjectService, or operational domain services.

## Production Persistence

DigiMind production persistence follows the replaceable adapter pattern:

Domain Services
-> Repository Contracts
-> Storage Provider
-> MongoDB Adapter

MongoDB is infrastructure, not domain architecture. Domain services receive repository-contract implementations and plain JavaScript entities, preserving DigiMind application IDs while hiding MongoDB `_id` values from public and domain identity.

CSV remains the deterministic local/test storage adapter. MongoDB adds production persistence, index initialization, migration metadata, safe connection management, and scoped query parity without replacing service contracts. A future PostgreSQL adapter should fit behind the same repository contracts without rewriting ProjectService, TaskService, ApprovalService, TenantContextService, OperationalOrchestratorService, or ReportingService.

## Audit & Activity Layer

Trusted Actor
-> Tenant Context
-> Domain Action
-> AuditService
-> AuditRepository
-> Storage Adapter

Audit logging observes important business, security, approval, workflow, execution, and recovery activity. It must not become the business logic itself. Domain services may emit high-level audit events through an injected AuditService, but storage remains behind the AuditRepository contract.

Audit Event, Execution Record, and Request Log are separate concepts:

- Audit Event records trusted actor/action/activity/security history for organization and project activity feeds.
- Execution Record remains detailed operational worker-attempt history for monitoring, retry, and debugging.
- Request Log remains HTTP request telemetry and must not be persisted as audit history by default.

Audit storage is append-oriented. Normal application services do not expose generic update or delete operations for audit records. CSV and MongoDB adapters implement the same append/list/count/find contract so a future PostgreSQL adapter or external audit sink can replace storage without rewriting domain services.

## Background Jobs & Scheduling Layer

Business Operation
-> JobService
-> SchedulerService
-> Queue/Scheduler Contracts
-> Adapters
-> JobProcessor
-> Existing Domain Services

The background jobs foundation adds an execution and scheduling envelope without adding a daemon, polling loop, Redis, BullMQ, cloud scheduler, or external queue. JobService owns job validation, idempotency, tenant scope, status transitions, claims, retries, cancellation, and audit events. SchedulerService only promotes due scheduled or retry jobs when explicitly called.

Job, Task, ExecutionRecord, and AuditEvent are separate concepts:

- Task is a business work item in the SEO workflow.
- Job is a scheduling/execution envelope around future work.
- ExecutionRecord is detailed worker-attempt history for task execution.
- AuditEvent is trusted actor/activity/security history.

QueueProvider, SchedulerProvider, and JobProcessor contracts keep future Redis, SQS, Cloud Scheduler, Temporal, or similar adapters outside domain services. Local adapters are deterministic test/demo tools only and do not run a background process.

## Events & Notification Delivery Layer

Domain Event
-> Notification Policy
-> Recipient Resolution
-> NotificationService
-> Existing JobService
-> Delivery Processor
-> Provider Contract
-> Channel Adapter

DomainEvent records that something happened in the business or system lifecycle. Notification is user-facing awareness derived from a domain event. AuditEvent is the trusted historical actor/security record. Job is the scheduling and execution envelope. Task is SEO work to be performed. ExecutionRecord is detailed operational worker history.

NotificationService does not send through vendor APIs. It matches configuration-driven policies, resolves recipients from persisted organization membership, applies preferences and force-delivery rules, deduplicates per recipient/channel/event, creates Notification records, and schedules `notification_delivery` jobs through the existing JobService. Delivery is handled by NotificationDeliveryProcessor through NotificationDeliveryProvider contracts. The only real provider in this foundation is deterministic `in_app`; email, webhook, Slack, and SMS remain adapter contracts for later.

## Reporting & Analytics Read Layer

Operational Storage
-> Analytics Aggregation
-> Read Models
-> Reporting Service
-> API / Future UI

DigiMind uses a CQRS-lite reporting approach. The write-side services remain authoritative for business state, while AnalyticsAggregationService builds read-oriented summaries from persisted prospects, tasks, approvals, jobs, executions, workflow runs, notifications, and audit events. This is not full event sourcing: reports do not replay every event to recreate state, and analytics never mutates domain entities.

ReportingService composes read models into synchronous foundation reports and can save immutable ReportSnapshot records for later export. Saved snapshots publish a `report_ready` DomainEvent; notification delivery still flows through the existing notification policy and JobService path.

## SEO Intelligence Layer

Project
-> SearchMarket
-> SeoKeyword / ProjectPage / SeoCompetitor
-> SERP and Metric Providers
-> SerpSnapshot / KeywordMetricsSnapshot
-> Analytics and Reporting

The SEO Intelligence layer adds normalized, tenant-scoped SEO facts without changing the existing service/repository architecture. `SeoIntelligenceService` owns keyword, page, competitor, SERP, and metric business rules. CSV repositories remain deterministic for local development and tests, while Mongo repositories implement the same contract for production persistence.

Provider contracts keep vendor SERP and keyword-metric data outside domain logic. Processors consume background-job payloads and call providers through the contract, then store normalized snapshots through the service. Analytics reads these persisted facts as another input to project overview and reporting read models.

## Content SEO Intelligence Layer

Keywords / SERP
-> Content Inventory
-> Content Analysis
-> Alignment / Opportunities
-> Briefs / Tasks
-> Future Execution

The Content SEO Intelligence layer organizes and analyzes project content without becoming an autonomous content generator. `ContentInventoryService` owns content items, page mapping, keyword assignment, inventory summary reads, analysis snapshots, opportunity actions, and content brief creation. It consumes existing `SeoKeyword`, `ProjectPage`, `SerpSnapshot`, `SeoCompetitor`, and `TechnicalPageSnapshot` records instead of duplicating keyword, page, SERP, competitor, or HTML crawling logic.

Content analysis snapshots are append-only and store normalized measurable signals such as title, headings, text length, word count, link counts, image count, keyword usage, and structural signals. They do not store raw HTML or full article bodies.

Opportunities are deterministic findings only: missing content, keyword without content/page, content without primary keyword, review_due refresh candidates, potential cannibalization conflicts, metadata alignment, and fixture-backed SERP/competitor gaps. There is no subjective content quality score, AI article writing, scraping, plagiarism checking, or CMS publishing in this foundation.

Content briefs are structured planning records derived from explicit keyword, market, SERP, competitor, and project context. They may be approved and later converted into work, but approval does not publish content. Accepted opportunities can convert into existing TaskService tasks, preserving the task and approval architecture.

## Search Performance Intelligence Layer

Search Performance Provider
-> Sync Run
-> Search Performance Records
-> Query/Page Analytics
-> Signals / Tasks / Reporting

The Search Performance Intelligence layer stores provider-neutral organic search observations for clicks, impressions, CTR, and average position by query, page, date, country, device, and search engine. It does not depend on Google Search Console, OAuth, live APIs, AI services, scraping, browser automation, or network access.

`SearchPerformanceIngestionService` owns source configuration, provider sync runs, record normalization, idempotent observation storage, audit events, domain events, and deterministic signal detection. Providers implement a small contract and are registered through `SearchPerformanceProviderRegistry`; the default provider is a deterministic mock adapter.

Analytics remain read-oriented. `SearchPerformanceAnalyticsService` aggregates project, query, and page performance with bounded result sets, zero-safe comparison math, freshness/completeness metadata, and tenant-scoped filters. Signal conversion reuses `TaskService`, preserving the existing task, approval, audit, job, API, and storage architecture.

## SEO Change & Impact Tracking Layer

Task / Worker / Human Operation
-> SeoChangeSet / SeoChange
-> Baseline Evidence
-> Observation Window
-> Existing Evidence Sources
-> SeoImpactObservation
-> Timeline / Analytics

The SEO Change & Impact Tracking layer records what changed, where it changed, when it changed, and which task, approval, execution, run, job, actor, and affected SEO entities are related. It reuses existing search performance, technical SEO, content analysis, SERP, task, audit, job, API, and storage foundations.

`SeoImpactTrackingService` selects explicit baseline evidence before a change, calculates deterministic observation windows, compares existing before/after evidence, detects overlapping changes on the same entity, and persists `SeoImpactObservation` records. It does not crawl pages, sync performance providers, run AI analysis, publish content, roll back changes, or infer causality.

Observed post-change performance movement does not establish that the SEO change caused the movement. Impact observations preserve temporal association and supporting evidence only; `causalAttribution` remains `not_established`.

## Continuous Learning & Optimization Layer

SeoImpactObservation
-> SeoLearningEvidence
-> SeoLearningPattern
-> SeoOptimizationCandidate
-> Human Review
-> TaskService
-> Future Change / Impact / Evidence

The Continuous Learning layer summarizes repeated historical observations inside one project. It does not create a global learning model, share evidence across customers, or modify planner/strategy behavior automatically.

`LearningEvidenceService` builds traceable evidence from existing impact observations. `LearningPatternService` groups compatible evidence into project-scoped patterns with deterministic evidence strength and freshness. `OptimizationCandidateService` turns eligible evidence-backed patterns into human-review candidates that may later be accepted, dismissed, or converted to existing tasks.

Learning patterns summarize historical observational evidence. They do not establish that an SEO action caused an observed performance outcome. Evidence strength is not causal confidence, and the system never emits fake confidence percentages or automatic SEO actions.
# Site Intelligence Foundation

The site-wide crawl, sitemap, robots, and indexability foundation adds a backend-only site intelligence layer around the existing technical SEO pipeline. It preserves the dependency direction: API/controllers call application services, services use domain helpers and repository contracts, and MongoDB remains an infrastructure adapter.

Permanent invariants: Discovered URL != ProjectPage; Crawlable != Indexable; Indexable != Indexed; Declared canonical != search-engine-selected canonical; Incomplete crawl != complete site knowledge.

See `docs/SITE_INTELLIGENCE.md` for the domain records, services, safety boundaries, and read models.

# Unified SEO Opportunity Layer

The unified opportunity layer sits above source intelligence and below future human/strategy decision layers. It references source evidence through adapters, persists normalized opportunities and relationships, and converts to `Task` only through explicit authorized service calls.

Seven invariants govern the layer: Source Evidence != Unified Opportunity; Unified Opportunity != Task; Priority Dimension != Strategy Decision; Related Opportunities != Duplicate Opportunities; Evidence Strength != Guaranteed Impact; Accepted Opportunity != Approved Execution; Opportunity Resolution != Proven Causal SEO Impact.

See `docs/UNIFIED_SEO_OPPORTUNITIES.md`.
## Strategy Prioritization Engine Foundation

The Strategy Prioritization Engine sits after the Unified SEO Opportunity Layer. It consumes bounded same-project `UnifiedSeoOpportunity` portfolios, explicit goals, explicit constraints, evidence freshness, and operational counts to produce versioned `SeoStrategyPlan` records and `StrategicRecommendation` records.

The engine preserves the architecture boundary: opportunity generation, strategic recommendation, task creation, approval, execution, and impact observation are separate lifecycle steps. Strategy generation never mutates opportunities, creates tasks, creates approvals, or starts executions.

Core services:

- `StrategyInputContextService`
- `GoalAlignmentService`
- `StrategyDependencyService`
- `StrategyPriorityService`
- `StrategySequencingService`
- `StrategyExplanationService`
- `StrategyEngineService`

The implementation remains deterministic and provider-free. It has no direct dependency on MongoDB, Clerk, DataForSEO, AI providers, queues, browsers, or UI frameworks.
# AI Intelligence Foundation v1

The AI Intelligence Foundation adds a provider-neutral advisory reasoning layer above deterministic SEO evidence, unified opportunities, and strategy. The architecture remains layered: API and future UI call application orchestration, orchestration calls AI intelligence services, services depend on contracts, and infrastructure adapters remain outside the core.

Only `MockAiProvider` is registered in v1. AI services do not import real AI SDKs, MongoDB, Clerk, DataForSEO, queues, browsers, or frontend code. AI output is validated, grounded against supplied evidence references, persisted as advisory results, and routed to human review without mutating strategy plans, opportunities, tasks, approvals, executions, impact observations, or learning evidence.

# OpenAI Adapter Foundation

`OpenAiProvider` extends the provider-neutral contract as an infrastructure adapter for the OpenAI Responses API. The adapter is transport-injected for tests, disabled by default, gated by `AI_REAL_PROVIDER_ENABLED`, and limited to `strategy_explanation` policy. OpenAI-specific request, response, error, usage, and model details do not cross into domain services.
