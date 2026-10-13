import { AccessControlService } from '../services/access-control-service.js';
import { ApprovalService } from '../services/approval-service.js';
import { ExecutionMonitoringService } from '../services/execution-monitoring-service.js';
import { ExecutionTrackingService } from '../services/execution-tracking-service.js';
import { OperationalOrchestratorService } from '../services/operational-orchestrator-service.js';
import { OrganizationMembershipService } from '../services/organization-membership-service.js';
import { OrganizationService } from '../services/organization-service.js';
import { ProjectService } from '../services/project-service.js';
import { ProspectService } from '../services/prospect-service.js';
import { RecoveryService } from '../services/recovery-service.js';
import { ReportingService } from '../services/reporting-service.js';
import { TaskExecutionService } from '../services/task-execution-service.js';
import { TaskService } from '../services/task-service.js';
import { TenantContextService } from '../services/tenant-context-service.js';
import { UserService } from '../services/user-service.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { ExecutionRepository } from '../data/execution-repository.js';
import { ExternalIdentityRepository } from '../data/external-identity-repository.js';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { OrganizationMembershipRepository } from '../data/organization-membership-repository.js';
import { OrganizationRepository } from '../data/organization-repository.js';
import { ProjectRepository } from '../data/project-repository.js';
import { ProspectRepository } from '../data/prospect-repository.js';
import { TaskRepository } from '../data/task-repository.js';
import { UserRepository } from '../data/user-repository.js';
import { ExternalIdentityService } from '../services/external-identity-service.js';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { AuditService } from '../services/audit-service.js';
import { ActivityHistoryService } from '../services/activity-history-service.js';
import { JobRepository } from '../data/job-repository.js';
import { JobService } from '../services/job-service.js';
import { SchedulerService } from '../services/scheduler-service.js';
import { DomainEventRepository } from '../data/domain-event-repository.js';
import { NotificationRepository } from '../data/notification-repository.js';
import { NotificationPreferenceRepository } from '../data/notification-preference-repository.js';
import { ReportSnapshotRepository } from '../data/report-snapshot-repository.js';
import {
  KeywordMetricsRepository,
  ProjectPageRepository,
  SearchMarketRepository,
  SeoCompetitorRepository,
  SeoKeywordRepository,
  SerpSnapshotRepository
} from '../data/seo-intelligence-repositories.js';
import { ProjectInternalLinkRepository, TechnicalCrawlRunRepository, TechnicalPageSnapshotRepository, TechnicalSeoIssueRepository } from '../data/technical-seo-repositories.js';
import { DiscoveredUrlRepository, RobotsSnapshotRepository, SiteCrawlRunRepository, SiteDiscoveryRunRepository, SitemapSourceRepository } from '../data/site-intelligence-repositories.js';
import { OpportunityRelationshipRepository, UnifiedSeoOpportunityRepository } from '../data/opportunity-repositories.js';
import { SeoStrategyPlanRepository, StrategicRecommendationRepository, StrategyConstraintRepository, StrategyReviewRepository } from '../data/strategy-repositories.js';
import { ContentAnalysisSnapshotRepository, ContentBriefRepository, ContentItemRepository, ContentOpportunityRepository } from '../data/content-seo-repositories.js';
import { PerformanceSyncRunRepository, SearchPerformanceRecordRepository, SearchPerformanceSignalRepository, SearchPerformanceSourceRepository } from '../data/search-performance-repositories.js';
import { SeoChangeRepository, SeoChangeSetRepository, SeoImpactObservationRepository } from '../data/seo-impact-repositories.js';
import { SeoLearningEvidenceRepository, SeoLearningPatternRepository, SeoOptimizationCandidateRepository } from '../data/learning-repositories.js';
import { ActionCandidateRepository, ActionConflictRepository, ActionDependencyRepository, ActionProgressionAssessmentRepository, ActionVerificationRepository, SeoDecisionRepository, VerificationPlanRepository } from '../data/seo-decision-orchestration-repositories.js';
import { DomainEventService } from '../services/domain-event-service.js';
import { NotificationService } from '../services/notification-service.js';
import { RecipientResolutionService } from '../services/recipient-resolution-service.js';
import { AnalyticsAggregationService } from '../services/analytics-aggregation-service.js';
import { SeoIntelligenceService } from '../services/seo-intelligence-service.js';
import { TechnicalSeoService } from '../services/technical-seo-service.js';
import { SiteIntelligenceService } from '../services/site-intelligence-service.js';
import { OpportunityService } from '../services/opportunity-service.js';
import { StrategyEngineService } from '../services/strategy-service.js';
import { ContentInventoryService } from '../services/content-seo-service.js';
import { SearchPerformanceIngestionService } from '../services/search-performance-service.js';
import { SeoImpactTrackingService } from '../services/seo-impact-service.js';
import { ContinuousLearningService } from '../services/learning-service.js';
import { SeoDecisionActionOrchestrationService } from '../services/seo-decision-orchestration-service.js';
import { MockSearchPerformanceProvider } from '../search-performance/mock-search-performance-provider.js';
import { SearchPerformanceProviderRegistry } from '../search-performance/search-performance-provider-registry.js';
import { MockPageFetchProvider, PageFetchProviderRegistry } from '../technical-seo/page-fetch-provider.js';
import { AiIntelligenceService } from '../ai/service.js';
import { AiIntelligenceRequestRepository, AiIntelligenceResultRepository, AiReviewRecordRepository, AiUsageRecordRepository } from '../data/ai-repositories.js';
import { OperationalRunService } from '../services/operational-run-service.js';
import { ProjectOperationalStateBuilder } from '../services/project-operational-state-builder.js';
import { OperationalAssessmentService } from '../services/operational-assessment-service.js';
import { ControlPlaneCoordinator } from '../services/control-plane-coordinator.js';
import { OperationalFollowUpService } from '../services/operational-follow-up-service.js';
import { SeoOperationsReadModelService } from '../services/seo-operations-read-model-service.js';
import { SeoOperationsControlPlaneService } from '../services/seo-operations-control-plane-service.js';
import { createDefaultOperationalCapabilityRegistry } from '../services/operational-capability-registry.js';
import { OperationalCapabilityAdapterRegistry } from '../services/operational-capability-adapter-registry.js';

