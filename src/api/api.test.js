import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoApiFixture, DEMO_IDS } from './fixtures/demo-api-fixtures.js';
import { apiRequest, startTestServer } from './test-client.js';

async function withApi(t) {
  const fixture = await createDemoApiFixture();
  const server = await startTestServer(fixture.app);
  t.after(async () => {
    await server.close();
  });
  return { fixture, server };
}

test('health endpoint is public and returns storage status', async (t) => {
  const { server } = await withApi(t);
  const response = await apiRequest(server.baseUrl, '/api/v1/health');

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.status, 'ok');
  assert.equal(response.body.data.storage.provider, 'csv');
  assert.ok(response.body.meta.requestId);
});

test('protected endpoints require authentication', async (t) => {
  const { server } = await withApi(t);
  const response = await apiRequest(server.baseUrl, '/api/v1/me');

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
  assert.equal(response.body.error.code, 'AUTHENTICATION_REQUIRED');
  assert.ok(response.body.error.requestId);
});

test('development auth returns verified user and memberships', async (t) => {
  const { server } = await withApi(t);
  const response = await apiRequest(server.baseUrl, '/api/v1/me', { userId: DEMO_IDS.userOwnerA });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.user.id, DEMO_IDS.userOwnerA);
  assert.equal(response.body.data.organizations[0].id, DEMO_IDS.orgA);
  assert.equal(response.body.data.organizations[0].role, 'owner');
});

test('fake role header is ignored and server-side viewer role is preserved', async (t) => {
  const { server } = await withApi(t);
  const response = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}`, {
    userId: DEMO_IDS.userViewerB,
    headers: { role: 'owner', permissions: 'run_workflow' }
  });
  const me = await apiRequest(server.baseUrl, '/api/v1/me', {
    userId: DEMO_IDS.userViewerB,
    headers: { role: 'owner' }
  });

  assert.equal(response.status, 200);
  assert.equal(me.body.data.organizations.find((organization) => organization.id === DEMO_IDS.orgB).role, 'viewer');
});

test('tenant context resolves organization membership', async (t) => {
  const { server } = await withApi(t);
  const response = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}`, { userId: DEMO_IDS.userManagerA });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.organization.id, DEMO_IDS.orgA);
});

test('project ownership check blocks cross-organization project URLs', async (t) => {
  const { server } = await withApi(t);
  const response = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectB1}`, { userId: DEMO_IDS.userOwnerA });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'PROJECT_ACCESS_DENIED');
});

test('owner can run workflow and viewer cannot', async (t) => {
  const { server } = await withApi(t);
  const owner = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/workflows/run`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { workflowId: 'test-owner-workflow' }
  });
  const viewer = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/workflows/run`, {
    method: 'POST',
    userId: DEMO_IDS.userViewerB,
    body: { workflowId: 'test-viewer-workflow' }
  });

  assert.equal(owner.status, 202);
  assert.equal(owner.body.data.run.organizationId, DEMO_IDS.orgA);
  assert.equal(viewer.status, 403);
  assert.equal(viewer.body.error.code, 'ACCESS_DENIED');
});

test('Org A cannot access Org B tasks, approvals, or runs', async (t) => {
  const { server } = await withApi(t);
  const task = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/tasks/${DEMO_IDS.taskB1}`, { userId: DEMO_IDS.userOwnerA });
  const approval = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/approvals/${DEMO_IDS.approvalB1}`, { userId: DEMO_IDS.userOwnerA });
  const run = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/runs/${DEMO_IDS.runB1}`, { userId: DEMO_IDS.userOwnerA });

  assert.equal(task.status, 403);
  assert.equal(approval.status, 403);
  assert.equal(run.status, 403);
});

test('standard API error format is used for validation errors', async (t) => {
  const { server } = await withApi(t);
  const response = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { role: 'owner', projectName: 'Bad' }
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  assert.ok(response.body.error.requestId);
});

