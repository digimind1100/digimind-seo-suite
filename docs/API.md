# DigiMind SEO Suite API

## API v1

The first public API contract is grouped under `/api/v1`. `GET /api/health` is also available as a public health alias.

Request flow:

HTTP client -> AuthenticationProvider -> TenantContextService -> AccessControlService -> Controller -> Domain Service -> Scoped Repository

## Authentication Boundary

The API uses an `AuthenticationProvider` contract with `authenticate(request)`, `getProviderName()`, and `isAvailable()`.

`DevelopmentAuthenticationProvider` reads `x-digimind-user-id` and resolves the user server-side. It is deterministic and is marked local/testing only. It must not be used for production authentication.

Clients must never supply trusted `role`, `permissions`, organization ownership, or membership status. These values are resolved from persisted membership and AccessControlService.

Future providers can adapt Google OAuth, Auth0, Clerk, Firebase Auth, custom JWT, or session auth without changing domain services.

Production authentication providers sit behind the same `AuthenticationProvider` contract. The Clerk foundation uses `ClerkAuthenticationProvider` as an adapter around Clerk server-side verification, then resolves the Clerk user ID through `ExternalIdentityService`.

Clerk authenticates identity. DigiMind authorizes access. Clerk Organizations, role claims, and request metadata are never treated as DigiMind organization membership, project access, role, or permission authority.

Configure provider selection in bootstrap with:

```text
DIGIMIND_AUTH_PROVIDER=development
```

or:

```text
DIGIMIND_AUTH_PROVIDER=clerk
CLERK_SECRET_KEY=
CLERK_PUBLISHABLE_KEY=
CLERK_JWT_KEY=
CLERK_AUTHORIZED_PARTIES=
```

`DevelopmentAuthenticationProvider` remains for local demos/tests only.

## Tenant Scoping

Authenticated endpoints with organization/project paths treat URL IDs as requested targets only. `TenantContextService` verifies active organization membership and project ownership before controllers execute business operations.

Cross-tenant requests return `403` before accessing hidden project data.

## Response Format

Success:

```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "..."
  }
}
```

Error:

```json
{
  "success": false,
  "error": {
    "code": "ACCESS_DENIED",
    "message": "Access denied.",
    "details": null,
    "requestId": "..."
  }
}
```

Error codes include `AUTHENTICATION_REQUIRED`, `ACCESS_DENIED`, `TENANT_CONTEXT_REQUIRED`, `ORGANIZATION_ACCESS_DENIED`, `PROJECT_ACCESS_DENIED`, `VALIDATION_ERROR`, `NOT_FOUND`, `CONFLICT`, and `INTERNAL_ERROR`.

List endpoints support `limit` and `offset`, defaulting to `25` and `0` with a max limit of `100`.

## Endpoints

Public:

- `GET /api/health`
- `GET /api/v1/health`

Authenticated:

- `GET /api/v1/me`
- `GET /api/v1/me/notifications`
- `GET /api/v1/me/notifications/:notificationId`
- `POST /api/v1/me/notifications/:notificationId/read`
- `POST /api/v1/me/notifications/read-all`
- `GET /api/v1/organizations`

Organization scoped:

- `GET /api/v1/organizations/:organizationId`
- `GET /api/v1/organizations/:organizationId/activity`
- `GET /api/v1/organizations/:organizationId/analytics`
- `GET /api/v1/organizations/:organizationId/jobs`
- `GET /api/v1/organizations/:organizationId/jobs/:jobId`
- `GET /api/v1/organizations/:organizationId/members`
- `POST /api/v1/organizations/:organizationId/members` requires `manage_team`

Projects:

- `GET /api/v1/organizations/:organizationId/projects`
- `POST /api/v1/organizations/:organizationId/projects` requires `create_project`
- `GET /api/v1/organizations/:organizationId/projects/:projectId`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/activity`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/analytics`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/analytics/funnel`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/analytics/tasks`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/analytics/approvals`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/analytics/jobs`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/analytics/workflows`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/jobs`
- `PATCH /api/v1/organizations/:organizationId/projects/:projectId` requires `update_project`

Prospects:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/prospects`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/prospects/:prospectId`

Tasks:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/tasks`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/tasks/:taskId`

Reports:

- `POST /api/v1/organizations/:organizationId/projects/:projectId/reports`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/reports`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/reports/:reportId`

