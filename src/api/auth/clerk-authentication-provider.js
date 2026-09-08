import { createClerkClient } from '@clerk/backend';
import { AuthenticationProvider } from './authentication-provider.js';

function headerEntries(headers = {}) {
  return Object.entries(headers).flatMap(([key, value]) => {
    if (Array.isArray(value)) return value.map((entry) => [key, entry]);
    if (value == null) return [];
    return [[key, String(value)]];
  });
}

function requestUrl(request) {
  const protocol = request.headers['x-forwarded-proto'] || 'http';
  const host = request.headers.host || 'localhost';
  return `${protocol}://${host}${request.url || '/'}`;
}

function normalizeVerifiedState(state) {
  if (!state) {
    return { authenticated: false, reason: 'invalid_token' };
  }

  if (Object.prototype.hasOwnProperty.call(state, 'authenticated')) {
    return state;
  }

  const auth = typeof state.toAuth === 'function' ? state.toAuth() : state;
  const externalUserId = auth?.userId || auth?.sub || state.userId || state.sub || null;
  const authenticated = Boolean(state.isAuthenticated ?? externalUserId);

  if (!authenticated || !externalUserId) {
    return { authenticated: false, reason: 'invalid_token' };
  }

  return {
    authenticated: true,
    externalUserId,
    metadata: {
      sessionId: auth?.sessionId || auth?.sid || null
    }
  };
}

export class ClerkAuthenticationProvider extends AuthenticationProvider {
  constructor({
    externalIdentityService,
    secretKey = '',
    publishableKey = '',
    jwtKey = '',
    authorizedParties = [],
    verifier = null
  } = {}) {
    super();
    this.externalIdentityService = externalIdentityService;
    this.secretKey = secretKey;
    this.publishableKey = publishableKey;
    this.jwtKey = jwtKey;
    this.authorizedParties = authorizedParties;
    this.verifier = verifier || null;
    this.client = verifier ? null : createClerkClient({ secretKey, publishableKey });
  }

  getProviderName() {
    return 'clerk';
  }

  isAvailable() {
    return Boolean(this.externalIdentityService && (this.verifier || (this.publishableKey && (this.secretKey || this.jwtKey))));
  }

  async authenticate(request) {
    const verified = await this.verifyRequest(request);
    if (!verified.authenticated) {
      return {
        authenticated: false,
        provider: this.getProviderName(),
        reason: verified.reason || 'invalid_token'
      };
    }

    const externalUserId = verified.externalUserId;
    const resolved = await this.externalIdentityService.resolveUser(this.getProviderName(), externalUserId);
    if (!resolved.success) {
      return {
        authenticated: false,
        provider: this.getProviderName(),
        reason: resolved.reason
      };
    }

    return {
      authenticated: true,
      userId: resolved.user.id,
      provider: this.getProviderName(),
      externalUserId,
      metadata: {
        identityId: resolved.identity.id,
        ...safeMetadata(verified.metadata)
      }
    };
  }

  async verifyRequest(request) {
    try {
      if (this.verifier) {
        return normalizeVerifiedState(await this.verifier.verify(request));
      }

      const webRequest = new Request(requestUrl(request), {
        method: request.method || 'GET',
        headers: new Headers(headerEntries(request.headers))
      });
      const state = await this.client.authenticateRequest(webRequest, {
        authorizedParties: this.authorizedParties,
        jwtKey: this.jwtKey || undefined
      });

      return normalizeVerifiedState(state);
    } catch {
      return { authenticated: false, reason: 'token_verification_failed' };
    }
  }
}

function safeMetadata(metadata = {}) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return {};
  const { organizationId, orgId, role, permissions, token, jwt, authorization, cookie, ...safe } = metadata;
  return safe;
}
