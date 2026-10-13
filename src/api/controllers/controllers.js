import { sendJson } from '../router.js';
import { conflict, notFound, validationError } from '../errors/api-error.js';
import { paginate, successResponse } from '../serializers/response.js';
import {
  serializeApproval,
  serializeAuditEvent,
  serializeContentBrief,
  serializeContentItem,
  serializeContentOpportunity,
  serializePerformanceSyncRun,
  serializeJob,
  serializeNotification,
  serializeProjectPage,
  serializeReportSnapshot,
  serializeSearchMarket,
  serializeSearchPerformanceSignal,
  serializeSeoChange,
  serializeSeoChangeSet,
  serializeSeoCompetitor,
  serializeSeoImpactObservation,
  serializeSeoLearningPattern,
  serializeSeoKeyword,
  serializeSeoOptimizationCandidate,
  serializeMembership,
  serializeOrganization,
  serializeProject,
  serializeProspect,
  serializeDiscoveredUrl,
  serializeRobotsSnapshot,
  serializeRun,
  serializeSeoOperationsRun,
  serializeTask,
  serializeSitemapSource,
  serializeSiteCrawlRun,
  serializeSiteDiscoveryRun,
  serializeSeoStrategyPlan,
  serializeStrategicRecommendation,
  serializeStrategyReview,
  serializeTechnicalCrawlRun,
  serializeTechnicalIssue,
  serializeUnifiedSeoOpportunity,
  serializeUser
} from '../serializers/public-serializers.js';
import { parsePagination, rejectSensitiveFields, requireBodyFields } from '../validation/request-validation.js';
import { createAuditEventFromContext } from '../../services/audit-event-factory.js';

function listWithPagination(req, items, serializer) {
  const pagination = parsePagination(req.query);
  const page = paginate(items, pagination);
  return { data: page.items.map(serializer), meta: page.meta };
}

async function recordAudit(services, req, event) {
  if (!services.auditService) return null;
  return services.auditService.record(createAuditEventFromContext({
    context: {
      ...(req.tenantContext || req.context || {}),
      organizationId: event.organizationId || req.tenantContext?.organizationId || req.context?.organizationId || '',
      projectId: event.projectId || req.tenantContext?.projectId || req.context?.projectId || ''
    },
    ...event
  }));
}

