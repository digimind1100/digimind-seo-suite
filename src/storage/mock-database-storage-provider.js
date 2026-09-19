import { StorageProvider } from './storage-provider.js';
import { createTechnicalSeoIssue } from '../models/technical-seo.js';
import { createContentAnalysisSnapshot, createContentBrief, createContentItem, createContentOpportunity } from '../models/content-seo.js';
import { createPerformanceSyncRun, createSearchPerformanceRecord, createSearchPerformanceSignal, createSearchPerformanceSource } from '../models/search-performance.js';
import { canTransitionChange, canTransitionImpactObservation, createSeoChange, createSeoChangeSet, createSeoImpactObservation } from '../models/seo-impact.js';
import { canTransitionCandidate, createSeoLearningEvidence, createSeoLearningPattern, createSeoOptimizationCandidate } from '../models/learning.js';

class MemoryRepository {
  constructor() { this.records = new Map(); }
  async create(entity) { this.records.set(entity.id, structuredClone(entity)); return structuredClone(entity); }
  async findById(id) { return structuredClone(this.records.get(id) || null); }
  async list(filters = {}) { return [...this.records.values()].filter((record) => Object.entries(filters).every(([key, value]) => value == null || value === '' || record[key] === value)).map((record) => structuredClone(record)); }
  async update(id, changes) { const record = this.records.get(id); if (!record) return null; const updated = { ...record, ...structuredClone(changes) }; this.records.set(id, updated); return structuredClone(updated); }
  async createProject(entity) { return this.create(entity); }
  async listProjects(filters = {}) { return this.list(filters); }
  async findByDomain(domainOrFilters) {
    if (typeof domainOrFilters === 'string') {
      return [...this.records.values()].find((record) => record.domain === domainOrFilters) || null;
    }
    const { organizationId, projectId, normalizedDomain } = domainOrFilters || {};
    return [...this.records.values()].find((record) => record.organizationId === organizationId && record.projectId === projectId && record.normalizedDomain === normalizedDomain) || null;
  }
  async createProspect(entity) { return this.create(entity); }
  async listProspects(filters = {}) { return this.list(filters); }
  async createTask(entity) { return this.create(entity); }
  async listTasks(filters = {}) { return this.list(filters); }
  async findByProjectAndTitle(projectId, title) { return [...this.records.values()].find((record) => record.projectId === projectId && record.title === title) || null; }
  async updateStatus(id, expectedOrStatus, newStatus, patch = {}) {
    if (newStatus === undefined) return this.update(id, { status: expectedOrStatus });
    const record = await this.findById(id);
    if (!record || (expectedOrStatus && record.status !== expectedOrStatus)) return null;
    return this.update(id, { ...patch, status: newStatus });
  }
  async updatePriority(id, priority) { return this.update(id, { priority }); }
  async updateTargetPage(id, targetPageId) { return this.update(id, { targetPageId }); }
  async updatePrimaryKeyword(id, primaryKeywordId) { return this.update(id, { primaryKeywordId }); }
  async updateKeywords(id, { primaryKeywordId = '', secondaryKeywordIds = [], searchIntent = undefined } = {}) { return this.update(id, { primaryKeywordId, secondaryKeywordIds, ...(searchIntent ? { searchIntent } : {}), updatedAt: new Date().toISOString() }); }
  async updatePage(id, projectPageId) { return this.update(id, { projectPageId, updatedAt: new Date().toISOString() }); }
  async updateReviewTimestamp(id, lastReviewedAt = new Date().toISOString()) { return this.update(id, { lastReviewedAt, updatedAt: new Date().toISOString() }); }
  async updateProjectStatus(domain, status) { const record = await this.findByDomain(domain); return record ? this.update(record.id, { status }) : null; }
  async updateProspectStatus(domain, status) { const record = await this.findByDomain(domain); return record ? this.update(record.id, { status }) : null; }
  async findByTaskId(taskId) { return this.list({ taskId }); }
  async findLatestByProject(projectId) { const records = await this.list({ projectId }); return records.at(-1) || null; }
  async findBySlug(slug) { return [...this.records.values()].find((record) => record.slug === slug) || null; }
  async findByEmail(email) { return [...this.records.values()].find((record) => record.email === email) || null; }
  async findByOrganizationAndUser(organizationId, userId) { return [...this.records.values()].find((record) => record.organizationId === organizationId && record.userId === userId && record.status !== 'removed') || null; }
  async findByProviderUserId(provider, providerUserId) { return [...this.records.values()].find((record) => record.provider === provider && record.providerUserId === providerUserId) || null; }
  async findByUserId(userId) { return this.list({ userId }); }
  async findByNormalizedKeyword({ organizationId, projectId, marketId, normalizedKeyword }) { return [...this.records.values()].find((record) => record.organizationId === organizationId && record.projectId === projectId && record.marketId === marketId && record.normalizedKeyword === normalizedKeyword) || null; }
  async findByUrl({ organizationId, projectId, normalizedUrl }) { return [...this.records.values()].find((record) => record.organizationId === organizationId && record.projectId === projectId && record.normalizedUrl === normalizedUrl) || null; }
  async listForKeyword(keywordId, filters = {}) { return this.list({ ...filters, keywordId }); }
  async getLatestForKeyword(keywordId) { const records = await this.listForKeyword(keywordId); return records.sort((a, b) => new Date(b.capturedAt || b.createdAt) - new Date(a.capturedAt || a.createdAt))[0] || null; }
  async getLatestForPage(projectPageId, filters = {}) { const records = await this.listForPage(projectPageId, filters); return records.sort((a, b) => new Date(b.capturedAt || b.createdAt) - new Date(a.capturedAt || a.createdAt))[0] || null; }
  async listForPage(projectPageId, filters = {}) { return this.list({ ...filters, projectPageId }); }
  async listForContent(contentItemId, filters = {}) { return this.list({ ...filters, contentItemId }); }
  async getLatestForContent(contentItemId, filters = {}) { const records = await this.listForContent(contentItemId, filters); return records.sort((a, b) => new Date(b.capturedAt || b.createdAt) - new Date(a.capturedAt || a.createdAt))[0] || null; }
  async append(entity) { return this.create(entity); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async claimJob(id, claim) { const record = await this.findById(id); if (!record || ['completed', 'failed', 'cancelled'].includes(record.status)) return null; if (record.claim?.claimedBy && new Date(record.claim.claimExpiresAt) > new Date(claim.claimedAt) && record.claim.claimedBy !== claim.claimedBy) return null; return this.update(id, { status: 'running', claim, attemptNumber: Number(record.attemptNumber || 0) + 1 }); }
  async releaseClaim(id) { return this.update(id, { claim: null }); }
  async findReadyJobs(filters = {}) { return (await this.list({ ...filters, status: 'ready' })).filter((job) => !job.availableAt || new Date(job.availableAt) <= new Date(filters.now || new Date())); }
  async findDueScheduledJobs(filters = {}) { return (await this.list(filters)).filter((job) => (job.status === 'scheduled' && job.scheduledFor && new Date(job.scheduledFor) <= new Date(filters.now || new Date())) || (job.status === 'waiting_retry' && job.availableAt && new Date(job.availableAt) <= new Date(filters.now || new Date()))); }
  async updateSummary(id, summary = {}) { return this.update(id, summary); }
  async resolve(id, patch = {}) { return this.update(id, { ...patch, status: 'resolved', resolvedAt: patch.resolvedAt || new Date().toISOString() }); }
}

class MemorySearchPerformanceSourceRepository extends MemoryRepository {
  async create(input) {
    const source = createSearchPerformanceSource(input);
    const existing = [...this.records.values()].find((item) => item.organizationId === source.organizationId && item.projectId === source.projectId && item.provider === source.provider && item.externalPropertyId === source.externalPropertyId);
    if (existing) return structuredClone(existing);
    return super.create(source);
  }
  async findForProject({ organizationId, projectId, provider }) { return [...this.records.values()].find((item) => item.organizationId === organizationId && item.projectId === projectId && (!provider || item.provider === provider)) || null; }
  async updateSyncState(id, state = {}) { return this.update(id, { ...state, updatedAt: new Date().toISOString() }); }
}

class MemoryPerformanceSyncRunRepository extends MemoryRepository {
  async create(input) { return super.create(createPerformanceSyncRun(input)); }
  async complete(id, patch = {}) { return this.updateStatus(id, patch.partial || patch.truncated ? 'completed_with_warnings' : 'completed', { ...patch, completedAt: patch.completedAt || new Date().toISOString() }); }
  async fail(id, errorSummary, patch = {}) { return this.updateStatus(id, 'failed', { ...patch, errorSummary, completedAt: patch.completedAt || new Date().toISOString() }); }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status, updatedAt: patch.updatedAt || new Date().toISOString() }); }
}

