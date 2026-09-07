import { createTenantFixture } from './tenant-demo-fixtures.js';

const fixture = await createTenantFixture();
try {
  const allowedA = await fixture.tenantContextService.resolveContext({ userId: fixture.ownerA.id, organizationId: fixture.orgA.id, projectId: fixture.projectA.id });
  const allowedB = await fixture.tenantContextService.resolveContext({ userId: fixture.viewerB.id, organizationId: fixture.orgB.id, projectId: fixture.projectB.id });
  const taskRepository = fixture.provider.getRepository('tasks');
  const prospectRepository = fixture.provider.getRepository('prospects');
  const approvalRepository = fixture.provider.getRepository('approvals');
  const executionRepository = fixture.provider.getRepository('executions');
  const runRepository = fixture.provider.getRepository('operationalRuns');
  await taskRepository.createTask({ id: 'scope-task-a', projectId: fixture.projectA.id, organizationId: fixture.orgA.id, title: 'A task', category: 'planning', status: 'pending' });
  await taskRepository.createTask({ id: 'scope-task-b', projectId: fixture.projectB.id, organizationId: fixture.orgB.id, title: 'B task', category: 'planning', status: 'pending' });
  await prospectRepository.createProspect({ id: 'scope-prospect-a', projectId: fixture.projectA.id, organizationId: fixture.orgA.id, domain: 'prospect-a.example' });
  await prospectRepository.createProspect({ id: 'scope-prospect-b', projectId: fixture.projectB.id, organizationId: fixture.orgB.id, domain: 'prospect-b.example' });
  await approvalRepository.create({ id: 'scope-approval-a', projectId: fixture.projectA.id, organizationId: fixture.orgA.id, status: 'pending', payload: {} });
  await approvalRepository.create({ id: 'scope-approval-b', projectId: fixture.projectB.id, organizationId: fixture.orgB.id, status: 'pending', payload: {} });
  await executionRepository.create({ id: 'scope-execution-a', projectId: fixture.projectA.id, organizationId: fixture.orgA.id, taskId: 'scope-task-a', executionStatus: 'blocked' });
  await executionRepository.create({ id: 'scope-execution-b', projectId: fixture.projectB.id, organizationId: fixture.orgB.id, taskId: 'scope-task-b', executionStatus: 'blocked' });
  await runRepository.create({ id: 'scope-run-a', projectId: fixture.projectA.id, organizationId: fixture.orgA.id, status: 'pending' });
  await runRepository.create({ id: 'scope-run-b', projectId: fixture.projectB.id, organizationId: fixture.orgB.id, status: 'pending' });
  const crossProjectBlocked = await fixture.tenantContextService.resolveContext({ userId: fixture.ownerA.id, organizationId: fixture.orgA.id, projectId: fixture.projectB.id }).then(() => false).catch(() => true);
  const workflowDenied = !fixture.accessControlService.hasPermission(allowedB.role, 'run_workflow');
  const scopedProjects = (await fixture.projectService.listProjects({ organizationId: fixture.orgA.id })).projects;
  const scopedRecords = [
    await taskRepository.listTasks({ organizationId: fixture.orgA.id }),
    await prospectRepository.listProspects({ organizationId: fixture.orgA.id }),
    await approvalRepository.list({ organizationId: fixture.orgA.id }),
    await executionRepository.list({ organizationId: fixture.orgA.id }),
    await runRepository.list({ organizationId: fixture.orgA.id })
  ];
  const crossTenantLeaks = [...scopedProjects, ...scopedRecords.flat()].filter((record) => record.organizationId !== fixture.orgA.id).length;
  const result = { allowedA: Boolean(allowedA.project), allowedB: Boolean(allowedB.project), crossProjectBlocked, workflowDenied, scopedProjectIds: scopedProjects.map((project) => project.id), scopedOperationalCounts: scopedRecords.map((records) => records.length), crossTenantLeaks, warnings: [], errors: [] };
  console.log(JSON.stringify(result, null, 2));
  if (!result.allowedA || !result.allowedB || !result.crossProjectBlocked || !result.workflowDenied || result.crossTenantLeaks !== 0) process.exitCode = 1;
} finally { await fixture.cleanup(); }
