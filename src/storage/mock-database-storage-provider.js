import { StorageProvider } from './storage-provider.js';

class MemoryRepository {
  constructor() { this.records = new Map(); }
  async create(entity) { this.records.set(entity.id, structuredClone(entity)); return structuredClone(entity); }
  async findById(id) { return structuredClone(this.records.get(id) || null); }
  async list(filters = {}) { return [...this.records.values()].filter((record) => Object.entries(filters).every(([key, value]) => value == null || value === '' || record[key] === value)).map((record) => structuredClone(record)); }
  async update(id, changes) { const record = this.records.get(id); if (!record) return null; const updated = { ...record, ...structuredClone(changes) }; this.records.set(id, updated); return structuredClone(updated); }
  async createProject(entity) { return this.create(entity); }
  async listProjects(filters = {}) { return this.list(filters); }
  async findByDomain(domain) { return [...this.records.values()].find((record) => record.domain === domain) || null; }
  async createProspect(entity) { return this.create(entity); }
  async listProspects(filters = {}) { return this.list(filters); }
  async createTask(entity) { return this.create(entity); }
  async listTasks(filters = {}) { return this.list(filters); }
  async findByProjectAndTitle(projectId, title) { return [...this.records.values()].find((record) => record.projectId === projectId && record.title === title) || null; }
  async updateStatus(id, status) { return this.update(id, { status }); }
  async updateProjectStatus(domain, status) { const record = await this.findByDomain(domain); return record ? this.update(record.id, { status }) : null; }
  async updateProspectStatus(domain, status) { const record = await this.findByDomain(domain); return record ? this.update(record.id, { status }) : null; }
  async findByTaskId(taskId) { return this.list({ taskId }); }
  async findLatestByProject(projectId) { const records = await this.list({ projectId }); return records.at(-1) || null; }
  async findBySlug(slug) { return [...this.records.values()].find((record) => record.slug === slug) || null; }
  async findByEmail(email) { return [...this.records.values()].find((record) => record.email === email) || null; }
  async findByOrganizationAndUser(organizationId, userId) { return [...this.records.values()].find((record) => record.organizationId === organizationId && record.userId === userId && record.status !== 'removed') || null; }
  async findByProviderUserId(provider, providerUserId) { return [...this.records.values()].find((record) => record.provider === provider && record.providerUserId === providerUserId) || null; }
  async findByUserId(userId) { return this.list({ userId }); }
  async append(entity) { return this.create(entity); }
  async count(filters = {}) { return (await this.list(filters)).length; }
  async updateStatus(id, expectedCurrentStatus, newStatus, patch = {}) { const record = await this.findById(id); if (!record || (expectedCurrentStatus && record.status !== expectedCurrentStatus)) return null; return this.update(id, { ...patch, status: newStatus }); }
  async claimJob(id, claim) { const record = await this.findById(id); if (!record || ['completed', 'failed', 'cancelled'].includes(record.status)) return null; if (record.claim?.claimedBy && new Date(record.claim.claimExpiresAt) > new Date(claim.claimedAt) && record.claim.claimedBy !== claim.claimedBy) return null; return this.update(id, { status: 'running', claim, attemptNumber: Number(record.attemptNumber || 0) + 1 }); }
  async releaseClaim(id) { return this.update(id, { claim: null }); }
  async findReadyJobs(filters = {}) { return (await this.list({ ...filters, status: 'ready' })).filter((job) => !job.availableAt || new Date(job.availableAt) <= new Date(filters.now || new Date())); }
  async findDueScheduledJobs(filters = {}) { return (await this.list(filters)).filter((job) => (job.status === 'scheduled' && job.scheduledFor && new Date(job.scheduledFor) <= new Date(filters.now || new Date())) || (job.status === 'waiting_retry' && job.availableAt && new Date(job.availableAt) <= new Date(filters.now || new Date()))); }
}

export class MockDatabaseStorageProvider extends StorageProvider {
  constructor() { super({ name: 'mock-database' }); this.repositories = new Map(); }
  getRepository(name) { if (!this.repositories.has(name)) this.repositories.set(name, new MemoryRepository()); return this.repositories.get(name); }
  getMetadata() { return { name: this.name, connected: this.connected, deterministic: true }; }
}
