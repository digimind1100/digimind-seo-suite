import { createTechnicalSeoIssue } from '../models/technical-seo.js';
import { createDiscoveredUrl, createRobotsSnapshot, createSiteCrawlRun, createSiteDiscoveryRun, createSitemapSource } from '../models/site-intelligence.js';
import { createOpportunityRelationship, createUnifiedSeoOpportunity } from '../models/opportunities.js';
import { createSeoStrategyPlan, createStrategicRecommendation, createStrategyConstraint, createStrategyReview } from '../models/strategy.js';
import { createContentAnalysisSnapshot, createContentBrief, createContentItem, createContentOpportunity } from '../models/content-seo.js';
import { createPerformanceSyncRun, createSearchPerformanceRecord, createSearchPerformanceSignal, createSearchPerformanceSource } from '../models/search-performance.js';
import { canTransitionChange, canTransitionImpactObservation, createSeoChange, createSeoChangeSet, createSeoImpactObservation } from '../models/seo-impact.js';
import { canTransitionCandidate, createSeoLearningEvidence, createSeoLearningPattern, createSeoOptimizationCandidate } from '../models/learning.js';
import { createActionCandidate, createActionConflict, createActionDependency, createActionVerification, createProgressionAssessment, createSeoDecision, createVerificationPlan } from '../models/seo-decision-orchestration.js';
import { createOperationalRun } from '../models/operational-run.js';
import { inspectJobClaim, validateJobScope } from '../models/job.js';
import { ObjectId } from 'mongodb';
import {
  ACTIVE_EXECUTION_ATTEMPT_STATES,
  TERMINAL_EXECUTION_ATTEMPT_STATES,
  assertExecutionAttemptIdentityStable,
  canTransitionExecutionAttempt,
  createExecutionAttempt,
  normalizeEvidenceRefs,
  validateTerminalExecutionAttemptEvidence
} from '../models/execution-attempt.js';

const COLLECTIONS = {
  projects: 'projects',
  prospects: 'prospects',
  tasks: 'tasks',
  approvals: 'approvals',
  executions: 'execution_records',
  executionAttempts: 'execution_attempts',
  operationalRuns: 'operational_runs'
  ,organizations: 'organizations'
  ,users: 'users'
  ,organizationMemberships: 'organization_memberships'
  ,externalIdentities: 'external_identities'
  ,auditEvents: 'audit_events'
  ,jobs: 'jobs'
  ,domainEvents: 'domain_events'
  ,notifications: 'notifications'
  ,notificationPreferences: 'notification_preferences'
  ,reportSnapshots: 'report_snapshots'
  ,searchMarkets: 'search_markets'
  ,seoKeywords: 'seo_keywords'
  ,projectPages: 'project_pages'
  ,seoCompetitors: 'seo_competitors'
  ,serpSnapshots: 'serp_snapshots'
  ,keywordMetrics: 'keyword_metrics_snapshots'
  ,technicalPageSnapshots: 'technical_page_snapshots'
  ,technicalSeoIssues: 'technical_seo_issues'
  ,technicalCrawlRuns: 'technical_crawl_runs'
  ,projectInternalLinks: 'project_internal_links'
  ,siteDiscoveryRuns: 'site_discovery_runs'
  ,discoveredUrls: 'discovered_urls'
  ,sitemapSources: 'sitemap_sources'
  ,robotsSnapshots: 'robots_snapshots'
  ,siteCrawlRuns: 'site_crawl_runs'
  ,contentItems: 'content_items'
  ,contentAnalysisSnapshots: 'content_analysis_snapshots'
  ,contentOpportunities: 'content_opportunities'
  ,contentBriefs: 'content_briefs'
  ,searchPerformanceSources: 'search_performance_sources'
  ,performanceSyncRuns: 'performance_sync_runs'
  ,searchPerformanceRecords: 'search_performance_records'
  ,searchPerformanceSignals: 'search_performance_signals'
  ,seoChanges: 'seo_changes'
  ,seoChangeSets: 'seo_change_sets'
  ,seoImpactObservations: 'seo_impact_observations'
  ,seoLearningEvidence: 'seo_learning_evidence'
  ,seoLearningPatterns: 'seo_learning_patterns'
  ,seoOptimizationCandidates: 'seo_optimization_candidates'
  ,unifiedSeoOpportunities: 'unified_seo_opportunities'
  ,opportunityRelationships: 'opportunity_relationships'
  ,seoStrategyPlans: 'seo_strategy_plans'
  ,strategyRecommendations: 'strategy_recommendations'
  ,strategyConstraints: 'strategy_constraints'
  ,strategyReviews: 'strategy_reviews'
  ,seoDecisions: 'seo_decisions'
  ,actionCandidates: 'action_candidates'
  ,actionDependencies: 'action_dependencies'
  ,actionConflicts: 'action_conflicts'
  ,actionVerificationPlans: 'action_verification_plans'
  ,actionVerifications: 'action_verifications'
  ,actionProgressionAssessments: 'action_progression_assessments'
};

const DEFAULT_EXECUTION_ATTEMPT_LEASE_MS = 60000;
const MAX_EXECUTION_ATTEMPT_LEASE_MS = 5 * 60 * 1000;

function sanitizeMongoError(error) {
  if (error?.code === 11000) {
    return new Error('Duplicate key conflict.');
  }
  const message = String(error?.message || 'MongoDB repository operation failed.')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted connection]')
    .replace(/(password|username|user|auth)[^,;\s]*[=:][^,;\s]*/gi, '$1=[redacted]');
  return new Error(message);
}

function clean(document) {
  if (!document) return null;
  const { _id, ...entity } = document;
  return entity;
}

function scopedFilter(filters = {}) {
  const mapped = Object.fromEntries(['organizationId', 'projectId', 'status', 'runType', 'workflowId', 'scopeKey', 'executionStatus', 'userId', 'provider', 'providerUserId', 'jobType', 'priority', 'idempotencyKey', 'runId', 'taskId', 'eventType', 'category', 'sourceType', 'sourceId', 'recipientUserId', 'channel', 'deliveryStatus', 'readStatus', 'deduplicationKey', 'eventId', 'reportType', 'generatedByUserId', 'marketId', 'keywordId', 'targetPageId', 'normalizedKeyword', 'normalizedUrl', 'normalizedDomain', 'projectPageId', 'snapshotId', 'crawlRunId', 'issueCode', 'severity', 'sourcePageId', 'contentItemId', 'opportunityType', 'competitorId', 'syncRunId', 'normalizedQuery', 'normalizedPageUrl', 'observationKey', 'signalType', 'changeSetId', 'changeType', 'changeId', 'affectedEntityType', 'affectedEntityId', 'dedupeKey', 'subjectType', 'subjectId', 'evidenceType', 'impactObservationId', 'patternType', 'patternKey', 'evidenceStrength', 'candidateType', 'learningPatternId', 'performanceSignalId', 'technicalIssueId', 'contentOpportunityId', 'url', 'host', 'scopeStatus', 'type', 'fetchStatus', 'discoveryRunId', 'fingerprint', 'scope', 'primaryEntityType', 'primaryEntityId', 'fromOpportunityId', 'toOpportunityId', 'relationshipType', 'decisionId', 'actionCandidateId', 'dependencyId', 'conflictId', 'verificationPlanId', 'verificationId', 'assessmentId', 'decisionType', 'lifecycleState', 'actionType', 'dependsOnActionCandidateId', 'dependencyClass', 'conflictType'].filter((key) => filters[key] !== undefined && filters[key] !== null && filters[key] !== '').map((key) => [key, filters[key]]));
  if (filters.taskId) mapped.taskId = filters.taskId;
  return mapped;
}

export class MongoRepository {
  constructor({ database, collectionName }) { this.database = database; this.collection = database.collection(collectionName); }
  async create(entity) { try { await this.collection.insertOne({ ...entity }); return clean(entity); } catch (error) { throw sanitizeMongoError(error); } }
  async findById(id) { try { return clean(await this.collection.findOne({ id })); } catch (error) { throw sanitizeMongoError(error); } }
  async list(filters = {}) { try { return (await this.collection.find(scopedFilter(filters)).toArray()).map(clean); } catch (error) { throw sanitizeMongoError(error); } }
  async update(id, changes) { try { const updated = { ...changes, updatedAt: changes.updatedAt || new Date().toISOString() }; const result = await this.collection.findOneAndUpdate({ id }, { $set: updated }, { returnDocument: 'after' }); return clean(result.value || result); } catch (error) { throw sanitizeMongoError(error); } }
}

export class MongoProjectRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.projects }); }
  async createProject(project) { return this.create(project); }
  async listProjects(filters = {}) { return this.list(filters); }
  async findByDomain(domain) { return clean(await this.collection.findOne({ domain })); }
  async findById(id) { return super.findById(id); }
  async updateProjectStatus(domain, status) { return this.collection.findOneAndUpdate({ domain }, { $set: { status, updatedAt: new Date().toISOString() } }, { returnDocument: 'after' }).then((result) => clean(result.value || result)); }
}

export class MongoProspectRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.prospects }); }
  async createProspect(prospect) { return this.create(prospect); }
  async listProspects(filters = {}) { return this.list(filters); }
  async findByDomain(domain) { return clean(await this.collection.findOne({ domain })); }
  async updateProspectStatus(domain, status) { return this.collection.findOneAndUpdate({ domain }, { $set: { status, updatedAt: new Date().toISOString() } }, { returnDocument: 'after' }).then((result) => clean(result.value || result)); }
}

