export const REPOSITORY_NAMES = ['projects', 'prospects', 'tasks', 'approvals', 'executions', 'executionAttempts', 'operationalRuns', 'auditEvents', 'jobs', 'domainEvents', 'notifications', 'notificationPreferences', 'reportSnapshots', 'searchMarkets', 'seoKeywords', 'projectPages', 'seoCompetitors', 'serpSnapshots', 'keywordMetrics'];

export const repositoryContract = {
  create: 'create(entity)',
  findById: 'findById(id)',
  list: 'list(filters)',
  update: 'update(id, changes)'
};

export const auditRepositoryContract = {
  append: 'append(event)',
  findById: 'findById(id)',
  list: 'list(filters)',
  count: 'count(filters)'
};

export const jobRepositoryContract = {
  create: 'create(job)',
  findById: 'findById(id)',
  list: 'list(filters)',
  updateStatus: 'updateStatus(id, expectedCurrentStatus, newStatus, patch)',
  claimJob: 'claimJob(id, claim)',
  releaseClaim: 'releaseClaim(id, claim)',
  findReadyJobs: 'findReadyJobs(filters)',
  findDueScheduledJobs: 'findDueScheduledJobs(filters)',
  count: 'count(filters)'
};

export const executionAttemptRepositoryContract = {
  create: 'create(attempt)',
  findById: 'findById(scope)',
  listByLogicalOperation: 'listByLogicalOperation(scope)',
  findActiveAttempt: 'findActiveAttempt(scope)',
  updateState: 'updateState(scope, changes)',
  updateEvidence: 'updateEvidence(scope, evidenceRefs)',
  acquireClaim: 'acquireClaim(scope, claim)',
  heartbeat: 'heartbeat(scope, claim)',
  releaseClaim: 'releaseClaim(scope, claim)'
};

export const domainEventRepositoryContract = {
  append: 'append(event)',
  findById: 'findById(id)',
  list: 'list(filters)',
  count: 'count(filters)'
};

export const notificationRepositoryContract = {
  create: 'create(notification)',
  findById: 'findById(id)',
  list: 'list(filters)',
  count: 'count(filters)',
  updateDeliveryStatus: 'updateDeliveryStatus(id, deliveryStatus, patch)',
  markRead: 'markRead(id, readAt)',
  findByDeduplicationKey: 'findByDeduplicationKey(scope)'
};

export const notificationPreferenceRepositoryContract = {
  getPreference: 'getPreference(scope)',
  setPreference: 'setPreference(preference)',
  listForUser: 'listForUser(organizationId, userId)'
};

export const reportSnapshotRepositoryContract = {
  create: 'create(snapshot)',
  findById: 'findById(id)',
  list: 'list(filters)',
  count: 'count(filters)'
};

export const seoKeywordRepositoryContract = {
  create: 'create(keyword)',
  findById: 'findById(id)',
  findByNormalizedKeyword: 'findByNormalizedKeyword(scope)',
  list: 'list(filters)',
  count: 'count(filters)',
  updateStatus: 'updateStatus(id, status)',
  updateTargetPage: 'updateTargetPage(id, targetPageId)',
  updatePriority: 'updatePriority(id, priority)'
};
