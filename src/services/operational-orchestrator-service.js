import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { createOperationalRun, createStage, OPERATIONAL_STAGES } from '../models/operational-run.js';
import { ProjectService } from './project-service.js';
import { SeoGoalsService } from './seo-goals-service.js';
import { PlannerAgent } from '../agents/planner/index.js';
import { OpportunityDiscoveryEngine } from '../discovery/engine.js';
import { QualificationService } from './qualification-service.js';
import { ProspectScoringService } from './prospect-scoring-service.js';
import { ProspectTaskGenerationService } from './prospect-task-generation-service.js';
import { ApprovalService } from './approval-service.js';
import { TaskService } from './task-service.js';
import { TaskExecutionService } from './task-execution-service.js';
import { ExecutionTrackingService } from './execution-tracking-service.js';
import { RecoveryService } from './recovery-service.js';
import { ExecutionMonitoringService } from './execution-monitoring-service.js';
import { ReportingService } from './reporting-service.js';
import { createAuditEventFromContext } from './audit-event-factory.js';

const RUNNING_STATUSES = ['pending', 'running'];
const METRIC_DEFAULTS = { discoveryOpportunities: 0, qualifiedProspects: 0, reviewProspects: 0, rejectedProspects: 0, tasksGenerated: 0, waitingApprovalTasks: 0, executedTasks: 0, failedExecutions: 0, recoverableTasks: 0 };

function isoNow() { return new Date().toISOString(); }
function duration(startedAt) { return startedAt ? Math.max(0, Date.now() - new Date(startedAt).getTime()) : 0; }
function list(value) { return Array.isArray(value) ? value : []; }
function unwrap(value, key) { return value?.[key] || value?.output?.[key] || value?.result?.[key] || value?.output?.result?.[key] || value; }

export class OperationalOrchestratorService {
  constructor({ repository, projectService, seoGoalsService, planner, discoveryEngine, qualificationService, scoringService, taskGenerationService, approvalService, taskService, executionService, trackingService, recoveryService, monitoringService, reportingService, accessControlService, auditService, domainEventService } = {}) {
    this.repository = repository || new OperationalRunRepository();
    this.projectService = projectService || new ProjectService();
    this.seoGoalsService = seoGoalsService || new SeoGoalsService();
    this.planner = planner || new PlannerAgent({ goalsService: this.seoGoalsService });
    this.discoveryEngine = discoveryEngine || new OpportunityDiscoveryEngine();
    this.approvalService = approvalService || new ApprovalService();
    this.taskService = taskService || new TaskService({ approvalService: this.approvalService });
    this.trackingService = trackingService || new ExecutionTrackingService();
    this.executionService = executionService || new TaskExecutionService({ taskService: this.taskService, approvalService: this.approvalService, trackingService: this.trackingService });
    this.recoveryService = recoveryService || new RecoveryService({ taskService: this.taskService, approvalService: this.approvalService, executionService: this.executionService, trackingService: this.trackingService });
    this.monitoringService = monitoringService || new ExecutionMonitoringService({ taskService: this.taskService, trackingService: this.trackingService, recoveryService: this.recoveryService });
    this.qualificationService = qualificationService || new QualificationService();
    this.scoringService = scoringService || new ProspectScoringService();
    this.taskGenerationService = taskGenerationService || new ProspectTaskGenerationService({ taskService: this.taskService, approvalService: this.approvalService });
    this.reportingService = reportingService || new ReportingService();
    this.accessControlService = accessControlService || null;
    this.auditService = auditService || null;
    this.domainEventService = domainEventService || null;
  }

  async runFullSeoCycle(projectId, options = {}) {
    const run = await this.createRun(projectId, 'full_seo_cycle', options);
    return this.executeRun(run, options);
  }

  async runDiscoveryCycle(projectId, options = {}) {
    const run = await this.createRun(projectId, 'discovery_cycle', options);
    return this.executeRun(run, { ...options, discoveryOnly: true });
  }

