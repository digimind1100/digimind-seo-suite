export class WorkerRegistry {
  constructor() {
    this.workers = [];
  }

  register(worker) {
    if (!worker || typeof worker !== 'object' || Array.isArray(worker)) {
      throw new Error('Worker must be an object.');
    }

    if (typeof worker.workerName !== 'string' || worker.workerName.trim() === '') {
      throw new Error('Worker must define a workerName.');
    }

    if (!Array.isArray(worker.supportedTaskCategories)) {
      throw new Error('Worker must define supportedTaskCategories.');
    }

    this.workers.push(worker);
    return worker;
  }

  listWorkers() {
    return [...this.workers];
  }

  findWorkerByCategory(category) {
    return this.workers.find((worker) => worker.supportedTaskCategories.includes(category)) || null;
  }

  dispatch(task, context = {}) {
    if (!task || typeof task !== 'object' || Array.isArray(task)) {
      throw new Error('Task must be an object.');
    }

    const sensitiveCategories = ['outreach', 'directory_submission', 'guest_post', 'browser_automation', 'external_api_action'];
    if (sensitiveCategories.includes(task.category) && context.approvalValidated !== true) {
      throw new Error(`Approval is required before dispatching sensitive task ${task.id}.`);
    }

    const worker = this.findWorkerByCategory(task.category);
    if (!worker) {
      throw new Error(`No worker registered for category ${task.category}.`);
    }

    const result = worker.execute(task, context);
    return {
      success: true,
      worker,
      result
    };
  }
}
