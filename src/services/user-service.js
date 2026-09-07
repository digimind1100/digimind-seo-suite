import { UserRepository } from '../data/user-repository.js';

export class UserService {
  constructor({ repository } = {}) { this.repository = repository || new UserRepository(); }
  async createUser(input) { return { success: true, user: await this.repository.create(input) }; }
  async getUser(id) { return this.repository.findById(id); }
  async findByEmail(email) { return this.repository.findByEmail(email); }
  async updateUserStatus(id, status) { const user = await this.repository.update(id, { status }); return { success: Boolean(user), user }; }
}