test('permission middleware delegates to AccessControlService', async (t) => {
  const { fixture, server } = await withApi(t);
  let calls = 0;
  const original = fixture.services.accessControlService.hasPermission.bind(fixture.services.accessControlService);
  fixture.services.accessControlService.hasPermission = (role, permission) => {
    calls += 1;
    return original(role, permission);
  };

  await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/workflows/run`, {
    method: 'POST',
    userId: DEMO_IDS.userViewerB,
    body: { workflowId: 'delegation-check' }
  });

  assert.ok(calls > 0);
});

test('controllers do not trust client role for approval decisions', async (t) => {
  const { server } = await withApi(t);
  const response = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/approvals/${DEMO_IDS.approvalA1}/approve`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { decisionNote: 'please', role: 'owner' }
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('activity endpoints expose tenant-scoped audit history only', async (t) => {
  const { server } = await withApi(t);
  await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: {
      id: 'project-activity-api',
      projectName: 'Activity API',
      domain: 'activity-api.example',
      websiteUrl: 'https://activity-api.example',
      industry: 'software',
      language: 'en',
      targetCountry: 'US',
      actorRole: 'viewer'
    }
  });

  const organizationActivity = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/activity`, { userId: DEMO_IDS.userOwnerA });
  const projectActivity = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/project-activity-api/activity`, { userId: DEMO_IDS.userOwnerA });

  assert.equal(organizationActivity.status, 200);
  assert.ok(organizationActivity.body.data.some((event) => event.action === 'project_created'));
  const createdEvent = projectActivity.body.data.find((event) => event.action === 'project_created');
  assert.equal(createdEvent.actorUserId, DEMO_IDS.userOwnerA);
  assert.equal(createdEvent.actorRole, 'owner');
  assert.equal(createdEvent.actorRole === 'viewer', false);
});

test('security denials create safe audit events and do not leak cross-tenant activity', async (t) => {
  const { fixture, server } = await withApi(t);
  await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectB1}`, { userId: DEMO_IDS.userOwnerA });
  await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/workflows/run`, {
    method: 'POST',
    userId: DEMO_IDS.userViewerB,
    body: { workflowId: 'viewer-denied-workflow' }
  });

  const orgAEvents = await fixture.services.auditService.list({ organizationId: DEMO_IDS.orgA, limit: 100 });
  const orgBEvents = await fixture.services.auditService.list({ organizationId: DEMO_IDS.orgB, limit: 100 });
  const orgBActivityAsViewer = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/activity`, { userId: DEMO_IDS.userViewerB });

  assert.ok(orgAEvents.events.some((event) => event.action === 'cross_tenant_access_blocked'));
  assert.ok(orgBEvents.events.some((event) => event.action === 'permission_denied'));
  assert.equal(orgBActivityAsViewer.body.data.some((event) => event.organizationId === DEMO_IDS.orgA), false);
});

test('clients cannot create arbitrary audit events', async (t) => {
  const { server } = await withApi(t);
  const response = await apiRequest(server.baseUrl, '/api/v1/audit', {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { action: 'project_created', actorRole: 'owner' }
  });

  assert.equal(response.status, 404);
});

test('notification endpoints expose only the authenticated user notifications and allow idempotent mark-read', async (t) => {
  const { fixture, server } = await withApi(t);
  const event = (await fixture.services.domainEventService.publish({
    id: 'api-notification-event',
    organizationId: DEMO_IDS.orgA,
    projectId: DEMO_IDS.projectA1,
    eventType: 'approval_requested',
    sourceType: 'approval',
    sourceId: 'api-approval',
    actorUserId: DEMO_IDS.userManagerA
  })).event;
  const processed = await fixture.services.notificationService.processEvent(event, { userId: DEMO_IDS.userManagerA, organizationId: DEMO_IDS.orgA });
  const notificationId = processed.notifications[0].id;

  const ownerList = await apiRequest(server.baseUrl, '/api/v1/me/notifications', { userId: DEMO_IDS.userOwnerA });
  const otherList = await apiRequest(server.baseUrl, '/api/v1/me/notifications', { userId: DEMO_IDS.userManagerA });
  const getOwn = await apiRequest(server.baseUrl, `/api/v1/me/notifications/${notificationId}`, { userId: DEMO_IDS.userOwnerA });
  const markRead = await apiRequest(server.baseUrl, `/api/v1/me/notifications/${notificationId}/read`, { method: 'POST', userId: DEMO_IDS.userOwnerA });
  const markReadAgain = await apiRequest(server.baseUrl, `/api/v1/me/notifications/${notificationId}/read`, { method: 'POST', userId: DEMO_IDS.userOwnerA });
  const crossUser = await apiRequest(server.baseUrl, `/api/v1/me/notifications/${notificationId}`, { userId: DEMO_IDS.userManagerA });

  assert.equal(ownerList.status, 200);
  assert.equal(ownerList.body.data.length, 1);
  assert.equal(otherList.body.data.length, 0);
  assert.equal(getOwn.status, 200);
  assert.equal(markRead.body.data.notification.readStatus, 'read');
  assert.equal(markReadAgain.body.data.notification.readStatus, 'read');
  assert.equal(crossUser.status, 404);
});

test('clients cannot create arbitrary notifications or domain events', async (t) => {
  const { server } = await withApi(t);
  const notification = await apiRequest(server.baseUrl, '/api/v1/notifications', { method: 'POST', userId: DEMO_IDS.userOwnerA, body: { title: 'bad' } });
  const event = await apiRequest(server.baseUrl, '/api/v1/events', { method: 'POST', userId: DEMO_IDS.userOwnerA, body: { eventType: 'workflow_completed' } });

  assert.equal(notification.status, 404);
  assert.equal(event.status, 404);
});

test('analytics and report endpoints are tenant scoped and do not accept arbitrary report data', async (t) => {
  const { server } = await withApi(t);
  const analytics = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/analytics`, { userId: DEMO_IDS.userOwnerA });
  const funnel = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/analytics/funnel`, { userId: DEMO_IDS.userOwnerA });
  const report = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/reports`, { method: 'POST', userId: DEMO_IDS.userOwnerA, body: { data: { forged: true } } });
  const reports = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/reports`, { userId: DEMO_IDS.userOwnerA });
  const crossTenant = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/analytics`, { userId: DEMO_IDS.userOwnerA });

  assert.equal(analytics.status, 200);
  assert.equal(analytics.body.data.organizationId, DEMO_IDS.orgA);
  assert.equal(funnel.status, 200);
  assert.equal(report.status, 201);
  assert.equal(report.body.data.report.data.forged, undefined);
  assert.equal(reports.body.data.length, 1);
  assert.equal(crossTenant.status, 403);
});

