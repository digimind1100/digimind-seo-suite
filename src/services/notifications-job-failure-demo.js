import { createNotificationsDemoRuntime, notificationDemoContext } from './notifications-demo-runtime.js';
import { JobProcessor } from '../jobs/job-processor.js';

class AlwaysFailProcessor extends JobProcessor {
  constructor() { super({ processorName: 'always-fail', supportedJobTypes: ['task_execution'] }); }
  async process() { return { success: false, failure: { code: 'DEMO_FAILURE', message: 'Demo failure', retryable: true, reason: 'demo_failure' } }; }
}

async function main() {
  const runtime = await createNotificationsDemoRuntime('notifications-job-failure-demo');
  runtime.processorRegistry.register(new AlwaysFailProcessor());
  const created = await runtime.jobService.createJob({
    organizationId: 'demo-org',
    projectId: 'demo-project',
    jobType: 'task_execution',
    jobName: 'Terminal failure demo',
    payload: { taskId: 'task-1' },
    source: 'workflow',
    createdByUserId: 'demo-actor',
    maxAttempts: 2,
    retryPolicy: { maxAttempts: 2, backoffType: 'fixed', baseDelayMs: 1 },
    idempotencyKey: 'task:terminal-failure'
  }, notificationDemoContext);
  const first = await runtime.dispatchService.dispatch(created.job.id, 'worker-a', notificationDemoContext);
  const eventsAfterRetry = await runtime.repositories.events.count({ eventType: 'job_failed' });
  runtime.clock.advance(1);
  await runtime.jobService.retryJob(created.job.id, notificationDemoContext);
  await runtime.dispatchService.dispatch(created.job.id, 'worker-a', notificationDemoContext);
  const events = await runtime.repositories.events.list({ eventType: 'job_failed' });
  const processed = await runtime.notificationService.processEvent(events[0], notificationDemoContext);
  const result = {
    terminalFailureNotifications: processed.notificationsCreated,
    retryAttemptNotifications: eventsAfterRetry,
    duplicateNotifications: processed.duplicatesPrevented,
    warnings: [],
    errors: []
  };
  console.log(JSON.stringify(result, null, 2));
  if (first.job.status !== 'waiting_retry' || result.terminalFailureNotifications !== 1 || result.retryAttemptNotifications !== 0) process.exitCode = 1;
}

main().catch((error) => { console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2)); process.exitCode = 1; });
