export class BaseAgent {
  constructor({ name, description }) {
    if (!name || typeof name !== 'string') {
      throw new Error('Agent name is required.');
    }

    if (!description || typeof description !== 'string') {
      throw new Error('Agent description is required.');
    }

    this.name = name;
    this.description = description;
  }

  validateInput(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error(`${this.name} expects a non-empty object input.`);
    }

    return input;
  }

  formatResult(result) {
    return result;
  }

  execute() {
    throw new Error(`${this.name} must implement execute(input, context).`);
  }

  async run(input, context = {}) {
    const validatedInput = this.validateInput(input);
    const result = await this.execute(validatedInput, context);
    return this.formatResult(result);
  }
}
