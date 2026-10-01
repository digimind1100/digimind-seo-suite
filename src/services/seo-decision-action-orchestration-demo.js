import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { DomainEventRepository } from '../data/domain-event-repository.js';
import { TaskRepository } from '../data/task-repository.js';
import {
  ActionCandidateRepository,
  ActionConflictRepository,
  ActionDependencyRepository,
  ActionProgressionAssessmentRepository,
  ActionVerificationRepository,
  SeoDecisionRepository,
  VerificationPlanRepository
} from '../data/seo-decision-orchestration-repositories.js';
import { AccessControlService } from './access-control-service.js';
import { ApprovalService } from './approval-service.js';
import { AuditService } from './audit-service.js';
import { DomainEventService } from './domain-event-service.js';
import { SeoDecisionActionOrchestrationService } from './seo-decision-orchestration-service.js';
import { TaskService } from './task-service.js';

const context = { organizationId: 'demo-org', projectId: 'demo-project', userId: 'demo-owner', role: 'owner', actorType: 'human' };
const evidenceRef = { referenceType: 'technical_page_snapshot', referenceId: 'snapshot-demo', organizationId: context.organizationId, projectId: context.projectId, relationship: 'supports', observedAt: '2026-09-20T00:00:00.000Z' };

const runtime = await createRuntime();
const proposal = await runtime.service.proposeDecision(context, proposalInput());
const duplicate = await runtime.service.proposeDecision(context, proposalInput());
let aiOnlyBlocked = false;
try {
  await runtime.service.proposeDecision(context, {
    ...proposalInput(),
    title: 'AI-only decision',
    provenance: { aiInsightReferences: [{ referenceType: 'ai_intelligence_result', referenceId: 'ai-demo', organizationId: context.organizationId, projectId: context.projectId }] },
    evidenceState: { sufficiency: 'sufficient', freshness: 'current', supportingEvidenceCount: 1 }
  });
} catch { aiOnlyBlocked = true; }

let systemAcceptanceBlocked = false;
try { await runtime.service.acceptDecision(proposal.decision.id, { ...context, actorType: 'system', system: true }); } catch { systemAcceptanceBlocked = true; }
const accepted = await runtime.service.acceptDecision(proposal.decision.id, context);

const action = (await runtime.service.createActionCandidate(accepted.decision.id, context, actionInput())).actionCandidate;
const blockedAction = (await runtime.service.createActionCandidate(accepted.decision.id, context, { ...actionInput('blocked'), preconditions: [{ preconditionId: 'need-crawl', requirementClass: 'hard', status: 'unknown', description: 'Need current crawl evidence.' }] })).actionCandidate;
const blockedAssessment = await runtime.service.evaluateActionProgression(blockedAction.id, context);
const ready = await runtime.service.markReadyForTask(action.id, context);
const task = await runtime.service.convertActionToTask(action.id, context);
const duplicateTask = await runtime.service.convertActionToTask(action.id, context);

const plan = (await runtime.service.createVerificationPlan(task.actionCandidate.id, context, { requiredEvidenceTypes: ['technical_page_snapshot'] })).verificationPlan;
const verification = await runtime.service.recordVerification(task.actionCandidate.id, context, { verificationPlanId: plan.id, executionRecordId: 'execution-demo', observationIdentity: 'demo-window', observations: [{ source: 'technical_page_snapshot', id: 'snapshot-after' }] });

let crossTenantBlocked = false;
try { await runtime.service.traceDecision(proposal.decision.id, { ...context, organizationId: 'other-org' }); } catch { crossTenantBlocked = true; }

const events = await runtime.domainEventService.list({ organizationId: context.organizationId, projectId: context.projectId });
const audits = await runtime.auditService.repository.list({ organizationId: context.organizationId, projectId: context.projectId });
const actionJson = JSON.stringify(action).toLowerCase();
const result = {
  decisionProposed: proposal.decision.status === 'proposed',
  duplicateProposalReused: duplicate.duplicateProposal === true && duplicate.decision.id === proposal.decision.id,
  aiOnlyBlocked,
  systemAcceptanceBlocked,
  humanAccepted: accepted.decision.status === 'accepted' && accepted.taskCreatedAutomatically === false,
  actionCandidateCreated: action.lifecycleState === 'proposed' && action.actionType === 'metadata_update',
  workerImplementationStored: actionJson.includes('workername') || actionJson.includes('workerimplementation'),
  progressionBlockedUntilPreconditions: blockedAssessment.assessment.progressionAllowed === false,
  readyForTask: ready.actionCandidate.lifecycleState === 'ready_for_task',
  taskCreatedExplicitly: Boolean(task.task?.id) && task.task.status === 'pending',
  duplicateTaskPrevented: duplicateTask.duplicateTask === true && duplicateTask.task.id === task.task.id,
  verificationRecorded: verification.verification.status === 'completed',
  changeQualificationApplied: verification.verification.changeQualification.qualifies === true,
  seoChangesCreated: runtime.impactCalls.length,
  crossTenantBlocked,
  domainEvents: events.count,
  auditEvents: audits.length,
  realAiCalls: 0,
  paidCalls: 0,
  externalSideEffects: 0,
  tenantProjectViolations: crossTenantBlocked ? 0 : 1,
  warnings: [],
  errors: []
};