class MemorySearchPerformanceRecordRepository extends MemoryRepository {
  async create(input) {
    const record = createSearchPerformanceRecord(input);
    const existing = [...this.records.values()].find((item) => item.observationKey === record.observationKey);
    if (existing) return structuredClone(existing);
    return super.create(record);
  }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async list(filters = {}) {
    const { dateFrom, dateTo, ...direct } = filters;
    return (await super.list(direct)).filter((item) => (!dateFrom || item.date >= dateFrom) && (!dateTo || item.date <= dateTo));
  }
}

class MemorySearchPerformanceSignalRepository extends MemoryRepository {
  async create(input) {
    const signal = createSearchPerformanceSignal(input);
    const stable = (value) => JSON.stringify(value || {}, Object.keys(value || {}).sort());
    const existing = [...this.records.values()].find((item) => item.organizationId === signal.organizationId && item.projectId === signal.projectId && item.signalType === signal.signalType && ['new', 'reviewing', 'accepted'].includes(item.status) && item.query === signal.query && item.keywordId === signal.keywordId && item.projectPageId === signal.projectPageId && item.periodStart === signal.periodStart && item.periodEnd === signal.periodEnd && stable(item.evidence?.context || item.evidence) === stable(signal.evidence?.context || signal.evidence));
    if (existing) return structuredClone(existing);
    return super.create(signal);
  }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status, updatedAt: patch.updatedAt || new Date().toISOString() }); }
}

