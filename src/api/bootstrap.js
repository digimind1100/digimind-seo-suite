import http from 'node:http';
import { createApiApp, parseAllowedOrigins } from './app.js';
import { createAuthenticationProvider } from './auth/authentication-provider-factory.js';
import { createApiServices } from './service-factory.js';
import { createStorageBootstrap } from '../storage/storage-bootstrap.js';

const API_REPOSITORY_BINDINGS = [
  ['organizations', 'organizationRepository'],
  ['organizationMemberships', 'membershipRepository'],
  ['users', 'userRepository'],
  ['projects', 'projectRepository'],
  ['prospects', 'prospectRepository'],
  ['tasks', 'taskRepository'],
  ['approvals', 'approvalRepository'],
  ['operationalRuns', 'operationalRunRepository'],
  ['executions', 'executionRepository'],
  ['externalIdentities', 'externalIdentityRepository'],
  ['auditEvents', 'auditEventRepository'],
  ['jobs', 'jobRepository'],
  ['domainEvents', 'domainEventRepository'],
  ['notifications', 'notificationRepository'],
  ['notificationPreferences', 'notificationPreferenceRepository'],
  ['reportSnapshots', 'reportSnapshotRepository'],
  ['searchMarkets', 'searchMarketRepository'],
  ['seoKeywords', 'seoKeywordRepository'],
  ['projectPages', 'projectPageRepository'],
  ['seoCompetitors', 'seoCompetitorRepository'],
  ['serpSnapshots', 'serpSnapshotRepository'],
  ['keywordMetrics', 'keywordMetricsRepository'],
  ['technicalPageSnapshots', 'technicalPageSnapshotRepository'],
  ['technicalSeoIssues', 'technicalSeoIssueRepository'],
  ['technicalCrawlRuns', 'technicalCrawlRunRepository'],
  ['projectInternalLinks', 'projectInternalLinkRepository'],
  ['siteDiscoveryRuns', 'siteDiscoveryRunRepository'],
  ['discoveredUrls', 'discoveredUrlRepository'],
  ['sitemapSources', 'sitemapSourceRepository'],
  ['robotsSnapshots', 'robotsSnapshotRepository'],
  ['siteCrawlRuns', 'siteCrawlRunRepository'],
  ['unifiedSeoOpportunities', 'unifiedSeoOpportunityRepository'],
  ['opportunityRelationships', 'opportunityRelationshipRepository'],
  ['seoStrategyPlans', 'seoStrategyPlanRepository'],
  ['strategyRecommendations', 'strategicRecommendationRepository'],
  ['strategyConstraints', 'strategyConstraintRepository'],
  ['strategyReviews', 'strategyReviewRepository'],
  ['contentItems', 'contentItemRepository'],
  ['contentAnalysisSnapshots', 'contentAnalysisSnapshotRepository'],
  ['contentOpportunities', 'contentOpportunityRepository'],
  ['contentBriefs', 'contentBriefRepository'],
  ['searchPerformanceSources', 'searchPerformanceSourceRepository'],
  ['performanceSyncRuns', 'performanceSyncRunRepository'],
  ['searchPerformanceRecords', 'searchPerformanceRecordRepository'],
  ['searchPerformanceSignals', 'searchPerformanceSignalRepository'],
  ['seoChanges', 'seoChangeRepository'],
  ['seoChangeSets', 'seoChangeSetRepository'],
  ['seoImpactObservations', 'seoImpactObservationRepository'],
  ['seoLearningEvidence', 'seoLearningEvidenceRepository'],
  ['seoLearningPatterns', 'seoLearningPatternRepository'],
  ['seoOptimizationCandidates', 'seoOptimizationCandidateRepository'],
  ['seoDecisions', 'seoDecisionRepository'],
  ['actionCandidates', 'actionCandidateRepository'],
  ['actionDependencies', 'actionDependencyRepository'],
  ['actionConflicts', 'actionConflictRepository'],
  ['actionVerificationPlans', 'actionVerificationPlanRepository'],
  ['actionVerifications', 'actionVerificationRepository'],
  ['actionProgressionAssessments', 'actionProgressionAssessmentRepository']
];

