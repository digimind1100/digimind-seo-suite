import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { ExecutionRepository } from '../data/execution-repository.js';
import { AuditService } from './audit-service.js';
import { ActivityHistoryService } from './activity-history-service.js';
import { ApprovalService } from './approval-service.js';
import { ExecutionTrackingService } from './execution-tracking-service.js';

const context = {
  userId: 'demo-user-owner',
  role: 'owner',
  organizationId: 'demo-org',
  projectId: 'demo-project',
  requestId: 'demo-request-audit-activity',
  workflowId: 'demo-workflow',
  runId: 'demo-run'
};

async function main() {
  const dir = path.join(os.tmpdir(), 'digimind-demo-audit-activity');
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });

  const auditService = new AuditService({ repository: new AuditEventRepository({ filePath: path.join(dir, 'audit-events.csv') }) });
  const activityHistoryService = new ActivityHistoryService({ auditService });
  const approvalService = new ApprovalService({
    repository: new ApprovalRequestRepository({ filePath: path.join(dir, 'approvals.csv') }),
    auditService
  });
  const trackingService = new ExecutionTrackingService({
    repository: new ExecutionRepository({ filePath: path.join(dir, 'executions.csv') }),
    auditService
  });

  await auditService.record({ ...actorEvent('organization_created', 'organization', 'organization', 'demo-org', 'Organization created'), projectId: '' });
  await auditService.record(actorEvent('project_created', 'project', 'project', 'demo-project', 'Project created'));
  await auditService.record(actorEvent('workflow_started', 'workflow', 'workflow', 'demo-workflow', 'Workflow started'));
  await approvalService.createApprovalRequest({
    id: 'demo-approval',
    organizationId: context.organizationId,
    projectId: context.projectId,
    requestedByUserId: context.userId,
    requestedByRole: context.role,
    requestId: context.requestId,
    actionType: 'outreach_email',
    requiredPermission: 'approve_outreach',
    title: 'Approve demo outreach',
    description: 'Approve deterministic demo outreach.',
    payload: { taskId: 'demo-task' }
  });
  await approvalService.approveRequest('demo-approval', { role: 'owner', performedByUserId: context.userId, performedByRole: context.role, organizationId: context.organizationId, projectId: context.projectId, requestId: context.requestId });
  const started = await trackingService.startExecution({ organizationId: context.organizationId, projectId: context.projectId, taskId: 'demo-task', workflowId: context.workflowId, workerName: 'DemoWorker', taskCategory: 'planning', attemptNumber: 1 });
  await trackingService.completeExecution(started.id, { workerName: 'DemoWorker', resultSummary: 'completed', resultData: { ignoredByAudit: true } });

  const activity = await activityHistoryService.listProjectActivity(context.projectId, { organizationId: context.organizationId, limit: 100 });
  const chronological = activity.events.every((event, index, events) => index === 0 || new Date(events[index - 1].timestamp) <= new Date(event.timestamp));
  const correctActor = activity.events.every((event) => event.actorUserId === '' || event.actorUserId === context.userId);

  const result = {
    eventsRecorded: activity.events.length,
    correctChronologicalOrder: chronological,
    correctActor,
    correctProject: activity.events.every((event) => event.projectId === context.projectId),
    actions: activity.events.map((event) => event.action),
    warnings: [],
    errors: chronological && correctActor && activity.events.length >= 6 ? [] : ['Audit activity demo validation failed.']
  };

  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length > 0) process.exitCode = 1;
}

function actorEvent(action, category, targetType, targetId, summary) {
  return {
    organizationId: context.organizationId,
    projectId: context.projectId,
    actorUserId: context.userId,
    actorRole: context.role,
    requestId: context.requestId,
    workflowId: context.workflowId,
    runId: context.runId,
    action,
    category,
    targetType,
    targetId,
    outcome: 'success',
    summary
  };
}

main().catch((error) => {
  console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2));
  process.exitCode = 1;
});
