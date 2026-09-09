import { JobProcessor } from './job-processor.js';

export class DeterministicSuccessProcessor extends JobProcessor {
  constructor({ processorName = 'deterministic-success', supportedJobTypes = ['seo_planning', 'report_generation', 'task_execution', 'workflow_resume'] } = {}) {
    super({ processorName, supportedJobTypes });
    this.executions = 0;
  }

  async process(job) {
    this.executions += 1;
    return { success: true, resultSummary: `${job.jobType} completed` };
  }
}

export class FailOnceProcessor extends JobProcessor {
  constructor({ supportedJobTypes = ['task_execution'] } = {}) {
    super({ processorName: 'fail-once', supportedJobTypes });
    this.executions = 0;
  }

  async process() {
    this.executions += 1;
    if (this.executions === 1) {
      return { success: false, failure: { code: 'TRANSIENT_FAILURE', message: 'Transient deterministic failure.', retryable: true, reason: 'transient' } };
    }
    return { success: true, resultSummary: 'retry succeeded' };
  }
}
