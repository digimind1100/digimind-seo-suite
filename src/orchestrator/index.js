export class SeoOrchestrator {
  constructor({ context = {}, projectService } = {}) {
    this.agents = new Map();
    this.projectService = projectService;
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

  async executeProjectAgent(name, options = {}) {
    const { projectDomain, projectId, input = {}, context = {} } = options;

    if (!this.projectService || typeof this.projectService !== 'object') {
      return {
        success: false,
        error: {
          code: 'PROJECT_SERVICE_NOT_CONFIGURED',
          message: 'A project service is required to execute agents with project context.'
        }
      };
    }

    let project = null;

    if (typeof projectId === 'string' && projectId.trim() !== '') {
      project = await this.projectService.findProjectById?.(projectId);
    } else if (typeof projectDomain === 'string' && projectDomain.trim() !== '') {
      project = await this.projectService.findProjectByDomain(projectDomain);
    }

    if (!project) {
      return {
        success: false,
        error: {
          code: 'PROJECT_NOT_FOUND',
          message: `No project found for domain or id: ${projectDomain || projectId || 'unknown'}`
        }
      };
    }

    const projectContext = this.createContext({
      ...context,
      project,
      projectService: this.projectService
    });

    const result = await this.executeAgent(name, input, projectContext);

    return {
      success: true,
      agent: result.agent,
      context: result.context,
      output: result.output,
      project
    };
  }
}
