import { createAuditEventFromContext } from './audit-event-factory.js';

export async function recordJobAudit(auditService, job, action, outcome, summary, metadata = {}) {
  if (!auditService || !job) return;
  try {
    await auditService.record(createAuditEventFromContext({
      context: {
        userId: job.createdByUserId || metadata.actorUserId || '',
        role: metadata.actorRole || '',
        organizationId: job.organizationId,
        projectId: job.projectId,
        workflowId: job.workflowId,
        runId: job.runId
      },
      action,
      category: 'system',
      target: { type: 'job', id: job.id },
      outcome,
      summary,
      metadata: {
        jobId: job.id,
        jobType: job.jobType,
        status: job.status,
        workerId: metadata.workerId || '',
        reason: metadata.reason || '',
        idempotencyKey: job.idempotencyKey || ''
      }
    }));
  } catch (error) {
    console.warn(`Audit warning: ${error.message}`);
  }
}