  async createRun(projectId, runType, options) {
    const run = createOperationalRun({ projectId, runType, workflowId: options.workflowId || `operational-${runType}`, metadata: { options: this.safeMetadata(options), actor: options.context ? { userId: options.context.userId || '', organizationId: options.context.organizationId || '', role: options.context.role || '' } : null }, metrics: { ...METRIC_DEFAULTS } });
    const created = await this.repository.create(run);
    await this.recordWorkflowAudit(created, options.context || {}, 'workflow_started', 'success', 'Workflow started');
    return created;
  }

  safeMetadata(options = {}) {
    const { searchOptions, workflowId, context } = options;
    return { searchOptions: searchOptions || {}, workflowId: workflowId || '', context: context || {} };
  }

  async executeRun(existingRun, options = {}) {
    let run = await this.repository.update(existingRun.id, { status: 'running', startedAt: existingRun.startedAt || isoNow() });
    const data = run.metadata?.data || {};
    try {
      if (run.status === 'cancelled') return this.result(run);
      const project = await this.projectService.findProjectById(run.projectId);
      if (!project) return this.fail(run, null, 'Project not found.');
      if (project.status !== 'active') return this.fail(run, null, `Project is not active: ${project.status}.`);
      data.project = project;

      const plannerOutput = await this.stage(run, 'planning', async () => this.planner.run({ projectId: project.id }, { project }), { inputCount: 1, output: (value) => unwrap(value, 'result') });
      data.plannerOutput = unwrap(plannerOutput, 'result');
      if (options.discoveryOnly) {
        const discovery = await this.runDiscovery(run, data, options);
        return this.finish(run, data, { discoveryOnly: true, discovery });
      }

      const discovery = await this.runDiscovery(run, data, options);
      const opportunities = list(discovery.opportunities);
      const qualification = await this.stage(run, 'qualification', () => this.qualificationService.qualifyOpportunities(opportunities, { projectId: project.id }), { inputCount: opportunities.length, output: (value) => value.summary?.prospectsSaved || 0 });
      data.qualification = qualification;
      const qualifiedProspects = list(qualification.savedProspects);
      const scoring = await this.stage(run, 'scoring', () => this.scoringService.scoreProspects(qualifiedProspects), { inputCount: qualifiedProspects.length, output: (value) => list(value).length });
      data.scoredProspects = scoring;
      const taskInput = list(scoring).map((entry) => ({ ...entry.prospect, score: entry.score, decision: 'qualified', projectId: project.id }));
      const tasks = await this.stage(run, 'task_generation', () => this.taskGenerationService.generateTasksFromProspects(taskInput, { projectId: project.id, workflowId: run.workflowId }), { inputCount: taskInput.length, output: (value) => value.tasksGenerated || 0 });
      data.taskIds = list(tasks.taskIds);
      data.tasks = list(tasks.generatedTasks);
      const approval = await this.stage(run, 'approval', () => this.approvalSummary(project.id, data.taskIds), { inputCount: data.taskIds.length, output: (value) => value.waitingApprovalTasks });
      data.approval = approval;
      if (options.discoveryOnly) return this.finish(run, data, { discoveryOnly: true });
      const execution = await this.executeTasks(run, data.taskIds, options);
      data.execution = execution;
      const recovery = await this.stage(run, 'recovery', () => this.evaluateRecovery(project.id, data.taskIds), { inputCount: data.taskIds.length, output: (value) => value.recoverableTasks });
      data.recovery = recovery;
      const monitoring = await this.stage(run, 'monitoring', () => this.monitoringService.getExecutionSummary(project.id), { inputCount: data.taskIds.length, output: 1 });
      data.monitoring = monitoring;
      const report = await this.stage(run, 'reporting', () => this.reportingService.generateReport({ project, goalsSummary: this.goalsSummary(project), prospects: qualifiedProspects, scoredProspects: scoring, plannerOutput: data.plannerOutput, executionSummary: monitoring, operationalRunSummary: this.buildSummary(run) }), { inputCount: 1, output: 1 });
      data.report = report;
      return this.finish(run, data);
    } catch (error) {
      return this.fail(run, run.currentStage, error.message, data);
    }
  }