export function createControllers({ services, storageProvider }) {
  return {
    async health(req, res) {
      sendJson(res, 200, successResponse({
        status: 'ok',
        service: 'digimind-seo-suite',
        storage: {
          provider: storageProvider?.name || 'unknown',
          available: storageProvider ? Boolean(storageProvider.isAvailable()) : false
        }
      }, req));
    },

    async me(req, res) {
      const user = await services.userService.getUser(req.auth.userId);
      const memberships = await services.membershipService.listUserOrganizations(req.auth.userId);
      const organizations = [];
      for (const membership of memberships) {
        const organization = await services.organizationService.getOrganization(membership.organizationId);
        if (organization) {
          organizations.push({
            ...serializeOrganization(organization),
            role: membership.role,
            permissions: services.accessControlService.listPermissions(membership.role)
          });
        }
      }
      sendJson(res, 200, successResponse({ user: serializeUser(user), organizations }, req));
    },

    async listOrganizations(req, res) {
      const memberships = await services.membershipService.listUserOrganizations(req.auth.userId);
      const organizations = [];
      for (const membership of memberships) {
        const organization = await services.organizationService.getOrganization(membership.organizationId);
        if (organization) organizations.push(serializeOrganization(organization));
      }
      const result = listWithPagination(req, organizations, (item) => item);
      sendJson(res, 200, successResponse(result.data, req, result.meta));
    },

    async getOrganization(req, res) {
      sendJson(res, 200, successResponse({ organization: serializeOrganization(req.tenantContext.organization) }, req));
    },

    async listMembers(req, res) {
      const members = await services.membershipService.listOrganizationMembers(req.params.organizationId);
      const result = listWithPagination(req, members, serializeMembership);
      sendJson(res, 200, successResponse(result.data, req, result.meta));
    },

    async addMember(req, res) {
      requireBodyFields(req.body, ['id', 'userId', 'role']);
      if (Object.prototype.hasOwnProperty.call(req.body, 'permissions') || Object.prototype.hasOwnProperty.call(req.body, 'membershipStatus')) {
        throw validationError('Sensitive authorization fields are not accepted in request body.');
      }
      try {
        const result = await services.membershipService.addMember({
          id: req.body.id,
          organizationId: req.params.organizationId,
          userId: req.body.userId,
          role: req.body.role,
          invitedBy: req.auth.userId,
          metadata: {
            performedByUserId: req.context.userId,
            performedByRole: req.context.role,
            requestId: req.context.requestId
          }
        });
        await recordAudit(services, req, {
          action: 'member_added',
          category: 'membership',
          target: { type: 'membership', id: result.membership.id },
          outcome: 'success',
          summary: 'Member added',
          metadata: { targetUserId: result.membership.userId, role: result.membership.role }
        });
        sendJson(res, 201, successResponse({ membership: serializeMembership(result.membership) }, req));
      } catch (error) {
        if (error.message.includes('already exists')) throw conflict(error.message);
        throw error;
      }
    },

    async listProjects(req, res) {
      const result = await services.projectService.listProjects({ organizationId: req.params.organizationId });
      const page = listWithPagination(req, result.projects, serializeProject);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async getProject(req, res) {
      sendJson(res, 200, successResponse({ project: serializeProject(req.tenantContext.project) }, req));
    },

    async listAiCapabilities(req, res) {
      const capabilities = services.aiIntelligenceService.capabilityRegistry.list();
      sendJson(res, 200, successResponse(capabilities, req, { count: capabilities.length }));
    },

    async createAiInsight(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['capability']);
      const result = await services.aiIntelligenceService.requestInsight(safeBody(req.body, ['id', 'capability', 'capabilityVersion', 'targetReferences', 'questionOrInstruction', 'contextPolicy', 'providerPreference']), req.tenantContext, safeBody(req.body, ['evidence', 'goals', 'opportunities', 'strategy', 'constraints', 'knownUnknowns', 'conflicts', 'projectContext']));
      sendJson(res, 202, successResponse({ request: result.request, result: result.result, reused: result.reused === true, blocked: result.blocked === true }, req));
    },

    async listAiInsights(req, res) {
      const items = await services.aiIntelligenceService.listResults(req.tenantContext, aiFilters(req));
      sendJson(res, 200, successResponse(items, req, { count: items.length }));
    },

    async getAiInsight(req, res) {
      const results = await services.aiIntelligenceService.listResults(req.tenantContext, { id: req.params.aiResultId });
      const result = results[0];
      if (!result) throw notFound('AI insight not found.');
      sendJson(res, 200, successResponse({ result }, req));
    },

    async reviewAiInsight(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.aiIntelligenceService.review(req.params.aiResultId, req.tenantContext, safeBody(req.body, ['decision', 'reason']));
      sendJson(res, 200, successResponse(result, req));
    },

    async getAiUsage(req, res) {
      const result = await services.aiIntelligenceService.usage(req.tenantContext, aiFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async createProject(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['projectName', 'domain', 'websiteUrl', 'industry', 'language', 'targetCountry']);
      const input = {
        ...req.body,
        organizationId: req.params.organizationId,
        organizationName: req.tenantContext.organization.name
      };
      try {
        const result = await services.projectService.createOrganizationProject(input);
        await recordAudit(services, req, {
          action: 'project_created',
          category: 'project',
          projectId: result.project.id,
          target: { type: 'project', id: result.project.id },
          outcome: 'success',
          summary: 'Project created',
          metadata: { changedFields: ['projectName', 'domain', 'websiteUrl', 'industry', 'language', 'targetCountry'] }
        });
        sendJson(res, 201, successResponse({ project: serializeProject(result.project) }, req));
      } catch (error) {
        if (error.message.includes('Duplicate')) throw conflict(error.message);
        throw error;
      }
    },

    async updateProject(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const allowed = new Set(['status']);
      const unexpected = Object.keys(req.body || {}).filter((field) => !allowed.has(field));
      if (unexpected.length > 0) throw validationError('Only status updates are supported by this foundation endpoint.', { fields: unexpected });
      const result = await services.projectService.updateProjectStatus(req.tenantContext.project.domain, req.body.status);
      await recordAudit(services, req, {
        action: req.body.status === 'archived' ? 'project_archived' : 'project_updated',
        category: 'project',
        target: { type: 'project', id: result.project.id },
        outcome: 'success',
        summary: req.body.status === 'archived' ? 'Project archived' : 'Project updated',
        metadata: { changedFields: ['status'] }
      });
      sendJson(res, 200, successResponse({ project: serializeProject(result.project) }, req));
    },

    async listProspects(req, res) {
      const result = await services.prospectService.listProspects({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const page = listWithPagination(req, result.prospects, serializeProspect);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async getProspect(req, res) {
      const prospects = await services.prospectService.listProspects({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const prospect = prospects.find((item) => item.id === req.params.prospectId);
      if (!prospect) throw notFound('Prospect not found.');
      sendJson(res, 200, successResponse({ prospect: serializeProspect(prospect) }, req));
    },

    async listTasks(req, res) {
      const result = await services.taskService.listTasks({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const tasks = result.tasks.filter((task) => task.organizationId === req.params.organizationId && task.projectId === req.params.projectId);
      const page = listWithPagination(req, tasks, serializeTask);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async getTask(req, res) {
      const task = await services.taskService.repository.findById(req.params.taskId);
      if (!task || task.organizationId !== req.params.organizationId || task.projectId !== req.params.projectId) throw notFound('Task not found.');
      sendJson(res, 200, successResponse({ task: serializeTask(task) }, req));
    },

    async listApprovals(req, res) {
      const result = await services.approvalService.listApprovalRequests({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const page = listWithPagination(req, result.requests, serializeApproval);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async getApproval(req, res) {
      const result = await services.approvalService.findApprovalRequestById(req.params.approvalId);
      const approval = result.request;
      if (!approval || approval.organizationId !== req.params.organizationId || approval.projectId !== req.params.projectId) throw notFound('Approval not found.');
      sendJson(res, 200, successResponse({ approval: serializeApproval(approval) }, req));
    },

    async decideApproval(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const note = typeof req.body?.decisionNote === 'string' ? req.body.decisionNote : '';
      const operation = req.params.decision === 'approve' ? 'approveRequest' : 'rejectRequest';
      const result = await services.approvalService[operation](req.params.approvalId, {
        role: req.tenantContext.role,
        decisionNote: note || `${req.params.decision} by ${req.tenantContext.userId}`,
        performedByUserId: req.tenantContext.userId,
        performedByRole: req.tenantContext.role,
        organizationId: req.tenantContext.organizationId,
        projectId: req.tenantContext.projectId,
        requestId: req.context.requestId
      });
      if (!result.success) throw validationError(result.error.message, result.error);
      sendJson(res, 200, successResponse({ approval: serializeApproval(result.request) }, req));
    },

    async runWorkflow(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.orchestratorService.runDiscoveryCycle(req.params.projectId, {
        workflowId: req.body?.workflowId || `api-${req.context.requestId}`,
        context: {
          performedByUserId: req.tenantContext.userId,
          performedByRole: req.tenantContext.role,
          userId: req.tenantContext.userId,
          organizationId: req.tenantContext.organizationId,
          projectId: req.tenantContext.projectId,
          role: req.tenantContext.role,
          requestId: req.context.requestId
        }
      });
      const patched = await services.orchestratorService.repository.update(result.id, { organizationId: req.params.organizationId });
      sendJson(res, 202, successResponse({ run: serializeRun({ ...result, ...patched }) }, req));
    },

    async createSeoOperationsRun(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const allowed = new Set(['requestedScope', 'reason', 'correlationId']);
      const unexpected = Object.keys(req.body || {}).filter((field) => !allowed.has(field));
      if (unexpected.length > 0) throw validationError('Unsupported SEO operations evaluation fields.', { fields: unexpected });
      let result;
      try {
        result = await services.seoOperationsControlPlaneService.requestEvaluation({
          context: req.tenantContext,
          triggerType: 'manual',
          source: 'api',
          input: safeBody(req.body, ['requestedScope', 'reason', 'correlationId'])
        });
      } catch (error) {
        if (error.message === 'operational_trigger_scope_limit_exceeded') throw validationError(error.message);
        throw error;
      }
      sendJson(res, result.coalesced ? 200 : 202, successResponse(result, req));
    },

    async listSeoOperationsRuns(req, res) {
      const runs = await services.seoOperationsControlPlaneService.listRuns(req.tenantContext);
      const page = listWithPagination(req, runs, (item) => item);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async getSeoOperationsRun(req, res) {
      const run = await services.seoOperationsControlPlaneService.getRun(req.tenantContext, req.params.runId);
      if (!run) throw notFound('SEO operations run not found.');
      sendJson(res, 200, successResponse({ run }, req));
    },

    async getSeoOperationsOverview(req, res) {
      const overview = services.seoOperationsReadModelService
        ? await services.seoOperationsReadModelService.operationsOverview(req.tenantContext, parsePagination(req.query))
        : await services.seoOperationsControlPlaneService.overview(req.tenantContext);
      sendJson(res, 200, successResponse(overview, req));
    },

    async listSeoOperationsAttention(req, res) {
      if (services.seoOperationsReadModelService) {
        const queue = await services.seoOperationsReadModelService.attentionQueue(req.tenantContext, parsePagination(req.query));
        sendJson(res, 200, successResponse(queue.items, req, queue.page));
        return;
      }
      const attention = await services.seoOperationsControlPlaneService.attention(req.tenantContext);
      sendJson(res, 200, successResponse(attention, req, { count: attention.length }));
    },

    async getSeoOperationsHealth(req, res) {
      const health = await services.seoOperationsReadModelService.operationalHealthView(req.tenantContext, parsePagination(req.query));
      sendJson(res, 200, successResponse(health, req));
    },

    async listSeoOperationsDecisionQueue(req, res) {
      const queue = await services.seoOperationsReadModelService.decisionReviewQueue(req.tenantContext, parsePagination(req.query));
      sendJson(res, 200, successResponse(queue.items, req, queue.page));
    },

    async listSeoOperationsActionQueue(req, res) {
      const queue = await services.seoOperationsReadModelService.actionReviewQueue(req.tenantContext, parsePagination(req.query));
      sendJson(res, 200, successResponse(queue.items, req, queue.page));
    },

    async listSeoOperationsApprovalQueue(req, res) {
      const queue = await services.seoOperationsReadModelService.approvalAttentionQueue(req.tenantContext, parsePagination(req.query));
      sendJson(res, 200, successResponse(queue.items, req, queue.page));
    },

    async listSeoOperationsVerificationQueue(req, res) {
      const queue = await services.seoOperationsReadModelService.verificationQueue(req.tenantContext, parsePagination(req.query));
      sendJson(res, 200, successResponse(queue.items, req, queue.page));
    },

    async listSeoOperationsImpactQueue(req, res) {
      const queue = await services.seoOperationsReadModelService.impactObservationQueue(req.tenantContext, parsePagination(req.query));
      sendJson(res, 200, successResponse(queue.items, req, queue.page));
    },

    async cancelSeoOperationsRun(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const expectedRecordVersion = req.body?.expectedRecordVersion === undefined ? undefined : Number(req.body.expectedRecordVersion);
      try {
        const run = await services.seoOperationsControlPlaneService.cancelRun(req.tenantContext, req.params.runId, { expectedRecordVersion });
        if (!run) throw notFound('SEO operations run not found.');
        sendJson(res, 200, successResponse({ run }, req));
      } catch (error) {
        if (error.message === 'concurrency_conflict') throw conflict('concurrency_conflict');
        throw error;
      }
    },

    async listRuns(req, res) {
      const runs = await services.orchestratorService.repository.list({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const page = listWithPagination(req, runs, serializeRun);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async getRun(req, res) {
      const run = await services.orchestratorService.getRun(req.params.runId);
      if (!run || run.organizationId !== req.params.organizationId || run.projectId !== req.params.projectId) throw notFound('Run not found.');
      sendJson(res, 200, successResponse({ run: serializeRun(services.orchestratorService.result(run)) }, req));
    },

    async monitoring(req, res) {
      const [summary, timeline, waitingApproval] = await Promise.all([
        services.monitoringService.getExecutionSummary(req.params.projectId),
        services.monitoringService.getExecutionTimeline(req.params.projectId),
        services.monitoringService.getWaitingApprovalTasks(req.params.projectId)
      ]);
      sendJson(res, 200, successResponse({ summary, timeline, waitingApproval }, req));
    },

    async listOrganizationActivity(req, res) {
      const result = await services.activityHistoryService.listOrganizationActivity(req.params.organizationId, activityFilters(req));
      sendJson(res, 200, successResponse(result.events.map(serializeAuditEvent), req, { limit: result.limit, offset: result.offset, count: result.events.length }));
    },

    async listProjectActivity(req, res) {
      const result = await services.activityHistoryService.listProjectActivity(req.params.projectId, activityFilters(req));
      sendJson(res, 200, successResponse(result.events.map(serializeAuditEvent), req, { limit: result.limit, offset: result.offset, count: result.events.length }));
    },

    async listMyActivity(req, res) {
      const result = await services.activityHistoryService.listUserActivity(req.auth.userId, activityFilters(req));
      sendJson(res, 200, successResponse(result.events.map(serializeAuditEvent), req, { limit: result.limit, offset: result.offset, count: result.events.length }));
    },

    async listMyNotifications(req, res) {
      const result = await services.notificationService.listNotifications(notificationFilters(req), notificationContext(req));
      sendJson(res, 200, successResponse(result.notifications.map(serializeNotification), req, { limit: result.limit, offset: result.offset, count: result.count }));
    },

    async getMyNotification(req, res) {
      const result = await services.notificationService.getNotification(req.params.notificationId, notificationContext(req));
      if (!result.success || !result.notification) throw notFound('Notification not found.');
      sendJson(res, 200, successResponse({ notification: serializeNotification(result.notification) }, req));
    },

    async markMyNotificationRead(req, res) {
      const result = await services.notificationService.markRead(req.params.notificationId, notificationContext(req));
      if (!result.success || !result.notification) throw notFound('Notification not found.');
      sendJson(res, 200, successResponse({ notification: serializeNotification(result.notification) }, req));
    },

    async markAllMyNotificationsRead(req, res) {
      const result = await services.notificationService.markAllRead(notificationContext(req));
      sendJson(res, 200, successResponse(result.notifications.map(serializeNotification), req, { count: result.count }));
    },

    async listOrganizationJobs(req, res) {
      const result = await services.jobService.listJobs(jobFilters(req), req.tenantContext);
      sendJson(res, 200, successResponse(result.jobs.map(serializeJob), req, { count: result.jobs.length }));
    },

    async listProjectJobs(req, res) {
      const result = await services.jobService.listJobs(jobFilters(req), req.tenantContext);
      sendJson(res, 200, successResponse(result.jobs.map(serializeJob), req, { count: result.jobs.length }));
    },

    async getJob(req, res) {
      const result = await services.jobService.getJob(req.params.jobId, req.tenantContext);
      if (!result.success || !result.job) throw notFound('Job not found.');
      sendJson(res, 200, successResponse({ job: serializeJob(result.job) }, req));
    },

    async listSeoMarkets(req, res) {
      const items = await services.seoIntelligenceService.listMarkets(req.tenantContext, seoListFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeSearchMarket), req, { count: items.length }));
    },

    async createSeoMarket(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['countryCode', 'languageCode']);
      const result = await services.seoIntelligenceService.createSearchMarket(safeBody(req.body, ['id', 'countryCode', 'locationCode', 'languageCode', 'searchEngine', 'device', 'isPrimary', 'status']), req.tenantContext);
      sendJson(res, 201, successResponse({ market: serializeSearchMarket(result.market) }, req));
    },

    async listSeoKeywords(req, res) {
      const items = await services.seoIntelligenceService.listKeywords(req.tenantContext, seoListFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeSeoKeyword), req, { count: items.length }));
    },

    async createSeoKeyword(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['keyword', 'marketId']);
      const result = await services.seoIntelligenceService.addKeyword(safeBody(req.body, ['id', 'keyword', 'marketId', 'intent', 'status', 'priority', 'targetPageId', 'source', 'tags', 'notes']), req.tenantContext);
      sendJson(res, 201, successResponse({ keyword: serializeSeoKeyword(result.keyword) }, req));
    },

    async getSeoKeyword(req, res) {
      const result = await services.seoIntelligenceService.getKeywordIntelligence(req.params.keywordId, req.tenantContext);
      sendJson(res, 200, successResponse({ keyword: serializeSeoKeyword(result.keyword) }, req));
    },

    async getSeoKeywordIntelligence(req, res) {
      const result = await services.seoIntelligenceService.getKeywordIntelligence(req.params.keywordId, req.tenantContext);
      sendJson(res, 200, successResponse(result, req));
    },

    async listSeoCompetitors(req, res) {
      const items = await services.seoIntelligenceService.listCompetitors(req.tenantContext, seoListFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeSeoCompetitor), req, { count: items.length }));
    },

    async createSeoCompetitor(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['domain']);
      const result = await services.seoIntelligenceService.addCompetitor(safeBody(req.body, ['id', 'domain', 'websiteUrl', 'competitorType', 'status', 'source', 'priority', 'notes']), req.tenantContext);
      sendJson(res, 201, successResponse({ competitor: serializeSeoCompetitor(result.competitor) }, req));
    },

    async listSeoPages(req, res) {
      const items = await services.seoIntelligenceService.listPages(req.tenantContext, seoListFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeProjectPage), req, { count: items.length }));
    },

    async createSeoPage(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['url']);
      const result = await services.seoIntelligenceService.addProjectPage(safeBody(req.body, ['id', 'url', 'pageType', 'status', 'canonicalUrl', 'title', 'primaryKeywordId']), req.tenantContext);
      sendJson(res, 201, successResponse({ page: serializeProjectPage(result.page) }, req));
    },

    async getSeoContext(req, res) {
      const result = await services.seoIntelligenceService.getProjectSeoContext(req.tenantContext, seoListFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async listOpportunities(req, res) {
      const result = await services.opportunityService.listOpportunities(req.tenantContext, opportunityFilters(req));
      sendJson(res, 200, successResponse(result.opportunities.map(serializeUnifiedSeoOpportunity), req, { count: result.count, limit: result.limit, offset: result.offset }));
    },

    async getOpportunity(req, res) {
      try {
        const opportunity = await services.opportunityService.getOpportunity(req.params.opportunityId, req.tenantContext);
        const explanation = await services.opportunityService.explain(req.params.opportunityId, req.tenantContext);
        sendJson(res, 200, successResponse({ opportunity: serializeUnifiedSeoOpportunity(opportunity), explanation }, req));
      } catch {
        throw notFound('Opportunity not found.');
      }
    },

    async getOpportunitySummary(req, res) {
      const result = await services.opportunityService.portfolio(req.tenantContext, opportunityFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async scanOpportunities(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.opportunityService.scanSources(Array.isArray(req.body?.sources) ? req.body.sources : [], req.tenantContext, safeBody(req.body, ['limit']));
      sendJson(res, 202, successResponse({ opportunities: result.opportunities.map(serializeUnifiedSeoOpportunity), stats: result.stats }, req));
    },

    async reviewOpportunity(req, res) {
      const result = await services.opportunityService.transition(req.params.opportunityId, 'reviewing', req.tenantContext, safeBody(req.body, ['reason']));
      sendJson(res, 200, successResponse({ opportunity: serializeUnifiedSeoOpportunity(result.opportunity) }, req));
    },

    async acceptOpportunity(req, res) {
      const result = await services.opportunityService.accept(req.params.opportunityId, req.tenantContext);
      sendJson(res, 200, successResponse({ opportunity: serializeUnifiedSeoOpportunity(result.opportunity) }, req));
    },

    async dismissOpportunity(req, res) {
      const result = await services.opportunityService.dismiss(req.params.opportunityId, req.tenantContext, safeBody(req.body, ['reason']));
      sendJson(res, 200, successResponse({ opportunity: serializeUnifiedSeoOpportunity(result.opportunity) }, req));
    },

    async deferOpportunity(req, res) {
      const result = await services.opportunityService.defer(req.params.opportunityId, req.tenantContext, safeBody(req.body, ['reason', 'revisitAt']));
      sendJson(res, 200, successResponse({ opportunity: serializeUnifiedSeoOpportunity(result.opportunity) }, req));
    },

    async convertOpportunityToTask(req, res) {
      const result = await services.opportunityService.convertToTask(req.params.opportunityId, req.tenantContext);
      sendJson(res, 200, successResponse({ opportunity: serializeUnifiedSeoOpportunity(result.opportunity), task: serializeTask(result.task), duplicateTask: result.duplicateTask }, req));
    },

    async resolveOpportunity(req, res) {
      const result = await services.opportunityService.resolve(req.params.opportunityId, req.tenantContext, safeBody(req.body, ['reason']));
      sendJson(res, 200, successResponse({ opportunity: serializeUnifiedSeoOpportunity(result.opportunity) }, req));
    },

    async getCurrentStrategy(req, res) {
      const detail = await services.strategyService.getCurrent(req.tenantContext, { strategyType: req.query.strategyType });
      if (!detail) throw notFound('Strategy plan not found.');
      sendJson(res, 200, successResponse({ plan: serializeSeoStrategyPlan(detail.plan), recommendations: detail.recommendations.map(serializeStrategicRecommendation) }, req));
    },

    async listStrategyHistory(req, res) {
      const plans = await services.strategyService.history(req.tenantContext, { limit: req.query.limit });
      const page = listWithPagination(req, plans, serializeSeoStrategyPlan);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async getStrategyPlan(req, res) {
      try {
        const detail = await services.strategyService.getPlan(req.params.strategyPlanId, req.tenantContext);
        sendJson(res, 200, successResponse({ plan: serializeSeoStrategyPlan(detail.plan), recommendations: detail.recommendations.map(serializeStrategicRecommendation) }, req));
      } catch {
        throw notFound('Strategy plan not found.');
      }
    },

    async generateStrategy(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.strategyService.generate(req.tenantContext, safeBody(req.body, ['strategyType', 'policyId', 'goals', 'dependencies', 'forceNewVersion']));
      sendJson(res, 202, successResponse({ plan: serializeSeoStrategyPlan(result.plan), recommendations: result.recommendations.map(serializeStrategicRecommendation), duplicateEquivalentPlan: result.duplicateEquivalentPlan }, req));
    },

    async explainStrategy(req, res) {
      const recommendation = await services.strategyService.getRecommendation(req.params.recommendationId, req.tenantContext);
      sendJson(res, 200, successResponse({ recommendation: serializeStrategicRecommendation(recommendation), explanation: recommendation.explanation || {} }, req));
    },

    async compareStrategy(req, res) {
      const result = await services.strategyService.compare(req.params.leftPlanId, req.params.rightPlanId, req.tenantContext);
      sendJson(res, 200, successResponse(result, req));
    },

    async reviewStrategy(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.strategyService.review(req.params.strategyPlanId, req.tenantContext, safeBody(req.body, ['action', 'selectedRecommendationIds', 'overrides', 'reason']));
      sendJson(res, 200, successResponse({ plan: serializeSeoStrategyPlan(result.plan), review: serializeStrategyReview(result.review), strategyAcceptanceApprovalBypasses: result.strategyAcceptanceApprovalBypasses }, req));
    },

    async overrideStrategyRecommendation(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.strategyService.overrideRecommendation(req.params.recommendationId, req.tenantContext, safeBody(req.body, ['priorityBand', 'sequenceStage', 'reason']));
      sendJson(res, 200, successResponse({ recommendation: serializeStrategicRecommendation(result.recommendation), review: serializeStrategyReview(result.review) }, req));
    },

    async convertStrategyRecommendationToTask(req, res) {
      const result = await services.strategyService.convertRecommendationToTask(req.params.recommendationId, req.tenantContext);
      sendJson(res, 200, successResponse({ recommendation: serializeStrategicRecommendation(result.recommendation), task: serializeTask(result.task), duplicateTask: result.duplicateTask, approvalBypasses: result.approvalBypasses, automaticExecutions: result.automaticExecutions }, req));
    },

    async getTechnicalSeoSummary(req, res) {
      const result = await services.technicalSeoService.getProjectTechnicalSummary(req.tenantContext);
      sendJson(res, 200, successResponse(result, req));
    },

    async getSiteSummary(req, res) {
      const result = await services.siteIntelligenceService.getSummary(req.tenantContext, siteFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async createSiteDiscovery(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.siteIntelligenceService.runDiscovery(safeBody(req.body, ['seedUrls', 'configuredSeeds', 'sitemapUrls', 'sitemapContentByUrl', 'internalLinks', 'searchPerformancePages', 'serpEvidenceUrls', 'projectPages', 'limits']), req.tenantContext);
      sendJson(res, 202, successResponse({ run: serializeSiteDiscoveryRun(result.run), discoveredUrls: result.discoveredUrls.map(serializeDiscoveredUrl), warnings: result.warnings }, req));
    },

    async listSiteDiscoveryRuns(req, res) {
      const items = await services.siteIntelligenceService.discoveryRunRepository.list({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const page = listWithPagination(req, items, serializeSiteDiscoveryRun);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async listSiteSitemaps(req, res) {
      const items = await services.siteIntelligenceService.sitemapSourceRepository.list({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const page = listWithPagination(req, items, serializeSitemapSource);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async listSiteRobots(req, res) {
      const items = await services.siteIntelligenceService.robotsSnapshotRepository.list({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const page = listWithPagination(req, items, serializeRobotsSnapshot);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async createSiteCrawl(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.siteIntelligenceService.runCrawl(safeBody(req.body, ['discoveryRunId', 'seedUrls', 'crawlBudget', 'robotsContent', 'providerName']), req.tenantContext);
      sendJson(res, 202, successResponse({ crawl: serializeSiteCrawlRun(result.crawlRun), snapshots: result.snapshots, failures: result.failures }, req));
    },

    async listSiteCrawls(req, res) {
      const items = await services.siteIntelligenceService.crawlRunRepository.list({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const page = listWithPagination(req, items, serializeSiteCrawlRun);
      sendJson(res, 200, successResponse(page.data, req, page.meta));
    },

    async getSiteCoverage(req, res) {
      const result = await services.siteIntelligenceService.getSummary(req.tenantContext, siteFilters(req));
      sendJson(res, 200, successResponse({ sitemapCoverage: result.sitemapCoverage, coverageCompleteness: result.coverageCompleteness, googleIndexCoverageClaims: 0 }, req));
    },

    async getSiteCanonicals(req, res) {
      const snapshots = await services.siteIntelligenceService.snapshotRepository.list({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const edges = snapshots.map((snapshot) => ({ from: snapshot.finalUrl, declaredCanonical: snapshot.pageData?.canonicalUrl || '', googleSelectedCanonical: undefined })).filter((edge) => edge.declaredCanonical).slice(0, 100);
      sendJson(res, 200, successResponse({ edges, googleCanonicalClaims: 0, incompleteTraversal: snapshots.length > 100 }, req, { count: edges.length }));
    },

    async getSiteInternalLinks(req, res) {
      const links = await services.siteIntelligenceService.internalLinkRepository.list({ organizationId: req.params.organizationId, projectId: req.params.projectId });
      const page = paginate(links, parsePagination(req.query));
      sendJson(res, 200, successResponse({ edges: page.items, definitiveOrphanClaimsOnIncompleteCoverage: 0 }, req, page.meta));
    },

    async getTechnicalSeoPage(req, res) {
      try {
        const result = await services.technicalSeoService.getLatestPageAnalysis(req.params.pageId, req.tenantContext, seoListFilters(req));
        sendJson(res, 200, successResponse(result, req));
      } catch {
        throw notFound('Technical SEO page analysis not found.');
      }
    },

    async fetchTechnicalSeoPage(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      try {
        const result = await services.technicalSeoService.fetchProjectPage(req.params.pageId, req.tenantContext, safeBody(req.body, ['providerName', 'timeoutMs', 'userAgent', 'followRedirects', 'maxRedirects', 'maxBodyBytes']));
        sendJson(res, 202, successResponse({ snapshot: result.snapshot, issues: result.issues.map(serializeTechnicalIssue), discoveryCandidates: result.discoveryCandidates }, req));
      } catch (error) {
        throw validationError(error.message);
      }
    },

    async createTechnicalSeoCrawl(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.technicalSeoService.createCrawlRun(safeBody(req.body, ['scope', 'metadata', 'createdByUserId']), req.tenantContext);
      sendJson(res, 201, successResponse({ crawl: serializeTechnicalCrawlRun(result.crawl) }, req));
    },

    async listTechnicalSeoCrawls(req, res) {
      const items = await services.technicalSeoService.listCrawlRuns(req.tenantContext, technicalSeoFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeTechnicalCrawlRun), req, { count: items.length }));
    },

    async getTechnicalSeoCrawl(req, res) {
      try {
        const crawl = await services.technicalSeoService.getScopedCrawlRun(req.params.crawlId, req.tenantContext);
        sendJson(res, 200, successResponse({ crawl: serializeTechnicalCrawlRun(crawl) }, req));
      } catch {
        throw notFound('Technical crawl not found.');
      }
    },

    async listTechnicalSeoIssues(req, res) {
      const issues = await services.technicalSeoService.listIssues(req.tenantContext, technicalSeoFilters(req));
      sendJson(res, 200, successResponse(issues.map(serializeTechnicalIssue), req, { count: issues.length }));
    },

    async updateTechnicalSeoIssueStatus(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['status']);
      try {
        const result = await services.technicalSeoService.updateIssueStatus(req.params.issueId, req.body.status, req.tenantContext, safeBody(req.body, ['reason', 'note']));
        sendJson(res, 200, successResponse({ issue: serializeTechnicalIssue(result.issue) }, req));
      } catch (error) {
        throw validationError(error.message);
      }
    },

    async listContent(req, res) {
      const items = await services.contentInventoryService.listContent(req.tenantContext, contentSeoFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeContentItem), req, { count: items.length }));
    },

    async createContent(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.contentInventoryService.createContentItem(safeBody(req.body, ['id', 'projectPageId', 'contentType', 'title', 'slug', 'status', 'primaryKeywordId', 'secondaryKeywordIds', 'searchIntent', 'topic', 'language', 'wordCount', 'publishedAt', 'lastReviewedAt', 'source', 'metadata']), req.tenantContext);
      sendJson(res, 201, successResponse({ contentItem: serializeContentItem(result.contentItem) }, req));
    },

    async getContent(req, res) {
      const result = await services.contentInventoryService.getContentItem(req.params.contentId, req.tenantContext);
      sendJson(res, 200, successResponse({ contentItem: serializeContentItem(result.contentItem) }, req));
    },

    async getContentIntelligence(req, res) {
      const result = await services.contentInventoryService.getContentItemIntelligence(req.params.contentId, req.tenantContext);
      sendJson(res, 200, successResponse(result, req));
    },

    async listContentOpportunities(req, res) {
      const items = await services.contentInventoryService.listOpportunities(req.tenantContext, contentSeoFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeContentOpportunity), req, { count: items.length }));
    },

    async acceptContentOpportunity(req, res) {
      const result = await services.contentInventoryService.acceptOpportunity(req.params.opportunityId, req.tenantContext);
      sendJson(res, 200, successResponse({ opportunity: serializeContentOpportunity(result.opportunity) }, req));
    },

    async dismissContentOpportunity(req, res) {
      const result = await services.contentInventoryService.dismissOpportunity(req.params.opportunityId, req.tenantContext, safeBody(req.body, ['reason', 'note']));
      sendJson(res, 200, successResponse({ opportunity: serializeContentOpportunity(result.opportunity) }, req));
    },

    async listContentBriefs(req, res) {
      const items = await services.contentInventoryService.listBriefs(req.tenantContext, contentSeoFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeContentBrief), req, { count: items.length }));
    },

    async createContentBrief(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['keywordId']);
      const result = await services.contentInventoryService.createDraftBrief(safeBody(req.body, ['keywordId', 'marketId', 'contentItemId', 'title', 'objective', 'targetPageType', 'createdBy', 'metadata']), req.tenantContext);
      sendJson(res, 201, successResponse({ brief: serializeContentBrief(result.brief) }, req));
    },

    async getContentSummary(req, res) {
      const result = await services.contentInventoryService.getProjectContentSeoSummary(req.tenantContext, contentSeoFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async getSearchPerformanceSummary(req, res) {
      const result = await services.searchPerformanceService.getProjectPerformance(req.tenantContext, searchPerformanceFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async listSearchPerformanceQueries(req, res) {
      const items = await services.searchPerformanceService.getQueryPerformance(req.tenantContext, searchPerformanceFilters(req));
      sendJson(res, 200, successResponse(items, req, { count: items.length }));
    },

    async listSearchPerformancePages(req, res) {
      const items = await services.searchPerformanceService.getPagePerformance(req.tenantContext, searchPerformanceFilters(req));
      sendJson(res, 200, successResponse(items, req, { count: items.length }));
    },

    async listSearchPerformanceSignals(req, res) {
      const items = await services.searchPerformanceService.listSignals(req.tenantContext, searchPerformanceFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeSearchPerformanceSignal), req, { count: items.length }));
    },

    async listSearchPerformanceSyncs(req, res) {
      const items = await services.searchPerformanceService.listSyncRuns(req.tenantContext, searchPerformanceFilters(req));
      sendJson(res, 200, successResponse(items.map(serializePerformanceSyncRun), req, { count: items.length }));
    },

    async syncSearchPerformance(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const source = await services.searchPerformanceService.sourceRepository.findForProject({ organizationId: req.tenantContext.organizationId, projectId: req.tenantContext.projectId, provider: req.body?.provider || 'mock' })
        || (await services.searchPerformanceService.createSource(safeBody(req.body, ['id', 'provider', 'externalPropertyId', 'propertyType', 'metadata']), req.tenantContext)).source;
      const result = await services.searchPerformanceService.syncSource(source.id, req.tenantContext, safeBody(req.body, ['periodStart', 'periodEnd', 'dimensions', 'rowLimit', 'searchType', 'fetchAllPages']));
      sendJson(res, result.success ? 202 : 500, successResponse({ syncRun: serializePerformanceSyncRun(result.syncRun), recordsPersisted: result.records?.length || 0 }, req));
    },

    async acceptSearchPerformanceSignal(req, res) {
      const result = await services.searchPerformanceService.acceptSignal(req.params.signalId, req.tenantContext);
      sendJson(res, 200, successResponse({ signal: serializeSearchPerformanceSignal(result.signal) }, req));
    },

    async dismissSearchPerformanceSignal(req, res) {
      const result = await services.searchPerformanceService.dismissSignal(req.params.signalId, req.tenantContext);
      sendJson(res, 200, successResponse({ signal: serializeSearchPerformanceSignal(result.signal) }, req));
    },

    async convertSearchPerformanceSignalToTask(req, res) {
      const result = await services.searchPerformanceService.convertSignalToTask(req.params.signalId, req.tenantContext);
      sendJson(res, 200, successResponse({ signal: serializeSearchPerformanceSignal(result.signal), task: serializeTask(result.task), duplicateTask: result.duplicateTask }, req));
    },

    async listSeoChanges(req, res) {
      const items = await services.seoImpactService.listChanges(req.tenantContext, seoImpactFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeSeoChange), req, { count: items.length }));
    },

    async getSeoChange(req, res) {
      try {
        const change = await services.seoImpactService.getChange(req.params.changeId, req.tenantContext);
        sendJson(res, 200, successResponse({ change: serializeSeoChange(change) }, req));
      } catch {
        throw notFound('SEO change not found.');
      }
    },

    async createSeoChange(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['changeType']);
      const result = await services.seoImpactService.recordChange(safeBody(req.body, ['id', 'changeSetId', 'changeType', 'title', 'description', 'status', 'appliedAt', 'recordedAt', 'initiatedBy', 'performedBy', 'sourceType', 'sourceId', 'taskId', 'approvalId', 'executionRecordId', 'operationalRunId', 'jobId', 'affectedEntities', 'revertedChangeId', 'metadata']), req.tenantContext);
      sendJson(res, 201, successResponse({ change: serializeSeoChange(result.change) }, req));
    },

    async createSeoChangeSet(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['title']);
      const result = await services.seoImpactService.createChangeSet(safeBody(req.body, ['id', 'title', 'description', 'sourceType', 'sourceId', 'taskId', 'operationalRunId', 'status', 'appliedAt', 'metadata']), req.tenantContext);
      sendJson(res, 201, successResponse({ changeSet: serializeSeoChangeSet(result.changeSet) }, req));
    },

    async getSeoChangeTimeline(req, res) {
      const result = await services.seoImpactService.getTimeline(req.tenantContext, seoImpactFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async getImpactSummary(req, res) {
      const result = await services.seoImpactService.getProjectImpactSummary(req.tenantContext, seoImpactFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async listImpactObservations(req, res) {
      const items = await services.seoImpactService.listObservations(req.tenantContext, seoImpactFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeSeoImpactObservation), req, { count: items.length }));
    },

    async getImpactObservation(req, res) {
      try {
        const observation = await services.seoImpactService.getObservation(req.params.observationId, req.tenantContext);
        sendJson(res, 200, successResponse({ observation: serializeSeoImpactObservation(observation) }, req));
      } catch {
        throw notFound('Impact observation not found.');
      }
    },

    async evaluateImpact(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      requireBodyFields(req.body, ['changeId']);
      const result = await services.seoImpactService.evaluateImpact(req.body.changeId, req.tenantContext, safeBody(req.body, ['affectedEntityType', 'affectedEntityId', 'baselineStart', 'baselineEnd', 'observationStart', 'observationEnd', 'providerDelayDays']));
      sendJson(res, 202, successResponse({ observation: serializeSeoImpactObservation(result.observation) }, req));
    },

    async getLearningSummary(req, res) {
      const result = await services.continuousLearningService.getProjectLearningSummary(req.tenantContext, learningFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async listLearningPatterns(req, res) {
      const items = await services.continuousLearningService.patternService.listPatterns(req.tenantContext, learningFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeSeoLearningPattern), req, { count: items.length }));
    },

    async getLearningPattern(req, res) {
      try {
        const detail = await services.continuousLearningService.patternService.getPatternDetail(req.params.patternId, req.tenantContext);
        sendJson(res, 200, successResponse({ pattern: serializeSeoLearningPattern(detail.pattern), evidence: detail.evidence }, req));
      } catch {
        throw notFound('Learning pattern not found.');
      }
    },

    async listOptimizationCandidates(req, res) {
      const items = await services.continuousLearningService.candidateService.listCandidates(req.tenantContext, learningFilters(req));
      sendJson(res, 200, successResponse(items.map(serializeSeoOptimizationCandidate), req, { count: items.length }));
    },

    async getOptimizationCandidate(req, res) {
      try {
        const candidate = await services.continuousLearningService.candidateService.getCandidate(req.params.candidateId, req.tenantContext);
        sendJson(res, 200, successResponse({ candidate: serializeSeoOptimizationCandidate(candidate) }, req));
      } catch {
        throw notFound('Optimization candidate not found.');
      }
    },

    async acceptOptimizationCandidate(req, res) {
      const result = await services.continuousLearningService.candidateService.acceptCandidate(req.params.candidateId, req.tenantContext);
      sendJson(res, 200, successResponse({ candidate: serializeSeoOptimizationCandidate(result.candidate) }, req));
    },

    async dismissOptimizationCandidate(req, res) {
      const result = await services.continuousLearningService.candidateService.dismissCandidate(req.params.candidateId, req.tenantContext);
      sendJson(res, 200, successResponse({ candidate: serializeSeoOptimizationCandidate(result.candidate) }, req));
    },

    async convertOptimizationCandidateToTask(req, res) {
      const result = await services.continuousLearningService.candidateService.convertCandidateToTask(req.params.candidateId, req.tenantContext);
      sendJson(res, 200, successResponse({ candidate: serializeSeoOptimizationCandidate(result.candidate), task: serializeTask(result.task), duplicateTask: result.duplicateTask }, req));
    },

    async buildLearning(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const result = await services.continuousLearningService.build(req.tenantContext, safeBody(req.body, ['limit']));
      sendJson(res, 202, successResponse({ evidenceCreated: result.evidence.length, patternsCreated: result.patterns.length, candidatesCreated: result.candidates.length }, req));
    },

    async organizationAnalytics(req, res) {
      const result = await services.analyticsService.getOrganizationOverview(req.tenantContext, analyticsFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async projectAnalytics(req, res) {
      const result = await services.analyticsService.getProjectOverview(req.tenantContext, analyticsFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async projectFunnelAnalytics(req, res) {
      const result = await services.analyticsService.getSeoOperationsFunnel(req.tenantContext, analyticsFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async projectTaskAnalytics(req, res) {
      const result = await services.analyticsService.getTaskAnalytics(req.tenantContext, analyticsFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async projectApprovalAnalytics(req, res) {
      const result = await services.analyticsService.getApprovalAnalytics(req.tenantContext, analyticsFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async projectJobAnalytics(req, res) {
      const result = await services.analyticsService.getJobAnalytics(req.tenantContext, analyticsFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async projectWorkflowAnalytics(req, res) {
      const result = await services.analyticsService.getWorkflowAnalytics(req.tenantContext, analyticsFilters(req));
      sendJson(res, 200, successResponse(result, req));
    },

    async createProjectReport(req, res) {
      rejectSensitiveFields(req.body, 'request body');
      const report = await services.reportingService.generateProjectReport(req.tenantContext, analyticsFilters(req));
      const saved = await services.reportingService.saveSnapshot(report, req.tenantContext);
      sendJson(res, 201, successResponse({ report: serializeReportSnapshot(saved.snapshot) }, req));
    },

    async listProjectReports(req, res) {
      const result = await services.reportingService.listSnapshots(req.tenantContext, { ...analyticsFilters(req), reportType: req.query.reportType ? String(req.query.reportType) : undefined });
      sendJson(res, 200, successResponse(result.snapshots.map(serializeReportSnapshot), req, { limit: result.limit, offset: result.offset, count: result.count }));
    },

    async getProjectReport(req, res) {
      const result = await services.reportingService.getSnapshot(req.params.reportId, req.tenantContext);
      if (!result.success || !result.snapshot) throw notFound('Report not found.');
      sendJson(res, 200, successResponse({ report: serializeReportSnapshot(result.snapshot) }, req));
    }
  };
}

function activityFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = {
    ...pagination,
    organizationId: req.tenantContext?.organizationId,
    projectId: req.tenantContext?.projectId || undefined
  };
  for (const field of ['actorUserId', 'category', 'action', 'outcome', 'targetType', 'targetId', 'requestId', 'workflowId', 'runId', 'dateFrom', 'dateTo']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function jobFilters(req) {
  const filters = {
    organizationId: req.tenantContext?.organizationId,
    projectId: req.tenantContext?.projectId || undefined
  };
  for (const field of ['jobType', 'status', 'priority', 'workflowId', 'runId', 'taskId', 'idempotencyKey', 'createdByUserId']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function notificationContext(req) {
  return {
    userId: req.auth.userId,
    organizationId: req.query.organizationId ? String(req.query.organizationId) : undefined,
    requestId: req.context.requestId
  };
}

function notificationFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = { ...pagination };
  for (const field of ['deliveryStatus', 'readStatus', 'channel', 'eventType', 'projectId', 'dateFrom', 'dateTo']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function analyticsFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = {
    ...pagination,
    organizationId: req.params.organizationId,
    projectId: req.params.projectId
  };
  for (const field of ['period', 'dateFrom', 'dateTo', 'timezone', 'status', 'category', 'source', 'actorUserId', 'bucket']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function seoListFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = { limit: pagination.limit, offset: pagination.offset };
  for (const field of ['status', 'marketId', 'intent', 'priority', 'source']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function opportunityFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = { limit: pagination.limit, offset: pagination.offset };
  for (const field of ['status', 'category']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function technicalSeoFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = { limit: pagination.limit, offset: pagination.offset };
  for (const field of ['status', 'severity', 'category', 'issueCode', 'projectPageId', 'snapshotId', 'crawlRunId']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function siteFilters(req) {
  const pagination = parsePagination(req.query);
  return { limit: pagination.limit, offset: pagination.offset };
}

function contentSeoFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = { limit: pagination.limit, offset: pagination.offset };
  for (const field of ['status', 'contentType', 'projectPageId', 'primaryKeywordId', 'searchIntent', 'opportunityType', 'keywordId', 'contentItemId']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function searchPerformanceFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = { limit: pagination.limit, offset: pagination.offset };
  for (const field of ['period', 'dateFrom', 'dateTo', 'status', 'signalType', 'keywordId', 'projectPageId', 'contentItemId']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function seoImpactFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = { limit: pagination.limit, offset: pagination.offset };
  for (const field of ['dateFrom', 'dateTo', 'status', 'changeType', 'changeSetId', 'changeId', 'affectedEntityType', 'affectedEntityId']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function learningFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = { limit: pagination.limit, offset: pagination.offset };
  for (const field of ['dateFrom', 'dateTo', 'status', 'patternType', 'evidenceStrength', 'candidateType', 'subjectType', 'subjectId']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function aiFilters(req) {
  const pagination = parsePagination(req.query);
  const filters = { limit: pagination.limit, offset: pagination.offset };
  for (const field of ['id', 'requestId', 'capability', 'status', 'freshness', 'groundingStatus']) {
    if (req.query[field]) filters[field] = String(req.query[field]);
  }
  return filters;
}

function safeBody(body = {}, allowed = []) {
  return Object.fromEntries(Object.entries(body || {}).filter(([key]) => allowed.includes(key)));
}
