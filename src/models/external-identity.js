export function normalizeExternalIdentity(input = {}) {
  const now = new Date().toISOString();
  const id = input.id || `${input.provider || 'provider'}-${input.providerUserId || Date.now()}`;

  for (const field of ['userId', 'provider', 'providerUserId']) {
    if (!input[field] || !String(input[field]).trim()) {
      throw new Error(`${field} is required.`);
    }
  }

  return {
    id: String(id).trim(),
    userId: String(input.userId).trim(),
    provider: String(input.provider).trim().toLowerCase(),
    providerUserId: String(input.providerUserId).trim(),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    metadata: input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata) ? input.metadata : {}
  };
}