  async runDiscovery(run, data, options) {
    const project = data.project;
    return this.stage(run, 'discovery', () => this.discoveryEngine.plan({ project, goals: project.goals, plannerOutput: data.plannerOutput, searchOptions: options.searchOptions }), { inputCount: 1, output: (value) => list(value.opportunities).length }).then((discovery) => { data.discovery = discovery; return discovery; });
  }

  goalsSummary(project) {
    return { monthlyTargetSummary: this.seoGoalsService.calculateMonthlyTargetSummary(project.goals), status: 'planned' };
  }

  async approvalSummary(projectId, taskIds) {
    const waiting = [];
    for (const taskId of taskIds) {
      const task = await this.taskService.repository.findById(taskId);
      if (task?.status === 'waiting_approval') waiting.push(taskId);
    }
    return { projectId, waitingApprovalTasks: waiting.length, taskIds: waiting };
  }

  async executeTasks(run, taskIds, options) {
    const results = [];
    if (run.status === 'cancelled') return { results, executedTasks: 0, failedExecutions: 0, waitingApprovalTasks: 0 };
    for (const taskId of taskIds) {
      const current = await this.taskService.repository.findById(taskId);
      if (!current || current.status === 'completed') continue;
      results.push(await this.executionService.executeTask(taskId, { projectId: run.projectId, workflowId: run.workflowId, ...options.context }));
    }
    return { results, executedTasks: results.filter((item) => item.executionStatus === 'executed').length, failedExecutions: results.filter((item) => item.executionStatus === 'failed').length, waitingApprovalTasks: results.filter((item) => item.approvalStatus === 'pending').length };
  }

  async evaluateRecovery(projectId, taskIds) {
    const evaluations = [];
    for (const taskId of taskIds) evaluations.push(await this.recoveryService.evaluateRecovery(taskId));
    return { evaluations, recoverableTasks: evaluations.filter((item) => item.recoverable || item.retryAllowed).length };
  }

  async stage(run, stageName, operation, { inputCount = 0, output = () => 0 } = {}) {
    const startedAt = isoNow();
    await this.updateStage(run, stageName, { status: 'running', startedAt });
    try {
      const value = await operation();
      const warnings = list(value?.warnings).map((warning) => typeof warning === 'string' ? warning : warning.message || JSON.stringify(warning));
      const outputCount = typeof output === 'function' ? output(value) : output;
      const completedAt = isoNow();
      const stage = await this.updateStage(run, stageName, { status: stageName === 'approval' && Number(outputCount) > 0 ? 'waiting' : 'completed', startedAt, completedAt, durationMs: duration(startedAt), inputCount, outputCount: Number(outputCount) || 0, warnings, errors: [] });
      run.stages[stageName] = stage;
      return value;
    } catch (error) {
      await this.updateStage(run, stageName, { status: 'failed', startedAt, completedAt: isoNow(), durationMs: duration(startedAt), inputCount, outputCount: 0, warnings: [], errors: [error.message] });
      throw error;
    }
  }

  async updateStage(run, stageName, changes) {
    const stages = { ...run.stages, [stageName]: { ...createStage(stageName), ...run.stages[stageName], ...changes } };
    const timeline = [...list(run.timeline), { timestamp: isoNow(), stage: stageName, event: `${stageName}_${changes.status}`, status: changes.status, message: changes.status === 'failed' ? changes.errors?.[0] || '' : `${stageName} ${changes.status}.` }];
    const updated = await this.repository.update(run.id, { currentStage: stageName, stages, timeline });
    Object.assign(run, updated);
    return updated.stages[stageName];
  }

