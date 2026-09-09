const COLLECTIONS = {
  projects: 'projects',
  prospects: 'prospects',
  tasks: 'tasks',
  approvals: 'approvals',
  executions: 'execution_records',
  operationalRuns: 'operational_runs'
  ,organizations: 'organizations'
  ,users: 'users'
  ,organizationMemberships: 'organization_memberships'
  ,externalIdentities: 'external_identities'
  ,auditEvents: 'audit_events'
};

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
  const mapped = Object.fromEntries(['organizationId', 'projectId', 'status', 'runType', 'workflowId', 'executionStatus', 'userId', 'provider', 'providerUserId'].filter((key) => filters[key] !== undefined && filters[key] !== null && filters[key] !== '').map((key) => [key, filters[key]]));
  if (filters.taskId) mapped.taskId = filters.taskId;
  return mapped;
}

export class MongoRepository {
  constructor({ database, collectionName }) { this.collection = database.collection(collectionName); }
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

export class MongoOperationalRunRepository extends MongoRepository {
  constructor(options) { super({ ...options, collectionName: COLLECTIONS.operationalRuns }); }
  async findLatestByProject(projectId) { const records = await this.list({ projectId }); return records.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null; }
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

export function createMongoRepositories(database) {
  const options = { database };
  return {
    projects: new MongoProjectRepository(options),
    prospects: new MongoProspectRepository(options),
    tasks: new MongoTaskRepository(options),
    approvals: new MongoApprovalRepository(options),
    executions: new MongoExecutionRepository(options),
    operationalRuns: new MongoOperationalRunRepository(options)
    ,organizations: new MongoOrganizationRepository(options)
    ,users: new MongoUserRepository(options)
    ,organizationMemberships: new MongoOrganizationMembershipRepository(options)
    ,externalIdentities: new MongoExternalIdentityRepository(options)
    ,auditEvents: new MongoAuditEventRepository(options)
  };
}

export const MONGO_COLLECTIONS = COLLECTIONS;
