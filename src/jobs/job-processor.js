export class JobProcessor {
  constructor({ processorName = 'job-processor', supportedJobTypes = [] } = {}) {
    this.processorName = processorName;
    this.supportedJobTypes = supportedJobTypes;
  }

  canProcess(job) {
    return this.supportedJobTypes.includes(job.jobType);
  }

  async process() {
    throw new Error('JobProcessor.process must be implemented.');
  }
}
