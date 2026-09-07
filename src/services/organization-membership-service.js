import { OrganizationMembershipRepository } from '../data/organization-membership-repository.js';
import { MEMBERSHIP_ROLES } from '../models/organization-membership.js';

export class OrganizationMembershipService {
  constructor({ repository, organizationRepository, userRepository } = {}) {
    this.repository = repository || new OrganizationMembershipRepository();
    this.organizationRepository = organizationRepository;
    this.userRepository = userRepository;
  }

  async addMember(input) {
    await this.assertReferences(input);
    return { success: true, membership: await this.repository.create({ ...input, status: input.status || 'active' }) };
  }
  async inviteMember(input) { return this.addMember({ ...input, status: 'invited' }); }
  async getMembership(id) { return this.repository.findById(id); }
  async listOrganizationMembers(organizationId) { return this.repository.list({ organizationId, status: 'active' }); }
  async listUserOrganizations(userId) { return this.repository.list({ userId, status: 'active' }); }
  async activateMembership(id) { return this.updateMembership(id, { status: 'active' }); }
  async suspendMembership(id) { return this.updateMembership(id, { status: 'suspended' }); }
  async removeMembership(id) { return this.updateMembership(id, { status: 'removed' }); }
  async changeRole(id, role) { if (!MEMBERSHIP_ROLES.includes(role)) throw new Error(`Invalid membership role: ${role}`); const membership = await this.repository.findById(id); if (!membership) throw new Error(`Membership not found: ${id}`); if (membership.role === 'owner' && role !== 'owner') await this.assertNotLastOwner(membership.organizationId, membership.id); return this.updateMembership(id, { role }); }
  async updateMembership(id, changes) { const membership = await this.repository.findById(id); if (!membership) throw new Error(`Membership not found: ${id}`); if (membership.role === 'owner' && (changes.status === 'removed' || changes.status === 'suspended')) await this.assertNotLastOwner(membership.organizationId, membership.id); return { success: true, membership: await this.repository.update(id, changes) }; }
  async assertReferences(input) {
    if (this.organizationRepository && !(await this.organizationRepository.findById(input.organizationId))) throw new Error(`Organization not found: ${input.organizationId}`);
    if (this.userRepository && !(await this.userRepository.findById(input.userId))) throw new Error(`User not found: ${input.userId}`);
  }
  async assertNotLastOwner(organizationId, excludedId) {
    const owners = (await this.repository.list({ organizationId, role: 'owner' })).filter((membership) => membership.id !== excludedId && membership.status === 'active');
    if (owners.length === 0) throw new Error('Cannot remove or demote the last organization owner.');
  }
}
