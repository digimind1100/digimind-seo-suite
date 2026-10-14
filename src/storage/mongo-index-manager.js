export const MONGO_INDEX_DEFINITIONS = {
  organizations: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { slug: 1 }, options: { unique: true } }
  ],
  users: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { email: 1 }, options: { unique: true } }
  ],
  external_identities: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { provider: 1, providerUserId: 1 }, options: { unique: true } },
    { key: { userId: 1 }, options: {} }
  ],
  organization_memberships: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, userId: 1 }, options: { unique: true } },
    { key: { organizationId: 1, role: 1 }, options: {} },
    { key: { userId: 1 }, options: {} }
  ],
  projects: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1 }, options: {} },
    { key: { organizationId: 1, status: 1 }, options: {} },
    { key: { organizationId: 1, domain: 1 }, options: { unique: true } }
  ],
  prospects: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1 }, options: {} },
    { key: { projectId: 1, domain: 1 }, options: {} },
    { key: { projectId: 1, status: 1 }, options: {} }
  ],
  tasks: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { projectId: 1, category: 1 }, options: {} },
    { key: { projectId: 1, createdAt: 1 }, options: {} }
  ],
  approvals: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { 'payload.taskId': 1 }, options: {} },
    { key: { projectId: 1, createdAt: 1 }, options: {} }
  ],
  execution_records: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, taskId: 1 }, options: {} },
    { key: { taskId: 1, attemptNumber: 1 }, options: {} },
    { key: { projectId: 1, executionStatus: 1 }, options: {} },
    { key: { projectId: 1, createdAt: 1 }, options: {} }
  ],
  execution_attempts: [
    { key: { attemptId: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, attemptId: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, logicalOperationId: 1, createdAt: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, logicalOperationId: 1 }, options: { unique: true, partialFilterExpression: { state: { $in: ['intent_recorded', 'dispatch_in_progress', 'provider_accepted'] } } } },
    { key: { organizationId: 1, projectId: 1, claimId: 1, leaseExpiresAt: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, claimId: 1 }, options: { unique: true, partialFilterExpression: { claimId: { $type: 'string' } } } },
    { key: { providerId: 1, providerRequestId: 1 }, options: { unique: true, partialFilterExpression: { providerRequestId: { $type: 'string' } } } }
  ],
  operational_runs: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, id: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { projectId: 1, createdAt: -1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, runType: 1, scopeKey: 1, status: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, runType: 1, scopeKey: 1 }, options: { unique: true, partialFilterExpression: { runType: 'seo_operations_control', status: { $in: ['pending', 'running'] } } } },
    { key: { id: 1, recordVersion: 1 }, options: {} }
  ],
  audit_events: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, createdAt: 1 }, options: {} },
    { key: { projectId: 1, createdAt: 1 }, options: {} },
    { key: { actorUserId: 1, createdAt: 1 }, options: {} },
    { key: { action: 1, createdAt: 1 }, options: {} },
    { key: { category: 1, createdAt: 1 }, options: {} },
    { key: { targetType: 1, targetId: 1 }, options: {} },
    { key: { requestId: 1 }, options: {} },
    { key: { workflowId: 1 }, options: {} },
    { key: { runId: 1 }, options: {} }
  ],
  jobs: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, createdAt: 1 }, options: {} },
    { key: { projectId: 1, status: 1, createdAt: 1 }, options: {} },
    { key: { status: 1, availableAt: 1 }, options: {} },
    { key: { scheduledFor: 1, status: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, jobType: 1, idempotencyKey: 1 }, options: {} },
    { key: { workflowId: 1 }, options: {} },
    { key: { runId: 1 }, options: {} },
    { key: { taskId: 1 }, options: {} }
  ],
  domain_events: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, occurredAt: 1 }, options: {} },
    { key: { projectId: 1, occurredAt: 1 }, options: {} },
    { key: { eventType: 1, occurredAt: 1 }, options: {} },
    { key: { sourceType: 1, sourceId: 1 }, options: {} },
    { key: { workflowId: 1 }, options: {} },
    { key: { runId: 1 }, options: {} },
    { key: { taskId: 1 }, options: {} }
  ],
  notifications: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, createdAt: 1 }, options: {} },
    { key: { projectId: 1, createdAt: 1 }, options: {} },
    { key: { recipientUserId: 1, createdAt: 1 }, options: {} },
    { key: { recipientUserId: 1, readStatus: 1, createdAt: 1 }, options: {} },
    { key: { deliveryStatus: 1, createdAt: 1 }, options: {} },
    { key: { channel: 1, deliveryStatus: 1 }, options: {} },
    { key: { organizationId: 1, recipientUserId: 1, channel: 1, deduplicationKey: 1 }, options: { unique: true } },
    { key: { eventId: 1 }, options: {} }
  ],
  notification_preferences: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, userId: 1, eventType: 1, channel: 1 }, options: { unique: true } },
    { key: { userId: 1 }, options: {} }
  ],
  report_snapshots: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, generatedAt: 1 }, options: {} },
    { key: { projectId: 1, generatedAt: 1 }, options: {} },
    { key: { reportType: 1, generatedAt: 1 }, options: {} }
  ],
  search_markets: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, status: 1 }, options: {} }
  ],
  seo_keywords: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, marketId: 1, status: 1 }, options: {} },
    { key: { projectId: 1, normalizedKeyword: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, marketId: 1, normalizedKeyword: 1 }, options: { unique: true } },
    { key: { targetPageId: 1 }, options: {} }
  ],
  project_pages: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, normalizedUrl: 1 }, options: { unique: true } },
    { key: { primaryKeywordId: 1 }, options: {} }
  ],
  seo_competitors: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, normalizedDomain: 1 }, options: { unique: true } }
  ],
  serp_snapshots: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, keywordId: 1, capturedAt: 1 }, options: {} },
    { key: { projectId: 1, marketId: 1, capturedAt: 1 }, options: {} },
    { key: { keywordId: 1, capturedAt: 1 }, options: {} },
    { key: { capturedAt: 1 }, options: {} }
  ],
  keyword_metrics_snapshots: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, keywordId: 1, capturedAt: 1 }, options: {} },
    { key: { projectId: 1, marketId: 1, capturedAt: 1 }, options: {} },
    { key: { keywordId: 1, capturedAt: 1 }, options: {} },
    { key: { capturedAt: 1 }, options: {} }
  ],
  technical_page_snapshots: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, projectPageId: 1, capturedAt: 1 }, options: {} },
    { key: { projectId: 1, capturedAt: 1 }, options: {} }
  ],
  technical_seo_issues: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1, severity: 1 }, options: {} },
    { key: { projectPageId: 1, status: 1 }, options: {} },
    { key: { snapshotId: 1 }, options: {} },
    { key: { crawlRunId: 1 }, options: {} }
  ],
  technical_crawl_runs: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, createdAt: 1 }, options: {} },
    { key: { projectId: 1, status: 1 }, options: {} }
  ],
  project_internal_links: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, sourcePageId: 1 }, options: {} },
    { key: { projectId: 1, targetPageId: 1 }, options: {} }
  ],
  site_discovery_runs: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, createdAt: -1 }, options: {} },
    { key: { projectId: 1, status: 1 }, options: {} }
  ],
  discovered_urls: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, normalizedUrl: 1 }, options: { unique: true } },
    { key: { projectId: 1, scopeStatus: 1 }, options: {} },
    { key: { projectId: 1, host: 1 }, options: {} }
  ],
  sitemap_sources: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, url: 1 }, options: { unique: true } },
    { key: { projectId: 1, type: 1 }, options: {} }
  ],
  robots_snapshots: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, fetchedAt: -1 }, options: {} },
    { key: { projectId: 1, fetchStatus: 1 }, options: {} }
  ],
  site_crawl_runs: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, createdAt: -1 }, options: {} },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { discoveryRunId: 1 }, options: {} }
  ],
  content_items: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { projectPageId: 1 }, options: {} },
    { key: { primaryKeywordId: 1 }, options: {} }
  ],
  content_analysis_snapshots: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, contentItemId: 1, capturedAt: 1 }, options: {} }
  ],
  content_opportunities: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1, opportunityType: 1 }, options: {} },
    { key: { keywordId: 1 }, options: {} },
    { key: { contentItemId: 1 }, options: {} }
  ],
  content_briefs: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { keywordId: 1 }, options: {} },
    { key: { contentItemId: 1 }, options: {} }
  ],
  search_performance_sources: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, provider: 1 }, options: {} }
  ],
  performance_sync_runs: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, startedAt: 1 }, options: {} },
    { key: { sourceId: 1, startedAt: 1 }, options: {} }
  ],
  search_performance_records: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, date: 1 }, options: {} },
    { key: { projectId: 1, normalizedQuery: 1, date: 1 }, options: {} },
    { key: { projectId: 1, normalizedPageUrl: 1, date: 1 }, options: {} },
    { key: { projectId: 1, syncRunId: 1 }, options: {} },
    { key: { observationKey: 1 }, options: { unique: true } }
  ],
  search_performance_signals: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, signalType: 1, status: 1 }, options: {} },
    { key: { keywordId: 1 }, options: {} },
    { key: { projectPageId: 1 }, options: {} }
  ],
  seo_changes: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, appliedAt: 1 }, options: {} },
    { key: { projectId: 1, changeType: 1, appliedAt: 1 }, options: {} },
    { key: { changeSetId: 1 }, options: {} },
    { key: { 'affectedEntities.entityType': 1, 'affectedEntities.entityId': 1 }, options: {} }
  ],
  seo_change_sets: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, appliedAt: 1 }, options: {} }
  ],
  seo_impact_observations: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { changeId: 1 }, options: {} },
    { key: { changeSetId: 1 }, options: {} },
    { key: { affectedEntityType: 1, affectedEntityId: 1 }, options: {} },
    { key: { projectId: 1, observedAt: 1 }, options: {} },
    { key: { status: 1 }, options: {} },
    { key: { dedupeKey: 1 }, options: { unique: true } }
  ],
  seo_learning_evidence: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, observedAt: 1 }, options: {} },
    { key: { projectId: 1, evidenceType: 1 }, options: {} },
    { key: { impactObservationId: 1 }, options: {} },
    { key: { dedupeKey: 1 }, options: { unique: true } }
  ],
  seo_learning_patterns: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, patternType: 1 }, options: {} },
    { key: { projectId: 1, evidenceStrength: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, patternType: 1, patternKey: 1 }, options: { unique: true } }
  ],
  seo_optimization_candidates: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { projectId: 1, candidateType: 1 }, options: {} },
    { key: { learningPatternId: 1 }, options: {} },
    { key: { dedupeKey: 1 }, options: {} }
  ],
  unified_seo_opportunities: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, fingerprint: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1, updatedAt: -1 }, options: {} },
    { key: { projectId: 1, category: 1, status: 1 }, options: {} },
    { key: { projectId: 1, primaryEntityType: 1, primaryEntityId: 1 }, options: {} }
  ],
  opportunity_relationships: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1 }, options: {} },
    { key: { projectId: 1, fromOpportunityId: 1 }, options: {} },
    { key: { projectId: 1, toOpportunityId: 1 }, options: {} },
    { key: { projectId: 1, fromOpportunityId: 1, toOpportunityId: 1, relationshipType: 1 }, options: { unique: true } }
  ],
  seo_strategy_plans: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, status: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, strategyType: 1, generatedAt: -1 }, options: {} },
    { key: { policyId: 1, policyVersion: 1 }, options: {} },
    { key: { supersedesStrategyPlanId: 1 }, options: {} }
  ],
  strategy_recommendations: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, strategyPlanId: 1 }, options: {} },
    { key: { projectId: 1, priorityBand: 1, status: 1 }, options: {} },
    { key: { strategyPlanId: 1, status: 1 }, options: {} }
  ],
  strategy_constraints: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, status: 1 }, options: {} },
    { key: { projectId: 1, type: 1, classification: 1 }, options: {} }
  ],
  strategy_reviews: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, strategyPlanId: 1 }, options: {} },
    { key: { strategyPlanId: 1, action: 1, createdAt: -1 }, options: {} }
  ],
  ai_intelligence_requests: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, status: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, capability: 1 }, options: {} },
    { key: { requestFingerprint: 1 }, options: {} }
  ],
  ai_intelligence_results: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, capability: 1 }, options: {} },
    { key: { requestId: 1 }, options: {} },
    { key: { projectId: 1, groundingStatus: 1, generatedAt: -1 }, options: {} },
    { key: { projectId: 1, freshness: 1, generatedAt: -1 }, options: {} }
  ],
  ai_usage_records: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, createdAt: -1 }, options: {} },
    { key: { requestId: 1 }, options: {} },
    { key: { capability: 1, provider: 1 }, options: {} }
  ],
  ai_review_records: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, resultId: 1 }, options: {} },
    { key: { requestId: 1 }, options: {} },
    { key: { decision: 1, createdAt: -1 }, options: {} }
  ],
  seo_decisions: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, status: 1 }, options: {} },
    { key: { organizationId: 1, projectId: 1, decisionType: 1 }, options: {} },
    { key: { 'metadata.proposalFingerprint': 1 }, options: {} }
  ],
  action_candidates: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, lifecycleState: 1 }, options: {} },
    { key: { decisionId: 1 }, options: {} },
    { key: { 'metadata.actionFingerprint': 1 }, options: {} }
  ],
  action_dependencies: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, actionCandidateId: 1 }, options: {} },
    { key: { projectId: 1, dependsOnActionCandidateId: 1 }, options: {} }
  ],
  action_conflicts: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, status: 1 }, options: {} },
    { key: { projectId: 1, conflictType: 1 }, options: {} }
  ],
  action_verification_plans: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, actionCandidateId: 1 }, options: {} }
  ],
  action_verifications: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { organizationId: 1, projectId: 1, dedupeKey: 1 }, options: { unique: true } },
    { key: { projectId: 1, actionCandidateId: 1 }, options: {} },
    { key: { executionRecordId: 1 }, options: {} }
  ],
  action_progression_assessments: [
    { key: { id: 1 }, options: { unique: true } },
    { key: { projectId: 1, actionCandidateId: 1, evaluatedAt: -1 }, options: {} }
  ]
};

export class MongoIndexManager {
  constructor({ definitions = MONGO_INDEX_DEFINITIONS } = {}) {
    this.definitions = definitions;
  }

  listDefinitions() {
    return this.definitions;
  }

  async initialize(database) {
    const created = [];
    for (const [collectionName, indexes] of Object.entries(this.definitions)) {
      for (const definition of indexes) {
        await database.collection(collectionName).createIndex(definition.key, definition.options || {});
        created.push({ collectionName, key: definition.key, options: definition.options || {} });
      }
    }
    return { success: true, count: created.length, indexes: created };
  }
}
