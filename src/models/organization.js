export const ORGANIZATION_STATUSES = ['active', 'suspended', 'archived'];
export const ORGANIZATION_PLANS = ['internal', 'starter', 'professional', 'agency', 'enterprise'];

export function normalizeOrganization(input = {}) {
  const now = new Date().toISOString();
  if (!input.id || !String(input.id).trim()) throw new Error('Organization id is required.');
  if (!input.name || !String(input.name).trim()) throw new Error('Organization name is required.');
  if (!input.slug || !String(input.slug).trim()) throw new Error('Organization slug is required.');
  const slug = String(input.slug).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) throw new Error('Organization slug is invalid.');
  if (input.status && !ORGANIZATION_STATUSES.includes(input.status)) throw new Error(`Invalid organization status: ${input.status}`);
  if (input.plan && !ORGANIZATION_PLANS.includes(input.plan)) throw new Error(`Invalid organization plan: ${input.plan}`);
  return { id: String(input.id).trim(), name: String(input.name).trim(), slug, status: input.status || 'active', plan: input.plan || 'internal', createdAt: input.createdAt || now, updatedAt: input.updatedAt || now, metadata: input.metadata && typeof input.metadata === 'object' ? input.metadata : {} };
}
