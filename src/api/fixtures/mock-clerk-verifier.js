export class MockClerkVerifier {
  constructor({ identities = {} } = {}) {
    this.identities = identities;
  }

  async verify(request) {
    const token = extractBearerToken(request.headers.authorization || request.headers.Authorization || '');
    const identity = this.identities[token];

    if (!token) {
      return { authenticated: false, reason: 'missing_token' };
    }

    if (!identity) {
      return { authenticated: false, reason: 'invalid_token' };
    }

    if (identity.expired) {
      return { authenticated: false, reason: 'expired_token' };
    }

    return {
      authenticated: true,
      externalUserId: identity.externalUserId,
      metadata: identity.metadata || {}
    };
  }
}

export function extractBearerToken(header) {
  const value = String(header || '').trim();
  if (!value) return '';
  return value.replace(/^Bearer\s+/i, '').trim();
}
