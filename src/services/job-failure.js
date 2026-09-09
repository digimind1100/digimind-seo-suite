import { sanitizeAuditMetadata } from './audit-sanitizer.js';

export function normalizeJobFailure(failure = {}) {
  if (failure instanceof Error) {
    return {
      code: 'JOB_FAILED',
      message: failure.message,
      retryable: false,
      reason: 'error',
      metadata: {}
    };
  }

  return {
    code: String(failure.code || 'JOB_FAILED'),
    message: String(failure.message || failure.reason || 'Job failed.'),
    retryable: Boolean(failure.retryable),
    reason: String(failure.reason || failure.code || 'job_failed'),
    metadata: sanitizeAuditMetadata(failure.metadata || {})
  };
}