class MemoryContentItemRepository extends MemoryRepository {
  async create(input) {
    const item = createContentItem(input);
    const duplicate = [...this.records.values()].find((existing) => existing.organizationId === item.organizationId && existing.projectId === item.projectId && existing.status !== 'archived' && ((item.slug && existing.slug === item.slug) || (item.projectPageId && existing.projectPageId === item.projectPageId)));
    if (duplicate) throw new Error('Duplicate content SEO record.');
    return super.create(item);
  }
}

class MemoryContentAnalysisSnapshotRepository extends MemoryRepository {
  async create(input) { return super.create(createContentAnalysisSnapshot(input)); }
  async list(filters = {}) { return (await super.list(filters)).sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt)); }
}

class MemoryContentOpportunityRepository extends MemoryRepository {
  async create(input) {
    const opportunity = createContentOpportunity(input);
    const stable = (value) => JSON.stringify(value || {}, Object.keys(value || {}).sort());
    const existing = [...this.records.values()].find((item) => item.organizationId === opportunity.organizationId
      && item.projectId === opportunity.projectId
      && item.opportunityType === opportunity.opportunityType
      && ['new', 'reviewing', 'accepted'].includes(item.status)
      && item.keywordId === opportunity.keywordId
      && item.contentItemId === opportunity.contentItemId
      && item.projectPageId === opportunity.projectPageId
      && item.competitorId === opportunity.competitorId
      && stable(item.evidence?.context || item.evidence) === stable(opportunity.evidence?.context || opportunity.evidence));
    if (existing) return structuredClone(existing);
    return super.create(opportunity);
  }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status, updatedAt: patch.updatedAt || new Date().toISOString() }); }
}

class MemoryContentBriefRepository extends MemoryRepository {
  async create(input) { return super.create(createContentBrief(input)); }
  async updateStatus(id, status, patch = {}) { return this.update(id, { ...patch, status, updatedAt: patch.updatedAt || new Date().toISOString() }); }
}

