# Reporting Analytics

## Architecture

Operational Data -> Read Model Queries -> AnalyticsAggregationService -> Reporting Read Models -> ReportingService/API -> Future Dashboard/Export

The implementation is CQRS-lite. Operational write models remain authoritative; analytics builds optimized read representations without mutating prospects, tasks, approvals, jobs, executions, workflows, notifications, or audit events.

## Time Ranges and Filters

Supported periods are `today`, `last_7_days`, `last_30_days`, `last_90_days`, `month_to_date`, `quarter_to_date`, `year_to_date`, and `custom`. Custom ranges require `dateFrom` and `dateTo`. UTC is the internal default timezone, with Clock injection used for deterministic tests.

Normalized filters include trusted `organizationId`, optional `projectId`, date range, timezone, status, category, source, actor user, limit, and offset. Tenant scope comes from trusted context, not client authority.

## Read Models

Project analytics summarize prospects, tasks, approvals, jobs, executions, workflows, and notifications for one project.

Organization analytics aggregate across projects in one organization and include project counts, pending approvals, active/failed jobs, workflow runs, unread notifications, recent activity, and operational health.

Prospect, task, approval, job, execution, workflow, notification, and activity analytics each return counts, grouped summaries, rates, and bounded top/recent lists where appropriate. Notification analytics never returns message contents.

## Funnel

SEO funnel stages are derived from authoritative repositories:

- `discovered`: prospect records in scope
- `qualified`: prospects with qualified/shortlisted/approved/live status
- `tasksCreated`: task records in scope
- `approvalsRequested`: approval records in scope
- `approved`: approvals with approved status
- `executed`: execution records with executed status
- `completed`: tasks with completed status

Rates are zero-safe and never return `NaN` or `Infinity`.

## Trends and Time Series

Trend calculations compare a current period with the previous equal-length period and return current, previous, absolute change, percentage change, and neutral direction (`up`, `down`, `flat`). Up/down are not labeled good or bad.

Time-series buckets support `day`, `week`, and `month` for tasks completed, prospects added, workflow runs, and failed jobs. No chart rendering is included.

## Operational Health

Operational health is deterministic: `healthy`, `attention`, or `critical`. Indicators include pending approvals, failed jobs, blocked executions, failed workflows, and stale claims. Thresholds live in `src/config/reporting.config.js`.

## Report Snapshots

ReportSnapshot records are immutable saved read models with organization/project scope, report type, period, generation user, data, metadata, and timestamps. Dashboard queries are not automatically persisted. Saved project reports publish `report_ready`; the notification foundation handles recipient policy, delivery job creation, and in-app delivery.

## Security and Performance

Analytics returns counts and summaries, not secrets, provider credentials, private notification bodies, raw sensitive audit metadata, or storage internal IDs. Recent/top lists are bounded.

No cache, external BI tool, search index, warehouse, scheduler daemon, or charting layer is included. Future cache or specialized analytics stores should plug in behind repository/adapter boundaries without changing AnalyticsAggregationService callers.
