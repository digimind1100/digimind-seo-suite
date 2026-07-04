import { BaseWorker } from './base-worker.js';

export class PlanningWorker extends BaseWorker {
  constructor() {
    super({
      workerName: 'PlanningWorker',
      supportedTaskCategories: ['planning']
    });
  }

  execute(task, context = {}) {
    this.validate(task);
    this.executionCount += 1;

    const result = {
      workerName: this.workerName,
      taskId: task.id,
      category: task.category,
      status: 'completed',
      message: 'PlanningWorker simulated planning execution.',
      context: {
        ...context,
        simulated: true,
        output: 'Plan drafted locally.'
      }
    };

    this.lastResult = result;
    return result;
  }
}