export class MongoTaskRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.tasks }); }
  async createTask(task) { return this.create(task); }
  async listTasks(filters = {}) { return this.list(filters); }
  async findByProjectAndTitle(projectId, title, workflowId) { return clean(await this.collection.findOne({ projectId, title, ...(workflowId ? { workflowId } : {}) })); }
  async updateStatus(id, status) { return this.update(id, { status }); }
}

export class MongoApprovalRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.approvals }); }
  async list(filters = {}) {
    const query = scopedFilter(filters);
    if (filters.taskId) {
      delete query.taskId;
      query['payload.taskId'] = filters.taskId;
    }
    try { return (await this.collection.find(query).toArray()).map(clean); } catch (error) { throw sanitizeMongoError(error); }
  }
}

export class MongoExecutionRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.executions }); }
  async findByTaskId(taskId) { return this.list({ taskId }); }
  async list(filters = {}) { return super.list(filters); }
}

export class MongoExecutionAttemptRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.executionAttempts }); }
  async update() { throw new Error('execution_attempt_scoped_mutation_required'); }
  async delete() { throw new Error('execution_attempt_scoped_mutation_required'); }
  async create(input) { return super.create(createExecutionAttempt(input)); }
  async findById(scope = {}) { return clean(await this.collection.findOne(scopedAttemptQuery(scope))); }
  async listByLogicalOperation(scope = {}) {
    try {
      return (await this.collection.find(scopedAttemptLogicalQuery(scope)).toArray())
        .map(clean)
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt) || a.attemptId.localeCompare(b.attemptId));
    } catch (error) { throw sanitizeMongoError(error); }
  }
  async findActiveAttempt(scope = {}) {
    return clean(await this.collection.findOne({ ...scopedAttemptLogicalQuery(scope), state: { $in: ACTIVE_EXECUTION_ATTEMPT_STATES } }));
  }
  async updateState(scope = {}, { state, evidenceRefs = undefined, patch = {} } = {}) {
    const current = await this.findById(scope);
    if (!current) return null;
    if (TERMINAL_EXECUTION_ATTEMPT_STATES.includes(current.state)) throw new Error('terminal_execution_attempt_immutable');
    if (!canTransitionExecutionAttempt(current.state, state)) throw new Error(`invalid_execution_attempt_transition: ${current.state} -> ${state}`);
    if (TERMINAL_EXECUTION_ATTEMPT_STATES.includes(state) && evidenceRefs === undefined) throw new Error(`terminal_execution_attempt_evidence_required: ${state}`);
    const candidate = {
      ...current,
      ...patch,
      state,
      evidenceRefs: evidenceRefs === undefined ? current.evidenceRefs : normalizeEvidenceRefs(evidenceRefs),
      attemptVersion: Number(current.attemptVersion || 1) + 1,
      updatedAt: patch.updatedAt || new Date().toISOString()
    };
    assertExecutionAttemptIdentityStable(current, candidate);
    const updated = createExecutionAttempt(candidate);
    if (TERMINAL_EXECUTION_ATTEMPT_STATES.includes(state)) validateTerminalExecutionAttemptEvidence(updated, state, updated.evidenceRefs);
    return this.updateScoped(scope, updated);
  }
  async updateEvidence(scope = {}, evidenceRefs = []) {
    const current = await this.findById(scope);
    if (!current) return null;
    if (TERMINAL_EXECUTION_ATTEMPT_STATES.includes(current.state)) throw new Error('terminal_execution_attempt_immutable');
    const updated = createExecutionAttempt({
      ...current,
      evidenceRefs: mergeExecutionAttemptEvidenceRefs(current.evidenceRefs, evidenceRefs),
      attemptVersion: Number(current.attemptVersion || 1) + 1,
      updatedAt: new Date().toISOString()
    });
    return this.updateScoped(scope, updated);
  }
  async acquireClaim(scope = {}, claim = {}) {
    assertValidClaimRequest(claim);
    const leaseDurationMs = deriveLeaseDurationMs(claim);
    const query = {
      ...scopedAttemptLogicalQuery(scope),
      state: { $in: ACTIVE_EXECUTION_ATTEMPT_STATES },
      $or: [
        { claimId: null },
        { claimId: '' },
        { leaseExpiresAt: null },
        { $expr: serverLeaseExpiredExpression() }
      ]
    };
    try {
      const result = await this.collection.findOneAndUpdate(query, [{
        $set: {
          claimId: claim.claimId,
          claimedBy: claim.claimedBy,
          leaseExpiresAt: serverLeaseExpiresAtExpression(leaseDurationMs),
          updatedAt: serverNowIsoExpression(),
          fencingToken: { $add: ['$fencingToken', 1] },
          attemptVersion: { $add: ['$attemptVersion', 1] }
        }
      }], { returnDocument: 'after' });
      return clean(result?.value || result);
    } catch (error) { throw sanitizeExecutionAttemptAtomicError(error); }
  }
  async heartbeat(scope = {}, claim = {}) {
    assertValidClaimRequest(claim);
    if (!Number.isFinite(Number(claim.fencingToken))) throw new Error('execution_attempt_fencing_token_required');
    const leaseDurationMs = deriveLeaseDurationMs(claim);
    const query = {
      ...scopedAttemptQuery(scope),
      state: { $in: ACTIVE_EXECUTION_ATTEMPT_STATES },
      claimId: claim.claimId,
      claimedBy: claim.claimedBy,
      fencingToken: Number(claim.fencingToken),
      $expr: serverLeaseActiveExpression()
    };
    try {
      const result = await this.collection.findOneAndUpdate(query, [{
        $set: {
          leaseExpiresAt: serverLeaseExpiresAtExpression(leaseDurationMs),
          updatedAt: serverNowIsoExpression(),
          attemptVersion: { $add: ['$attemptVersion', 1] }
        }
      }], { returnDocument: 'after' });
      return clean(result?.value || result);
    } catch (error) { throw sanitizeExecutionAttemptAtomicError(error); }
  }
  async releaseClaim(scope = {}, claim = {}) {
    if (!claim.claimId || !claim.claimedBy || !Number.isFinite(Number(claim.fencingToken))) throw new Error('execution_attempt_claim_credentials_required');
    const query = {
      ...scopedAttemptQuery(scope),
      state: { $in: ACTIVE_EXECUTION_ATTEMPT_STATES },
      claimId: claim.claimId,
      claimedBy: claim.claimedBy,
      fencingToken: Number(claim.fencingToken),
      $expr: serverLeaseActiveExpression()
    };
    try {
      const result = await this.collection.findOneAndUpdate(query, [{
        $set: {
          claimId: null,
          claimedBy: null,
          leaseExpiresAt: null,
          updatedAt: serverNowIsoExpression(),
          attemptVersion: { $add: ['$attemptVersion', 1] }
        }
      }], { returnDocument: 'after' });
      return clean(result?.value || result);
    } catch (error) { throw sanitizeExecutionAttemptAtomicError(error); }
  }
  async updateScoped(scope = {}, attempt) {
    const current = await this.findById(scope);
    if (!current) return null;
    if (TERMINAL_EXECUTION_ATTEMPT_STATES.includes(current.state)) throw new Error('terminal_execution_attempt_immutable');
    const updated = createExecutionAttempt({ ...current, ...attempt, updatedAt: attempt.updatedAt || new Date().toISOString() });
    assertExecutionAttemptIdentityStable(current, updated);
    if (!canTransitionExecutionAttempt(current.state, updated.state)) throw new Error(`invalid_execution_attempt_transition: ${current.state} -> ${updated.state}`);
    const query = scopedAttemptQuery(scope);
    if (scope.expectedAttemptVersion !== undefined) query.attemptVersion = Number(scope.expectedAttemptVersion);
    if (TERMINAL_EXECUTION_ATTEMPT_STATES.includes(updated.state)) {
      validateTerminalExecutionAttemptEvidence(updated, updated.state, updated.evidenceRefs);
      if (!scope.claimId || !scope.claimedBy || !Number.isFinite(Number(scope.fencingToken))) throw new Error('execution_attempt_claim_credentials_required');
      query.state = current.state;
      query.claimId = scope.claimId;
      query.claimedBy = scope.claimedBy;
      query.fencingToken = Number(scope.fencingToken);
      query.$expr = serverLeaseActiveExpression();
    }
    try {
      const update = TERMINAL_EXECUTION_ATTEMPT_STATES.includes(updated.state)
        ? [{ $set: { ...updated, updatedAt: serverNowIsoExpression() } }]
        : { $set: updated };
      const result = await this.collection.findOneAndUpdate(query, update, { returnDocument: 'after' });
      if (!result && scope.expectedAttemptVersion !== undefined) throw new Error('concurrency_conflict');
      return clean(result?.value || result);
    } catch (error) {
      if (error.message === 'concurrency_conflict') throw error;
      throw sanitizeExecutionAttemptAtomicError(error);
    }
  }
}