  async finish(run, data, { discoveryOnly = false } = {}) {
    const approvalWaiting = !discoveryOnly && (data.approval?.waitingApprovalTasks || 0) > 0;
    const executionAttention = data.execution?.failedExecutions > 0;
    const status = approvalWaiting ? 'waiting_approval' : executionAttention ? 'completed_with_warnings' : 'completed';
    const warnings = [...list(data.approval?.warnings), ...(executionAttention ? ['One or more worker executions failed; no automatic retry was performed.'] : [])];
    const metrics = { ...METRIC_DEFAULTS, discoveryOpportunities: list(data.discovery?.opportunities).length, qualifiedProspects: data.qualification?.summary?.qualified || 0, reviewProspects: data.qualification?.summary?.review || 0, rejectedProspects: data.qualification?.summary?.rejected || 0, tasksGenerated: data.taskIds?.length || 0, waitingApprovalTasks: data.approval?.waitingApprovalTasks || 0, executedTasks: data.execution?.executedTasks || 0, failedExecutions: data.execution?.failedExecutions || 0, recoverableTasks: data.recovery?.recoverableTasks || 0 };
    const updated = await this.repository.update(run.id, { status, currentStage: status === 'waiting_approval' ? 'approval' : 'reporting', completedAt: status === 'waiting_approval' ? null : isoNow(), durationMs: duration(run.startedAt), warnings, errors: [], metrics, metadata: { ...run.metadata, data } });
    if (status !== 'waiting_approval') updated.timeline.push({ timestamp: isoNow(), stage: 'reporting', event: 'run_completed', status, message: `Operational run ${status}.` });
    const finished = await this.repository.update(run.id, { timeline: updated.timeline });
    await this.recordWorkflowAudit(
      finished,
      run.metadata?.options?.context || {},
      status === 'waiting_approval' ? 'workflow_waiting_approval' : status === 'completed_with_warnings' ? 'workflow_completed_with_warnings' : 'workflow_completed',
      status === 'waiting_approval' ? 'pending' : 'success',
      status === 'waiting_approval' ? 'Workflow waiting approval' : 'Workflow completed'
    );
    if (status !== 'waiting_approval') await this.publishWorkflowDomainEvent(finished, status === 'completed_with_warnings' ? 'workflow_failed' : 'workflow_completed');
    return this.result(finished);
  }

  async fail(run, stageName, message, data = {}) {
    const errors = [...list(run.errors), message];
    const stages = stageName && run.stages[stageName]?.status !== 'failed' ? { ...run.stages, [stageName]: { ...run.stages[stageName], status: 'failed', errors: [...list(run.stages[stageName].errors), message], completedAt: isoNow() } } : run.stages;
    const timeline = [...list(run.timeline), { timestamp: isoNow(), stage: stageName, event: 'run_failed', status: 'failed', message }];
    const updated = await this.repository.update(run.id, { status: 'failed', currentStage: stageName, completedAt: isoNow(), durationMs: duration(run.startedAt), errors, stages, timeline, metadata: { ...run.metadata, data } });
    await this.recordWorkflowAudit(updated, run.metadata?.options?.context || {}, 'workflow_failed', 'failure', 'Workflow failed', { reason: message });
    await this.publishWorkflowDomainEvent(updated, 'workflow_failed', { reason: message });
    return this.result(updated);
  }

  async resumeRun(runId, context = {}) {
    const run = await this.repository.findById(runId);
    if (!run) throw new Error(`Operational run not found: ${runId}`);
    if (run.status === 'cancelled') throw new Error('Cancelled operational runs cannot be resumed.');
    if (run.status !== 'waiting_approval') return this.result(run);
    const data = run.metadata?.data || {};
    const approval = await this.approvalSummary(run.projectId, data.taskIds || []);
    data.approval = approval;
    if (approval.waitingApprovalTasks > 0) return this.result(await this.repository.update(run.id, { metadata: { ...run.metadata, data } }));
    await this.repository.update(run.id, { status: 'running', completedAt: null, metadata: { ...run.metadata, data } });
    const execution = await this.executeTasks(run, data.taskIds || [], context);
    data.execution = execution;
    data.recovery = await this.stage(run, 'recovery', () => this.evaluateRecovery(run.projectId, data.taskIds || []), { inputCount: (data.taskIds || []).length, output: (value) => value.recoverableTasks });
    data.monitoring = await this.stage(run, 'monitoring', () => this.monitoringService.getExecutionSummary(run.projectId), { inputCount: (data.taskIds || []).length, output: 1 });
    data.report = await this.stage(run, 'reporting', () => this.reportingService.generateReport({ project: data.project, prospects: data.qualification?.savedProspects || [], scoredProspects: data.scoredProspects || [], plannerOutput: data.plannerOutput, executionSummary: data.monitoring, operationalRunSummary: this.buildSummary(run) }), { inputCount: 1, output: 1 });
    return this.finish(run, data);
  }