class MemorySeoChangeRepository extends MemoryRepository {
  async create(input) { return super.create(createSeoChange(input)); }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listForEntity({ organizationId, projectId, entityType, entityId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).filter((item) => item.affectedEntities.some((entity) => entity.entityType === entityType && entity.entityId === entityId)).slice(0, limit); }
  async listForChangeSet(changeSetId, filters = {}) { return (await this.list({ ...filters, changeSetId })).slice(0, filters.limit || 100); }
  async listWithinTimeRange(filters = {}) { return (await this.list({ organizationId: filters.organizationId, projectId: filters.projectId, changeType: filters.changeType, status: filters.status })).filter((item) => (!filters.dateFrom || (item.appliedAt || item.recordedAt) >= filters.dateFrom) && (!filters.dateTo || (item.appliedAt || item.recordedAt) <= filters.dateTo)).slice(0, filters.limit || 100); }
  async updateStatus(id, status, patch = {}) { const current = await this.findById(id); if (!current) return null; if (!canTransitionChange(current.status, status)) throw new Error(`Invalid SEO change transition: ${current.status} -> ${status}`); return this.update(id, { ...patch, status, updatedAt: patch.updatedAt || new Date().toISOString() }); }
  async linkRevertedBy(id, revertedByChangeId) { return this.update(id, { revertedByChangeId, updatedAt: new Date().toISOString() }); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
}

class MemorySeoChangeSetRepository extends MemoryRepository {
  async create(input) { return super.create(createSeoChangeSet(input)); }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listWithinTimeRange(filters = {}) { return (await this.list({ organizationId: filters.organizationId, projectId: filters.projectId, status: filters.status })).filter((item) => (!filters.dateFrom || (item.appliedAt || item.createdAt) >= filters.dateFrom) && (!filters.dateTo || (item.appliedAt || item.createdAt) <= filters.dateTo)).slice(0, filters.limit || 100); }
  async updateStatus(id, status, patch = {}) { const current = await this.findById(id); if (!current) return null; if (!canTransitionChange(current.status, status)) throw new Error(`Invalid SEO change set transition: ${current.status} -> ${status}`); return this.update(id, { ...patch, status, updatedAt: patch.updatedAt || new Date().toISOString() }); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
}

class MemorySeoImpactObservationRepository extends MemoryRepository {
  async create(input) { const observation = createSeoImpactObservation(input); const existing = [...this.records.values()].find((item) => item.dedupeKey === observation.dedupeKey); if (existing) return structuredClone(existing); return super.create(observation); }
  async findEquivalent(input = {}) { const observation = createSeoImpactObservation(input); return [...this.records.values()].find((item) => item.dedupeKey === observation.dedupeKey) || null; }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listForChange(changeId, filters = {}) { return (await this.list({ ...filters, changeId })).slice(0, filters.limit || 100); }
  async listForEntity({ organizationId, projectId, entityType, entityId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, affectedEntityType: entityType, affectedEntityId: entityId })).slice(0, limit); }
  async listWithinTimeRange(filters = {}) { return (await this.list({ organizationId: filters.organizationId, projectId: filters.projectId, status: filters.status })).filter((item) => (!filters.dateFrom || (item.observedAt || item.createdAt) >= filters.dateFrom) && (!filters.dateTo || (item.observedAt || item.createdAt) <= filters.dateTo)).slice(0, filters.limit || 100); }
  async updateStatus(id, status, patch = {}) { const current = await this.findById(id); if (!current) return null; if (!canTransitionImpactObservation(current.status, status)) throw new Error(`Invalid impact observation transition: ${current.status} -> ${status}`); return this.update(id, { ...patch, status, updatedAt: patch.updatedAt || new Date().toISOString() }); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
}

class MemorySeoLearningEvidenceRepository extends MemoryRepository {
  async create(input) { const evidence = createSeoLearningEvidence(input); const existing = [...this.records.values()].find((item) => item.dedupeKey === evidence.dedupeKey); if (existing) return structuredClone(existing); return super.create(evidence); }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async findEquivalent(input) { const evidence = createSeoLearningEvidence(input); return [...this.records.values()].find((item) => item.dedupeKey === evidence.dedupeKey) || null; }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listForSubject({ organizationId, projectId, subjectType, subjectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, subjectType, subjectId })).slice(0, limit); }
  async listForChangeType({ organizationId, projectId, changeType, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, changeType })).slice(0, limit); }
  async listWithinTimeRange(filters = {}) { return (await this.list({ organizationId: filters.organizationId, projectId: filters.projectId, evidenceType: filters.evidenceType })).filter((item) => (!filters.dateFrom || item.observedAt >= filters.dateFrom) && (!filters.dateTo || item.observedAt <= filters.dateTo)).slice(0, filters.limit || 100); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
}

class MemorySeoLearningPatternRepository extends MemoryRepository {
  async create(input) { const pattern = createSeoLearningPattern(input); const existing = [...this.records.values()].find((item) => item.organizationId === pattern.organizationId && item.projectId === pattern.projectId && item.patternType === pattern.patternType && item.patternKey === pattern.patternKey); if (existing) return structuredClone(existing); return super.create(pattern); }
  async findEquivalent(input) { const pattern = createSeoLearningPattern(input); return [...this.records.values()].find((item) => item.organizationId === pattern.organizationId && item.projectId === pattern.projectId && item.patternType === pattern.patternType && item.patternKey === pattern.patternKey) || null; }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listByPatternType({ organizationId, projectId, patternType, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, patternType })).slice(0, limit); }
  async listByEvidenceStrength({ organizationId, projectId, evidenceStrength, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, evidenceStrength })).slice(0, limit); }
  async recalculate(id, changes = {}) { return this.update(id, { ...changes, updatedAt: changes.updatedAt || new Date().toISOString() }); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
}