SEO Intelligence:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/seo/markets`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/seo/markets`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/seo/keywords`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/seo/keywords`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/seo/keywords/:keywordId`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/seo/keywords/:keywordId/intelligence`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/seo/competitors`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/seo/competitors`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/seo/pages`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/seo/pages`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/seo/context`

Content SEO Intelligence:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/content`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/content` requires `update_project`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/content/:contentId`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/content/:contentId/intelligence`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/content-opportunities`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/content-opportunities/:opportunityId/accept` requires `update_project`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/content-opportunities/:opportunityId/dismiss` requires `update_project`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/content-briefs`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/content-briefs` requires `update_project`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/content-summary`

Search Performance:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/search-performance/summary`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/search-performance/queries`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/search-performance/pages`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/search-performance/signals`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/search-performance/syncs`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/search-performance/sync` requires `update_project`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/search-performance/signals/:signalId/accept` requires `update_project`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/search-performance/signals/:signalId/dismiss` requires `update_project`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/search-performance/signals/:signalId/convert-to-task` requires `update_project`

SEO Change & Impact:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/changes`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/changes/:changeId`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/changes` requires `update_project`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/change-sets` requires `update_project`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/change-timeline`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/impact/summary`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/impact/observations`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/impact/observations/:observationId`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/impact/evaluate` requires `update_project`

Continuous Learning:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/learning/summary`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/learning/patterns`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/learning/patterns/:patternId`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/learning/build` requires `update_project`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/optimization-candidates`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/optimization-candidates/:candidateId`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/optimization-candidates/:candidateId/accept` requires `update_project`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/optimization-candidates/:candidateId/dismiss` requires `update_project`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/optimization-candidates/:candidateId/convert-to-task` requires `update_project`

Approvals:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/approvals`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/approvals/:approvalId`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/approvals/:approvalId/approve` requires `approve_outreach`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/approvals/:approvalId/reject` requires `approve_outreach`

Workflow:

- `POST /api/v1/organizations/:organizationId/projects/:projectId/workflows/run` requires `run_workflow`

