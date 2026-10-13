import {
  DEFAULT_PROJECT_OPERATIONAL_STATE_POLICY,
  DOMAIN_STATE_KEYS,
  boundedRefs,
  compactRef,
  createProjectOperationalState,
  createSourceSummary
} from '../models/project-operational-state.js';

const DOMAIN_SOURCE_MAP = Object.freeze({
  project: ['projectState'],
  evidence: ['evidenceState'],
  opportunity: ['opportunityState'],
  strategy: ['strategyState'],
  ai: ['aiState'],
  decisionAction: ['decisionState', 'actionState', 'verificationState'],
  execution: ['taskState', 'approvalState', 'executionState'],
  outcome: ['changeState', 'impactState', 'learningState']
});

export class ProjectOperationalStateBuilder {
  constructor({ sources, services = {}, clock = { now: () => new Date() }, policy = {} } = {}) {
    this.policy = { ...DEFAULT_PROJECT_OPERATIONAL_STATE_POLICY, ...policy };
    this.clock = clock;
    this.sources = sources || createDefaultProjectOperationalStateSources(services);
  }

  async build(context = {}) {
    const organizationId = context.organizationId;
    const projectId = context.projectId;
    if (!organizationId) throw new Error('organizationId is required');
    if (!projectId) throw new Error('projectId is required');

    const capturedAt = toIso(this.clock.now());
    const domains = {};
    const sourceFreshness = {};
    const unavailableSources = [];
    const warnings = [];
    const sourceNames = Object.keys(DOMAIN_SOURCE_MAP);

    for (const sourceName of sourceNames) {
      const source = this.sources[sourceName];
      const expectedDomains = DOMAIN_SOURCE_MAP[sourceName];
      let result;
      if (!source || typeof source.read !== 'function') {
        result = unknownDomains(expectedDomains, capturedAt, 'source_not_configured');
      } else {
        try {
          result = await source.read({ organizationId, projectId }, { capturedAt, policy: this.policy });
        } catch (error) {
          if (isScopeIntegrityError(error)) throw error;
          result = unavailableDomains(expectedDomains, capturedAt, 'source_unavailable');
          warnings.push(`${sourceName}: ${error.message || 'source unavailable'}`);
        }
      }

      for (const domainKey of expectedDomains) {
        const summary = normalizeDomainSummary(result?.[domainKey], capturedAt, this.policy, domainKey);
        ensureDomainScope(summary, { organizationId, projectId, domainKey });
        domains[domainKey] = summary;
        sourceFreshness[domainKey] = summary.freshness;
        if (summary.availability === 'unavailable') unavailableSources.push(domainKey);
      }
    }

    const operationalHealth = deriveOperationalHealth(domains);
    return createProjectOperationalState({
      organizationId,
      projectId,
      capturedAt,
      operationalHealth,
      sourceFreshness,
      unavailableSources,
      warnings,
      policy: this.policy,
      ...domains
    });
  }
}

export function createDefaultProjectOperationalStateSources(services = {}) {
  return {
    project: new ProjectServiceStateSource(services),
    evidence: new EvidenceStateSource(services),
    opportunity: new OpportunityStateSource(services),
    strategy: new StrategyStateSource(services),
    ai: new AiStateSource(services),
    decisionAction: new DecisionActionStateSource(services),
    execution: new ExecutionStateSource(services),
    outcome: new OutcomeStateSource(services)
  };
}

export class ProjectServiceStateSource {
  constructor({ projectService } = {}) {
    this.projectService = projectService;
  }

