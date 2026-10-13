export function serializeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    status: user.status
  };
}

export function serializeOrganization(organization) {
  if (!organization) return null;
  return {
    id: organization.id,
    name: organization.name,
    slug: organization.slug,
    status: organization.status,
    plan: organization.plan,
    createdAt: organization.createdAt,
    updatedAt: organization.updatedAt
  };
}

export function serializeMembership(membership) {
  if (!membership) return null;
  return {
    id: membership.id,
    organizationId: membership.organizationId,
    userId: membership.userId,
    role: membership.role,
    status: membership.status,
    createdAt: membership.createdAt,
    updatedAt: membership.updatedAt
  };
}

export function serializeProject(project) {
  if (!project) return null;
  return {
    id: project.id,
    organizationId: project.organizationId,
    organizationName: project.organizationName,
    projectName: project.projectName,
    domain: project.domain,
    websiteUrl: project.websiteUrl,
    industry: project.industry,
    language: project.language,
    targetCountry: project.targetCountry,
    competitors: project.competitors || [],
    goals: project.goals || null,
    status: project.status,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt
  };
}

export function serializeProspect(prospect) {
  if (!prospect) return null;
  return {
    id: prospect.id,
    organizationId: prospect.organizationId,
    projectId: prospect.projectId,
    domain: prospect.domain,
    websiteUrl: prospect.websiteUrl,
    category: prospect.category,
    source: prospect.source,
    contactEmail: prospect.contactEmail,
    contactPage: prospect.contactPage,
    targetPage: prospect.targetPage,
    anchorText: prospect.anchorText,
    priority: prospect.priority,
    status: prospect.status,
    notes: prospect.notes,
    createdAt: prospect.createdAt,
    updatedAt: prospect.updatedAt
  };
}

export function serializeTask(task) {
  if (!task) return null;
  return {
    id: task.id,
    organizationId: task.organizationId,
    projectId: task.projectId,
    workflowId: task.workflowId,
    title: task.title,
    description: task.description,
    category: task.category,
    priority: task.priority,
    status: task.status,
    assignedRole: task.assignedRole,
    estimatedHours: task.estimatedHours,
    dueDate: task.dueDate,
    dependencies: task.dependencies || [],
    sourceAgent: task.sourceAgent,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt
  };
}

export function serializeApproval(approval) {
  if (!approval) return null;
  return {
    id: approval.id,
    organizationId: approval.organizationId,
    projectId: approval.projectId,
    actionType: approval.actionType,
    requiredPermission: approval.requiredPermission,
    title: approval.title,
    description: approval.description,
    payload: approval.payload || {},
    status: approval.status,
    decisionBy: approval.decisionBy,
    decisionNote: approval.decisionNote,
    createdAt: approval.createdAt,
    updatedAt: approval.updatedAt
  };
}

export function serializeRun(run) {
  if (!run) return null;
  return {
    id: run.id,
    runId: run.runId || run.id,
    organizationId: run.organizationId,
    projectId: run.projectId,
    workflowId: run.workflowId,
    runType: run.runType,
    status: run.status,
    currentStage: run.currentStage,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    durationMs: run.durationMs,
    metrics: run.metrics || {},
    warnings: run.warnings || [],
    errors: run.errors || [],
    health: run.health,
    stageSummary: run.stageSummary || run.stages
  };
}

