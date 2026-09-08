# DigiMind Architecture Change Policy

DigiMind architecture is intentionally stable, but it is not permanently frozen. Major architectural changes are allowed when they solve a real problem and preserve controlled evolution.

## Adapter Principle

Core business logic must never depend directly on a replaceable infrastructure vendor.

Preferred pattern:

Domain Service -> Contract -> Adapter

Examples:

- AuthenticationProvider -> Development Auth today -> Google/Auth0/Clerk/Firebase/custom JWT/session later
- Repository Contract -> CSV today -> MongoDB today -> PostgreSQL later
- SearchProvider -> Mock today -> DataForSEO today -> another provider later
- Worker Contract -> deterministic worker today -> future browser/API worker later

## Change Classification

### A. Adapter Change

Example: replacing DataForSEO with another search provider.

Example: adding Clerk behind AuthenticationProvider.

Adapter changes normally should not affect domain architecture. They may add configuration, provider registration, tests, and documentation, but they should preserve the provider contract.

### B. Internal Architecture Change

Example: moving CSV or MongoDB persistence to PostgreSQL.

Internal architecture changes may require adapter work and data migration. They should preserve service contracts wherever possible so ProjectService, TaskService, ApprovalService, and other domain services do not need broad rewrites.

### C. Contract-Breaking Change

Example: changing the Project identity model or altering the public API contract.

Contract-breaking changes require explicit architecture review, a migration plan, documentation updates, and regression tests before implementation.

## Required Review Steps

Before changing a major contract:

1. Define the problem.
2. Explain why the current architecture is insufficient.
3. Identify affected modules.
4. Evaluate backward compatibility.
5. Define data/API migration if needed.
6. Update architecture documentation.
7. Add regression tests.
8. Implement only after the design decision is accepted.

## Boundaries

Do not introduce dependency injection frameworks, plugin frameworks, event buses, microservices, message queues, new databases, new authentication vendors, UI, billing, external API calls, browser automation, or LLM integration as part of architecture policy work alone.

Use the existing lightweight dependency injection, repository, provider, and registry patterns unless an accepted design decision says otherwise.
