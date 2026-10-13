import { JobProcessor } from '../jobs/job-processor.js';

export class SeoOperationsEvaluationJobProcessor extends JobProcessor {
  constructor({ controlPlaneService } = {}) {
    super({ processorName: 'seo-operations-evaluation-processor', supportedJobTypes: ['seo_operations_evaluation'] });
    this.controlPlaneService = controlPlaneService;
  }

  async process(job) {
    if (job.jobType !== 'seo_operations_evaluation') return { success: false, failure: { reason: 'unsupported_job_type', retryable: false } };
    const context = { organizationId: job.organizationId, projectId: job.projectId, system: true, role: 'seo_operations_system' };
    const result = await this.controlPlaneService.requestEvaluation({
      context,
      triggerType: 'scheduled',
      source: 'job',
      system: true,
      input: {
        sourceJobId: job.id,
        sourceFollowUpId: job.payload?.followUpId,
        requestedScope: job.payload?.requestedScope?.scopeKey ? [job.payload.requestedScope.scopeKey] : ['project:default'],
        reasonCodes: job.payload?.reasonCodes || [],
        metadata: { followUpType: job.payload?.followUpType || null }
      }
    });
    return { success: true, resultSummary: `seo_operations_${result.action}`, result };
  }
}

export class SeoOperationsFactEventHandler {
  constructor({ controlPlaneService, relevantEventTypes = DEFAULT_RELEVANT_FACT_EVENTS } = {}) {
    this.controlPlaneService = controlPlaneService;
    this.relevantEventTypes = new Set(relevantEventTypes);
  }

  canHandle(event = {}) {
    return this.relevantEventTypes.has(event.eventType);
  }

  async handle(event = {}) {
    if (!this.canHandle(event)) return { handled: false, action: 'ignore', reasonCodes: ['irrelevant_event'] };
    const result = await this.controlPlaneService.requestEvaluation({
      context: { organizationId: event.organizationId, projectId: event.projectId, system: true, role: 'seo_operations_system' },
      triggerType: 'event_driven',
      source: 'domain_event',
      system: true,
      input: {
        sourceEventId: event.id,
        occurredAt: event.occurredAt,
        requestedScope: ['project:default'],
        reasonCodes: [event.eventType],
        metadata: { sourceType: event.sourceType || null, sourceId: event.sourceId || null }
      }
    });
    return { handled: true, ...result };
  }
}

export const DEFAULT_RELEVANT_FACT_EVENTS = Object.freeze([
  'strategy_updated',
  'decision_state_changed',
  'action_state_changed',
  'approval_state_changed',
  'execution_state_changed',
  'verification_recorded',
  'impact_observation_recorded',
  'learning_state_updated',
  'seo_operations.followup_due',
  'seo_operations.reconciliation_required'
]);