Runs and monitoring:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/runs`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/runs/:runId`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/monitoring`

Activity:

- `GET /api/v1/me/activity`

Activity endpoints are read-only and use the existing authentication, tenant context, and permission middleware. Clients cannot create audit events directly; there is no `POST /api/v1/audit` endpoint.

Job endpoints are read-only and use the same tenant and view permission checks. There is no public arbitrary job creation, claim, retry, cancel, or dispatch endpoint in this foundation milestone.

Notification endpoints are authenticated current-user endpoints. A user can list, read, and mark only their own notifications. Organization owners and admins do not automatically read other users' private notifications. Filters include `deliveryStatus`, `readStatus`, `channel`, `eventType`, `projectId`, `dateFrom`, `dateTo`, `limit`, and `offset`. There is no public arbitrary notification creation endpoint and no public domain event creation endpoint.

Analytics endpoints are read-only and reuse `view_project`. Filters include `period`, `dateFrom`, `dateTo`, `timezone`, `status`, `category`, `source`, `actorUserId`, `bucket`, `limit`, and `offset`. Report creation generates server-side analytics and saves an immutable snapshot; clients cannot submit arbitrary report data for persistence. There is no report update endpoint.

SEO intelligence endpoints derive organization and project scope from tenant context. Create endpoints reject client-supplied authorization fields and store only project-scoped SEO facts. List endpoints support `limit`, `offset`, `status`, `marketId`, `keywordId`, and provider-oriented filters where relevant.

Content SEO endpoints derive organization and project scope from tenant context. Create endpoints reject client-supplied authorization fields. List endpoints support bounded `limit` and `offset` plus content/opportunity filters such as `status`, `contentType`, `projectPageId`, `primaryKeywordId`, `searchIntent`, `opportunityType`, `keywordId`, and `contentItemId`.

Search performance endpoints derive organization and project scope from tenant context. Sync uses the local provider registry and deterministic mock provider in this foundation. Read endpoints support bounded `limit` and date/period filters such as `period`, `dateFrom`, `dateTo`, `country`, `device`, `searchEngine`, `query`, `pageUrl`, `keywordId`, `projectPageId`, `signalType`, and `status`. Responses expose normalized search metrics and do not expose provider credentials or raw vendor payloads.

SEO change and impact endpoints derive organization and project scope from tenant context. List endpoints are bounded and support filters such as `dateFrom`, `dateTo`, `status`, `changeType`, `changeSetId`, `changeId`, `affectedEntityType`, and `affectedEntityId`. Impact endpoints return evidence references and normalized comparisons only; they do not dump raw performance rows and do not claim causality.

Continuous learning endpoints are project-scoped and bounded. Learning build derives evidence from existing project impact observations, refreshes deterministic patterns, and creates review candidates where eligible. Candidate endpoints preserve human control; converting a candidate creates a task through `TaskService` and does not approve or execute work.

Activity filters include `actorUserId`, `category`, `action`, `outcome`, `targetType`, `targetId`, `requestId`, `workflowId`, `runId`, `dateFrom`, `dateTo`, `limit`, and `offset`.

Example:

```json
{
  "success": true,
  "data": [
    {
      "id": "audit-...",
      "timestamp": "2026-09-09T00:00:00.000Z",
      "actorUserId": "user-...",
      "actorRole": "owner",
      "action": "approval_approved",
      "category": "approval",
      "targetType": "approval",
      "targetId": "approval-...",
      "outcome": "success",
      "summary": "Approval approved"
    }
  ],
  "meta": {
    "limit": 25,
    "offset": 0,
    "count": 1,
    "requestId": "..."
  }
}
```

## Security Foundation

The API sets basic HTTP security headers, disables framework signature exposure by using the built-in HTTP server, and supports configurable CORS through `DIGIMIND_ALLOWED_ORIGINS`. Production authenticated APIs should not default to unrestricted origins.

Rate limiting is intentionally a future boundary. Public health can remain open, while authenticated and decision endpoints should receive rate limiting when shared infrastructure such as Redis is introduced.
# Site Intelligence API

Backend foundation routes are tenant scoped and bounded by the existing pagination rules:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/site/summary`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/site/discovery`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/site/discovery-runs`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/site/sitemaps`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/site/robots`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/site/crawls`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/site/crawls`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/site/coverage`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/site/canonicals`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/site/internal-links`

The API does not expose Google index membership, Google-selected canonicals, or complete-site claims from partial crawl evidence.

# Unified Opportunity API

Tenant-scoped opportunity endpoints:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/opportunities`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/opportunities/summary`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/opportunities/:opportunityId`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/opportunities/scan`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/opportunities/:opportunityId/review`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/opportunities/:opportunityId/accept`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/opportunities/:opportunityId/dismiss`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/opportunities/:opportunityId/defer`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/opportunities/:opportunityId/convert-to-task`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/opportunities/:opportunityId/resolve`

Controllers remain thin and use bounded list/explanation responses.
## Strategy Prioritization Engine API

Strategy endpoints follow existing `/api/v1` tenant-scoped conventions:

- `GET /organizations/:organizationId/projects/:projectId/strategy/current`
- `GET /organizations/:organizationId/projects/:projectId/strategy/history`
- `POST /organizations/:organizationId/projects/:projectId/strategy/generate`
- `GET /organizations/:organizationId/projects/:projectId/strategy/plans/:strategyPlanId`
- `GET /organizations/:organizationId/projects/:projectId/strategy/recommendations/:recommendationId/explanation`
- `GET /organizations/:organizationId/projects/:projectId/strategy/compare/:leftPlanId/:rightPlanId`
- `POST /organizations/:organizationId/projects/:projectId/strategy/plans/:strategyPlanId/review`
- `POST /organizations/:organizationId/projects/:projectId/strategy/recommendations/:recommendationId/override`
- `POST /organizations/:organizationId/projects/:projectId/strategy/recommendations/:recommendationId/convert-to-task`

Controllers validate/sanitize request bodies, use resolved tenant context, call `StrategyEngineService`, and serialize public ids. Strategy generation does not create tasks, approvals, or executions.
# AI Intelligence Foundation v1

Project AI endpoints are capability-bound and tenant scoped:

- `GET /api/v1/organizations/:organizationId/projects/:projectId/ai/capabilities`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/ai/insights`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/ai/insights`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/ai/insights/:aiResultId`
- `POST /api/v1/organizations/:organizationId/projects/:projectId/ai/insights/:aiResultId/review`
- `GET /api/v1/organizations/:organizationId/projects/:projectId/ai/usage`

The API does not expose arbitrary provider prompts or model proxying. Requests must map to approved capabilities and server-side tenant context, permissions, trusted classifications, grounding status, and provenance are not client-controlled.

OpenAI integration does not add a provider proxy API. Users continue to request approved capabilities such as strategy explanation; API clients cannot submit OpenAI model identifiers, API keys, tool choices, or arbitrary prompts.