export class MongoOperationalRunRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.operationalRuns }); }
  async create(input) { return super.create(createOperationalRun(input)); }
  async createOrFindActiveEquivalent(input = {}) {
    const normalized = createOperationalRun(input);
    const activeStatuses = activeStatusesForRunType(normalized.runType);
    if (!activeStatuses.includes(normalized.status)) return { run: await this.create(normalized), created: true, coalesced: false, atomic: true };
    try {
      await this.collection.insertOne({ ...normalized });
      return { run: normalized, created: true, coalesced: false, atomic: true };
    } catch (error) {
      if (error?.code === 11000) {
        const existing = await this.findActiveEquivalent({
          organizationId: normalized.organizationId,
          projectId: normalized.projectId,
          runType: normalized.runType,
          scopeKey: normalized.scopeKey
        });
        if (existing) return { run: existing, created: false, coalesced: true, atomic: true };
        throw new Error('concurrency_conflict');
      }
      throw sanitizeMongoError(error);
    }
  }
  async findById(idOrScope) {
    const scope = normalizeRunScope(idOrScope);
    if (!scope) return super.findById(idOrScope);
    return clean(await this.collection.findOne(runScopeQuery(scope)));
  }
  async update(idOrScope, changes = {}, options = {}) {
    const scope = normalizeRunScope(idOrScope);
    if (!scope) {
      const current = await this.findById(idOrScope);
      if (!current) return null;
      if (options.expectedRecordVersion !== undefined && Number(current.recordVersion || 0) !== Number(options.expectedRecordVersion)) throw new Error('concurrency_conflict');
      return super.update(idOrScope, createOperationalRun({ ...current, ...changes, recordVersion: changes.recordVersion ?? Number(current.recordVersion || 1) + 1 }));
    }
    const query = runScopeQuery(scope);
    if (scope.expectedRecordVersion !== undefined) query.recordVersion = Number(scope.expectedRecordVersion);
    const current = await this.findById(scope);
    if (!current) return null;
    const patch = scope.changes || changes || {};
    const updated = createOperationalRun({ ...current, ...patch, recordVersion: patch.recordVersion ?? Number(current.recordVersion || 1) + 1, updatedAt: patch.updatedAt || new Date().toISOString() });
    let result;
    try {
      result = await this.collection.findOneAndUpdate(query, { $set: updated }, { returnDocument: 'after' });
    } catch (error) {
      if (isOperationalActiveRunDuplicateKey(error, updated)) throw new Error('concurrency_conflict');
      throw sanitizeMongoError(error);
    }
    if (!result && scope.expectedRecordVersion !== undefined) throw new Error('concurrency_conflict');
    return clean(result?.value || result);
  }
  async findLatestByProject(projectId) { const records = await this.list({ projectId }); return records.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null; }
  async findActiveEquivalent({ organizationId, projectId, runType, scopeKey = '' } = {}) {
    const activeStatuses = activeStatusesForRunType(runType);
    const runs = await this.list({ organizationId, projectId, runType });
    return runs.find((run) => run.scopeKey === scopeKey && activeStatuses.includes(run.status)) || null;
  }
}

export class MongoOrganizationRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.organizations }); }
  async findBySlug(slug) { return clean(await this.collection.findOne({ slug })); }
}

export class MongoUserRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.users }); }
  async findByEmail(email) { return clean(await this.collection.findOne({ email })); }
}

export class MongoOrganizationMembershipRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.organizationMemberships }); }
  async findByOrganizationAndUser(organizationId, userId) { return clean(await this.collection.findOne({ organizationId, userId, status: { $ne: 'removed' } })); }
}

export class MongoExternalIdentityRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.externalIdentities }); }
  async findByProviderUserId(provider, providerUserId) { return clean(await this.collection.findOne({ provider, providerUserId })); }
  async findByUserId(userId) { return this.list({ userId }); }
}

export class MongoAuditEventRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.auditEvents }); this.update = undefined; this.delete = undefined; }
  async append(event) { return this.create(event); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async list(filters = {}) {
    const query = scopedFilter(filters);
    for (const field of ['category', 'action', 'outcome', 'targetType', 'targetId', 'requestId', 'workflowId', 'runId', 'actorUserId']) {
      if (filters[field]) query[field] = filters[field];
    }
    if (filters.dateFrom || filters.dateTo) {
      query.timestamp = {};
      if (filters.dateFrom) query.timestamp.$gte = filters.dateFrom;
      if (filters.dateTo) query.timestamp.$lte = filters.dateTo;
    }
    try { return (await this.collection.find(query).sort({ timestamp: 1, id: 1 }).toArray()).map(clean); } catch (error) { throw sanitizeMongoError(error); }
  }
}