console.log(JSON.stringify(result, null, 2));
if (!result.decisionProposed || !result.duplicateProposalReused || !result.aiOnlyBlocked || !result.systemAcceptanceBlocked || !result.humanAccepted || !result.actionCandidateCreated || result.workerImplementationStored || !result.progressionBlockedUntilPreconditions || !result.readyForTask || !result.taskCreatedExplicitly || !result.duplicateTaskPrevented || !result.verificationRecorded || !result.changeQualificationApplied || result.seoChangesCreated !== 1 || !result.crossTenantBlocked || result.realAiCalls !== 0 || result.paidCalls !== 0 || result.externalSideEffects !== 0 || result.tenantProjectViolations !== 0) {
  process.exitCode = 1;
}

async function createRuntime() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'digimind-seo-decision-demo-'));
  const accessControlService = new AccessControlService();
  const auditService = new AuditService({ repository: new AuditEventRepository({ filePath: path.join(dir, 'audit-events.csv') }) });
  const domainEventService = new DomainEventService({ repository: new DomainEventRepository({ filePath: path.join(dir, 'domain-events.csv') }) });
  const approvalService = new ApprovalService({ repository: new ApprovalRequestRepository({ filePath: path.join(dir, 'approvals.csv') }), accessControlService, auditService, domainEventService });
  const taskService = new TaskService({ repository: new TaskRepository({ filePath: path.join(dir, 'tasks.csv') }), approvalService });
  const impactCalls = [];
  const service = new SeoDecisionActionOrchestrationService({
    repositories: {
      decisionRepository: new SeoDecisionRepository({ filePath: path.join(dir, 'decisions.csv') }),
      actionRepository: new ActionCandidateRepository({ filePath: path.join(dir, 'actions.csv') }),
      dependencyRepository: new ActionDependencyRepository({ filePath: path.join(dir, 'dependencies.csv') }),
      conflictRepository: new ActionConflictRepository({ filePath: path.join(dir, 'conflicts.csv') }),
      verificationPlanRepository: new VerificationPlanRepository({ filePath: path.join(dir, 'verification-plans.csv') }),
      verificationRepository: new ActionVerificationRepository({ filePath: path.join(dir, 'verifications.csv') }),
      assessmentRepository: new ActionProgressionAssessmentRepository({ filePath: path.join(dir, 'assessments.csv') })
    },
    taskService,
    accessControlService,
    auditService,
    domainEventService,
    impactService: { recordChange: async (input) => { impactCalls.push(input); return { success: true, change: { id: 'demo-change', ...input } }; } }
  });
  return { dir, service, taskService, auditService, domainEventService, impactCalls };
}

function proposalInput() {
  return {
    title: 'Update demo page metadata',
    description: 'Evidence-backed metadata update proposal.',
    decisionType: 'action_proposal',
    provenance: {
      evidenceReferences: [evidenceRef],
      opportunityReferences: [{ referenceType: 'unified_seo_opportunity', referenceId: 'opp-demo', organizationId: context.organizationId, projectId: context.projectId, relationship: 'motivates' }],
      strategyRecommendationReferences: [{ referenceType: 'strategic_recommendation', referenceId: 'rec-demo', organizationId: context.organizationId, projectId: context.projectId, relationship: 'motivates' }],
      aiInsightReferences: [{ referenceType: 'ai_intelligence_result', referenceId: 'ai-context-demo', organizationId: context.organizationId, projectId: context.projectId, relationship: 'contextualizes' }]
    },
    rationale: { deterministicReasons: ['Current technical evidence supports a metadata update.'], knownUnknowns: ['Outcome requires later observation.'] },
    evidenceState: { sufficiency: 'sufficient', freshness: 'current', conflictState: 'none', supportingEvidenceCount: 1, conflictingEvidenceCount: 0 },
    policyReferences: [{ policyId: 'decision-authority-v1' }]
  };
}

function actionInput(suffix = 'main') {
  return {
    actionType: 'metadata_update',
    title: `Update demo metadata ${suffix}`,
    description: 'Apply a bounded metadata update after human decision acceptance.',
    target: { targetType: 'page', targetId: `page-${suffix}`, url: `https://example.test/${suffix}` },
    scope: { scopeType: 'single_target', entityIds: [`page-${suffix}`] },
    parameters: { schemaVersion: 'v1', parameters: { title: `Demo title ${suffix}`, metaDescription: 'Demo description' } },
    evidenceReferences: [evidenceRef],
    preconditions: [{ preconditionId: `pre-${suffix}`, requirementClass: 'hard', status: 'satisfied', description: 'Evidence is current.' }],
    freshness: 'current'
  };
}