  async read(context, { capturedAt }) {
    if (!this.projectService?.findProjectById) return unknownDomains(['projectState'], capturedAt, 'project_service_not_configured');
    const project = await this.projectService.findProjectById(context.projectId);
    if (!project) return unavailableDomains(['projectState'], capturedAt, 'project_not_found');
    if (project.organizationId && project.organizationId !== context.organizationId) throw new Error('tenant_scope_violation: project organization mismatch');
    return {
      projectState: createSourceSummary({
        availability: 'available',
        count: 1,
        refs: [{ id: project.id, type: 'project', organizationId: context.organizationId, projectId: context.projectId, status: project.status, observedAt: project.updatedAt || project.createdAt }],
        latestObservedAt: project.updatedAt || project.createdAt || null,
        freshness: { state: project.updatedAt || project.createdAt ? 'fresh' : 'unknown', evaluatedAt: capturedAt },
        status: project.status || null,
        hasGoals: Boolean(project.goals || project.seoGoals),
        goalFields: Object.keys(project.goals || project.seoGoals || {}).sort()
      })
    };
  }
}

export class OpportunityStateSource {
  constructor({ opportunityService } = {}) {
    this.opportunityService = opportunityService;
  }

  async read(context, { capturedAt, policy }) {
    if (!this.opportunityService?.listOpportunities) return unknownDomains(['opportunityState'], capturedAt, 'opportunity_service_not_configured');
    const result = await this.opportunityService.listOpportunities(context, { limit: policy.maxRefsPerDomain + 1 });
    const items = Array.isArray(result) ? result : result?.items || result?.opportunities || [];
    return { opportunityState: summarizeItems(items, context, capturedAt, policy, 'opportunity') };
  }
}

export class StrategyStateSource {
  constructor({ strategyService } = {}) {
    this.strategyService = strategyService;
  }

  async read(context, { capturedAt, policy }) {
    if (!this.strategyService?.getCurrent) return unknownDomains(['strategyState'], capturedAt, 'strategy_service_not_configured');
    const strategy = await this.strategyService.getCurrent(context).catch(() => null);
    const items = strategy ? [strategy] : [];
    return {
      strategyState: {
        ...summarizeItems(items, context, capturedAt, policy, 'strategy'),
        exists: Boolean(strategy),
        strategyId: strategy?.id || null,
        version: strategy?.version || null
      }
    };
  }
}

export class AiStateSource {
  constructor({ aiIntelligenceService } = {}) {
    this.aiIntelligenceService = aiIntelligenceService;
  }

  async read(context, { capturedAt, policy }) {
    if (!this.aiIntelligenceService?.listResults) return unknownDomains(['aiState'], capturedAt, 'ai_service_not_configured');
    const result = await this.aiIntelligenceService.listResults(context, { limit: policy.maxRefsPerDomain + 1 });
    const items = Array.isArray(result) ? result : result?.items || result?.results || [];
    return {
      aiState: {
        ...summarizeItems(items, context, capturedAt, policy, 'ai_result'),
        providerCallsStarted: 0,
        generationRequested: false
      }
    };
  }
}

export class EvidenceStateSource {
  constructor(services = {}) {
    this.services = services;
  }

  async read(context, { capturedAt, policy }) {
    const items = [];
    const sourceCounts = {};
    await collectFromServiceList(this.services.seoIntelligenceService, ['listMarkets', 'listKeywords', 'listPages', 'listCompetitors'], context, items, sourceCounts);
    await collectFromServiceList(this.services.technicalSeoService, ['listCrawlRuns', 'listIssues'], context, items, sourceCounts);
    await collectFromServiceList(this.services.contentInventoryService, ['listContent', 'listOpportunities', 'listBriefs'], context, items, sourceCounts);
    await collectFromServiceList(this.services.searchPerformanceService, ['listSyncRuns', 'listSignals'], context, items, sourceCounts);
    if (Object.keys(sourceCounts).length === 0) return unknownDomains(['evidenceState'], capturedAt, 'evidence_sources_not_configured');
    return {
      evidenceState: {
        ...summarizeItems(items, context, capturedAt, policy, 'evidence'),
        sourceCounts
      }
    };
  }
}

export class DecisionActionStateSource {
  constructor({ seoDecisionActionOrchestrationService } = {}) {
    this.service = seoDecisionActionOrchestrationService;
  }