export class MongoJobRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.jobs }); }
  async acquireClaim(scope = {}, claim = {}) {
    assertAcquireClaimRequest(scope, claim);
    const managedScope = { scopeType: scope.scopeType, organizationId: scope.organizationId, projectId: scope.projectId };
    const expiry = { $dateToString: { date: { $dateAdd: { startDate: '$$NOW', unit: 'millisecond', amount: { $literal: claim.leaseDurationMs } } }, format: '%Y-%m-%dT%H:%M:%S.%LZ', timezone: 'UTC' } };
    const serverIso = { $dateToString: { date: '$$NOW', format: '%Y-%m-%dT%H:%M:%S.%LZ', timezone: 'UTC' } };
    const safeDate = (path) => ({ $cond: [{ $eq: [{ $type: path }, 'string'] }, { $dateFromString: { dateString: path, onError: null, onNull: null } }, null] });
    const canonical = (path) => ({ $cond: [{ $eq: [{ $type: path }, 'string'] }, { $and: [{ $ne: [safeDate(path), null] }, { $eq: [{ $dateToString: { date: safeDate(path), format: '%Y-%m-%dT%H:%M:%S.%LZ', timezone: 'UTC', onNull: '' } }, path] }] }, false] });
    const due = (path) => ({ $cond: [
      { $eq: [{ $type: path }, 'missing'] }, true,
      { $cond: [{ $eq: [path, null] }, true, { $cond: [canonical(path), { $lte: [safeDate(path), '$$NOW'] }, false] }] }
    ] });
    const priorClaim = { $cond: [
      { $and: [{ $gt: ['$jobOwnershipVersion', 0] }, { $eq: [{ $type: '$claim' }, 'object'] }, { $setEquals: [{ $map: { input: { $objectToArray: { $cond: [{ $eq: [{ $type: '$claim' }, 'object'] }, '$claim', {}] } }, as: 'entry', in: '$$entry.k' } }, ['claimId', 'claimedBy', 'fencingToken', 'leaseExpiresAt', 'scope']] }] },
      { $and: [
        { $in: [{ $type: '$claim.claimId' }, ['string', 'null']] },
        { $in: [{ $type: '$claim.claimedBy' }, ['string', 'null']] },
        { $in: [{ $type: '$claim.fencingToken' }, ['int', 'long']] },
        { $in: [{ $type: '$claim.leaseExpiresAt' }, ['string', 'null']] },
        { $and: [{ $eq: [{ $type: '$claim.scope' }, 'object'] }, { $setEquals: [{ $map: { input: { $objectToArray: { $cond: [{ $eq: [{ $type: '$claim.scope' }, 'object'] }, '$claim.scope', {}] } }, as: 'entry', in: '$$entry.k' } }, ['scopeType', 'organizationId', 'projectId']] }] },
        { $eq: ['$claim.scope.scopeType', { $literal: scope.scopeType }] },
        { $eq: ['$claim.scope.organizationId', { $literal: scope.organizationId }] },
        { $eq: ['$claim.scope.projectId', { $literal: scope.projectId }] },
        { $gte: ['$claim.fencingToken', 1] },
        { $lt: ['$claim.fencingToken', Number.MAX_SAFE_INTEGER] },
        { $or: [
          { $and: [{ $eq: ['$claim.claimId', null] }, { $eq: ['$claim.claimedBy', null] }, { $eq: ['$claim.leaseExpiresAt', null] }] },
          { $and: [{ $eq: [{ $type: '$claim.claimId' }, 'string'] }, { $ne: ['$claim.claimId', ''] }, { $eq: [{ $type: '$claim.claimedBy' }, 'string'] }, { $ne: ['$claim.claimedBy', ''] }, canonical('$claim.leaseExpiresAt'), { $lte: [safeDate('$claim.leaseExpiresAt'), '$$NOW'] }] }
        ] }
      ] },
      { $and: [{ $eq: ['$jobOwnershipVersion', 0] }, { $eq: [{ $type: '$claim' }, 'null'] }] }
    ] };
    const expr = { $and: [
      { $eq: [{ $type: '$id' }, 'string'] }, { $eq: ['$id', { $literal: scope.jobId }] },
      { $eq: [{ $type: '$organizationId' }, 'string'] }, { $eq: ['$organizationId', { $literal: scope.organizationId }] },
      { $eq: [{ $type: '$projectId' }, 'string'] }, { $eq: ['$projectId', { $literal: scope.projectId }] },
      { $eq: ['$scopeType', { $literal: scope.scopeType }] }, { $eq: ['$status', 'ready'] },
      { $in: [{ $type: '$jobOwnershipVersion' }, ['int', 'long']] }, { $eq: ['$jobOwnershipVersion', { $literal: claim.expectedVersion }] },
      { $lte: ['$jobOwnershipVersion', Number.MAX_SAFE_INTEGER - 1] },
      ...['claimId', 'fencingToken', 'claimedBy', 'leaseExpiresAt', 'claimedAt', 'claimExpiresAt', 'scope'].map((field) => ({ $eq: [{ $type: `$${field}` }, 'missing'] })),
      priorClaim, due('$availableAt'), due('$scheduledFor')
    ] };
    const query = { id: scope.jobId, organizationId: scope.organizationId, projectId: scope.projectId, scopeType: scope.scopeType, status: 'ready', $expr: expr };
    try {
      const result = await this.collection.findOneAndUpdate(query, [{ $set: {
        status: { $literal: 'running' }, jobOwnershipVersion: { $add: ['$jobOwnershipVersion', 1] },
        claim: { claimId: { $literal: claim.claimId }, claimedBy: { $literal: claim.claimedBy }, fencingToken: { $add: [{ $cond: [{ $eq: ['$jobOwnershipVersion', 0] }, 0, '$claim.fencingToken'] }, 1] }, leaseExpiresAt: expiry, scope: { scopeType: { $literal: scope.scopeType }, organizationId: { $literal: scope.organizationId }, projectId: { $literal: scope.projectId } } },
        updatedAt: serverIso
      } }], { returnDocument: 'after', includeResultMetadata: false, collation: { locale: 'simple' } });
      return clean(result);
    } catch (error) { throw sanitizeJobAcquireError(error); }
  }
  async create(entity) {
    const input = copyLegacyJobPatch(entity);
    assertLegacyMongoJob(input);
    return super.create(input);
  }
  async update(id, changes) {
    const patch = copyLegacyJobPatch(changes);
    const current = await this.#readLegacyJob(id);
    if (!current) return null;
    assertLegacyJobIdentityPatch(current, patch);
    return this.#writeLegacyJob(current, patch);
  }
  async updateStatus(id, expectedCurrentStatus, newStatus, patch = {}) {
    const changes = copyLegacyJobPatch(patch);
    const current = await this.#readLegacyJob(id);
    if (!current) return null;
    assertLegacyJobIdentityPatch(current, changes);
    return this.#writeLegacyJob(current, { ...changes, status: newStatus }, expectedCurrentStatus ? { status: expectedCurrentStatus } : {});
  }
  async claimJob(id, claim) {
    const legacyClaim = copyLegacyJobPatch({ claim }).claim;
    if (inspectJobClaim(legacyClaim).kind !== 'legacy') throw new Error('job_legacy_patch_invalid: complete_legacy_claim_required');
    const current = await this.#readLegacyJob(id);
    if (!current || ['completed', 'failed', 'cancelled'].includes(current.status)) return null;
    const now = legacyClaim.claimedAt;
    if (current.claim?.claimedBy && new Date(current.claim.claimExpiresAt) > new Date(now) && current.claim.claimedBy !== legacyClaim.claimedBy) return null;
    return this.#writeLegacyJob(current, { status: 'running', startedAt: current.startedAt || now, attemptNumber: Number(current.attemptNumber || 0) + 1, claim: legacyClaim, updatedAt: now }, { status: { $ne: 'completed' } });
  }
  async releaseClaim(id, claim = {}) {
    if (!isJobRecord(claim) || Object.keys(claim).some((key) => !['claimedBy', 'releasedAt'].includes(key))) throw new Error('job_legacy_patch_invalid: release_credentials');
    const request = { ...claim };
    const current = await this.#readLegacyJob(id);
    if (!current || (request.claimedBy && current.claim?.claimedBy && current.claim.claimedBy !== request.claimedBy)) return null;
    return this.#writeLegacyJob(current, { claim: null });
  }
  async #readLegacyJob(id) {
    if (typeof id !== 'string' || !id.trim() || id !== id.trim()) throw new Error('job_legacy_patch_invalid: job_id');
    let current;
    try { current = await this.collection.findOne({ id }, { collation: { locale: 'simple' } }); } catch (error) { throw sanitizeMongoError(error); }
    if (current) assertLegacyMongoJob(current);
    return current;
  }
  async #writeLegacyJob(current, patch, condition = {}) {
    // B0 barrier: compare the entire validated snapshot using binary string collation.
    // Equality still follows BSON comparison semantics (including numeric equivalence).
    // Conflicting writes return no match; never retry against a newly read record.
    const query = {
      id: current.id,
      ...condition,
      $and: [
        ...JOB_MANAGED_FIELDS.map((field) => ({ [field]: { $exists: false } })),
        { $expr: { $eq: ['$$ROOT', { $literal: current }] } }
      ]
    };
    try {
      const result = await this.collection.findOneAndUpdate(query, { $set: { ...patch, updatedAt: patch.updatedAt || new Date().toISOString() } }, { returnDocument: 'after', includeResultMetadata: false, collation: { locale: 'simple' } });
      return clean(result);
    } catch (error) { throw sanitizeMongoError(error); }
  }
  async findReadyJobs(filters = {}) {
    const now = new Date(filters.now || new Date());
    return (await this.list({ ...filters, status: 'ready' })).filter((job) => !job.availableAt || new Date(job.availableAt) <= now);
  }
  async findDueScheduledJobs(filters = {}) {
    const now = new Date(filters.now || new Date());
    return (await this.list(filters)).filter((job) => {
      if (['completed', 'failed', 'cancelled'].includes(job.status)) return false;
      if (job.status === 'scheduled') return job.scheduledFor && new Date(job.scheduledFor) <= now;
      if (job.status === 'waiting_retry') return job.availableAt && new Date(job.availableAt) <= now;
      return false;
    });
  }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

function assertAcquireClaimRequest(scope, claim) {
  const invalid = () => { throw new Error('job_acquire_claim_invalid_request'); };
  if (!isJobRecord(scope) || !isJobRecord(claim)) invalid();
  const exactKeys = (value, keys) => Object.keys(value).every((key) => keys.includes(key)) && keys.every((key) => Object.hasOwn(value, key));
  if (!exactKeys(scope, ['jobId', 'organizationId', 'projectId', 'scopeType']) || !exactKeys(claim, ['claimId', 'claimedBy', 'leaseDurationMs', 'expectedStatus', 'expectedVersion'])) invalid();
  if (![scope.jobId, scope.organizationId, claim.claimId, claim.claimedBy].every((value) => typeof value === 'string' && value.trim() && value === value.trim())) invalid();
  if (scope.scopeType === 'project') {
    if (typeof scope.projectId !== 'string' || !scope.projectId.trim() || scope.projectId !== scope.projectId.trim()) invalid();
  } else if (scope.scopeType === 'organization') {
    if (scope.projectId !== '') invalid();
  } else invalid();
  if (claim.expectedStatus !== 'ready' || !Number.isSafeInteger(claim.expectedVersion) || claim.expectedVersion < 0
    || !Number.isInteger(claim.leaseDurationMs) || claim.leaseDurationMs < 1 || claim.leaseDurationMs > 300000) invalid();
}

function sanitizeJobAcquireError(error) {
  if (isMongoServerTimeCapabilityError(error)) throw new Error('job_atomic_server_time_unavailable');
  throw sanitizeMongoError(error);
}

// Presence, including null/zero/false, protects malformed or partially cleared ownership.
// Legacy ownership is exclusively null/missing claim or the complete three-field shape.
const JOB_MANAGED_FIELDS = ['jobOwnershipVersion', 'claimId', 'fencingToken', 'claimedBy', 'leaseExpiresAt', 'claimedAt', 'claimExpiresAt', 'scope'];
const JOB_LEGACY_CLAIM_FIELDS = ['claimedBy', 'claimedAt', 'claimExpiresAt'];
const JOB_IDENTITY_FIELDS = ['id', '_id', 'organizationId', 'projectId', 'scopeType'];

function isJobRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

function assertLegacyJobClaim(claim) {
  if (claim === null) return;
  if (!isJobRecord(claim) || Object.keys(claim).some((key) => !JOB_LEGACY_CLAIM_FIELDS.includes(key)) || inspectJobClaim(claim).kind !== 'legacy') {
    throw new Error('job_legacy_mutation_blocked: fenced_or_malformed_claim');
  }
}

function assertLegacyMongoJob(job) {
  for (const key of Object.keys(job)) {
    const root = key.split('.')[0];
    if (JOB_MANAGED_FIELDS.includes(root)) throw new Error(`job_legacy_mutation_blocked: ${root}`);
    if (root === 'claim' && key !== 'claim') throw new Error('job_legacy_mutation_blocked: ambiguous_claim_path');
  }
  if (Object.hasOwn(job, 'claim')) assertLegacyJobClaim(job.claim);
  if (typeof job.id !== 'string' || !job.id.trim() || job.id !== job.id.trim()) throw new Error('job_legacy_mutation_blocked: malformed_identity');
  try {
    // Preserve C2-A legacy projectless compatibility, without inventing explicit scope.
    const scopeType = job.scopeType === '' ? undefined : job.scopeType;
    validateJobScope({ ...job, scopeType: scopeType ?? (job.projectId ? 'project' : 'organization') });
  } catch { throw new Error('job_legacy_mutation_blocked: ambiguous_scope'); }
}

function copyLegacyJobPatch(input) {
  if (!isJobRecord(input)) throw new Error('job_legacy_patch_invalid: object_required');
  const patch = { ...input };
  for (const key of Object.keys(patch)) {
    const root = key.split('.')[0];
    if (key.startsWith('$') || JOB_MANAGED_FIELDS.includes(root)
      || (key.includes('.') && (root === 'claim' || JOB_IDENTITY_FIELDS.includes(root)))) {
      throw new Error('job_legacy_patch_invalid: protected_field');
    }
  }
  if (Object.hasOwn(patch, 'claim')) {
    patch.claim = isJobRecord(patch.claim) ? { ...patch.claim } : patch.claim;
    assertLegacyJobClaim(patch.claim);
  }
  return patch;
}

