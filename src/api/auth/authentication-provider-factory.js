import { ClerkAuthenticationProvider } from './clerk-authentication-provider.js';
import { DevelopmentAuthenticationProvider } from './development-authentication-provider.js';

export function createAuthenticationProvider({ providerName = null, services, environment = {} } = {}) {
  const normalized = String(providerName || environment.DIGIMIND_AUTH_PROVIDER || 'development').trim().toLowerCase();

  if (normalized === 'clerk') {
    return new ClerkAuthenticationProvider({
      externalIdentityService: services.externalIdentityService,
      secretKey: environment.CLERK_SECRET_KEY || '',
      publishableKey: environment.CLERK_PUBLISHABLE_KEY || '',
      jwtKey: environment.CLERK_JWT_KEY || '',
      authorizedParties: parseList(environment.CLERK_AUTHORIZED_PARTIES)
    });
  }

  return new DevelopmentAuthenticationProvider({ userService: services.userService });
}

export function parseList(value = '') {
  return String(value || '').split(',').map((entry) => entry.trim()).filter(Boolean);
}
