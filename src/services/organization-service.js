import { OrganizationRepository } from '../data/organization-repository.js';

export class OrganizationService {
  constructor({ repository } = {}) { this.repository = repository || new OrganizationRepository(); }
  async createOrganization(input) { return { success: true, organization: await this.repository.create(input) }; }
  async getOrganization(id) { return this.repository.findById(id); }
  async listOrganizations(filters = {}) { const organizations = await this.repository.list(filters); return { success: true, count: organizations.length, organizations }; }
  async updateOrganization(id, changes) { const organization = await this.repository.update(id, changes); return { success: Boolean(organization), organization }; }
  async archiveOrganization(id) { return this.updateOrganization(id, { status: 'archived' }); }
}
