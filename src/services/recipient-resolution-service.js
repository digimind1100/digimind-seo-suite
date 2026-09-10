export class RecipientResolutionService {
  constructor({ membershipRepository, projectRepository, userRepository } = {}) {
    this.membershipRepository = membershipRepository;
    this.projectRepository = projectRepository;
    this.userRepository = userRepository;
  }

  async resolve(event, policy = {}) {
    const members = await this.activeMembers(event.organizationId);
    const project = event.projectId && this.projectRepository ? await this.projectRepository.findById?.(event.projectId) : null;
    if (project && project.organizationId && project.organizationId !== event.organizationId) return [];

    let candidates = [];
    if (policy.recipientStrategy === 'actor') {
      candidates = members.filter((member) => member.userId === event.actorUserId);
    } else if (policy.recipientStrategy === 'organization_owner' || policy.recipientStrategy === 'project_owner') {
      candidates = members.filter((member) => member.role === 'owner');
    } else if (policy.recipientStrategy === 'organization_admins') {
      candidates = members.filter((member) => ['owner', 'admin'].includes(member.role));
    } else if (policy.recipientStrategy === 'project_members') {
      candidates = members;
    } else if (policy.recipientStrategy === 'explicit_user') {
      const userId = policy.metadata?.userId || event.metadata?.recipientUserId || '';
      candidates = members.filter((member) => member.userId === userId);
    }

    const resolved = [];
    for (const membership of uniqueBy(candidates, 'userId')) {
      const user = this.userRepository ? await this.userRepository.findById(membership.userId) : { id: membership.userId, status: 'active' };
      if (!user || ['suspended', 'disabled'].includes(user.status)) continue;
      resolved.push({ userId: membership.userId, role: membership.role, membership, user });
    }
    return resolved;
  }

  async activeMembers(organizationId) {
    if (!this.membershipRepository) return [];
    const members = await this.membershipRepository.list({ organizationId });
    return members.filter((member) => member.status === 'active');
  }
}

function uniqueBy(items, field) {
  const seen = new Set();
  return items.filter((item) => {
    const value = item[field];
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}