function assertLegacyJobIdentityPatch(current, patch) {
  for (const field of JOB_IDENTITY_FIELDS) {
    if (!Object.hasOwn(patch, field)) continue;
    const sameObjectId = field === '_id' && current[field] instanceof ObjectId && patch[field] instanceof ObjectId
      && ObjectId.prototype.equals.call(current[field], patch[field]);
    if (!Object.hasOwn(current, field) || (patch[field] !== current[field] && !sameObjectId)) throw new Error('job_legacy_patch_invalid: identity_change');
  }
}

export class MongoDomainEventRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.domainEvents }); this.update = undefined; this.delete = undefined; }
  async append(event) { return this.create(event); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async list(filters = {}) {
    const query = scopedFilter(filters);
    if (filters.dateFrom || filters.dateTo) {
      query.occurredAt = {};
      if (filters.dateFrom) query.occurredAt.$gte = filters.dateFrom;
      if (filters.dateTo) query.occurredAt.$lte = filters.dateTo;
    }
    try { return (await this.collection.find(query).toArray()).map(clean).sort((a, b) => new Date(a.occurredAt) - new Date(b.occurredAt) || a.id.localeCompare(b.id)); } catch (error) { throw sanitizeMongoError(error); }
  }
}

export class MongoNotificationRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.notifications }); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateDeliveryStatus(id, deliveryStatus, patch = {}) { return this.update(id, { ...patch, deliveryStatus }); }
  async markRead(id, readAt = new Date().toISOString()) {
    const current = await this.findById(id);
    if (!current) return null;
    if (current.readStatus === 'read') return current;
    return this.update(id, { readStatus: 'read', readAt });
  }
  async findByDeduplicationKey({ organizationId, recipientUserId, channel, deduplicationKey }) {
    return clean(await this.collection.findOne({ organizationId, recipientUserId, channel, deduplicationKey }));
  }
  async list(filters = {}) {
    const query = scopedFilter(filters);
    if (filters.dateFrom || filters.dateTo) {
      query.createdAt = {};
      if (filters.dateFrom) query.createdAt.$gte = filters.dateFrom;
      if (filters.dateTo) query.createdAt.$lte = filters.dateTo;
    }
    try { return (await this.collection.find(query).toArray()).map(clean).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || b.id.localeCompare(a.id)); } catch (error) { throw sanitizeMongoError(error); }
  }
}

export class MongoNotificationPreferenceRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.notificationPreferences }); }
  async getPreference({ organizationId, userId, eventType, channel }) { return clean(await this.collection.findOne({ organizationId, userId, eventType, channel })); }
  async setPreference(preference) {
    const existing = await this.getPreference(preference);
    if (existing) return this.update(existing.id, { enabled: preference.enabled, updatedAt: preference.updatedAt || new Date().toISOString() });
    return this.create(preference);
  }
  async listForUser(organizationId, userId) { return this.list({ organizationId, userId }); }
}

export class MongoReportSnapshotRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.reportSnapshots }); this.update = undefined; this.delete = undefined; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async list(filters = {}) {
    const query = scopedFilter(filters);
    if (filters.dateFrom || filters.dateTo) {
      query.generatedAt = {};
      if (filters.dateFrom) query.generatedAt.$gte = filters.dateFrom;
      if (filters.dateTo) query.generatedAt.$lte = filters.dateTo;
    }
    try { return (await this.collection.find(query).toArray()).map(clean).sort((a, b) => new Date(b.generatedAt) - new Date(a.generatedAt) || b.id.localeCompare(a.id)); } catch (error) { throw sanitizeMongoError(error); }
  }
}

export class MongoSeoRepository extends MongoRepository {
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status) { return this.update(id, { status }); }
  async updatePriority(id, priority) { return this.update(id, { priority }); }
}

export class MongoSearchMarketRepository extends MongoSeoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.searchMarkets }); }
}

export class MongoSeoKeywordRepository extends MongoSeoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.seoKeywords }); }
  async findByNormalizedKeyword({ organizationId, projectId, marketId, normalizedKeyword }) { return clean(await this.collection.findOne({ organizationId, projectId, marketId, normalizedKeyword })); }
  async updateTargetPage(id, targetPageId) { return this.update(id, { targetPageId }); }
}

export class MongoProjectPageRepository extends MongoSeoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.projectPages }); }
  async findByUrl({ organizationId, projectId, normalizedUrl }) { return clean(await this.collection.findOne({ organizationId, projectId, normalizedUrl })); }
  async updatePrimaryKeyword(id, primaryKeywordId) { return this.update(id, { primaryKeywordId }); }
}

export class MongoSeoCompetitorRepository extends MongoSeoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.seoCompetitors }); }
  async findByDomain({ organizationId, projectId, normalizedDomain }) { return clean(await this.collection.findOne({ organizationId, projectId, normalizedDomain })); }
}

export class MongoSerpSnapshotRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.serpSnapshots }); this.update = undefined; this.delete = undefined; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async getLatestForKeyword(keywordId) { return (await this.listForKeyword(keywordId))[0] || null; }
  async listForKeyword(keywordId, filters = {}) { return this.list({ ...filters, keywordId }); }
  async list(filters = {}) { return (await super.list(filters)).sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt)); }
}

export class MongoKeywordMetricsRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.keywordMetrics }); this.update = undefined; this.delete = undefined; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async getLatestForKeyword(keywordId) { return (await this.listForKeyword(keywordId))[0] || null; }
  async listForKeyword(keywordId, filters = {}) { return this.list({ ...filters, keywordId }); }
  async list(filters = {}) { return (await super.list(filters)).sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt)); }
}

export class MongoTechnicalPageSnapshotRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.technicalPageSnapshots }); this.update = undefined; this.delete = undefined; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async getLatestForPage(projectPageId, filters = {}) { return (await this.listForPage(projectPageId, filters))[0] || null; }
  async listForPage(projectPageId, filters = {}) { return this.list({ ...filters, projectPageId }); }
  async list(filters = {}) { return (await super.list(filters)).sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt)); }
}

export class MongoTechnicalSeoIssueRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.technicalSeoIssues }); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async createMany(items = []) { const created = []; for (const item of items) created.push(await this.create(item)); return created; }
  async create(entity) {
    const issue = createTechnicalSeoIssue(entity);
    const existing = await this.collection.findOne({ organizationId: issue.organizationId, projectId: issue.projectId, projectPageId: issue.projectPageId, snapshotId: issue.snapshotId, issueCode: issue.issueCode, status: 'open' });
    if (existing) return clean(existing);
    return super.create(issue);
  }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status }); }
  async resolve(id, patch = {}) { return this.updateStatus(id, 'resolved', { ...patch, resolvedAt: patch.resolvedAt || new Date().toISOString() }); }
}

export class MongoTechnicalCrawlRunRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.technicalCrawlRuns }); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status }); }
  async updateSummary(id, summary = {}) { return this.update(id, summary); }
  async list(filters = {}) { return (await super.list(filters)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); }
}

export class MongoProjectInternalLinkRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.projectInternalLinks }); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoSiteDiscoveryRunRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.siteDiscoveryRuns }); }
  async create(input) { return super.create(createSiteDiscoveryRun(input)); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status }); }
  async list(filters = {}) { return (await super.list(filters)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); }
}

export class MongoDiscoveredUrlRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.discoveredUrls }); }
  async create(input) {
    const url = createDiscoveredUrl(input);
    const existing = await this.findByNormalizedUrl(url);
    if (existing) return this.enrich(existing.id, url);
    return super.create(url);
  }
  async enrich(id, input = {}) {
    const current = await this.findById(id);
    if (!current) return null;
    const discoverySources = mergeSources(current.discoverySources, input.discoverySources);
    return this.update(id, { discoverySources, lastDiscoveredAt: input.lastDiscoveredAt || new Date().toISOString(), minimumDepth: Math.min(Number(current.minimumDepth || 0), Number(input.minimumDepth ?? current.minimumDepth ?? 0)), scopeStatus: input.scopeStatus || current.scopeStatus, projectPageId: input.projectPageId || current.projectPageId, metadata: { ...(current.metadata || {}), ...(input.metadata || {}) } });
  }
  async findByNormalizedUrl({ organizationId, projectId, normalizedUrl }) { return clean(await this.collection.findOne({ organizationId, projectId, normalizedUrl })); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoSitemapSourceRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.sitemapSources }); }
  async create(input) {
    const source = createSitemapSource(input);
    const existing = await this.findByUrl(source);
    if (existing) return this.update(existing.id, { ...source, createdAt: existing.createdAt });
    return super.create(source);
  }
  async findByUrl({ organizationId, projectId, url }) { return clean(await this.collection.findOne({ organizationId, projectId, url })); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoRobotsSnapshotRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.robotsSnapshots }); this.update = undefined; this.delete = undefined; }
  async create(input) { return super.create(createRobotsSnapshot(input)); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async latest(filters = {}) { return (await this.list(filters))[0] || null; }
  async list(filters = {}) { return (await super.list(filters)).sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt)); }
}

export class MongoSiteCrawlRunRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.siteCrawlRuns }); }
  async create(input) { return super.create(createSiteCrawlRun(input)); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status }); }
  async list(filters = {}) { return (await super.list(filters)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); }
}

