import { analyticsContext, createAnalyticsDemoRuntime } from './analytics-demo-runtime.js';

const runtime = await createAnalyticsDemoRuntime('report-snapshot-demo');
const report = await runtime.reportingService.generateProjectReport(analyticsContext, {});
const saved = await runtime.reportingService.saveSnapshot(report, analyticsContext);
const event = (await runtime.repositories.domainEvents.list({ eventType: 'report_ready' }))[0];
const processed = await runtime.notificationService.processEvent(event, analyticsContext);
const delivered = await runtime.dispatchService.dispatch(processed.deliveryJobs[0].id, 'report-worker', { system: true, organizationId: analyticsContext.organizationId, projectId: analyticsContext.projectId });
const result = {
  snapshotsCreated: saved.success ? 1 : 0,
  reportReadyEvents: await runtime.repositories.domainEvents.count({ eventType: 'report_ready' }),
  notificationsCreated: processed.notificationsCreated,
  notificationsDelivered: delivered.success ? 1 : 0,
  warnings: [],
  errors: []
};
console.log(JSON.stringify(result, null, 2));
if (result.snapshotsCreated !== 1 || result.reportReadyEvents !== 1 || result.notificationsCreated !== 1 || result.notificationsDelivered !== 1) process.exitCode = 1;
