import { createStorageBootstrap } from './storage-bootstrap.js';
import { StorageHealthService } from './storage-health-service.js';
import { migrations, MigrationRunner } from './migrations/index.js';

const bootstrap = createStorageBootstrap();
if (!bootstrap.config.mongoUri) {
  console.log(JSON.stringify({ skipped: true, reason: 'mongodb_not_configured', warnings: [], errors: [] }, null, 2));
} else {
  const provider = bootstrap.registry.get('mongodb');
  const connected = await provider.connect();
  if (!connected.success) {
    console.log(JSON.stringify({ status: 'failed', provider: 'mongodb', warnings: [], errors: [connected.error.message] }, null, 2));
    process.exitCode = 1;
  } else {
    const health = await new StorageHealthService({ provider }).getHealth({ ping: true });
    const migrationResult = await new MigrationRunner({ database: provider.connectionManager.database, migrations }).applyPending({ dryRun: false });
    const organizationRepository = provider.getRepository('organizations');
    const projectRepository = provider.getRepository('projects');
    const suffix = Date.now();
    const orgId = `mongo-demo-org-${suffix}`;
    const projectId = `mongo-demo-project-${suffix}`;
    await organizationRepository.create({ id: orgId, name: 'Mongo Demo Org', slug: orgId, status: 'active' });
    await projectRepository.createProject({ id: projectId, organizationId: orgId, organizationName: 'Mongo Demo Org', projectName: 'Mongo Demo Project', domain: `${projectId}.example`, websiteUrl: `https://${projectId}.example`, industry: 'SEO', language: 'en', targetCountry: 'US' });
    const scopedProjects = await projectRepository.listProjects({ organizationId: orgId });
    const crossTenantLeaks = scopedProjects.filter((project) => project.organizationId !== orgId).length;
    await provider.connectionManager.database.collection('projects').deleteMany({ id: projectId });
    await provider.connectionManager.database.collection('organizations').deleteMany({ id: orgId });
    console.log(JSON.stringify({ skipped: false, status: health.errors.length ? 'failed' : 'connected', provider: 'mongodb', health, migrations: migrationResult, scopedReadBack: scopedProjects.length, crossTenantLeaks, warnings: [], errors: health.errors }, null, 2));
    await provider.disconnect();
    if (health.errors.length || crossTenantLeaks > 0) process.exitCode = 1;
  }
}
