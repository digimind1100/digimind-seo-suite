export const USER_STATUSES = ['active', 'invited', 'suspended', 'disabled'];

export function normalizeUser(input = {}) {
  const now = new Date().toISOString();
  if (!input.id || !String(input.id).trim()) throw new Error('User id is required.');
  if (!input.email || !String(input.email).trim()) throw new Error('User email is required.');
  const email = String(input.email).trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('User email is invalid.');
  if (input.status && !USER_STATUSES.includes(input.status)) throw new Error(`Invalid user status: ${input.status}`);
  return { id: String(input.id).trim(), email, displayName: String(input.displayName || '').trim(), status: input.status || 'active', createdAt: input.createdAt || now, updatedAt: input.updatedAt || now, metadata: input.metadata && typeof input.metadata === 'object' ? input.metadata : {} };
}
