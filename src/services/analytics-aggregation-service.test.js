import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateRate, calculateTrend, normalizeAnalyticsFilter, normalizeTimeRange } from '../models/analytics.js';
import { createReportSnapshot, validateReportSnapshot } from '../models/report-snapshot.js';
import { MONGO_INDEX_DEFINITIONS } from '../storage/mongo-index-manager.js';
import { analyticsContext, createAnalyticsDemoRuntime, hasInvalidNumbers } from './analytics-demo-runtime.js';

const clock = { now: () => new Date('2026-09-10T12:00:00.000Z') };

test('AnalyticsFilter and time ranges normalize UTC periods and validate custom ranges', () => {
  const filter = normalizeAnalyticsFilter({ organizationId: 'org', projectId: 'project', period: 'last_7_days' }, { clock });
  assert.equal(filter.dateFrom, '2026-09-04T00:00:00.000Z');
  assert.equal(filter.dateTo, '2026-09-10T23:59:59.999Z');
  assert.equal(filter.timezone, 'UTC');
  assert.throws(() => normalizeTimeRange({ period: 'custom', dateFrom: '2026-09-10', dateTo: '2026-09-01' }, { clock }), /dateTo/);
});

test('zero-data analytics returns zeroed structures without invalid numbers', async () => {
  const runtime = await createAnalyticsDemoRuntime('analytics-zero-test', { seed: false });
  const empty = await runtime.analyticsService.getProjectOverview({ system: true, organizationId: 'empty-org', projectId: 'empty-project' }, {});
  assert.equal(empty.prospects.total, 0);
  assert.equal(empty.funnel.conversionRates.discoveredToQualifiedRate, 0);
  assert.equal(hasInvalidNumbers(empty), false);
});

test('project read models count prospects, tasks, approvals, jobs, executions, workflows, notifications, and activity', async () => {
  const runtime = await createAnalyticsDemoRuntime('analytics-read-model-test');
  const overview = await runtime.analyticsService.getProjectOverview(analyticsContext, {});
  const tasks = await runtime.analyticsService.getTaskAnalytics(analyticsContext, {});
  const approvals = await runtime.analyticsService.getApprovalAnalytics(analyticsContext, {});
  const jobs = await runtime.analyticsService.getJobAnalytics(analyticsContext, {});
  const executions = await runtime.analyticsService.getExecutionAnalytics(analyticsContext, {});
  const workflows = await runtime.analyticsService.getWorkflowAnalytics(analyticsContext, {});
  const notifications = await runtime.analyticsService.getNotificationAnalytics(analyticsContext, {});
  const activity = await runtime.analyticsService.getActivityAnalytics(analyticsContext, {});

  assert.equal(overview.prospects.total, 4);
  assert.equal(tasks.completedTasks, 1);
  assert.equal(approvals.pendingOlderThan72Hours, 1);
  assert.equal(jobs.failedJobs, 1);
  assert.equal(executions.blockedExecutions, 1);
  assert.equal(workflows.failed, 1);
  assert.equal(notifications.unread, 1);
  assert.equal(activity.securityEvents, 1);
});

test('funnel, trends, time-series, and operational health are zero-safe and deterministic', async () => {
  const runtime = await createAnalyticsDemoRuntime('analytics-funnel-test');
  const funnel = await runtime.analyticsService.getSeoOperationsFunnel(analyticsContext, {});
  const series = await runtime.analyticsService.getTimeSeries('tasks_completed', analyticsContext, { bucket: 'day' });
  const trend = calculateTrend(10, 0);
  const health = await runtime.analyticsService.getOperationalHealth(analyticsContext, {});

  assert.equal(funnel.qualified, 1);
  assert.equal(calculateRate(0, 0), 0);
  assert.equal(trend.percentageChange, 100);
  assert.equal(series.length, 1);
  assert.equal(health.status, 'critical');
});

test('organization aggregation and project analytics preserve tenant isolation', async () => {
  const runtime = await createAnalyticsDemoRuntime('analytics-tenant-test');
  const org = await runtime.analyticsService.getOrganizationOverview(analyticsContext, {});
  assert.equal(org.prospectCount, 4);
  await assert.rejects(() => runtime.analyticsService.getOrganizationOverview(analyticsContext, { organizationId: 'analytics-org-b' }), /Cross-tenant/);
  await assert.rejects(() => runtime.analyticsService.getProjectOverview(analyticsContext, { projectId: 'analytics-project-b' }), /Project analytics/);
});

test('ReportSnapshot model is immutable through repository and tenant access is enforced', async () => {
  const runtime = await createAnalyticsDemoRuntime('analytics-snapshot-test');
  const snapshot = createReportSnapshot({ organizationId: 'analytics-org-a', projectId: 'analytics-project-a', reportType: 'project_dashboard', periodStart: '2026-09-01T00:00:00.000Z', periodEnd: '2026-09-10T23:59:59.999Z', data: { ok: true } });
  assert.equal(validateReportSnapshot(snapshot), true);
  const created = await runtime.repositories.reportSnapshots.create(snapshot);
  assert.equal(typeof runtime.repositories.reportSnapshots.update, 'undefined');
  assert.equal((await runtime.reportingService.getSnapshot(created.id, analyticsContext)).success, true);
  assert.equal((await runtime.reportingService.getSnapshot(created.id, { userId: 'other', organizationId: 'analytics-org-b', projectId: 'analytics-project-b' })).success, false);
});

test('report generation saves snapshot, publishes report_ready, and integrates with notification delivery', async () => {
  const runtime = await createAnalyticsDemoRuntime('analytics-report-ready-test');
  const report = await runtime.reportingService.generateProjectReport(analyticsContext, {});
  const saved = await runtime.reportingService.saveSnapshot(report, analyticsContext);
  const event = (await runtime.repositories.domainEvents.list({ eventType: 'report_ready' }))[0];
  const processed = await runtime.notificationService.processEvent(event, analyticsContext);
  const delivered = await runtime.dispatchService.dispatch(processed.deliveryJobs[0].id, 'worker', { system: true, organizationId: analyticsContext.organizationId, projectId: analyticsContext.projectId });
  assert.equal(saved.success, true);
  assert.equal(processed.notificationsCreated, 1);
  assert.equal(delivered.success, true);
});

test('analytics Mongo foundation includes report snapshot indexes without service adapter coupling', () => {
  assert.ok(MONGO_INDEX_DEFINITIONS.report_snapshots.some((index) => index.options.unique && index.key.id === 1));
  assert.ok(MONGO_INDEX_DEFINITIONS.report_snapshots.some((index) => index.key.organizationId === 1 && index.key.generatedAt === 1));
});