function mergeSources(existing = [], incoming = []) {
  const byKey = new Map();
  for (const source of [...(existing || []), ...(incoming || [])]) byKey.set(`${source.type || source}:${source.sourceId || source.url || ''}`, source);
  return [...byKey.values()];
}

export class MongoContentItemRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.contentItems }); }
  async create(input) {
    const item = createContentItem(input);
    const duplicate = await this.collection.findOne({ organizationId: item.organizationId, projectId: item.projectId, status: { $ne: 'archived' }, $or: [{ slug: item.slug }, ...(item.projectPageId ? [{ projectPageId: item.projectPageId }] : [])] });
    if (duplicate) throw new Error('Duplicate content SEO record.');
    return super.create(item);
  }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status) { return this.update(id, { status }); }
  async updateKeywords(id, { primaryKeywordId = '', secondaryKeywordIds = [], searchIntent = undefined } = {}) { return this.update(id, { primaryKeywordId, secondaryKeywordIds, ...(searchIntent ? { searchIntent } : {}) }); }
  async updatePage(id, projectPageId) { return this.update(id, { projectPageId }); }
  async updateReviewTimestamp(id, lastReviewedAt = new Date().toISOString()) { return this.update(id, { lastReviewedAt }); }
}

export class MongoContentAnalysisSnapshotRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.contentAnalysisSnapshots }); this.update = undefined; this.delete = undefined; }
  async create(input) { return super.create(createContentAnalysisSnapshot(input)); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async getLatestForContent(contentItemId, filters = {}) { return (await this.listForContent(contentItemId, filters))[0] || null; }
  async listForContent(contentItemId, filters = {}) { return this.list({ ...filters, contentItemId }); }
  async list(filters = {}) { return (await super.list(filters)).sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt)); }
}

export class MongoContentOpportunityRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.contentOpportunities }); }
  async create(input) {
    const opportunity = createContentOpportunity(input);
    const stable = (value) => JSON.stringify(value || {}, Object.keys(value || {}).sort());
    const open = await this.list({ organizationId: opportunity.organizationId, projectId: opportunity.projectId, opportunityType: opportunity.opportunityType });
    const existing = open.find((item) => ['new', 'reviewing', 'accepted'].includes(item.status)
      && item.keywordId === opportunity.keywordId
      && item.contentItemId === opportunity.contentItemId
      && item.projectPageId === opportunity.projectPageId
      && item.competitorId === opportunity.competitorId
      && stable(item.evidence?.context || item.evidence) === stable(opportunity.evidence?.context || opportunity.evidence));
    if (existing) return existing;
    return super.create(opportunity);
  }
  async createMany(items = []) { const created = []; for (const item of items) created.push(await this.create(item)); return created; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status }); }
}

export class MongoContentBriefRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.contentBriefs }); }
  async create(input) { return super.create(createContentBrief(input)); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status }); }
}

export class MongoSearchPerformanceSourceRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.searchPerformanceSources }); }
  async create(input) {
    const source = createSearchPerformanceSource(input);
    const existing = await this.collection.findOne({ organizationId: source.organizationId, projectId: source.projectId, provider: source.provider, externalPropertyId: source.externalPropertyId });
    if (existing) return clean(existing);
    return super.create(source);
  }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async findForProject({ organizationId, projectId, provider }) { return clean(await this.collection.findOne({ organizationId, projectId, ...(provider ? { provider } : {}) })); }
  async updateStatus(id, status) { return this.update(id, { status }); }
  async updateSyncState(id, state = {}) { return this.update(id, state); }
}

export class MongoPerformanceSyncRunRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.performanceSyncRuns }); }
  async create(input) { return super.create(createPerformanceSyncRun(input)); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status }); }
  async complete(id, patch = {}) { return this.updateStatus(id, patch.partial || patch.truncated ? 'completed_with_warnings' : 'completed', { ...patch, completedAt: patch.completedAt || new Date().toISOString() }); }
  async fail(id, errorSummary, patch = {}) { return this.updateStatus(id, 'failed', { ...patch, errorSummary, completedAt: patch.completedAt || new Date().toISOString() }); }
  async list(filters = {}) { return (await super.list(filters)).sort((a, b) => new Date(b.startedAt || b.createdAt) - new Date(a.startedAt || a.createdAt)); }
}

export class MongoSearchPerformanceRecordRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.searchPerformanceRecords }); }
  async create(input) {
    const record = createSearchPerformanceRecord(input);
    const existing = await this.collection.findOne({ observationKey: record.observationKey });
    if (existing) return clean(existing);
    return super.create(record);
  }
  async createMany(items = []) { const created = []; for (const item of items) created.push(await this.create(item)); return created; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async list(filters = {}) {
    const query = scopedFilter(filters);
    if (filters.dateFrom || filters.dateTo) {
      query.date = {};
      if (filters.dateFrom) query.date.$gte = filters.dateFrom;
      if (filters.dateTo) query.date.$lte = filters.dateTo;
    }
    try { return (await this.collection.find(query).toArray()).map(clean).sort((a, b) => a.date.localeCompare(b.date)); } catch (error) { throw sanitizeMongoError(error); }
  }
}

export class MongoSearchPerformanceSignalRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.searchPerformanceSignals }); }
  async create(input) {
    const signal = createSearchPerformanceSignal(input);
    const stable = (value) => JSON.stringify(value || {}, Object.keys(value || {}).sort());
    const open = await this.list({ organizationId: signal.organizationId, projectId: signal.projectId, signalType: signal.signalType });
    const existing = open.find((item) => ['new', 'reviewing', 'accepted'].includes(item.status) && item.query === signal.query && item.keywordId === signal.keywordId && item.projectPageId === signal.projectPageId && item.periodStart === signal.periodStart && item.periodEnd === signal.periodEnd && stable(item.evidence?.context || item.evidence) === stable(signal.evidence?.context || signal.evidence));
    if (existing) return existing;
    return super.create(signal);
  }
  async createMany(items = []) { const created = []; for (const item of items) created.push(await this.create(item)); return created; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status }); }
}

export class MongoSeoChangeRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.seoChanges }); }
  async create(input) { return super.create(createSeoChange(input)); }
  async createMany(items = []) { const created = []; for (const item of items) created.push(await this.create(item)); return created; }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async countForProject({ organizationId, projectId } = {}) { return this.count({ organizationId, projectId }); }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listForEntity({ organizationId, projectId, entityType, entityId, limit = 100 } = {}) {
    const items = await this.collection.find({ organizationId, projectId, affectedEntities: { $elemMatch: { entityType, entityId } } }).limit(limit).toArray();
    return items.map(clean);
  }
  async listForChangeSet(changeSetId, filters = {}) { return (await this.list({ ...filters, changeSetId })).slice(0, filters.limit || 100); }
  async listWithinTimeRange(filters = {}) {
    const query = scopedFilter(filters);
    if (filters.dateFrom || filters.dateTo) {
      query.$or = [{ appliedAt: {} }, { recordedAt: {} }];
      if (filters.dateFrom) { query.$or[0].appliedAt.$gte = filters.dateFrom; query.$or[1].recordedAt.$gte = filters.dateFrom; }
      if (filters.dateTo) { query.$or[0].appliedAt.$lte = filters.dateTo; query.$or[1].recordedAt.$lte = filters.dateTo; }
    }
    return (await this.collection.find(query).limit(filters.limit || 100).toArray()).map(clean);
  }
  async updateStatus(id, status, patch = {}) { const current = await this.findById(id); if (!current) return null; if (!canTransitionChange(current.status, status)) throw new Error(`Invalid SEO change transition: ${current.status} -> ${status}`); return this.update(id, { ...patch, status }); }
  async linkRevertedBy(id, revertedByChangeId) { return this.update(id, { revertedByChangeId }); }
}

export class MongoSeoChangeSetRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.seoChangeSets }); }
  async create(input) { return super.create(createSeoChangeSet(input)); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async countForProject({ organizationId, projectId } = {}) { return this.count({ organizationId, projectId }); }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listWithinTimeRange(filters = {}) { return (await this.list({ organizationId: filters.organizationId, projectId: filters.projectId, status: filters.status })).filter((item) => (!filters.dateFrom || (item.appliedAt || item.createdAt) >= filters.dateFrom) && (!filters.dateTo || (item.appliedAt || item.createdAt) <= filters.dateTo)).slice(0, filters.limit || 100); }
  async updateStatus(id, status, patch = {}) { const current = await this.findById(id); if (!current) return null; if (!canTransitionChange(current.status, status)) throw new Error(`Invalid SEO change set transition: ${current.status} -> ${status}`); return this.update(id, { ...patch, status }); }
}

export class MongoSeoImpactObservationRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.seoImpactObservations }); }
  async create(input) { const observation = createSeoImpactObservation(input); const existing = await this.collection.findOne({ dedupeKey: observation.dedupeKey }); if (existing) return clean(existing); return super.create(observation); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async countForProject({ organizationId, projectId } = {}) { return this.count({ organizationId, projectId }); }
  async findEquivalent(input = {}) { const observation = createSeoImpactObservation(input); return clean(await this.collection.findOne({ dedupeKey: observation.dedupeKey })); }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listForChange(changeId, filters = {}) { return (await this.list({ ...filters, changeId })).slice(0, filters.limit || 100); }
  async listForEntity({ organizationId, projectId, entityType, entityId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, affectedEntityType: entityType, affectedEntityId: entityId })).slice(0, limit); }
  async listWithinTimeRange(filters = {}) { return (await this.list({ organizationId: filters.organizationId, projectId: filters.projectId, status: filters.status })).filter((item) => (!filters.dateFrom || (item.observedAt || item.createdAt) >= filters.dateFrom) && (!filters.dateTo || (item.observedAt || item.createdAt) <= filters.dateTo)).slice(0, filters.limit || 100); }
  async updateStatus(id, status, patch = {}) { const current = await this.findById(id); if (!current) return null; if (!canTransitionImpactObservation(current.status, status)) throw new Error(`Invalid impact observation transition: ${current.status} -> ${status}`); return this.update(id, { ...patch, status }); }
}

export class MongoSeoLearningEvidenceRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.seoLearningEvidence }); }
  async create(input) { const evidence = createSeoLearningEvidence(input); const existing = await this.collection.findOne({ dedupeKey: evidence.dedupeKey }); if (existing) return clean(existing); return super.create(evidence); }
  async createMany(items = []) { const created = []; for (const item of items) created.push(await this.create(item)); return created; }
  async findEquivalent(input) { const evidence = createSeoLearningEvidence(input); return clean(await this.collection.findOne({ dedupeKey: evidence.dedupeKey })); }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listForSubject({ organizationId, projectId, subjectType, subjectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, subjectType, subjectId })).slice(0, limit); }
  async listForChangeType({ organizationId, projectId, changeType, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, changeType })).slice(0, limit); }
  async listWithinTimeRange(filters = {}) { return (await this.list({ organizationId: filters.organizationId, projectId: filters.projectId, evidenceType: filters.evidenceType })).filter((item) => (!filters.dateFrom || item.observedAt >= filters.dateFrom) && (!filters.dateTo || item.observedAt <= filters.dateTo)).slice(0, filters.limit || 100); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoSeoLearningPatternRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.seoLearningPatterns }); }
  async create(input) { const pattern = createSeoLearningPattern(input); const existing = await this.collection.findOne({ organizationId: pattern.organizationId, projectId: pattern.projectId, patternType: pattern.patternType, patternKey: pattern.patternKey }); if (existing) return clean(existing); return super.create(pattern); }
  async findEquivalent(input) { const pattern = createSeoLearningPattern(input); return clean(await this.collection.findOne({ organizationId: pattern.organizationId, projectId: pattern.projectId, patternType: pattern.patternType, patternKey: pattern.patternKey })); }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listByPatternType({ organizationId, projectId, patternType, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, patternType })).slice(0, limit); }
  async listByEvidenceStrength({ organizationId, projectId, evidenceStrength, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, evidenceStrength })).slice(0, limit); }
  async recalculate(id, changes = {}) { return this.update(id, changes); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoSeoOptimizationCandidateRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.seoOptimizationCandidates }); }
  async create(input) { const candidate = createSeoOptimizationCandidate(input); const existing = (await this.list({ organizationId: candidate.organizationId, projectId: candidate.projectId })).find((item) => item.dedupeKey === candidate.dedupeKey && ['new', 'reviewing', 'accepted'].includes(item.status)); if (existing) return existing; return super.create(candidate); }
  async createMany(items = []) { const created = []; for (const item of items) created.push(await this.create(item)); return created; }
  async findEquivalent(input) { const candidate = createSeoOptimizationCandidate(input); return clean(await this.collection.findOne({ dedupeKey: candidate.dedupeKey })); }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listByStatus({ organizationId, projectId, status, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, status })).slice(0, limit); }
  async listByType({ organizationId, projectId, candidateType, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, candidateType })).slice(0, limit); }
  async updateStatus(id, status, patch = {}) { const current = await this.findById(id); if (!current) return null; if (!canTransitionCandidate(current.status, status)) throw new Error(`Invalid optimization candidate transition: ${current.status} -> ${status}`); return this.update(id, { ...patch, status }); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoUnifiedSeoOpportunityRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.unifiedSeoOpportunities }); }
  async create(input) {
    const opportunity = createUnifiedSeoOpportunity(input);
    const existing = await this.findByFingerprint(opportunity);
    if (existing) return this.refresh(existing.id, opportunity);
    return super.create(opportunity);
  }
  async refresh(id, input = {}) {
    const current = await this.findById(id);
    if (!current) return null;
    return this.update(id, {
      sourceReferences: mergeRefs(current.sourceReferences, input.sourceReferences),
      evidenceReferences: mergeRefs(current.evidenceReferences, input.evidenceReferences),
      entityReferences: mergeRefs(current.entityReferences, input.entityReferences),
      priorityDimensions: input.priorityDimensions || current.priorityDimensions,
      freshness: input.freshness || current.freshness,
      metadata: { ...(current.metadata || {}), ...(input.metadata || {}), refreshedAt: new Date().toISOString() }
    });
  }
  async findByFingerprint({ organizationId, projectId, fingerprint }) { return clean(await this.collection.findOne({ organizationId, projectId, fingerprint })); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoOpportunityRelationshipRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.opportunityRelationships }); }
  async create(input) {
    const relationship = createOpportunityRelationship(input);
    const existing = await this.collection.findOne({ organizationId: relationship.organizationId, projectId: relationship.projectId, fromOpportunityId: relationship.fromOpportunityId, toOpportunityId: relationship.toOpportunityId, relationshipType: relationship.relationshipType });
    if (existing) return clean(existing);
    return super.create(relationship);
  }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoSeoStrategyPlanRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.seoStrategyPlans }); }
  async create(input) { return super.create(createSeoStrategyPlan(input)); }
  async findCurrent({ organizationId, projectId, strategyType = 'project_strategy' } = {}) { const plans = await this.list({ organizationId, projectId, strategyType }); return plans.sort((a, b) => new Date(b.generatedAt) - new Date(a.generatedAt)).find((item) => !['superseded', 'expired', 'rejected'].includes(item.status)) || null; }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoStrategicRecommendationRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.strategyRecommendations }); }
  async create(input) { return super.create(createStrategicRecommendation(input)); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoStrategyConstraintRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.strategyConstraints }); }
  async create(input) { return super.create(createStrategyConstraint(input)); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoStrategyReviewRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.strategyReviews }); }
  async create(input) { return super.create(createStrategyReview(input)); }
  async count(filters = {}) { return (await this.list(filters)).length; }
}

export class MongoSeoDecisionRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.seoDecisions }); }
  async create(input) { return super.create(createSeoDecision(input)); }
  async findByProposalFingerprint({ organizationId, projectId, proposalFingerprint }) {
    const decisions = await this.list({ organizationId, projectId });
    return decisions.find((decision) => decision.metadata?.proposalFingerprint === proposalFingerprint && !['rejected', 'cancelled', 'superseded'].includes(decision.status)) || null;
  }
  async update(id, patch = {}, { expectedRecordVersion } = {}) {
    const current = await this.findById(id);
    if (!current) throw new Error('orchestration_record_not_found');
    if (expectedRecordVersion !== undefined && Number(current.recordVersion || 0) !== Number(expectedRecordVersion)) throw new Error('concurrency_conflict');
    return super.update(id, createSeoDecision({ ...current, ...patch, id: current.id, recordVersion: patch.recordVersion ?? Number(current.recordVersion || 0) + 1 }));
  }
}

export class MongoActionCandidateRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.actionCandidates }); }
  async create(input) { return super.create(createActionCandidate(input)); }
  async findEquivalent({ organizationId, projectId, actionFingerprint }) {
    const actions = await this.list({ organizationId, projectId });
    return actions.find((action) => action.metadata?.actionFingerprint === actionFingerprint && !['cancelled', 'superseded'].includes(action.lifecycleState)) || null;
  }
  async listByDecision(decisionId, filters = {}) { return this.list({ ...filters, decisionId }); }
  async update(id, patch = {}, { expectedRecordVersion } = {}) {
    const current = await this.findById(id);
    if (!current) throw new Error('orchestration_record_not_found');
    if (expectedRecordVersion !== undefined && Number(current.recordVersion || 0) !== Number(expectedRecordVersion)) throw new Error('concurrency_conflict');
    return super.update(id, createActionCandidate({ ...current, ...patch, id: current.id, recordVersion: patch.recordVersion ?? Number(current.recordVersion || 0) + 1 }));
  }
}

export class MongoActionDependencyRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.actionDependencies }); }
  async create(input) { return super.create(createActionDependency(input)); }
}

export class MongoActionConflictRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.actionConflicts }); }
  async create(input) { return super.create(createActionConflict(input)); }
  async update(id, patch = {}) {
    const current = await this.findById(id);
    if (!current) throw new Error('orchestration_record_not_found');
    return super.update(id, createActionConflict({ ...current, ...patch, id: current.id }));
  }
}

export class MongoVerificationPlanRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.actionVerificationPlans }); }
  async create(input) { return super.create(createVerificationPlan(input)); }
}

export class MongoActionVerificationRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.actionVerifications }); }
  async create(input) {
    const verification = createActionVerification(input);
    const existing = await this.findByDedupeKey(verification);
    if (existing) return existing;
    return super.create(verification);
  }
  async findByDedupeKey({ organizationId, projectId, dedupeKey }) { return clean(await this.collection.findOne({ organizationId, projectId, dedupeKey })); }
}

export class MongoActionProgressionAssessmentRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.actionProgressionAssessments }); }
  async create(input) { return super.create(createProgressionAssessment(input)); }
}

function normalizeRunScope(value) {
  if (!value || typeof value !== 'object') return null;
  return {
    organizationId: value.organizationId || '',
    projectId: value.projectId || '',
    runId: value.runId || value.id || '',
    expectedRecordVersion: value.expectedRecordVersion,
    changes: value.changes
  };
}

function runScopeQuery(scope) {
  return {
    id: scope.runId,
    organizationId: scope.organizationId,
    projectId: scope.projectId
  };
}

function activeStatusesForRunType(runType) {
  return runType === 'seo_operations_control' ? ['pending', 'running'] : ['pending', 'running', 'waiting_approval'];
}

function scopedAttemptQuery(scope = {}) {
  if (!scope.attemptId || !scope.organizationId || !scope.projectId) throw new Error('execution_attempt_scope_required');
  return {
    attemptId: scope.attemptId,
    organizationId: scope.organizationId,
    projectId: scope.projectId
  };
}

function scopedAttemptLogicalQuery(scope = {}) {
  if (!scope.logicalOperationId || !scope.organizationId || !scope.projectId) throw new Error('execution_attempt_logical_scope_required');
  return {
    logicalOperationId: scope.logicalOperationId,
    organizationId: scope.organizationId,
    projectId: scope.projectId
  };
}

function assertValidClaimRequest(claim = {}) {
  if (!claim.claimId || !claim.claimedBy) throw new Error('execution_attempt_claim_credentials_required');
  deriveLeaseDurationMs(claim);
}

function mergeExecutionAttemptEvidenceRefs(existing = [], incoming = []) {
  const byKey = new Map();
  for (const ref of [...normalizeEvidenceRefs(existing), ...normalizeEvidenceRefs(incoming)]) byKey.set(`${ref.evidenceType}:${ref.evidenceId}:${ref.providerId || ''}`, ref);
  return [...byKey.values()];
}

function deriveLeaseDurationMs(claim = {}) {
  let duration = Number(claim.leaseDurationMs);
  if (!Number.isFinite(duration) && claim.leaseExpiresAt && claim.claimedAt) {
    duration = new Date(claim.leaseExpiresAt).getTime() - new Date(claim.claimedAt).getTime();
  }
  if (!Number.isFinite(duration)) duration = DEFAULT_EXECUTION_ATTEMPT_LEASE_MS;
  if (duration <= 0) throw new Error('execution_attempt_lease_must_be_future');
  return Math.min(Math.ceil(duration), MAX_EXECUTION_ATTEMPT_LEASE_MS);
}

function serverLeaseDateExpression() {
  return { $dateFromString: { dateString: '$leaseExpiresAt' } };
}

function serverLeaseActiveExpression() {
  return { $gt: [serverLeaseDateExpression(), '$$NOW'] };
}

function serverLeaseExpiredExpression() {
  return { $lte: [serverLeaseDateExpression(), '$$NOW'] };
}

function serverNowIsoExpression() {
  return { $dateToString: { date: '$$NOW', format: '%Y-%m-%dT%H:%M:%S.%LZ', timezone: 'UTC' } };
}

function serverLeaseExpiresAtExpression(durationMs) {
  return {
    $dateToString: {
      date: { $dateAdd: { startDate: '$$NOW', unit: 'millisecond', amount: durationMs } },
      format: '%Y-%m-%dT%H:%M:%S.%LZ',
      timezone: 'UTC'
    }
  };
}

function sanitizeExecutionAttemptAtomicError(error) {
  if (isMongoServerTimeCapabilityError(error)) throw new Error('execution_attempt_atomic_server_time_unavailable');
  throw sanitizeMongoError(error);
}

function isMongoServerTimeCapabilityError(error) {
  const message = String(error?.message || '');
  return /\$expr|\$\$NOW|\$dateAdd|\$dateFromString|\$dateToString|aggregation pipeline|Unrecognized expression|InvalidPipelineOperator|Use of undefined variable/i.test(message);
}

function isOperationalActiveRunDuplicateKey(error, attemptedRun) {
  if (error?.code !== 11000) return false;
  if (attemptedRun?.runType !== 'seo_operations_control') return false;
  if (!activeStatusesForRunType(attemptedRun.runType).includes(attemptedRun.status)) return false;
  const keyPattern = error.keyPattern || {};
  const expectedKeys = ['organizationId', 'projectId', 'runType', 'scopeKey'];
  return Object.keys(keyPattern).length === expectedKeys.length && expectedKeys.every((key) => keyPattern[key] === 1);
}

function mergeRefs(existing = [], incoming = []) {
  const byKey = new Map();
  for (const ref of [...(existing || []), ...(incoming || [])]) byKey.set(`${ref.entityType}:${ref.entityId}:${ref.relationship || ''}:${ref.sourceDomain || ref.sourceType || ''}`, ref);
  return [...byKey.values()];
}

export function createMongoRepositories(database) {
  const options = { database };
  return {
    projects: new MongoProjectRepository(options),
    prospects: new MongoProspectRepository(options),
    tasks: new MongoTaskRepository(options),
    approvals: new MongoApprovalRepository(options),
    executions: new MongoExecutionRepository(options),
    executionAttempts: new MongoExecutionAttemptRepository(options),
    operationalRuns: new MongoOperationalRunRepository(options)
    ,organizations: new MongoOrganizationRepository(options)
    ,users: new MongoUserRepository(options)
    ,organizationMemberships: new MongoOrganizationMembershipRepository(options)
    ,externalIdentities: new MongoExternalIdentityRepository(options)
    ,auditEvents: new MongoAuditEventRepository(options)
    ,jobs: new MongoJobRepository(options)
    ,domainEvents: new MongoDomainEventRepository(options)
    ,notifications: new MongoNotificationRepository(options)
    ,notificationPreferences: new MongoNotificationPreferenceRepository(options)
    ,reportSnapshots: new MongoReportSnapshotRepository(options)
    ,searchMarkets: new MongoSearchMarketRepository(options)
    ,seoKeywords: new MongoSeoKeywordRepository(options)
    ,projectPages: new MongoProjectPageRepository(options)
    ,seoCompetitors: new MongoSeoCompetitorRepository(options)
    ,serpSnapshots: new MongoSerpSnapshotRepository(options)
    ,keywordMetrics: new MongoKeywordMetricsRepository(options)
    ,technicalPageSnapshots: new MongoTechnicalPageSnapshotRepository(options)
    ,technicalSeoIssues: new MongoTechnicalSeoIssueRepository(options)
    ,technicalCrawlRuns: new MongoTechnicalCrawlRunRepository(options)
    ,projectInternalLinks: new MongoProjectInternalLinkRepository(options)
    ,siteDiscoveryRuns: new MongoSiteDiscoveryRunRepository(options)
    ,discoveredUrls: new MongoDiscoveredUrlRepository(options)
    ,sitemapSources: new MongoSitemapSourceRepository(options)
    ,robotsSnapshots: new MongoRobotsSnapshotRepository(options)
    ,siteCrawlRuns: new MongoSiteCrawlRunRepository(options)
    ,contentItems: new MongoContentItemRepository(options)
    ,contentAnalysisSnapshots: new MongoContentAnalysisSnapshotRepository(options)
    ,contentOpportunities: new MongoContentOpportunityRepository(options)
    ,contentBriefs: new MongoContentBriefRepository(options)
    ,searchPerformanceSources: new MongoSearchPerformanceSourceRepository(options)
    ,performanceSyncRuns: new MongoPerformanceSyncRunRepository(options)
    ,searchPerformanceRecords: new MongoSearchPerformanceRecordRepository(options)
    ,searchPerformanceSignals: new MongoSearchPerformanceSignalRepository(options)
    ,seoChanges: new MongoSeoChangeRepository(options)
    ,seoChangeSets: new MongoSeoChangeSetRepository(options)
    ,seoImpactObservations: new MongoSeoImpactObservationRepository(options)
    ,seoLearningEvidence: new MongoSeoLearningEvidenceRepository(options)
    ,seoLearningPatterns: new MongoSeoLearningPatternRepository(options)
    ,seoOptimizationCandidates: new MongoSeoOptimizationCandidateRepository(options)
    ,unifiedSeoOpportunities: new MongoUnifiedSeoOpportunityRepository(options)
    ,opportunityRelationships: new MongoOpportunityRelationshipRepository(options)
    ,seoStrategyPlans: new MongoSeoStrategyPlanRepository(options)
    ,strategyRecommendations: new MongoStrategicRecommendationRepository(options)
    ,strategyConstraints: new MongoStrategyConstraintRepository(options)
    ,strategyReviews: new MongoStrategyReviewRepository(options)
    ,seoDecisions: new MongoSeoDecisionRepository(options)
    ,actionCandidates: new MongoActionCandidateRepository(options)
    ,actionDependencies: new MongoActionDependencyRepository(options)
    ,actionConflicts: new MongoActionConflictRepository(options)
    ,actionVerificationPlans: new MongoVerificationPlanRepository(options)
    ,actionVerifications: new MongoActionVerificationRepository(options)
    ,actionProgressionAssessments: new MongoActionProgressionAssessmentRepository(options)
  };
}

export const MONGO_COLLECTIONS = COLLECTIONS;
