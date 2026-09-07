export const MEMBERSHIP_ROLES = ['owner', 'admin', 'manager', 'editor', 'viewer', 'premium_user'];
export const MEMBERSHIP_STATUSES = ['invited', 'active', 'suspended', 'removed'];

export function normalizeMembership(input = {}) {
  const now = new Date().toISOString();
  for (const field of ['id', 'organizationId', 'userId']) if (!input[field] || !String(input[field]).trim()) throw new Error(`${field} is required.`);
  if (!MEMBERSHIP_ROLES.includes(input.role)) throw new Error(`Invalid membership role: ${input.role}`);
  if (input.status && !MEMBERSHIP_STATUSES.includes(input.status)) throw new Error(`Invalid membership status: ${input.status}`);
  return { id: String(input.id).trim(), organizationId: String(input.organizationId).trim(), userId: String(input.userId).trim(), role: input.role, status: input.status || 'active', invitedBy: String(input.invitedBy || '').trim(), createdAt: input.createdAt || now, updatedAt: input.updatedAt || now, metadata: input.metadata && typeof input.metadata === 'object' ? input.metadata : {} };
}
