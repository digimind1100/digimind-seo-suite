const DEFAULT_RETRY_POLICY = {
  id: 'default-retry-policy',
  category: 'default',
  maxAttempts: 3,
  backoffStrategy: 'exponential',
  initialDelaySeconds: 30,
  maxDelaySeconds: 300,
  requiresApprovalAgain: false,
  enabled: true,
  retryableReasons: [
    'worker_execution_failed',
    'worker_not_found',
    'approval_pending',
    'approval_required'
  ]
};

export class RetryPolicyService {
  constructor({ policies = {} } = {}) {
    this.defaultPolicy = { ...DEFAULT_RETRY_POLICY };
    this.policies = {
      default: { ...this.defaultPolicy },
      ...policies
    };
  }

  getPolicy(taskCategory = 'default') {
    const overrides = this.policies[taskCategory] || this.policies.default || {};
    const retryableReasons = [...new Set([
      ...this.defaultPolicy.retryableReasons,
      ...(overrides.retryableReasons || [])
    ])];

    return {
      ...this.defaultPolicy,
      ...overrides,
      retryableReasons
    };
  }

  calculateBackoffSeconds({ strategy, initialDelaySeconds, maxDelaySeconds, attemptNumber = 1 } = {}) {
    const delaySeconds = Number(initialDelaySeconds) || 0;
    const maxSeconds = Number(maxDelaySeconds) || delaySeconds;

    if (strategy === 'none') {
      return 0;
    }

    if (strategy === 'fixed') {
      return delaySeconds;
    }

    if (strategy === 'exponential') {
      return Math.min(maxSeconds, delaySeconds * (2 ** Math.max(0, attemptNumber - 1)));
    }

    return 0;
  }

  getWorkerAttemptHistory(executionHistory = []) {
    return executionHistory.filter((record) => Number(record.attemptNumber) > 0 && record.workerName && record.workerName !== '');
  }

  isRetryAllowed({ task, latestExecution, executionHistory = [] } = {}) {
    const policy = this.getPolicy(task?.category || 'default');
    const currentAttempts = this.getWorkerAttemptHistory(executionHistory).length;

    if (!latestExecution) {
      return {
        allowed: false,
        reason: 'no_execution_history',
        attemptNumber: currentAttempts + 1,
        maxAttempts: policy.maxAttempts,
        remainingAttempts: policy.maxAttempts - currentAttempts,
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApprovalAgain: Boolean(policy.requiresApprovalAgain)
      };
    }

    if (latestExecution.reason === 'approval_pending' || latestExecution.reason === 'approval_required') {
      return {
        allowed: true,
        reason: 'wait_for_approval',
        attemptNumber: currentAttempts + 1,
        maxAttempts: policy.maxAttempts,
        remainingAttempts: policy.maxAttempts - currentAttempts,
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApprovalAgain: false
      };
    }

    if (['approval_rejected', 'task_cancelled', 'task_already_completed', 'validation_failed'].includes(latestExecution.reason)) {
      return {
        allowed: false,
        reason: latestExecution.reason,
        attemptNumber: currentAttempts + 1,
        maxAttempts: policy.maxAttempts,
        remainingAttempts: Math.max(0, policy.maxAttempts - currentAttempts),
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApprovalAgain: Boolean(policy.requiresApprovalAgain)
      };
    }

    if (latestExecution.executionStatus !== 'failed') {
      return {
        allowed: false,
        reason: 'not_retryable',
        attemptNumber: currentAttempts + 1,
        maxAttempts: policy.maxAttempts,
        remainingAttempts: Math.max(0, policy.maxAttempts - currentAttempts),
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApprovalAgain: Boolean(policy.requiresApprovalAgain)
      };
    }

    if (!policy.enabled) {
      return {
        allowed: false,
        reason: 'retries_disabled',
        attemptNumber: currentAttempts + 1,
        maxAttempts: policy.maxAttempts,
        remainingAttempts: Math.max(0, policy.maxAttempts - currentAttempts),
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApprovalAgain: Boolean(policy.requiresApprovalAgain)
      };
    }

    if (currentAttempts >= policy.maxAttempts) {
      return {
        allowed: false,
        reason: 'max_attempts_reached',
        attemptNumber: currentAttempts + 1,
        maxAttempts: policy.maxAttempts,
        remainingAttempts: 0,
        retryDelaySeconds: 0,
        nextRetryAfter: null,
        requiresApprovalAgain: Boolean(policy.requiresApprovalAgain)
      };
    }

    const nextAttemptNumber = currentAttempts + 1;
    const retryDelaySeconds = this.calculateBackoffSeconds({
      strategy: policy.backoffStrategy,
      initialDelaySeconds: policy.initialDelaySeconds,
      maxDelaySeconds: policy.maxDelaySeconds,
      attemptNumber: nextAttemptNumber
    });

    return {
      allowed: true,
      reason: 'retry_allowed',
      attemptNumber: nextAttemptNumber,
      maxAttempts: policy.maxAttempts,
      remainingAttempts: Math.max(0, policy.maxAttempts - currentAttempts),
      retryDelaySeconds,
      nextRetryAfter: retryDelaySeconds > 0 ? new Date(Date.now() + retryDelaySeconds * 1000).toISOString() : null,
      requiresApprovalAgain: Boolean(policy.requiresApprovalAgain)
    };
  }

  getRemainingAttempts(executionHistory = []) {
    const maxAttempts = this.defaultPolicy.maxAttempts;
    const workerAttempts = this.getWorkerAttemptHistory(executionHistory).length;
    return Math.max(0, maxAttempts - workerAttempts);
  }

  requiresApprovalAgain(task, latestExecution) {
    const policy = this.getPolicy(task?.category || 'default');

    if (!task || !latestExecution) {
      return Boolean(policy.requiresApprovalAgain);
    }

    if (latestExecution.reason === 'approval_pending' || latestExecution.reason === 'approval_required') {
      return false;
    }

    return Boolean(policy.requiresApprovalAgain);
  }
}