class MemorySeoOptimizationCandidateRepository extends MemoryRepository {
  async create(input) { const candidate = createSeoOptimizationCandidate(input); const existing = [...this.records.values()].find((item) => item.dedupeKey === candidate.dedupeKey && ['new', 'reviewing', 'accepted'].includes(item.status)); if (existing) return structuredClone(existing); return super.create(candidate); }
  async createMany(inputs = []) { const created = []; for (const input of inputs) created.push(await this.create(input)); return created; }
  async findEquivalent(input) { const candidate = createSeoOptimizationCandidate(input); return [...this.records.values()].find((item) => item.dedupeKey === candidate.dedupeKey) || null; }
  async listForProject({ organizationId, projectId, limit = 100 } = {}) { return (await this.list({ organizationId, projectId })).slice(0, limit); }
  async listByStatus({ organizationId, projectId, status, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, status })).slice(0, limit); }
  async listByType({ organizationId, projectId, candidateType, limit = 100 } = {}) { return (await this.list({ organizationId, projectId, candidateType })).slice(0, limit); }
  async updateStatus(id, status, patch = {}) { const current = await this.findById(id); if (!current) return null; if (!canTransitionCandidate(current.status, status)) throw new Error(`Invalid optimization candidate transition: ${current.status} -> ${status}`); return this.update(id, { ...patch, status, updatedAt: patch.updatedAt || new Date().toISOString() }); }
  async countForProject({ organizationId, projectId } = {}) { return (await this.list({ organizationId, projectId })).length; }
}

class MemoryTechnicalSeoIssueRepository extends MemoryRepository {
  async create(input) {
    const issue = createTechnicalSeoIssue(input);
    const existing = (await this.list({ organizationId: issue.organizationId, projectId: issue.projectId, projectPageId: issue.projectPageId, snapshotId: issue.snapshotId, issueCode: issue.issueCode, status: 'open' }))[0];
    if (existing) return existing;
    return super.create(issue);
  }

  async createMany(inputs = []) {
    const created = [];
    for (const input of inputs) created.push(await this.create(input));
    return created;
  }

  async updateStatus(id, status, patch = {}) {
    return this.update(id, { ...patch, status, updatedAt: patch.updatedAt || new Date().toISOString() });
  }

  async resolve(id, patch = {}) {
    return this.updateStatus(id, 'resolved', { ...patch, resolvedAt: patch.resolvedAt || new Date().toISOString() });
  }
}

export class MockDatabaseStorageProvider extends StorageProvider {
  constructor() { super({ name: 'mock-database' }); this.repositories = new Map(); }
  getRepository(name) {
    if (!this.repositories.has(name)) {
      const repository = name === 'technicalSeoIssues' ? new MemoryTechnicalSeoIssueRepository()
        : name === 'contentItems' ? new MemoryContentItemRepository()
        : name === 'contentAnalysisSnapshots' ? new MemoryContentAnalysisSnapshotRepository()
        : name === 'contentOpportunities' ? new MemoryContentOpportunityRepository()
        : name === 'contentBriefs' ? new MemoryContentBriefRepository()
        : name === 'searchPerformanceSources' ? new MemorySearchPerformanceSourceRepository()
        : name === 'performanceSyncRuns' ? new MemoryPerformanceSyncRunRepository()
        : name === 'searchPerformanceRecords' ? new MemorySearchPerformanceRecordRepository()
        : name === 'searchPerformanceSignals' ? new MemorySearchPerformanceSignalRepository()
        : name === 'seoChanges' ? new MemorySeoChangeRepository()
        : name === 'seoChangeSets' ? new MemorySeoChangeSetRepository()
        : name === 'seoImpactObservations' ? new MemorySeoImpactObservationRepository()
        : name === 'seoLearningEvidence' ? new MemorySeoLearningEvidenceRepository()
        : name === 'seoLearningPatterns' ? new MemorySeoLearningPatternRepository()
        : name === 'seoOptimizationCandidates' ? new MemorySeoOptimizationCandidateRepository()
        : new MemoryRepository();
      this.repositories.set(name, repository);
    }
    return this.repositories.get(name);
  }
  getMetadata() { return { name: this.name, connected: this.connected, deterministic: true }; }
}