export function serializeSeoOperationsRun(run) {
  if (!run) return null;
  const control = run.metadata?.controlPlane || {};
  return {
    id: run.id,
    organizationId: run.organizationId,
    projectId: run.projectId,
    runType: run.runType,
    scopeKey: run.scopeKey,
    status: run.status,
    currentStage: run.currentStage,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    durationMs: run.durationMs,
    recordVersion: run.recordVersion,
    metrics: {
      controlPlanePasses: run.metrics?.controlPlanePasses || 0,
      coordinationResults: run.metrics?.coordinationResults || 0,
      attentionItemsProjected: run.metrics?.attentionItemsProjected || 0,
      followUpsRequested: run.metrics?.followUpsRequested || 0,
      reconciliationsPerformed: run.metrics?.reconciliationsPerformed || 0,
      jobsScheduled: run.metrics?.jobsScheduled || 0,
      jobsReused: run.metrics?.jobsReused || 0,
      humanGatedCount: run.metrics?.humanGatedCount || 0,
      blockedCount: run.metrics?.blockedCount || 0,
      deferredCount: run.metrics?.deferredCount || 0
    },
    warnings: (run.warnings || []).slice(0, 10),
    errors: (run.errors || []).slice(0, 5),
    controlPlane: {
      stateVersion: control.stateVersion || null,
      assessmentId: control.assessmentId || null,
      planId: control.planId || null,
      passCount: control.passCount || 0,
      revalidationCount: control.revalidationCount || 0,
      attentionItemCount: control.attentionItemCount || 0,
      followUpCount: control.followUpCount || 0,
      reconciliationCount: control.reconciliationCount || 0,
      resultSummaries: control.resultSummaries || [],
      attentionSummaries: control.attentionSummaries || [],
      followUpSummaries: control.followUpSummaries || [],
      reconciliationSummaries: control.reconciliationSummaries || []
    },
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
}

export function serializeSeoOperationsAttentionItem(item) {
  if (!item) return null;
  return {
    attentionId: item.attentionId,
    organizationId: item.organizationId,
    projectId: item.projectId,
    attentionType: item.attentionType,
    sourceDomain: item.sourceDomain,
    sourceRefs: item.sourceRefs || [],
    reasonCodes: item.reasonCodes || [],
    urgency: item.urgency,
    authoritativeWorkflow: item.authoritativeWorkflow,
    requiredPermission: item.requiredPermission,
    firstObservedAt: item.firstObservedAt,
    lastObservedAt: item.lastObservedAt,
    sourceStateVersion: item.sourceStateVersion,
    idempotencyKey: item.idempotencyKey
  };
}

export function serializeAuditEvent(event) {
  if (!event) return null;
  return {
    id: event.id,
    timestamp: event.timestamp,
    organizationId: event.organizationId || undefined,
    projectId: event.projectId || undefined,
    actorUserId: event.actorUserId,
    actorRole: event.actorRole,
    action: event.action,
    category: event.category,
    targetType: event.targetType,
    targetId: event.targetId,
    outcome: event.outcome,
    requestId: event.requestId || undefined,
    workflowId: event.workflowId || undefined,
    runId: event.runId || undefined,
    summary: event.summary,
    metadata: event.metadata || {}
  };
}

export function serializeJob(job) {
  if (!job) return null;
  return {
    id: job.id,
    organizationId: job.organizationId,
    projectId: job.projectId || undefined,
    jobType: job.jobType,
    jobName: job.jobName,
    status: job.status,
    priority: job.priority,
    scheduledFor: job.scheduledFor,
    availableAt: job.availableAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    failedAt: job.failedAt,
    cancelledAt: job.cancelledAt,
    attemptNumber: job.attemptNumber,
    maxAttempts: job.maxAttempts,
    ownership: job.ownership,
    source: job.source,
    createdByUserId: job.createdByUserId,
    workflowId: job.workflowId || undefined,
    runId: job.runId || undefined,
    taskId: job.taskId || undefined,
    lastError: job.lastError?.code ? { code: job.lastError.code, message: job.lastError.message, reason: job.lastError.reason, retryable: job.lastError.retryable } : {},
    metadata: job.metadata || {},
    createdAt: job.createdAt,
    updatedAt: job.updatedAt
  };
}

export function serializeNotification(notification) {
  if (!notification) return null;
  return {
    id: notification.id,
    organizationId: notification.organizationId,
    projectId: notification.projectId || undefined,
    eventId: notification.eventId,
    eventType: notification.eventType,
    notificationType: notification.notificationType,
    recipientUserId: notification.recipientUserId,
    channel: notification.channel,
    title: notification.title,
    message: notification.message,
    deliveryStatus: notification.deliveryStatus,
    readStatus: notification.readStatus,
    priority: notification.priority,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
    updatedAt: notification.updatedAt,
    metadata: notification.metadata || {}
  };
}

export function serializeReportSnapshot(snapshot) {
  if (!snapshot) return null;
  return {
    id: snapshot.id,
    organizationId: snapshot.organizationId,
    projectId: snapshot.projectId || undefined,
    reportType: snapshot.reportType,
    periodStart: snapshot.periodStart,
    periodEnd: snapshot.periodEnd,
    generatedAt: snapshot.generatedAt,
    generatedByUserId: snapshot.generatedByUserId,
    data: snapshot.data || {},
    metadata: snapshot.metadata || {},
    createdAt: snapshot.createdAt
  };
}

export function serializeSearchMarket(market) {
  if (!market) return null;
  return { id: market.id, organizationId: market.organizationId, projectId: market.projectId, countryCode: market.countryCode, locationCode: market.locationCode, languageCode: market.languageCode, searchEngine: market.searchEngine, device: market.device, isPrimary: market.isPrimary, status: market.status, createdAt: market.createdAt, updatedAt: market.updatedAt };
}

export function serializeSeoKeyword(keyword) {
  if (!keyword) return null;
  return { id: keyword.id, organizationId: keyword.organizationId, projectId: keyword.projectId, keyword: keyword.keyword, normalizedKeyword: keyword.normalizedKeyword, marketId: keyword.marketId, intent: keyword.intent, status: keyword.status, priority: keyword.priority, targetPageId: keyword.targetPageId || undefined, source: keyword.source, tags: keyword.tags || [], notes: keyword.notes, createdAt: keyword.createdAt, updatedAt: keyword.updatedAt };
}

export function serializeProjectPage(page) {
  if (!page) return null;
  return { id: page.id, organizationId: page.organizationId, projectId: page.projectId, url: page.url, normalizedUrl: page.normalizedUrl, path: page.path, pageType: page.pageType, status: page.status, canonicalUrl: page.canonicalUrl || undefined, title: page.title, primaryKeywordId: page.primaryKeywordId || undefined, createdAt: page.createdAt, updatedAt: page.updatedAt };
}

export function serializeSeoCompetitor(competitor) {
  if (!competitor) return null;
  return { id: competitor.id, organizationId: competitor.organizationId, projectId: competitor.projectId, domain: competitor.domain, normalizedDomain: competitor.normalizedDomain, websiteUrl: competitor.websiteUrl, competitorType: competitor.competitorType, status: competitor.status, source: competitor.source, priority: competitor.priority, notes: competitor.notes, createdAt: competitor.createdAt, updatedAt: competitor.updatedAt };
}

export function serializeTechnicalSnapshot(snapshot) {
  if (!snapshot) return null;
  return { id: snapshot.id, organizationId: snapshot.organizationId, projectId: snapshot.projectId, projectPageId: snapshot.projectPageId, requestedUrl: snapshot.requestedUrl, finalUrl: snapshot.finalUrl, capturedAt: snapshot.capturedAt, fetchProvider: snapshot.fetchProvider, statusCode: snapshot.statusCode, contentType: snapshot.contentType, redirectChain: snapshot.redirectChain || [], pageData: snapshot.pageData || {}, technicalSignals: snapshot.technicalSignals || {}, metadata: snapshot.metadata || {}, createdAt: snapshot.createdAt };
}

export function serializeTechnicalIssue(issue) {
  if (!issue) return null;
  return { id: issue.id, organizationId: issue.organizationId, projectId: issue.projectId, projectPageId: issue.projectPageId, snapshotId: issue.snapshotId, crawlRunId: issue.crawlRunId || undefined, issueCode: issue.issueCode, category: issue.category, severity: issue.severity, title: issue.title, description: issue.description, evidence: issue.evidence || {}, status: issue.status, detectedAt: issue.detectedAt, resolvedAt: issue.resolvedAt || undefined, metadata: issue.metadata || {}, createdAt: issue.createdAt, updatedAt: issue.updatedAt };
}

export function serializeTechnicalCrawlRun(crawl) {
  if (!crawl) return null;
  return { id: crawl.id, organizationId: crawl.organizationId, projectId: crawl.projectId, status: crawl.status, scope: crawl.scope || {}, startedAt: crawl.startedAt, completedAt: crawl.completedAt, pagesRequested: crawl.pagesRequested, pagesFetched: crawl.pagesFetched, pagesSucceeded: crawl.pagesSucceeded, pagesFailed: crawl.pagesFailed, issuesFound: crawl.issuesFound, createdByUserId: crawl.createdByUserId, metadata: crawl.metadata || {}, createdAt: crawl.createdAt, updatedAt: crawl.updatedAt };
}

export function serializeSiteDiscoveryRun(run) {
  if (!run) return null;
  return { id: run.id, organizationId: run.organizationId, projectId: run.projectId, status: run.status, startedAt: run.startedAt, completedAt: run.completedAt, sourceTypes: run.sourceTypes || [], limits: run.limits || {}, discoveredCount: run.discoveredCount, acceptedCount: run.acceptedCount, rejectedCount: run.rejectedCount, coverageStatus: run.coverageStatus, metadata: run.metadata || {}, createdAt: run.createdAt, updatedAt: run.updatedAt };
}

export function serializeDiscoveredUrl(url) {
  if (!url) return null;
  return { id: url.id, organizationId: url.organizationId, projectId: url.projectId, normalizedUrl: url.normalizedUrl, originalUrl: url.originalUrl, host: url.host, path: url.path, discoverySources: url.discoverySources || [], firstDiscoveredAt: url.firstDiscoveredAt, lastDiscoveredAt: url.lastDiscoveredAt, minimumDepth: url.minimumDepth, scopeStatus: url.scopeStatus, projectPageId: url.projectPageId || undefined, metadata: url.metadata || {}, createdAt: url.createdAt, updatedAt: url.updatedAt };
}

export function serializeSitemapSource(source) {
  if (!source) return null;
  return { id: source.id, organizationId: source.organizationId, projectId: source.projectId, url: source.url, type: source.type, status: source.status, parentSitemapId: source.parentSitemapId || undefined, discoveredFrom: source.discoveredFrom, lastFetchedAt: source.lastFetchedAt, lastProcessedAt: source.lastProcessedAt, contentHash: source.contentHash || undefined, urlCount: source.urlCount, childSitemapCount: source.childSitemapCount, metadata: source.metadata || {}, createdAt: source.createdAt, updatedAt: source.updatedAt };
}

export function serializeRobotsSnapshot(snapshot) {
  if (!snapshot) return null;
  return { id: snapshot.id, organizationId: snapshot.organizationId, projectId: snapshot.projectId, url: snapshot.url, fetchedAt: snapshot.fetchedAt, statusCode: snapshot.statusCode, fetchStatus: snapshot.fetchStatus, contentHash: snapshot.contentHash, declaredSitemaps: snapshot.declaredSitemaps || [], parserStatus: snapshot.parserStatus, metadata: snapshot.metadata || {}, createdAt: snapshot.createdAt };
}

export function serializeSiteCrawlRun(run) {
  if (!run) return null;
  return { id: run.id, organizationId: run.organizationId, projectId: run.projectId, discoveryRunId: run.discoveryRunId || undefined, status: run.status, startedAt: run.startedAt, completedAt: run.completedAt, seedUrls: run.seedUrls || [], crawlBudget: run.crawlBudget || {}, queuedCount: run.queuedCount, visitedCount: run.visitedCount, successCount: run.successCount, failureCount: run.failureCount, blockedCount: run.blockedCount, maxDepthReached: run.maxDepthReached, coverageStatus: run.coverageStatus, metadata: run.metadata || {}, createdAt: run.createdAt, updatedAt: run.updatedAt };
}

export function serializeUnifiedSeoOpportunity(opportunity) {
  if (!opportunity) return null;
  return { id: opportunity.id, organizationId: opportunity.organizationId, projectId: opportunity.projectId, opportunityType: opportunity.opportunityType, category: opportunity.category, title: opportunity.title, summary: opportunity.summary, status: opportunity.status, scope: opportunity.scope, primaryEntityType: opportunity.primaryEntityType, primaryEntityId: opportunity.primaryEntityId, sourceReferences: opportunity.sourceReferences || [], evidenceReferences: opportunity.evidenceReferences || [], entityReferences: opportunity.entityReferences || [], priorityDimensions: opportunity.priorityDimensions || {}, freshness: opportunity.freshness || {}, fingerprint: opportunity.fingerprint, taskId: opportunity.taskId || undefined, recurrenceOfOpportunityId: opportunity.recurrenceOfOpportunityId || undefined, metadata: opportunity.metadata || {}, createdAt: opportunity.createdAt, updatedAt: opportunity.updatedAt };
}

export function serializeOpportunityRelationship(relationship) {
  if (!relationship) return null;
  return { id: relationship.id, organizationId: relationship.organizationId, projectId: relationship.projectId, fromOpportunityId: relationship.fromOpportunityId, toOpportunityId: relationship.toOpportunityId, relationshipType: relationship.relationshipType, evidence: relationship.evidence || {}, createdAt: relationship.createdAt };
}

export function serializeSeoStrategyPlan(plan) {
  if (!plan) return null;
  return { id: plan.id, organizationId: plan.organizationId, projectId: plan.projectId, strategyType: plan.strategyType, status: plan.status, planningHorizon: plan.planningHorizon, goalReferences: plan.goalReferences || [], opportunityReferences: plan.opportunityReferences || [], constraintReferences: plan.constraintReferences || [], strategicThemes: plan.strategicThemes || [], recommendationReferences: plan.recommendationReferences || [], policyId: plan.policyId, policyVersion: plan.policyVersion, generatedAt: plan.generatedAt, supersedesStrategyPlanId: plan.supersedesStrategyPlanId || undefined, createdBy: plan.createdBy, inputSnapshotFingerprint: plan.inputSnapshotFingerprint, metadata: plan.metadata || {}, createdAt: plan.createdAt, updatedAt: plan.updatedAt };
}

export function serializeStrategicRecommendation(recommendation) {
  if (!recommendation) return null;
  return { id: recommendation.id, strategyPlanId: recommendation.strategyPlanId, organizationId: recommendation.organizationId, projectId: recommendation.projectId, title: recommendation.title, summary: recommendation.summary, category: recommendation.category, opportunityReferences: recommendation.opportunityReferences || [], goalReferences: recommendation.goalReferences || [], priorityBand: recommendation.priorityBand, priorityRationale: recommendation.priorityRationale || {}, impactPotential: recommendation.impactPotential, urgency: recommendation.urgency, effort: recommendation.effort, risk: recommendation.risk, evidenceStrength: recommendation.evidenceStrength, businessAlignment: recommendation.businessAlignment, freshness: recommendation.freshness, dependencyReferences: recommendation.dependencyReferences || [], constraintReferences: recommendation.constraintReferences || [], recommendedSequence: recommendation.recommendedSequence || {}, planningHorizon: recommendation.planningHorizon, status: recommendation.status, explanation: recommendation.explanation || {}, metadata: recommendation.metadata || {}, createdAt: recommendation.createdAt, updatedAt: recommendation.updatedAt };
}

export function serializeStrategyReview(review) {
  if (!review) return null;
  return { id: review.id, organizationId: review.organizationId, projectId: review.projectId, strategyPlanId: review.strategyPlanId, action: review.action, selectedRecommendationIds: review.selectedRecommendationIds || [], systemRecommendation: review.systemRecommendation || {}, humanDecision: review.humanDecision || {}, actorUserId: review.actorUserId, reason: review.reason, createdAt: review.createdAt, metadata: review.metadata || {} };
}

export function serializeContentItem(item) {
  if (!item) return null;
  return { id: item.id, organizationId: item.organizationId, projectId: item.projectId, projectPageId: item.projectPageId || undefined, contentType: item.contentType, title: item.title, slug: item.slug, status: item.status, primaryKeywordId: item.primaryKeywordId || undefined, secondaryKeywordIds: item.secondaryKeywordIds || [], searchIntent: item.searchIntent, topic: item.topic, language: item.language, wordCount: item.wordCount, publishedAt: item.publishedAt || undefined, lastReviewedAt: item.lastReviewedAt || undefined, source: item.source, metadata: item.metadata || {}, createdAt: item.createdAt, updatedAt: item.updatedAt };
}

export function serializeContentOpportunity(opportunity) {
  if (!opportunity) return null;
  return { id: opportunity.id, organizationId: opportunity.organizationId, projectId: opportunity.projectId, opportunityType: opportunity.opportunityType, keywordId: opportunity.keywordId || undefined, contentItemId: opportunity.contentItemId || undefined, projectPageId: opportunity.projectPageId || undefined, competitorId: opportunity.competitorId || undefined, priority: opportunity.priority, status: opportunity.status, evidence: opportunity.evidence || {}, source: opportunity.source, detectedAt: opportunity.detectedAt, metadata: opportunity.metadata || {}, createdAt: opportunity.createdAt, updatedAt: opportunity.updatedAt };
}

export function serializeContentBrief(brief) {
  if (!brief) return null;
  return { id: brief.id, organizationId: brief.organizationId, projectId: brief.projectId, keywordId: brief.keywordId, marketId: brief.marketId || undefined, contentItemId: brief.contentItemId || undefined, title: brief.title, objective: brief.objective, searchIntent: brief.searchIntent, targetPageType: brief.targetPageType, recommendedSections: brief.recommendedSections || [], supportingKeywords: brief.supportingKeywords || [], competitorEvidence: brief.competitorEvidence || [], serpEvidence: brief.serpEvidence || {}, status: brief.status, createdBy: brief.createdBy, metadata: brief.metadata || {}, createdAt: brief.createdAt, updatedAt: brief.updatedAt };
}

export function serializeSearchPerformanceSignal(signal) {
  if (!signal) return null;
  return { id: signal.id, organizationId: signal.organizationId, projectId: signal.projectId, signalType: signal.signalType, query: signal.query || undefined, keywordId: signal.keywordId || undefined, projectPageId: signal.projectPageId || undefined, contentItemId: signal.contentItemId || undefined, periodStart: signal.periodStart, periodEnd: signal.periodEnd, priority: signal.priority, evidence: signal.evidence || {}, status: signal.status, detectedAt: signal.detectedAt, metadata: signal.metadata || {}, createdAt: signal.createdAt, updatedAt: signal.updatedAt };
}

export function serializePerformanceSyncRun(run) {
  if (!run) return null;
  return { id: run.id, organizationId: run.organizationId, projectId: run.projectId, sourceId: run.sourceId, periodStart: run.periodStart, periodEnd: run.periodEnd, status: run.status, requestedDimensions: run.requestedDimensions || [], recordCount: run.recordCount, provider: run.provider, startedAt: run.startedAt, completedAt: run.completedAt || undefined, partial: run.partial, truncated: run.truncated, errorSummary: run.errorSummary || undefined, metadata: run.metadata || {}, createdAt: run.createdAt, updatedAt: run.updatedAt };
}

export function serializeSeoChange(change) {
  if (!change) return null;
  return { id: change.id, organizationId: change.organizationId, projectId: change.projectId, changeSetId: change.changeSetId || undefined, changeType: change.changeType, title: change.title, description: change.description, status: change.status, appliedAt: change.appliedAt || undefined, recordedAt: change.recordedAt, initiatedBy: change.initiatedBy || undefined, performedBy: change.performedBy || undefined, sourceType: change.sourceType, sourceId: change.sourceId || undefined, taskId: change.taskId || undefined, approvalId: change.approvalId || undefined, executionRecordId: change.executionRecordId || undefined, operationalRunId: change.operationalRunId || undefined, jobId: change.jobId || undefined, affectedEntities: change.affectedEntities || [], revertedChangeId: change.revertedChangeId || undefined, revertedByChangeId: change.revertedByChangeId || undefined, metadata: change.metadata || {}, createdAt: change.createdAt, updatedAt: change.updatedAt };
}

export function serializeSeoChangeSet(changeSet) {
  if (!changeSet) return null;
  return { id: changeSet.id, organizationId: changeSet.organizationId, projectId: changeSet.projectId, title: changeSet.title, description: changeSet.description, sourceType: changeSet.sourceType, sourceId: changeSet.sourceId || undefined, taskId: changeSet.taskId || undefined, operationalRunId: changeSet.operationalRunId || undefined, status: changeSet.status, appliedAt: changeSet.appliedAt || undefined, metadata: changeSet.metadata || {}, createdAt: changeSet.createdAt, updatedAt: changeSet.updatedAt };
}

export function serializeSeoImpactObservation(observation) {
  if (!observation) return null;
  return { id: observation.id, organizationId: observation.organizationId, projectId: observation.projectId, changeId: observation.changeId, changeSetId: observation.changeSetId || undefined, affectedEntityType: observation.affectedEntityType, affectedEntityId: observation.affectedEntityId, baselineWindow: observation.baselineWindow || {}, observationWindow: observation.observationWindow || {}, beforeEvidence: observation.beforeEvidence || {}, afterEvidence: observation.afterEvidence || {}, comparison: observation.comparison || {}, impactDirection: observation.impactDirection, evidenceStatus: observation.evidenceStatus, evidenceCompleteness: observation.evidenceCompleteness || {}, temporalAssociation: observation.temporalAssociation, overlappingChangeIds: observation.overlappingChangeIds || [], overlappingChangeCount: observation.overlappingChangeCount, causalAttribution: observation.causalAttribution, status: observation.status, observedAt: observation.observedAt || undefined, completedAt: observation.completedAt || undefined, metadata: observation.metadata || {}, createdAt: observation.createdAt, updatedAt: observation.updatedAt };
}

export function serializeSeoLearningEvidence(evidence) {
  if (!evidence) return null;
  return { id: evidence.id, organizationId: evidence.organizationId, projectId: evidence.projectId, subjectType: evidence.subjectType, subjectId: evidence.subjectId, evidenceType: evidence.evidenceType, changeId: evidence.changeId || undefined, changeSetId: evidence.changeSetId || undefined, impactObservationId: evidence.impactObservationId || undefined, taskId: evidence.taskId || undefined, executionRecordId: evidence.executionRecordId || undefined, projectPageId: evidence.projectPageId || undefined, contentItemId: evidence.contentItemId || undefined, keywordId: evidence.keywordId || undefined, technicalIssueId: evidence.technicalIssueId || undefined, changeType: evidence.changeType || undefined, context: evidence.context || {}, observedMetrics: evidence.observedMetrics || {}, impactDirection: evidence.impactDirection, evidenceCompleteness: evidence.evidenceCompleteness, dataFreshness: evidence.dataFreshness, overlappingChangeCount: evidence.overlappingChangeCount, causalAttribution: evidence.causalAttribution, sourceType: evidence.sourceType, sourceId: evidence.sourceId, observedAt: evidence.observedAt, metadata: evidence.metadata || {}, createdAt: evidence.createdAt };
}

export function serializeSeoLearningPattern(pattern) {
  if (!pattern) return null;
  return { id: pattern.id, organizationId: pattern.organizationId, projectId: pattern.projectId, patternType: pattern.patternType, patternKey: pattern.patternKey, subjectType: pattern.subjectType, context: pattern.context || {}, sampleSize: pattern.sampleSize, directionCounts: pattern.directionCounts || {}, completenessCounts: pattern.completenessCounts || {}, overlappingEvidenceCount: pattern.overlappingEvidenceCount, contradictoryEvidenceCount: pattern.contradictoryEvidenceCount, evidenceStrength: pattern.evidenceStrength, freshness: pattern.freshness, status: pattern.status, evidenceIds: pattern.evidenceIds || [], firstObservedAt: pattern.firstObservedAt || undefined, lastObservedAt: pattern.lastObservedAt || undefined, lastCalculatedAt: pattern.lastCalculatedAt, metadata: pattern.metadata || {}, createdAt: pattern.createdAt, updatedAt: pattern.updatedAt };
}

export function serializeSeoOptimizationCandidate(candidate) {
  if (!candidate) return null;
  return { id: candidate.id, organizationId: candidate.organizationId, projectId: candidate.projectId, candidateType: candidate.candidateType, subjectType: candidate.subjectType, subjectId: candidate.subjectId, title: candidate.title, summary: candidate.summary, sourceType: candidate.sourceType, sourceId: candidate.sourceId, learningPatternId: candidate.learningPatternId || undefined, impactObservationId: candidate.impactObservationId || undefined, performanceSignalId: candidate.performanceSignalId || undefined, technicalIssueId: candidate.technicalIssueId || undefined, contentOpportunityId: candidate.contentOpportunityId || undefined, evidenceStrength: candidate.evidenceStrength, evidenceSummary: candidate.evidenceSummary || {}, priorityInputs: candidate.priorityInputs || {}, status: candidate.status, taskId: candidate.taskId || undefined, detectedAt: candidate.detectedAt, resolvedAt: candidate.resolvedAt || undefined, metadata: candidate.metadata || {}, createdAt: candidate.createdAt, updatedAt: candidate.updatedAt };
}
