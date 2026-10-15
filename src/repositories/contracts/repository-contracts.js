export const REPOSITORY_NAMES = ['projects', 'prospects', 'tasks', 'approvals', 'executions', 'executionAttempts', 'operationalRuns', 'auditEvents', 'jobs', 'domainEvents', 'notifications', 'notificationPreferences', 'reportSnapshots', 'searchMarkets', 'seoKeywords', 'projectPages', 'seoCompetitors', 'serpSnapshots', 'keywordMetrics'];

export const repositoryContract = {
  create: 'create(entity)',
  findById: 'findById(id)',
  list: 'list(filters)',
  update: 'update(id, changes)'
};

export const auditRepositoryContract = {
  append: 'append(event)',
  findById: 'findById(id)',
  list: 'list(filters)',
  count: 'count(filters)'
};

export const jobRepositoryContract = {
  create: 'create(job)',
  findById: 'findById(id)',
  list: 'list(filters)',
  updateStatus: 'updateStatus(id, expectedCurrentStatus, newStatus, patch)',
  claimJob: 'claimJob(id, claim)',
  releaseClaim: 'releaseClaim(id, claim)',
  findReadyJobs: 'findReadyJobs(filters)',
  findDueScheduledJobs: 'findDueScheduledJobs(filters)',
  count: 'count(filters)'
};

// Specification only: NOT a required capability of any current repository.
// No method is installed or invoked by this descriptor. Existing signatures stay intact.
export const futureJobOwnershipContract = Object.freeze({
  implemented: false,
  scope: 'jobId + organizationId + scopeType; projectId required for project scope; explicit organization scope otherwise',
  success: 'updated persisted job; ownership is not provider dispatch authorization',
  conflict: 'null; missing job, scope mismatch, stale state/version/credentials, or expired lease; no mutation',
  validationError: 'throw job_scope_required / job_claim_credentials_invalid / job_expected_state_version_required for malformed requests',
  storageError: 'throw; ambiguous writes require authoritative readback, never automatic provider resend',
  operations: Object.freeze({
    acquireClaim: Object.freeze({
      signature: 'acquireClaim(scope, { claimId, claimedBy, leaseDurationMs, expectedStatus, expectedVersion })',
      credentials: 'fresh nonempty claimId and claimedBy; caller cannot choose next fencingToken or leaseExpiresAt',
      expected: 'expectedStatus ready or running; expectedVersion required; persisted generation incremented atomically',
      lease: 'storage-authority time; ready must be due and unowned/expired; running reclaim requires expired/released ownership'
    }),
    heartbeat: Object.freeze({
      signature: 'heartbeat(scope, { claimId, claimedBy, fencingToken, leaseDurationMs, expectedStatus, expectedVersion })',
      credentials: 'complete matching claimId, claimedBy, positive safe-integer fencingToken',
      expected: 'running and expectedVersion required',
      lease: 'must be active at atomic mutation; extend using storage-authority time'
    }),
    complete: Object.freeze({
      signature: 'complete(scope, { claimId, claimedBy, fencingToken, expectedStatus, expectedVersion, resultSummary })',
      credentials: 'complete matching claimId, claimedBy, positive safe-integer fencingToken',
      expected: 'running and expectedVersion required',
      lease: 'must be active at atomic mutation; clear credentials but retain generation'
    }),
    fail: Object.freeze({
      signature: 'fail(scope, { claimId, claimedBy, fencingToken, expectedStatus, expectedVersion, failure })',
      credentials: 'complete matching claimId, claimedBy, positive safe-integer fencingToken',
      expected: 'running and expectedVersion required; existing retry policy only',
      lease: 'must be active at atomic mutation; local failure never confirms provider failure or permits uncertain resend'
    }),
    release: Object.freeze({
      signature: 'release(scope, { claimId, claimedBy, fencingToken, expectedStatus, expectedVersion })',
      credentials: 'complete matching claimId, claimedBy, positive safe-integer fencingToken',
      expected: 'running and expectedVersion required; leave status running; no enqueue/dispatch',
      lease: 'must be active at atomic mutation; retain generation and scope; clear claimId, claimedBy, leaseExpiresAt to null'
    }),
    cancel: Object.freeze({
      signature: 'cancel(scope, { expectedStatus, expectedVersion, claimId?, claimedBy?, fencingToken? }, authorization)',
      credentials: 'authorized cancellation does not require worker credentials; worker-initiated cancellation requires the complete matching triplet',
      expected: 'nonterminal expectedStatus and expectedVersion required; authorization checked separately',
      lease: 'authorized cancellation may invalidate active or expired ownership; worker-initiated cancellation requires active lease; retain generation'
    })
  })
});

export const executionAttemptRepositoryContract = {
  create: 'create(attempt)',
  findById: 'findById(scope)',
  listByLogicalOperation: 'listByLogicalOperation(scope)',
  findActiveAttempt: 'findActiveAttempt(scope)',
  updateState: 'updateState(scope, changes)',
  updateEvidence: 'updateEvidence(scope, evidenceRefs)',
  acquireClaim: 'acquireClaim(scope, claim)',
  heartbeat: 'heartbeat(scope, claim)',
  releaseClaim: 'releaseClaim(scope, claim)'
};

export const domainEventRepositoryContract = {
  append: 'append(event)',
  findById: 'findById(id)',
  list: 'list(filters)',
  count: 'count(filters)'
};

export const notificationRepositoryContract = {
  create: 'create(notification)',
  findById: 'findById(id)',
  list: 'list(filters)',
  count: 'count(filters)',
  updateDeliveryStatus: 'updateDeliveryStatus(id, deliveryStatus, patch)',
  markRead: 'markRead(id, readAt)',
  findByDeduplicationKey: 'findByDeduplicationKey(scope)'
};

export const notificationPreferenceRepositoryContract = {
  getPreference: 'getPreference(scope)',
  setPreference: 'setPreference(preference)',
  listForUser: 'listForUser(organizationId, userId)'
};

export const reportSnapshotRepositoryContract = {
  create: 'create(snapshot)',
  findById: 'findById(id)',
  list: 'list(filters)',
  count: 'count(filters)'
};

export const seoKeywordRepositoryContract = {
  create: 'create(keyword)',
  findById: 'findById(id)',
  findByNormalizedKeyword: 'findByNormalizedKeyword(scope)',
  list: 'list(filters)',
  count: 'count(filters)',
  updateStatus: 'updateStatus(id, status)',
  updateTargetPage: 'updateTargetPage(id, targetPageId)',
  updatePriority: 'updatePriority(id, priority)'
};
