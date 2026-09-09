export const REPOSITORY_NAMES = ['projects', 'prospects', 'tasks', 'approvals', 'executions', 'operationalRuns', 'auditEvents', 'jobs'];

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
