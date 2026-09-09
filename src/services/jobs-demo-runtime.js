import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { JobRepository } from '../data/job-repository.js';
import { AuditService } from './audit-service.js';
import { JobService } from './job-service.js';
import { SchedulerService } from './scheduler-service.js';
import { JobDispatchService } from './job-dispatch-service.js';
import { FixedClock } from '../time/clock.js';
import { JobProcessorRegistry } from '../jobs/job-processor-registry.js';

export async function createJobsDemoRuntime(name, { processors = [], clockValue = '2026-09-09T10:00:00.000Z' } = {}) {
  const dir = path.join(os.tmpdir(), `digimind-${name}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const clock = new FixedClock(clockValue);
  const auditService = new AuditService({ repository: new AuditEventRepository({ filePath: path.join(dir, 'audit-events.csv') }) });
  const jobService = new JobService({
    repository: new JobRepository({ filePath: path.join(dir, 'jobs.csv') }),
    auditService,
    clock
  });
  const schedulerService = new SchedulerService({ jobService, clock });
  const processorRegistry = new JobProcessorRegistry({ processors });
  const dispatchService = new JobDispatchService({ jobService, processorRegistry });
  return { dir, clock, auditService, jobService, schedulerService, processorRegistry, dispatchService };
}

export const demoContext = {
  userId: 'demo-user',
  role: 'owner',
  organizationId: 'demo-org',
  projectId: 'demo-project'
};

export function demoJob(overrides = {}) {
  return {
    id: overrides.id || undefined,
    organizationId: demoContext.organizationId,
    projectId: demoContext.projectId,
    jobType: 'task_execution',
    jobName: 'Demo task execution',
    payload: { taskId: 'demo-task' },
    ownership: { ownerType: 'task', ownerId: 'demo-task' },
    taskId: 'demo-task',
    idempotencyKey: 'task:demo-task:attempt:1',
    ...overrides
  };
}