export function createApiServices({ repositories = {} } = {}) {
  const organizationRepository = repositories.organizationRepository || new OrganizationRepository();
  const membershipRepository = repositories.membershipRepository || new OrganizationMembershipRepository();
  const userRepository = repositories.userRepository || new UserRepository();
  const projectRepository = repositories.projectRepository || new ProjectRepository();
  const prospectRepository = repositories.prospectRepository || new ProspectRepository();
  const taskRepository = repositories.taskRepository || new TaskRepository();
  const approvalRepository = repositories.approvalRepository || new ApprovalRequestRepository();
  const operationalRunRepository = repositories.operationalRunRepository || new OperationalRunRepository();
  const executionRepository = repositories.executionRepository || new ExecutionRepository();
  const externalIdentityRepository = repositories.externalIdentityRepository || new ExternalIdentityRepository();
  const auditEventRepository = repositories.auditEventRepository || new AuditEventRepository();
  const jobRepository = repositories.jobRepository || new JobRepository();
  const domainEventRepository = repositories.domainEventRepository || new DomainEventRepository();
  const notificationRepository = repositories.notificationRepository || new NotificationRepository();
  const notificationPreferenceRepository = repositories.notificationPreferenceRepository || new NotificationPreferenceRepository();
  const reportSnapshotRepository = repositories.reportSnapshotRepository || new ReportSnapshotRepository();
  const searchMarketRepository = repositories.searchMarketRepository || new SearchMarketRepository();
  const seoKeywordRepository = repositories.seoKeywordRepository || new SeoKeywordRepository();
  const projectPageRepository = repositories.projectPageRepository || new ProjectPageRepository();
  const seoCompetitorRepository = repositories.seoCompetitorRepository || new SeoCompetitorRepository();
  const serpSnapshotRepository = repositories.serpSnapshotRepository || new SerpSnapshotRepository();
  const keywordMetricsRepository = repositories.keywordMetricsRepository || new KeywordMetricsRepository();
  const technicalPageSnapshotRepository = repositories.technicalPageSnapshotRepository || new TechnicalPageSnapshotRepository();
  const technicalSeoIssueRepository = repositories.technicalSeoIssueRepository || new TechnicalSeoIssueRepository();
  const technicalCrawlRunRepository = repositories.technicalCrawlRunRepository || new TechnicalCrawlRunRepository();
  const projectInternalLinkRepository = repositories.projectInternalLinkRepository || new ProjectInternalLinkRepository();
  const siteDiscoveryRunRepository = repositories.siteDiscoveryRunRepository || new SiteDiscoveryRunRepository();
  const discoveredUrlRepository = repositories.discoveredUrlRepository || new DiscoveredUrlRepository();
  const sitemapSourceRepository = repositories.sitemapSourceRepository || new SitemapSourceRepository();
  const robotsSnapshotRepository = repositories.robotsSnapshotRepository || new RobotsSnapshotRepository();
  const siteCrawlRunRepository = repositories.siteCrawlRunRepository || new SiteCrawlRunRepository();
  const unifiedSeoOpportunityRepository = repositories.unifiedSeoOpportunityRepository || new UnifiedSeoOpportunityRepository();
  const opportunityRelationshipRepository = repositories.opportunityRelationshipRepository || new OpportunityRelationshipRepository();
  const seoStrategyPlanRepository = repositories.seoStrategyPlanRepository || new SeoStrategyPlanRepository();
  const strategicRecommendationRepository = repositories.strategicRecommendationRepository || new StrategicRecommendationRepository();
  const strategyConstraintRepository = repositories.strategyConstraintRepository || new StrategyConstraintRepository();
  const strategyReviewRepository = repositories.strategyReviewRepository || new StrategyReviewRepository();
  const contentItemRepository = repositories.contentItemRepository || new ContentItemRepository();
  const contentAnalysisSnapshotRepository = repositories.contentAnalysisSnapshotRepository || new ContentAnalysisSnapshotRepository();
  const contentOpportunityRepository = repositories.contentOpportunityRepository || new ContentOpportunityRepository();
  const contentBriefRepository = repositories.contentBriefRepository || new ContentBriefRepository();
  const searchPerformanceSourceRepository = repositories.searchPerformanceSourceRepository || new SearchPerformanceSourceRepository();
  const performanceSyncRunRepository = repositories.performanceSyncRunRepository || new PerformanceSyncRunRepository();
  const searchPerformanceRecordRepository = repositories.searchPerformanceRecordRepository || new SearchPerformanceRecordRepository();
  const searchPerformanceSignalRepository = repositories.searchPerformanceSignalRepository || new SearchPerformanceSignalRepository();
  const seoChangeRepository = repositories.seoChangeRepository || new SeoChangeRepository();
  const seoChangeSetRepository = repositories.seoChangeSetRepository || new SeoChangeSetRepository();
  const seoImpactObservationRepository = repositories.seoImpactObservationRepository || new SeoImpactObservationRepository();
  const seoLearningEvidenceRepository = repositories.seoLearningEvidenceRepository || new SeoLearningEvidenceRepository();
  const seoLearningPatternRepository = repositories.seoLearningPatternRepository || new SeoLearningPatternRepository();
  const seoOptimizationCandidateRepository = repositories.seoOptimizationCandidateRepository || new SeoOptimizationCandidateRepository();
  const aiRequestRepository = repositories.aiRequestRepository || new AiIntelligenceRequestRepository();
  const aiResultRepository = repositories.aiResultRepository || new AiIntelligenceResultRepository();
  const aiUsageRepository = repositories.aiUsageRepository || new AiUsageRecordRepository();
  const aiReviewRepository = repositories.aiReviewRepository || new AiReviewRecordRepository();
  const seoDecisionRepository = repositories.seoDecisionRepository || new SeoDecisionRepository();
  const actionCandidateRepository = repositories.actionCandidateRepository || new ActionCandidateRepository();
  const actionDependencyRepository = repositories.actionDependencyRepository || new ActionDependencyRepository();
  const actionConflictRepository = repositories.actionConflictRepository || new ActionConflictRepository();
  const actionVerificationPlanRepository = repositories.actionVerificationPlanRepository || new VerificationPlanRepository();
  const actionVerificationRepository = repositories.actionVerificationRepository || new ActionVerificationRepository();
  const actionProgressionAssessmentRepository = repositories.actionProgressionAssessmentRepository || new ActionProgressionAssessmentRepository();

  const accessControlService = new AccessControlService();
  const organizationService = new OrganizationService({ repository: organizationRepository });
  const userService = new UserService({ repository: userRepository });
  const membershipService = new OrganizationMembershipService({ repository: membershipRepository, organizationRepository, userRepository });
  const externalIdentityService = new ExternalIdentityService({ repository: externalIdentityRepository, userService });
  const auditService = new AuditService({ repository: auditEventRepository });
  const projectService = new ProjectService({ repository: projectRepository, requireOrganizationId: true });
  const activityHistoryService = new ActivityHistoryService({ auditService, projectService });
  const domainEventService = new DomainEventService({ repository: domainEventRepository });
  const jobService = new JobService({ repository: jobRepository, auditService, projectService, domainEventService });
  const schedulerService = new SchedulerService({ jobService });
  const prospectService = new ProspectService({ repository: prospectRepository });
  const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService, auditService, domainEventService });
  const taskService = new TaskService({ repository: taskRepository, approvalService });
  const trackingService = new ExecutionTrackingService({ repository: executionRepository, auditService });
  const recoveryService = new RecoveryService({ taskService, approvalService, trackingService, auditService });
  const executionService = new TaskExecutionService({ taskService, approvalService, trackingService });
  const monitoringService = new ExecutionMonitoringService({ trackingService, taskService, recoveryService });
  const analyticsService = new AnalyticsAggregationService({
    repositories: {
      projects: projectRepository,
      prospects: prospectRepository,
      tasks: taskRepository,
      approvals: approvalRepository,
      executions: executionRepository,
      operationalRuns: operationalRunRepository,
      auditEvents: auditEventRepository,
      jobs: jobRepository,
      notifications: notificationRepository,
      searchMarkets: searchMarketRepository,
      seoKeywords: seoKeywordRepository,
      projectPages: projectPageRepository,
      seoCompetitors: seoCompetitorRepository,
      serpSnapshots: serpSnapshotRepository,
      keywordMetrics: keywordMetricsRepository,
      technicalPageSnapshots: technicalPageSnapshotRepository,
      technicalSeoIssues: technicalSeoIssueRepository,
      technicalCrawlRuns: technicalCrawlRunRepository,
      contentItems: contentItemRepository,
      contentAnalysisSnapshots: contentAnalysisSnapshotRepository,
      contentOpportunities: contentOpportunityRepository,
      contentBriefs: contentBriefRepository,
      searchPerformanceSources: searchPerformanceSourceRepository,
      performanceSyncRuns: performanceSyncRunRepository,
      searchPerformanceRecords: searchPerformanceRecordRepository,
      searchPerformanceSignals: searchPerformanceSignalRepository,
      seoChanges: seoChangeRepository,
      seoChangeSets: seoChangeSetRepository,
      seoImpactObservations: seoImpactObservationRepository,
      seoLearningEvidence: seoLearningEvidenceRepository,
      seoLearningPatterns: seoLearningPatternRepository,
      seoOptimizationCandidates: seoOptimizationCandidateRepository
    }
  });
  const reportingService = new ReportingService({ analyticsService, snapshotRepository: reportSnapshotRepository, domainEventService });
  const orchestratorService = new OperationalOrchestratorService({
    repository: operationalRunRepository,
    projectService,
    approvalService,
    taskService,
    trackingService,
    executionService,
    recoveryService,
    monitoringService,
    reportingService,
    accessControlService,
    auditService
    ,domainEventService
  });
  const tenantContextService = new TenantContextService({ organizationRepository, membershipRepository, projectService, accessControlService });
  const recipientResolutionService = new RecipientResolutionService({ membershipRepository, projectRepository, userRepository });
  const notificationService = new NotificationService({ repository: notificationRepository, preferenceRepository: notificationPreferenceRepository, jobService, auditService, recipientResolutionService });
  const seoIntelligenceService = new SeoIntelligenceService({
    repositories: {
      searchMarketRepository,
      keywordRepository: seoKeywordRepository,
      pageRepository: projectPageRepository,
      competitorRepository: seoCompetitorRepository,
      serpSnapshotRepository,
      keywordMetricsRepository
    },
    projectRepository,
    auditService,
    domainEventService
  });
  const technicalSeoService = new TechnicalSeoService({
    repositories: {
      snapshotRepository: technicalPageSnapshotRepository,
      issueRepository: technicalSeoIssueRepository,
      crawlRunRepository: technicalCrawlRunRepository,
      internalLinkRepository: projectInternalLinkRepository,
      pageRepository: projectPageRepository
    },
    projectRepository,
    auditService,
    domainEventService,
    pageFetchRegistry: new PageFetchProviderRegistry({ providers: [new MockPageFetchProvider()] })
  });
  const siteIntelligenceService = new SiteIntelligenceService({
    repositories: {
      discoveryRunRepository: siteDiscoveryRunRepository,
      discoveredUrlRepository,
      sitemapSourceRepository,
      robotsSnapshotRepository,
      crawlRunRepository: siteCrawlRunRepository,
      pageRepository: projectPageRepository,
      snapshotRepository: technicalPageSnapshotRepository,
      issueRepository: technicalSeoIssueRepository,
      internalLinkRepository: projectInternalLinkRepository
    },
    technicalSeoService,
    jobService
  });
  const contentInventoryService = new ContentInventoryService({
    repositories: {
      contentItemRepository,
      analysisRepository: contentAnalysisSnapshotRepository,
      opportunityRepository: contentOpportunityRepository,
      briefRepository: contentBriefRepository,
      keywordRepository: seoKeywordRepository,
      pageRepository: projectPageRepository,
      serpSnapshotRepository,
      marketRepository: searchMarketRepository,
      competitorRepository: seoCompetitorRepository,
      technicalSnapshotRepository: technicalPageSnapshotRepository,
      technicalIssueRepository: technicalSeoIssueRepository,
      internalLinkRepository: projectInternalLinkRepository
    },
    auditService,
    domainEventService,
    taskService
  });
  const searchPerformanceService = new SearchPerformanceIngestionService({
    repositories: {
      sourceRepository: searchPerformanceSourceRepository,
      syncRunRepository: performanceSyncRunRepository,
      recordRepository: searchPerformanceRecordRepository,
      signalRepository: searchPerformanceSignalRepository,
      keywordRepository: seoKeywordRepository,
      pageRepository: projectPageRepository,
      contentItemRepository
    },
    providerRegistry: new SearchPerformanceProviderRegistry({ providers: [new MockSearchPerformanceProvider()] }),
    auditService,
    domainEventService,
    taskService
  });
  const seoImpactService = new SeoImpactTrackingService({
    repositories: {
      changeRepository: seoChangeRepository,
      changeSetRepository: seoChangeSetRepository,
      observationRepository: seoImpactObservationRepository,
      pageRepository: projectPageRepository,
      contentItemRepository,
      keywordRepository: seoKeywordRepository,
      technicalIssueRepository: technicalSeoIssueRepository,
      technicalSnapshotRepository: technicalPageSnapshotRepository,
      contentAnalysisRepository: contentAnalysisSnapshotRepository,
      performanceRecordRepository: searchPerformanceRecordRepository,
      serpSnapshotRepository
    },
    auditService,
    domainEventService,
    taskService
  });
  const continuousLearningService = new ContinuousLearningService({
    repositories: {
      evidenceRepository: seoLearningEvidenceRepository,
      patternRepository: seoLearningPatternRepository,
      candidateRepository: seoOptimizationCandidateRepository,
      changeRepository: seoChangeRepository,
      observationRepository: seoImpactObservationRepository,
      performanceSignalRepository: searchPerformanceSignalRepository,
      technicalIssueRepository: technicalSeoIssueRepository,
      contentOpportunityRepository
    },
    auditService,
    domainEventService,
    taskService
  });
  const opportunityService = new OpportunityService({
    repositories: {
      opportunityRepository: unifiedSeoOpportunityRepository,
      relationshipRepository: opportunityRelationshipRepository
    },
    taskService,
    domainEventService
  });
  const strategyService = new StrategyEngineService({
    repositories: {
      planRepository: seoStrategyPlanRepository,
      recommendationRepository: strategicRecommendationRepository,
      constraintRepository: strategyConstraintRepository,
      reviewRepository: strategyReviewRepository,
      taskRepository,
      approvalRepository,
      executionRepository
    },
    opportunityService,
    taskService,
    auditService,
    domainEventService
  });
  const aiIntelligenceService = new AiIntelligenceService({
    repositories: {
      requestRepository: aiRequestRepository,
      resultRepository: aiResultRepository,
      usageRepository: aiUsageRepository,
      reviewRepository: aiReviewRepository
    },
    auditService
  });
  const seoDecisionActionOrchestrationService = new SeoDecisionActionOrchestrationService({
    repositories: {
      decisionRepository: seoDecisionRepository,
      actionRepository: actionCandidateRepository,
      dependencyRepository: actionDependencyRepository,
      conflictRepository: actionConflictRepository,
      verificationPlanRepository: actionVerificationPlanRepository,
      verificationRepository: actionVerificationRepository,
      assessmentRepository: actionProgressionAssessmentRepository
    },
    taskService,
    accessControlService,
    auditService,
    domainEventService,
    impactService: seoImpactService
  });
  const operationalRunService = new OperationalRunService({ repository: operationalRunRepository });
  const projectOperationalStateBuilder = new ProjectOperationalStateBuilder({
    services: {
      projectService,
      opportunityService,
      strategyService,
      aiIntelligenceService,
      seoIntelligenceService,
      technicalSeoService,
      contentInventoryService,
      searchPerformanceService,
      seoDecisionActionOrchestrationService,
      taskService,
      approvalService,
      executionTrackingService: trackingService,
      seoImpactTrackingService: seoImpactService,
      learningService: continuousLearningService
    }
  });
  const operationalAssessmentService = new OperationalAssessmentService();
  const operationalFollowUpService = new OperationalFollowUpService({ jobService });
  const controlPlaneCapabilityRegistry = createDefaultOperationalCapabilityRegistry();
  const productionControlPlaneAdapterRegistry = new OperationalCapabilityAdapterRegistry({ capabilityRegistry: controlPlaneCapabilityRegistry, adapters: [] });
  const seoOperationsControlPlaneService = new SeoOperationsControlPlaneService({
    operationalRunService,
    stateBuilder: projectOperationalStateBuilder,
    assessmentService: operationalAssessmentService,
    projectService,
    accessControlService,
    coordinator: new ControlPlaneCoordinator({
      operationalRunService,
      stateBuilder: projectOperationalStateBuilder,
      assessmentService: operationalAssessmentService,
      projectService,
      capabilityRegistry: controlPlaneCapabilityRegistry,
      adapterRegistry: productionControlPlaneAdapterRegistry,
      followUpService: operationalFollowUpService
    })
  });
  const seoOperationsReadModelService = new SeoOperationsReadModelService({
    projectService,
    accessControlService,
    stateBuilder: projectOperationalStateBuilder,
    assessmentService: operationalAssessmentService,
    operationalRunService,
    jobService,
    approvalService,
    decisionActionService: seoDecisionActionOrchestrationService,
    impactService: seoImpactService
  });

  return {
    repositories: {
      organizationRepository,
      membershipRepository,
      userRepository,
      projectRepository,
      prospectRepository,
      taskRepository,
      approvalRepository,
      operationalRunRepository,
      executionRepository,
      externalIdentityRepository,
      auditEventRepository,
      jobRepository,
      domainEventRepository,
      notificationRepository,
      notificationPreferenceRepository,
      reportSnapshotRepository,
      searchMarketRepository,
      seoKeywordRepository,
      projectPageRepository,
      seoCompetitorRepository,
      serpSnapshotRepository,
      keywordMetricsRepository,
      technicalPageSnapshotRepository,
      technicalSeoIssueRepository,
      technicalCrawlRunRepository,
      projectInternalLinkRepository,
      siteDiscoveryRunRepository,
      discoveredUrlRepository,
      sitemapSourceRepository,
      robotsSnapshotRepository,
      siteCrawlRunRepository,
      unifiedSeoOpportunityRepository,
      opportunityRelationshipRepository,
      seoStrategyPlanRepository,
      strategicRecommendationRepository,
      strategyConstraintRepository,
      strategyReviewRepository,
      contentItemRepository,
      contentAnalysisSnapshotRepository,
      contentOpportunityRepository,
      contentBriefRepository,
      searchPerformanceSourceRepository,
      performanceSyncRunRepository,
      searchPerformanceRecordRepository,
      searchPerformanceSignalRepository,
      seoChangeRepository,
      seoChangeSetRepository,
      seoImpactObservationRepository,
      seoLearningEvidenceRepository,
      seoLearningPatternRepository,
      seoOptimizationCandidateRepository,
      aiRequestRepository,
      aiResultRepository,
      aiUsageRepository,
      aiReviewRepository,
      seoDecisionRepository,
      actionCandidateRepository,
      actionDependencyRepository,
      actionConflictRepository,
      actionVerificationPlanRepository,
      actionVerificationRepository,
      actionProgressionAssessmentRepository
    },
    auditService,
    activityHistoryService,
    jobService,
    schedulerService,
    domainEventService,
    notificationService,
    recipientResolutionService,
    analyticsService,
    seoIntelligenceService,
    technicalSeoService,
    siteIntelligenceService,
    contentInventoryService,
    searchPerformanceService,
    seoImpactService,
    continuousLearningService,
    opportunityService,
    strategyService,
    accessControlService,
    organizationService,
    userService,
    membershipService,
    externalIdentityService,
    projectService,
    prospectService,
    approvalService,
    taskService,
    trackingService,
    recoveryService,
    monitoringService,
    reportingService,
    orchestratorService,
    tenantContextService,
    aiIntelligenceService,
    seoDecisionActionOrchestrationService,
    operationalRunService,
    seoOperationsControlPlaneService,
    seoOperationsReadModelService
  };
}
