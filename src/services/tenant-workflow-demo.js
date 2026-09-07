import { createTenantFixture } from './tenant-demo-fixtures.js';
import { OperationalOrchestratorService } from './operational-orchestrator-service.js';

const fixture = await createTenantFixture();
try {
  const context = await fixture.tenantContextService.resolveContext({ userId: fixture.ownerA.id, organizationId: fixture.orgA.id, projectId: fixture.projectA.id });
  fixture.tenantGuardService.assertPermission(context, 'run_workflow');
  const orchestrator = new OperationalOrchestratorService({ projectService: fixture.projectService, repository: fixture.provider.getRepository('operationalRuns'), planner: { run: async () => ({ result: {} }) }, discoveryEngine: { plan: async () => ({ opportunities: [], warnings: [] }) } });
  const result = await orchestrator.runDiscoveryCycle(context.projectId, { workflowId: 'tenant-workflow', context: { userId: context.userId, organizationId: context.organizationId, role: context.role } });
  const stored = await orchestrator.getRun(result.runId);
  const output = { ownerContextAccepted: context.role === 'owner', projectOrganizationId: context.project.organizationId, runId: result.runId, runProjectId: stored.projectId, actor: stored.metadata.actor, warnings: result.warnings, errors: result.errors };
  console.log(JSON.stringify(output, null, 2));
  if (output.projectOrganizationId !== fixture.orgA.id || output.runProjectId !== fixture.projectA.id || output.errors.length) process.exitCode = 1;
} finally { await fixture.cleanup(); }
