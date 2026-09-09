export const REPOSITORY_NAMES = ['projects', 'prospects', 'tasks', 'approvals', 'executions', 'operationalRuns', 'auditEvents'];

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
