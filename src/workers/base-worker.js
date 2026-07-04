export class BaseWorker {
  constructor({ workerName = 'BaseWorker', supportedTaskCategories = [] } = {}) {
    this.workerName = workerName;
    this.supportedTaskCategories = Array.isArray(supportedTaskCategories) ? supportedTaskCategories : [];
    this.executionCount = 0;
    this.lastResult = null;
  }

  canExecute(task) {
    return Boolean(task && this.supportedTaskCategories.includes(task.category));
  }

  validate(task) {
    if (!task || typeof task !== 'object' || Array.isArray(task)) {
      throw new Error('Task must be an object.');
    }

    if (!this.canExecute(task)) {
      throw new Error(`Worker ${this.workerName} cannot execute task category ${task.category}.`);
    }

    return true;
  }

  execute(task, context = {}) {
    this.validate(task);
    this.executionCount += 1;

    const result = {
      workerName: this.workerName,
      taskId: task.id,
      category: task.category,
      status: 'completed',
      message: `${this.workerName} simulated execution for ${task.title}`,
      context: {
        ...context,
        simulated: true
      }
    };

    this.lastResult = result;
    return result;
  }

  result() {
    return this.lastResult;
  }
}
