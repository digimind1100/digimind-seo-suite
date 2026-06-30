export class SeoOrchestrator {
  constructor({ context = {} } = {}) {
    this.agents = new Map();
    this.context = this.createContext(context);
  }

  createContext(context = {}) {
    const normalizedContext = { services: {} };

    if (context && typeof context === 'object') {
      Object.assign(normalizedContext, context);

      if (context.services && typeof context.services === 'object') {
        normalizedContext.services = { ...context.services };
      }
    }

    return normalizedContext;
  }

  registerAgent(agent) {
    if (!agent || typeof agent !== 'object') {
      throw new Error('An agent instance is required.');
    }

    if (typeof agent.name !== 'string' || agent.name.trim() === '') {
      throw new Error('Agent must have a valid name.');
    }

    if (typeof agent.run !== 'function') {
      throw new Error(`Agent ${agent.name} must implement run(input, context).`);
    }

    this.agents.set(agent.name, agent);
    return this;
  }

  listAgents() {
    return Array.from(this.agents.values()).map((agent) => ({
      name: agent.name,
      description: agent.description || 'No description provided.'
    }));
  }

  getAgent(name) {
    if (typeof name !== 'string' || name.trim() === '') {
      throw new Error('Agent name must be a non-empty string.');
    }

    const agent = this.agents.get(name);

    if (!agent) {
      throw new Error(`Agent '${name}' is not registered.`);
    }

    return agent;
  }

  async executeAgent(name, input, context = this.context) {
    const agent = this.getAgent(name);
    const resolvedContext = this.createContext(context);

    return {
      orchestrator: 'SeoOrchestrator',
      agent: agent.name,
      input,
      context: resolvedContext,
      output: await agent.run(input, resolvedContext)
    };
  }
}
