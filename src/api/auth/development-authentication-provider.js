import { AuthenticationProvider } from './authentication-provider.js';

export class DevelopmentAuthenticationProvider extends AuthenticationProvider {
  constructor({ userService, allowedUserIds = null } = {}) {
    super();
    this.userService = userService;
    this.allowedUserIds = allowedUserIds;
  }

  getProviderName() {
    return 'development';
  }

  isAvailable() {
    return Boolean(this.userService);
  }

  async authenticate(request) {
    const requestedUserId = request.headers['x-digimind-user-id'];

    if (!requestedUserId || typeof requestedUserId !== 'string') {
      return { authenticated: false, reason: 'Missing x-digimind-user-id header.' };
    }

    const userId = requestedUserId.trim();

    if (this.allowedUserIds && !this.allowedUserIds.includes(userId)) {
      return { authenticated: false, reason: 'Development user is not allowed.' };
    }

    const user = await this.userService.getUser(userId);
    if (!user || user.status !== 'active') {
      return { authenticated: false, reason: 'Development user was not found or is inactive.' };
    }

    return {
      authenticated: true,
      userId: user.id,
      provider: this.getProviderName(),
      metadata: {
        warning: 'NOT_FOR_PRODUCTION'
      }
    };
  }
}
