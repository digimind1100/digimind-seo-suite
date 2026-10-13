import { JobService } from './job-service.js';
import { createOperationalFollowUpRequest, summarizeOperationalFollowUpRequest } from '../models/operational-follow-up-request.js';

export const DEFAULT_OPERATIONAL_FOLLOW_UP_POLICY = Object.freeze({
  maxFollowUpsPerRun: 25,
  maxFollowUpRefs: 5,
  maxWarnings: 20
});

const SCHEDULED_FOLLOW_UP_TYPES = Object.freeze(['future_verification', 'future_impact_observation', 'freshness_reassessment']);

export class OperationalFollowUpService {
  constructor({ jobService = null, clock = { now: () => new Date() }, policy = {} } = {}) {
    this.jobService = jobService;
    this.clock = clock;
    this.policy = { ...DEFAULT_OPERATIONAL_FOLLOW_UP_POLICY, ...policy };
  }

  async requestFollowUps({ context, run, assessment, results = [], attentionItems = [] } = {}) {
    ensureContext(context);
    ensureRunScope(run, context);
    ensureSameScope(assessment, context, 'operational assessment');
    const candidates = this.deriveCandidates({ context, run, assessment, results, attentionItems });
    const requests = [];
    const jobs = [];
    const warnings = [];
    let jobsScheduled = 0;
    let jobsReused = 0;

    for (const candidate of candidates) {
      if (requests.length >= this.policy.maxFollowUpsPerRun) {
        warnings.push('operational_follow_up_bound_reached');
        break;
      }
      const request = this.createRequest(context, run, candidate, assessment);
      requests.push(request);
      const schedule = followUpScheduleMode(request);
      if (schedule === 'scheduled_job') {
        const jobResult = await this.scheduleEvaluationJob(request);
        jobs.push(jobResult.job);
        if (jobResult.created) jobsScheduled += 1;
        if (jobResult.duplicate) jobsReused += 1;
      }
    }

    return {
      organizationId: context.organizationId,
      projectId: context.projectId,
      requestedAt: toIso(this.clock.now()),
      requests: dedupe(requests),
      jobs: jobs.filter(Boolean),
      jobsScheduled,
      jobsReused,
      warnings: warnings.slice(0, this.policy.maxWarnings),
      summaries: dedupe(requests).map(summarizeOperationalFollowUpRequest)
    };
  }

  deriveCandidates({ assessment, results, attentionItems }) {
    const candidates = [];
    for (const result of results) {
      if (result.uncertainDispatch) {
        candidates.push({ followUpType: 'reconciliation', result, reasonCodes: ['uncertain_dispatch_requires_reconciliation'], metadata: { reconciliationRequired: true } });
        candidates.push({ followUpType: 'async_completion', result, reasonCodes: ['async_completion_awaits_authoritative_signal'], metadata: { eventDrivenOnly: true } });
      }
      if (result.outcome === 'failed') {
        candidates.push({ followUpType: 'coordination_retry', result, reasonCodes: ['coordination_failure_requires_reevaluation'], metadata: { retryRequiresReconciliation: true } });
      }
    }
    for (const need of assessment.followUpRequired || []) {
      candidates.push({ ...followUpForNeed(need), need });
    }
    for (const item of attentionItems) {
      candidates.push({ followUpType: 'human_state_change', attentionItem: item, reasonCodes: ['authoritative_human_state_change_required'], metadata: { eventDrivenOnly: true } });
    }
    return candidates.filter(Boolean);
  }

  createRequest(context, run, candidate, assessment) {
    const result = candidate.result || {};
    const need = candidate.need || {};
    const attentionItem = candidate.attentionItem || {};
    return createOperationalFollowUpRequest({
      organizationId: context.organizationId,
      projectId: context.projectId,
      followUpType: candidate.followUpType,
      sourceRunId: run.id,
      sourceNeedId: need.needId || result.needId || attentionItem.attentionId || null,
      sourceResultId: result.resultId || null,
      reasonCodes: candidate.reasonCodes || need.reasonCodes || result.reasonCodes || [],
      notBefore: candidate.notBefore || need.timing?.notBefore || null,
      dueAt: candidate.dueAt || need.timing?.dueAt || null,
      sourceStateVersion: need.sourceStateVersion || assessment.stateVersion || result.inputFingerprint || null,
      requestedScope: { organizationId: context.organizationId, projectId: context.projectId, scopeKey: 'project:default' },
      metadata: candidate.metadata || {}
    });
  }

  async scheduleEvaluationJob(request) {
    if (!this.jobService) return { success: false, job: null, created: false, duplicate: false, reason: 'job_service_unavailable' };
    const payload = {
      organizationId: request.organizationId,
      projectId: request.projectId,
      followUpId: request.followUpId,
      followUpType: request.followUpType,
      sourceRunId: request.sourceRunId,
      requestedScope: request.requestedScope,
      reasonCodes: request.reasonCodes,
      notBefore: request.notBefore,
      dueAt: request.dueAt,
      idempotencyKey: request.idempotencyKey
    };
    return this.jobService.scheduleJob({
      organizationId: request.organizationId,
      projectId: request.projectId,
      jobType: 'seo_operations_evaluation',
      jobName: 'SEO operations evaluation',
      scheduledFor: request.dueAt || request.notBefore,
      payload,
      idempotencyKey: request.idempotencyKey,
      ownership: { ownerType: 'project', ownerId: request.projectId },
      source: 'system',
      maxAttempts: 1,
      retryPolicy: { maxAttempts: 1 }
    }, { organizationId: request.organizationId, projectId: request.projectId, system: true });
  }
}

export function followUpScheduleMode(request) {
  if (request.followUpType === 'reconciliation') return 'reconciliation_requirement';
  if (request.followUpType === 'human_state_change' || request.followUpType === 'async_completion' || request.followUpType === 'coordination_retry') return 'event_driven_only';
  if (SCHEDULED_FOLLOW_UP_TYPES.includes(request.followUpType)) return request.dueAt || request.notBefore ? 'scheduled_job' : 'unscheduled_due_to_unknown_time';
  return 'event_driven_only';
}

function followUpForNeed(need) {
  if (need.needType === 'verification_assessment') return { followUpType: 'future_verification', reasonCodes: ['future_verification_due'] };
  if (need.needType === 'impact_observation') return { followUpType: 'future_impact_observation', reasonCodes: ['future_impact_observation_due'] };
  return { followUpType: 'freshness_reassessment', reasonCodes: ['freshness_reassessment_due'] };
}

function dedupe(requests) {
  return [...new Map(requests.map((request) => [request.idempotencyKey, request])).values()].sort((a, b) => a.idempotencyKey.localeCompare(b.idempotencyKey));
}

function ensureContext(context = {}) {
  if (!context.organizationId) throw new Error('organizationId is required');
  if (!context.projectId) throw new Error('projectId is required');
}

function ensureRunScope(run, context) {
  if (!run?.id) throw new Error('operational run is required');
  if (run.organizationId !== context.organizationId) throw new Error('tenant_scope_violation: follow-up run');
  if (run.projectId !== context.projectId) throw new Error('project_scope_violation: follow-up run');
}

function ensureSameScope(value, context, label) {
  if (!value) throw new Error(`${label} is required`);
  if (value.organizationId !== context.organizationId) throw new Error(`tenant_scope_violation: ${label}`);
  if (value.projectId !== context.projectId) throw new Error(`project_scope_violation: ${label}`);
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