  async read(context, { capturedAt, policy }) {
    if (!this.service) return unknownDomains(DOMAIN_SOURCE_MAP.decisionAction, capturedAt, 'decision_action_service_not_configured');
    const decisions = await safeRepoList(this.service.decisionRepository, context);
    const actions = await safeRepoList(this.service.actionRepository, context);
    const verifications = await safeRepoList(this.service.verificationRepository, context);
    return {
      decisionState: summarizeItems(decisions, context, capturedAt, policy, 'decision'),
      actionState: summarizeItems(actions, context, capturedAt, policy, 'action'),
      verificationState: summarizeItems(verifications, context, capturedAt, policy, 'verification')
    };
  }
}

export class ExecutionStateSource {
  constructor({ taskService, approvalService, executionTrackingService } = {}) {
    this.taskService = taskService;
    this.approvalService = approvalService;
    this.executionTrackingService = executionTrackingService;
  }

  async read(context, { capturedAt, policy }) {
    const tasks = this.taskService?.repository?.listTasks
      ? await this.taskService.repository.listTasks({ organizationId: context.organizationId, projectId: context.projectId })
      : [];
    const approvals = this.approvalService?.listApprovalRequests
      ? await this.approvalService.listApprovalRequests(context)
      : [];
    const executions = this.executionTrackingService?.listProjectExecutions
      ? await this.executionTrackingService.listProjectExecutions(context.projectId)
      : [];
    return {
      taskState: summarizeItems(filterScoped(tasks, context), context, capturedAt, policy, 'task', tasks),
      approvalState: summarizeItems(filterScoped(approvals, context), context, capturedAt, policy, 'approval', approvals),
      executionState: summarizeItems(filterScoped(executions, context), context, capturedAt, policy, 'execution', executions)
    };
  }
}

export class OutcomeStateSource {
  constructor({ seoImpactTrackingService, learningService } = {}) {
    this.impactService = seoImpactTrackingService;
    this.learningService = learningService;
  }

  async read(context, { capturedAt, policy }) {
    const changes = this.impactService?.listChanges ? await this.impactService.listChanges(context, { limit: policy.maxRefsPerDomain + 1 }) : [];
    const observations = this.impactService?.listObservations ? await this.impactService.listObservations(context, { limit: policy.maxRefsPerDomain + 1 }) : [];
    const learning = this.learningService?.getProjectLearningSummary ? await this.learningService.getProjectLearningSummary(context).catch(() => null) : null;
    const patterns = [...(learning?.recentPatterns || []), ...(learning?.recentCandidates || [])];
    return {
      changeState: summarizeItems(asItems(changes), context, capturedAt, policy, 'change'),
      impactState: summarizeItems(asItems(observations), context, capturedAt, policy, 'impact_observation'),
      learningState: summarizeItems(patterns, context, capturedAt, policy, 'learning')
    };
  }
}

function normalizeDomainSummary(value, capturedAt, policy, domainKey) {
  if (!value) return createSourceSummary({ availability: 'unknown', freshness: { state: 'unknown', evaluatedAt: capturedAt, reasonCodes: ['domain_missing'] } });
  return createSourceSummary({
    ...value,
    refs: Array.isArray(value.refs) ? value.refs.slice(0, policy.maxRefsPerDomain) : [],
    refsTruncated: Boolean(value.refsTruncated),
    freshness: { ...value.freshness, evaluatedAt: capturedAt },
    domainKey
  });
}

function summarizeItems(items, context, capturedAt, policy, type, originalItems = items) {
  ensureItemsScoped(originalItems, context, type);
  const scopedItems = filterScoped(items, context);
  const latestObservedAt = latestTimestamp(scopedItems);
  const refs = boundedRefs(scopedItems, (item) => ({
    ...compactRef(item),
    type,
    organizationId: item.organizationId || context.organizationId,
    projectId: item.projectId || context.projectId
  }), policy.maxRefsPerDomain);
  return createSourceSummary({
    availability: 'available',
    count: scopedItems.length,
    countsByStatus: countBy(scopedItems, 'status'),
    ...refs,
    latestObservedAt,
    freshness: { state: latestObservedAt ? 'fresh' : 'unknown', evaluatedAt: capturedAt, reasonCodes: latestObservedAt ? [] : ['no_observed_timestamp'] }
  });
}