  async cancelRun(runId, context = {}) {
    if (this.accessControlService && context.role && !this.accessControlService.hasPermission(context.role, 'run_workflow')) throw new Error('Permission denied: run_workflow');
    const run = await this.repository.findById(runId);
    if (!run) throw new Error(`Operational run not found: ${runId}`);
    if (!RUNNING_STATUSES.includes(run.status) && run.status !== 'waiting_approval') return this.result(run);
    const updated = await this.repository.update(runId, { status: 'cancelled', completedAt: isoNow(), durationMs: duration(run.startedAt), timeline: [...list(run.timeline), { timestamp: isoNow(), stage: run.currentStage, event: 'run_cancelled', status: 'cancelled', message: 'Operational run cancelled.' }] });
    await this.recordWorkflowAudit(updated, context, 'workflow_cancelled', 'cancelled', 'Workflow cancelled');
    return this.result(updated);
  }

  async getRun(runId) { return this.repository.findById(runId); }
  async getRunTimeline(runId) { const run = await this.repository.findById(runId); return list(run?.timeline); }
  async getRunSummary(runId) { const run = await this.repository.findById(runId); return run ? this.buildSummary(run) : null; }
  buildSummary(run) { const stages = Object.values(run.stages || {}); return { runId: run.id, projectId: run.projectId, status: run.status, health: this.health(run), stagesCompleted: stages.filter((stage) => stage.status === 'completed').length, stagesWaiting: stages.filter((stage) => stage.status === 'waiting').length, stagesFailed: stages.filter((stage) => stage.status === 'failed').length, durationMs: run.durationMs, metrics: run.metrics, warnings: run.warnings, errors: run.errors }; }
  health(run) { if (run.status === 'failed') return 'failed'; if (run.status === 'waiting_approval') return 'waiting'; if (run.status === 'completed_with_warnings') return 'attention'; return 'healthy'; }
  result(run) { return { ...run, stageSummary: run.stages, health: this.health(run), runId: run.id }; }

  async recordWorkflowAudit(run, context = {}, action, outcome, summary, metadata = {}) {
    if (!this.auditService) return;
    try {
      await this.auditService.record(createAuditEventFromContext({
        context: {
          ...context,
          organizationId: context.organizationId || run.organizationId || '',
          projectId: run.projectId,
          workflowId: run.workflowId,
          runId: run.id
        },
        action,
        category: 'workflow',
        target: { type: 'workflow', id: run.workflowId },
        outcome,
        summary,
        metadata: { workflowId: run.workflowId, runId: run.id, status: run.status, ...metadata }
      }));
    } catch (error) {
      console.warn(`Audit warning: ${error.message}`);
    }
  }

  async publishWorkflowDomainEvent(run, eventType, metadata = {}) {
    if (!this.domainEventService) return;
    try {
      const context = run.metadata?.options?.context || run.metadata?.actor || {};
      await this.domainEventService.publish({
        organizationId: context.organizationId || run.organizationId || '',
        projectId: run.projectId,
        eventType,
        category: 'workflow',
        sourceType: 'workflow',
        sourceId: run.workflowId,
        actorUserId: context.userId || context.performedByUserId || '',
        workflowId: run.workflowId,
        runId: run.id,
        payload: { status: run.status },
        metadata
      });
    } catch (error) {
      console.warn(`Domain event warning: ${error.message}`);
    }
  }
}
