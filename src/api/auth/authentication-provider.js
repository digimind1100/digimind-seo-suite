export class AuthenticationProvider {
  async authenticate() {
    throw new Error('AuthenticationProvider.authenticate must be implemented.');
  }

  getProviderName() {
    return 'unknown';
  }

  isAvailable() {
    return false;
  }
}
