import { ExternalIdentityRepository } from '../data/external-identity-repository.js';

export class ExternalIdentityService {
  constructor({ repository, userService } = {}) {
    this.repository = repository || new ExternalIdentityRepository();
    this.userService = userService;
  }

  async linkIdentity(input) {
    if (!this.userService) {
      throw new Error('UserService is required to link external identities.');
    }

    const user = await this.userService.getUser(input.userId);
    if (!user) {
      throw new Error(`User not found: ${input.userId}`);
    }

    const existing = await this.repository.findByProviderUserId(input.provider, input.providerUserId);
    if (existing) {
      throw new Error(`External identity already exists for provider ${String(input.provider || '').trim().toLowerCase()}.`);
    }

    return {
      success: true,
      identity: await this.repository.create(input)
    };
  }

  async findIdentity(provider, providerUserId) {
    return this.repository.findByProviderUserId(provider, providerUserId);
  }

  async resolveUser(provider, providerUserId) {
    if (!this.userService) {
      throw new Error('UserService is required to resolve external identities.');
    }

    const identity = await this.findIdentity(provider, providerUserId);
    if (!identity) {
      return {
        success: false,
        reason: 'mapping_required',
        identity: null,
        user: null
      };
    }

    const user = await this.userService.getUser(identity.userId);
    if (!user) {
      return {
        success: false,
        reason: 'mapped_user_not_found',
        identity,
        user: null
      };
    }

    if (user.status !== 'active') {
      return {
        success: false,
        reason: 'digimind_user_disabled',
        identity,
        user
      };
    }

    return {
      success: true,
      identity,
      user
    };
  }

  async listUserIdentities(userId) {
    return this.repository.findByUserId(userId);
  }
}
