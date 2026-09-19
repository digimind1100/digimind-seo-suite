import { createControllers } from '../controllers/controllers.js';
import { authenticateRequest } from '../middleware/authenticate-request.js';
import { resolveTenantContext } from '../middleware/tenant-context.js';
import { requirePermission } from '../middleware/require-permission.js';

export function registerV1Routes(router, { services, authenticationProvider, storageProvider }) {
  const controllers = createControllers({ services, storageProvider });
  const auth = authenticateRequest(authenticationProvider, services.auditService);
  const tenant = resolveTenantContext(services.tenantContextService, services.auditService);
  const can = (permission) => requirePermission(permission, services.accessControlService, services.auditService);

  router.get('/api/health', controllers.health);
  router.get('/api/v1/health', controllers.health);

  router.get('/api/v1/me', auth, controllers.me);
  router.get('/api/v1/me/notifications', auth, controllers.listMyNotifications);
  router.get('/api/v1/me/notifications/:notificationId', auth, controllers.getMyNotification);
  router.post('/api/v1/me/notifications/:notificationId/read', auth, controllers.markMyNotificationRead);
  router.post('/api/v1/me/notifications/read-all', auth, controllers.markAllMyNotificationsRead);
  router.get('/api/v1/organizations', auth, controllers.listOrganizations);
  router.get('/api/v1/organizations/:organizationId', auth, tenant, can('view_project'), controllers.getOrganization);
  router.get('/api/v1/organizations/:organizationId/activity', auth, tenant, can('view_project'), controllers.listOrganizationActivity);
  router.get('/api/v1/organizations/:organizationId/analytics', auth, tenant, can('view_project'), controllers.organizationAnalytics);
  router.get('/api/v1/organizations/:organizationId/jobs', auth, tenant, can('view_project'), controllers.listOrganizationJobs);
  router.get('/api/v1/organizations/:organizationId/jobs/:jobId', auth, tenant, can('view_project'), controllers.getJob);
  router.get('/api/v1/organizations/:organizationId/members', auth, tenant, can('view_project'), controllers.listMembers);
  router.post('/api/v1/organizations/:organizationId/members', auth, tenant, can('manage_team'), controllers.addMember);

  router.get('/api/v1/organizations/:organizationId/projects', auth, tenant, can('view_project'), controllers.listProjects);
  router.post('/api/v1/organizations/:organizationId/projects', auth, tenant, can('create_project'), controllers.createProject);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId', auth, tenant, can('view_project'), controllers.getProject);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/activity', auth, tenant, can('view_project'), controllers.listProjectActivity);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/analytics', auth, tenant, can('view_project'), controllers.projectAnalytics);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/analytics/funnel', auth, tenant, can('view_project'), controllers.projectFunnelAnalytics);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/analytics/tasks', auth, tenant, can('view_project'), controllers.projectTaskAnalytics);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/analytics/approvals', auth, tenant, can('view_project'), controllers.projectApprovalAnalytics);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/analytics/jobs', auth, tenant, can('view_project'), controllers.projectJobAnalytics);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/analytics/workflows', auth, tenant, can('view_project'), controllers.projectWorkflowAnalytics);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/jobs', auth, tenant, can('view_project'), controllers.listProjectJobs);
  router.patch('/api/v1/organizations/:organizationId/projects/:projectId', auth, tenant, can('update_project'), controllers.updateProject);

  router.get('/api/v1/organizations/:organizationId/projects/:projectId/prospects', auth, tenant, can('view_project'), controllers.listProspects);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/prospects/:prospectId', auth, tenant, can('view_project'), controllers.getProspect);

  router.get('/api/v1/organizations/:organizationId/projects/:projectId/tasks', auth, tenant, can('view_project'), controllers.listTasks);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/tasks/:taskId', auth, tenant, can('view_project'), controllers.getTask);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/seo/markets', auth, tenant, can('view_project'), controllers.listSeoMarkets);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/seo/markets', auth, tenant, can('update_project'), controllers.createSeoMarket);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/seo/keywords', auth, tenant, can('view_project'), controllers.listSeoKeywords);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/seo/keywords', auth, tenant, can('update_project'), controllers.createSeoKeyword);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/seo/keywords/:keywordId', auth, tenant, can('view_project'), controllers.getSeoKeyword);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/seo/keywords/:keywordId/intelligence', auth, tenant, can('view_project'), controllers.getSeoKeywordIntelligence);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/seo/competitors', auth, tenant, can('view_project'), controllers.listSeoCompetitors);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/seo/competitors', auth, tenant, can('update_project'), controllers.createSeoCompetitor);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/seo/pages', auth, tenant, can('view_project'), controllers.listSeoPages);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/seo/pages', auth, tenant, can('update_project'), controllers.createSeoPage);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/seo/context', auth, tenant, can('view_project'), controllers.getSeoContext);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/technical-seo/summary', auth, tenant, can('view_project'), controllers.getTechnicalSeoSummary);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/technical-seo/pages/:pageId', auth, tenant, can('view_project'), controllers.getTechnicalSeoPage);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/technical-seo/pages/:pageId/fetch', auth, tenant, can('update_project'), controllers.fetchTechnicalSeoPage);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/technical-seo/crawls', auth, tenant, can('update_project'), controllers.createTechnicalSeoCrawl);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/technical-seo/crawls', auth, tenant, can('view_project'), controllers.listTechnicalSeoCrawls);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/technical-seo/crawls/:crawlId', auth, tenant, can('view_project'), controllers.getTechnicalSeoCrawl);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/technical-seo/issues', auth, tenant, can('view_project'), controllers.listTechnicalSeoIssues);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/technical-seo/issues/:issueId/status', auth, tenant, can('update_project'), controllers.updateTechnicalSeoIssueStatus);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/content', auth, tenant, can('view_project'), controllers.listContent);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/content', auth, tenant, can('update_project'), controllers.createContent);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/content/:contentId', auth, tenant, can('view_project'), controllers.getContent);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/content/:contentId/intelligence', auth, tenant, can('view_project'), controllers.getContentIntelligence);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/content-opportunities', auth, tenant, can('view_project'), controllers.listContentOpportunities);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/content-opportunities/:opportunityId/accept', auth, tenant, can('update_project'), controllers.acceptContentOpportunity);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/content-opportunities/:opportunityId/dismiss', auth, tenant, can('update_project'), controllers.dismissContentOpportunity);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/content-briefs', auth, tenant, can('view_project'), controllers.listContentBriefs);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/content-briefs', auth, tenant, can('update_project'), controllers.createContentBrief);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/content-summary', auth, tenant, can('view_project'), controllers.getContentSummary);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/search-performance/summary', auth, tenant, can('view_project'), controllers.getSearchPerformanceSummary);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/search-performance/queries', auth, tenant, can('view_project'), controllers.listSearchPerformanceQueries);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/search-performance/pages', auth, tenant, can('view_project'), controllers.listSearchPerformancePages);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/search-performance/signals', auth, tenant, can('view_project'), controllers.listSearchPerformanceSignals);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/search-performance/syncs', auth, tenant, can('view_project'), controllers.listSearchPerformanceSyncs);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/search-performance/sync', auth, tenant, can('update_project'), controllers.syncSearchPerformance);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/search-performance/signals/:signalId/accept', auth, tenant, can('update_project'), controllers.acceptSearchPerformanceSignal);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/search-performance/signals/:signalId/dismiss', auth, tenant, can('update_project'), controllers.dismissSearchPerformanceSignal);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/search-performance/signals/:signalId/convert-to-task', auth, tenant, can('update_project'), controllers.convertSearchPerformanceSignalToTask);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/changes', auth, tenant, can('view_project'), controllers.listSeoChanges);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/changes/:changeId', auth, tenant, can('view_project'), controllers.getSeoChange);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/changes', auth, tenant, can('update_project'), controllers.createSeoChange);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/change-sets', auth, tenant, can('update_project'), controllers.createSeoChangeSet);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/change-timeline', auth, tenant, can('view_project'), controllers.getSeoChangeTimeline);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/impact/summary', auth, tenant, can('view_project'), controllers.getImpactSummary);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/impact/observations', auth, tenant, can('view_project'), controllers.listImpactObservations);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/impact/observations/:observationId', auth, tenant, can('view_project'), controllers.getImpactObservation);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/impact/evaluate', auth, tenant, can('update_project'), controllers.evaluateImpact);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/reports', auth, tenant, can('view_project'), controllers.createProjectReport);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/reports', auth, tenant, can('view_project'), controllers.listProjectReports);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/reports/:reportId', auth, tenant, can('view_project'), controllers.getProjectReport);

  router.get('/api/v1/organizations/:organizationId/projects/:projectId/approvals', auth, tenant, can('view_project'), controllers.listApprovals);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/approvals/:approvalId', auth, tenant, can('view_project'), controllers.getApproval);
  router.post('/api/v1/organizations/:organizationId/projects/:projectId/approvals/:approvalId/:decision', auth, tenant, can('approve_outreach'), controllers.decideApproval);

  router.post('/api/v1/organizations/:organizationId/projects/:projectId/workflows/run', auth, tenant, can('run_workflow'), controllers.runWorkflow);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/runs', auth, tenant, can('view_project'), controllers.listRuns);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/runs/:runId', auth, tenant, can('view_project'), controllers.getRun);
  router.get('/api/v1/organizations/:organizationId/projects/:projectId/monitoring', auth, tenant, can('view_project'), controllers.monitoring);
  router.get('/api/v1/me/activity', auth, controllers.listMyActivity);
}
