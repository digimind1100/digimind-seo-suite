export const TENANT_REPOSITORY_NAMES = ['organizations', 'users', 'organizationMemberships'];

export const tenantRepositoryContract = {
  create: 'create(entity)',
  findById: 'findById(id)',
  list: 'list(filters)',
  update: 'update(id, changes)'
};