export async function createApiRuntime({
  environment = process.env,
  dataDirectory,
  providers,
  enableRequestLogging = false
} = {}) {
  const storage = createStorageBootstrap({ environment, dataDirectory, providers });
  const resolved = storage.registry.resolve(storage.config.provider);
  if (!resolved.success) throw startupError(resolved.error.code, resolved.error.message);

  const provider = resolved.provider;
  let connectAttempted = false;
  try {
    connectAttempted = true;
    const connection = typeof provider.connect === 'function' ? await provider.connect() : provider;
    if (connection?.success === false) throw startupError(connection.error?.code || 'STORAGE_CONNECT_FAILED', connection.error?.message || 'Storage initialization failed.');
    const repositories = collectApiRepositories(provider, { requireComplete: provider.name === 'mongodb' });
    const services = createApiServices({ repositories });
    const app = createApiApp({
      services,
      authenticationProvider: createAuthenticationProvider({ services, environment }),
      storageProvider: provider,
      allowedOrigins: parseAllowedOrigins(environment.DIGIMIND_ALLOWED_ORIGINS),
      enableRequestLogging
    });
    return { app, services, storage, provider, repositories };
  } catch (error) {
    if (connectAttempted && typeof provider.disconnect === 'function') await provider.disconnect().catch(() => {});
    throw sanitizeStartupError(error);
  }
}

export async function startApiServer({
  environment = process.env,
  dataDirectory,
  providers,
  port = Number(environment.DIGIMIND_API_PORT || environment.PORT || 3000),
  host,
  enableRequestLogging = true,
  logger = console
} = {}) {
  const runtime = await createApiRuntime({ environment, dataDirectory, providers, enableRequestLogging });
  const server = http.createServer((req, res) => runtime.app.handle(req, res));
  runtime.server = server;
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    await stopApiServer(runtime);
    throw sanitizeStartupError(error);
  }
  logger.log(JSON.stringify({ service: 'digimind-seo-suite', api: 'v1', port: server.address()?.port || port, storage: runtime.provider?.name || null }));
  return runtime;
}

export async function stopApiServer(runtime) {
  if (!runtime) return;
  if (runtime.stopping) return runtime.stopping;
  runtime.stopping = (async () => {
    if (runtime.server?.listening) {
      await new Promise((resolve) => runtime.server.close(() => resolve()));
    }
    if (typeof runtime.provider?.disconnect === 'function') {
      await runtime.provider.disconnect();
    }
  })();
  return runtime.stopping;
}

export function collectApiRepositories(provider, { requireComplete = false } = {}) {
  const repositories = {};
  const missing = [];
  for (const [providerName, serviceName] of API_REPOSITORY_BINDINGS) {
    try {
      repositories[serviceName] = provider.getRepository(providerName);
    } catch (error) {
      if (requireComplete) missing.push(`${providerName}:${error.message}`);
    }
  }
  if (missing.length) throw startupError('STORAGE_REPOSITORIES_INCOMPLETE', `Storage provider is missing API repositories: ${missing.join(', ')}`);
  return repositories;
}

export { API_REPOSITORY_BINDINGS };

function startupError(code, message) {
  const error = new Error(message || 'API startup failed.');
  error.code = code || 'API_STARTUP_FAILED';
  return error;
}

function sanitizeStartupError(error) {
  const sanitized = startupError(error?.code || 'API_STARTUP_FAILED', error?.message || 'API startup failed.');
  sanitized.message = sanitized.message
    .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted connection]')
    .replace(/(password|username|user|auth)[^,;\s]*[=:][^,;\s]*/gi, '$1=[redacted]');
  return sanitized;
}