function filterScoped(items, context) {
  return asItems(items).filter((item) => {
    const orgOk = !item.organizationId || item.organizationId === context.organizationId;
    const projectOk = !item.projectId || item.projectId === context.projectId;
    return orgOk && projectOk;
  });
}

function ensureItemsScoped(items, context, type) {
  for (const item of asItems(items)) {
    if (item.organizationId && item.organizationId !== context.organizationId) throw new Error(`tenant_scope_violation: ${type} organization mismatch`);
    if (item.projectId && item.projectId !== context.projectId) throw new Error(`project_scope_violation: ${type} project mismatch`);
  }
}

function ensureDomainScope(summary, { organizationId, projectId, domainKey }) {
  for (const ref of summary.refs || []) {
    if (ref.organizationId && ref.organizationId !== organizationId) throw new Error(`tenant_scope_violation: ${domainKey} ref organization mismatch`);
    if (ref.projectId && ref.projectId !== projectId) throw new Error(`project_scope_violation: ${domainKey} ref project mismatch`);
  }
}

function deriveOperationalHealth(domains) {
  if (domains.projectState?.availability === 'unavailable') return 'blocked';
  if (Object.values(domains).some((domain) => domain.availability === 'unavailable')) return 'degraded';
  if (['taskState', 'approvalState', 'executionState'].some((key) => hasPendingOrBlocked(domains[key]))) return 'attention';
  if (Object.values(domains).every((domain) => domain.availability === 'unknown')) return 'unknown';
  return 'healthy';
}

function hasPendingOrBlocked(summary) {
  const counts = summary?.countsByStatus || {};
  return Boolean(counts.pending || counts.waiting_approval || counts.blocked || counts.failed);
}

function unknownDomains(domainKeys, capturedAt, reasonCode) {
  return Object.fromEntries(domainKeys.map((key) => [key, createSourceSummary({
    availability: 'unknown',
    freshness: { state: 'unknown', evaluatedAt: capturedAt, reasonCodes: [reasonCode] },
    reasonCodes: [reasonCode]
  })]));
}

function unavailableDomains(domainKeys, capturedAt, reasonCode) {
  return Object.fromEntries(domainKeys.map((key) => [key, createSourceSummary({
    availability: 'unavailable',
    freshness: { state: 'unknown', evaluatedAt: capturedAt, reasonCodes: [reasonCode] },
    reasonCodes: [reasonCode]
  })]));
}

async function collectFromServiceList(service, methodNames, context, items, sourceCounts) {
  if (!service) return;
  for (const methodName of methodNames) {
    if (typeof service[methodName] !== 'function') continue;
    const result = await service[methodName](context, { limit: 6 }).catch(() => []);
    const records = asItems(result);
    sourceCounts[methodName] = records.length;
    items.push(...records);
  }
}

async function safeRepoList(repository, context) {
  if (!repository?.list) return [];
  return asItems(await repository.list({ organizationId: context.organizationId, projectId: context.projectId }));
}

function asItems(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.items)) return value.items;
  if (Array.isArray(value?.results)) return value.results;
  if (Array.isArray(value?.records)) return value.records;
  return [];
}

function latestTimestamp(items) {
  const timestamps = asItems(items)
    .map((item) => item.observedAt || item.updatedAt || item.createdAt || item.generatedAt || item.completedAt || item.startedAt)
    .filter(Boolean)
    .map((value) => new Date(value).getTime())
    .filter((value) => Number.isFinite(value));
  if (!timestamps.length) return null;
  return new Date(Math.max(...timestamps)).toISOString();
}

function countBy(items, field) {
  return asItems(items).reduce((acc, item) => {
    const key = item[field] || 'unknown';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function isScopeIntegrityError(error) {
  return /tenant_scope|project_scope|cross-tenant|cross-project|scope violation/i.test(error?.message || '');
}

export function listProjectOperationalStateDomains() {
  return DOMAIN_STATE_KEYS();
}