test('SEO intelligence endpoints are tenant scoped and expose bounded project context', async (t) => {
  const { server } = await withApi(t);
  const market = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo/markets`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { id: 'api-market', countryCode: 'US', languageCode: 'en', metadata: { source: 'client' } }
  });
  const keyword = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo/keywords`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { id: 'api-keyword', keyword: 'CV Maker', marketId: 'api-market', source: 'manual' }
  });
  const competitor = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo/competitors`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { id: 'api-competitor', domain: 'https://www.example-competitor.com/path' }
  });
  const page = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo/pages`, {
    method: 'POST',
    userId: DEMO_IDS.userOwnerA,
    body: { id: 'api-page', url: 'https://orga.example/cv-maker#fragment' }
  });
  const context = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo/context`, { userId: DEMO_IDS.userOwnerA });
  const crossTenant = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgB}/projects/${DEMO_IDS.projectB1}/seo/context`, { userId: DEMO_IDS.userOwnerA });
  const arbitrarySnapshot = await apiRequest(server.baseUrl, `/api/v1/organizations/${DEMO_IDS.orgA}/projects/${DEMO_IDS.projectA1}/seo/serp`, { method: 'POST', userId: DEMO_IDS.userOwnerA, body: {} });

  assert.equal(market.status, 201);
  assert.equal(market.body.data.market.organizationId, DEMO_IDS.orgA);
  assert.equal(keyword.status, 201);
  assert.equal(keyword.body.data.keyword.normalizedKeyword, 'cv maker');
  assert.equal(competitor.body.data.competitor.normalizedDomain, 'example-competitor.com');
  assert.equal(page.body.data.page.normalizedUrl, 'https://orga.example/cv-maker');
  assert.equal(context.body.data.keywordSummary.total, 1);
  assert.equal(crossTenant.status, 403);
  assert.equal(arbitrarySnapshot.status, 404);
});
