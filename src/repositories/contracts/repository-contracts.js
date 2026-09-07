export const REPOSITORY_NAMES = ['projects', 'prospects', 'tasks', 'approvals', 'executions', 'operationalRuns'];

export const repositoryContract = {
  create: 'create(entity)',
  findById: 'findById(id)',
  list: 'list(filters)',
  update: 'update(id, changes)'
};
