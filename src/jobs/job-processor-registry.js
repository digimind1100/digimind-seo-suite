export class JobProcessorRegistry {
  constructor({ processors = [] } = {}) {
    this.processors = new Map();
    processors.forEach((processor) => this.register(processor));
  }

  register(processor) {
    if (!processor?.processorName) throw new Error('Job processor must define processorName.');
    this.processors.set(processor.processorName, processor);
    return processor;
  }

  list() { return [...this.processors.values()]; }
  resolve(job) { return this.list().find((processor) => processor.canProcess(job)) || null; }
}
