export class WorkflowEngine {
  constructor({ name = 'WorkflowEngine', steps = [], taskService } = {}) {
    this.name = name;
    this.steps = Array.isArray(steps) ? steps : [];
    this.taskService = taskService || null;
  }

  defineWorkflow({ name, steps }) {
    this.name = name || this.name;
    this.steps = Array.isArray(steps) ? steps : [];
    return this;
  }

  createStep(definition) {
    if (!definition || typeof definition !== 'object' || Array.isArray(definition)) {
      throw new Error('Workflow step definition must be an object.');
    }

    return {
      id: definition.id || `step-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      name: definition.name || 'unnamed-step',
      handler: definition.handler,
      skipIf: definition.skipIf || null,
      requires: Array.isArray(definition.requires) ? definition.requires : [],
      taskDefinition: definition.taskDefinition || null,
      taskBuilder: typeof definition.taskBuilder === 'function' ? definition.taskBuilder : null
    };
  }

  async createTask(taskDefinition, workflowContext = {}) {
    if (!this.taskService || typeof this.taskService.createTask !== 'function') {
      throw new Error('WorkflowEngine requires a taskService to create tasks.');
    }

    const normalizedTask = typeof taskDefinition === 'function'
      ? taskDefinition(workflowContext)
      : taskDefinition;

    return this.taskService.createTask(normalizedTask);
  }

  async runWorkflow(input = {}, context = {}) {
    const workflowContext = {
      ...context,
      workflow: {
        name: this.name,
        stepCount: this.steps.length
      },
      steps: [],
      taskService: this.taskService,
      createdTasks: []
    };

    workflowContext.createTask = async (taskDefinition) => {
      const createdTask = await this.createTask(taskDefinition, workflowContext);
      workflowContext.createdTasks.push(createdTask.task || createdTask);
      return createdTask;
    };

    const completedSteps = [];
    const skippedSteps = [];
    const warnings = [];

    for (const step of this.steps) {
      const normalizedStep = typeof step === 'string' ? { name: step } : step;
      const stepName = normalizedStep.name || normalizedStep.id || 'unnamed-step';

      if (typeof normalizedStep.skipIf === 'function' && normalizedStep.skipIf(input, workflowContext)) {
        skippedSteps.push({ name: stepName, reason: 'skipIf' });
        workflowContext.steps.push({ name: stepName, status: 'skipped', reason: 'skipIf' });
        continue;
      }

      const missingRequirements = (normalizedStep.requires || []).filter((requirement) => !workflowContext[requirement]);
      if (missingRequirements.length > 0) {
        warnings.push({
          code: 'MISSING_REQUIREMENT',
          message: `Step ${stepName} was skipped because requirements were missing: ${missingRequirements.join(', ')}`
        });
        skippedSteps.push({ name: stepName, reason: 'missing-requirements' });
        workflowContext.steps.push({ name: stepName, status: 'skipped', reason: 'missing-requirements' });
        continue;
      }

      try {
        const result = await normalizedStep.handler?.(input, workflowContext);

        if (normalizedStep.taskDefinition || typeof normalizedStep.taskBuilder === 'function') {
          const taskDefinition = typeof normalizedStep.taskBuilder === 'function'
            ? normalizedStep.taskBuilder(input, workflowContext, result)
            : normalizedStep.taskDefinition;

          if (taskDefinition) {
            const createdTask = await workflowContext.createTask(taskDefinition);
            workflowContext.lastCreatedTask = createdTask;
          }
        }

        completedSteps.push({ name: stepName, result });
        workflowContext.steps.push({ name: stepName, status: 'completed' });
        workflowContext.lastResult = result;
      } catch (error) {
        warnings.push({
          code: 'STEP_FAILED',
          message: `Step ${stepName} failed: ${error.message}`
        });
        workflowContext.steps.push({ name: stepName, status: 'failed', error: error.message });
        break;
      }
    }

    return {
      workflowName: this.name,
      completedSteps: completedSteps.map((step) => step.name),
      skippedSteps: skippedSteps.map((step) => step.name),
      warnings,
      context: workflowContext,
      finalReportSummary: this.buildFinalReportSummary({ completedSteps, skippedSteps, warnings, workflowContext })
    };
  }

  buildFinalReportSummary({ completedSteps, skippedSteps, warnings, workflowContext }) {
    return {
      completedCount: completedSteps.length,
      skippedCount: skippedSteps.length,
      warningCount: warnings.length,
      lastCompletedStep: completedSteps[completedSteps.length - 1]?.name || null,
      hasWarnings: warnings.length > 0,
      workflowContext: workflowContext.workflow?.name || this.name
    };
  }
}
