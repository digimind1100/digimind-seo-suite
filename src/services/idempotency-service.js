import { isTerminalJob } from '../models/job.js';

export class IdempotencyService {
  buildKey(parts = []) {
    return parts.map((part) => String(part || '').trim()).filter(Boolean).join(':');
  }

  validateKey(key) {
    return typeof key === 'string' && key.trim().length > 0 && key.length <= 200;
  }

  async findEquivalentJob(repository, job) {
    if (!this.validateKey(job.idempotencyKey)) return null;
    const matches = await repository.list({
      organizationId: job.organizationId,
      projectId: job.projectId,
      jobType: job.jobType,
      idempotencyKey: job.idempotencyKey
    });
    return matches.find((candidate) => !isTerminalJob(candidate)) || null;
  }

  workflowResumeKey(workflowId, stage) {
    return this.buildKey(['workflow', workflowId, 'resume', stage]);
  }

  taskExecutionKey(taskId, attemptNumber) {
    return this.buildKey(['task', taskId, 'attempt', attemptNumber]);
  }

  reportGenerationKey(projectId, periodKey) {
    return this.buildKey(['project', projectId, 'report', periodKey]);
  }
}
