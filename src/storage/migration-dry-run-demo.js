import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { CsvStorageProvider } from './csv-storage-provider.js';
import { MockDatabaseStorageProvider } from './mock-database-storage-provider.js';
import { MigrationImportService } from './migration-import-service.js';

const tempDir = path.join(os.tmpdir(), `digimind-migration-dry-run-${Date.now()}`);
await rm(tempDir, { recursive: true, force: true });
await mkdir(tempDir, { recursive: true });

const sourceProvider = new CsvStorageProvider({ dataDirectory: path.join(tempDir, 'csv') });
const targetProvider = new MockDatabaseStorageProvider();

await sourceProvider.getRepository('organizations').create({ id: 'migration-org-a', name: 'Migration Org A', slug: 'migration-org-a', status: 'active' });
await sourceProvider.getRepository('projects').createProject({ id: 'migration-project-a', organizationId: 'migration-org-a', organizationName: 'Migration Org A', projectName: 'Migration Project A', domain: 'migration-a.example', websiteUrl: 'https://migration-a.example', industry: 'SEO', language: 'en', targetCountry: 'US' });
await targetProvider.getRepository('projects').createProject({ id: 'migration-project-a', organizationId: 'migration-org-a', organizationName: 'Migration Org A', projectName: 'Existing Project A', domain: 'existing-migration-a.example', websiteUrl: 'https://existing-migration-a.example', industry: 'SEO', language: 'en', targetCountry: 'US' });

const wrappedSourceProvider = {
  getRepository(entityType) {
    const repository = sourceProvider.getRepository(entityType);
    if (entityType !== 'projects') return repository;
    return {
      ...repository,
      listProjects: async (filters = {}) => {
        const projects = await repository.listProjects(filters);
        return [...projects, { ...projects[0], domain: 'migration-a-duplicate.example' }];
      }
    };
  }
};

const importer = new MigrationImportService({
  sourceProvider: wrappedSourceProvider,
  targetProvider,
  entityTypes: ['organizations', 'projects']
});
const result = await importer.dryRun();
const projectReport = result.reports.find((report) => report.entityType === 'projects');
const warnings = projectReport?.conflicts === 1 && projectReport?.duplicates === 1 ? [] : ['Expected one project conflict and one duplicate in dry-run report.'];
const errors = result.writesPerformed === 0 ? [] : ['Dry run performed writes.'];

console.log(JSON.stringify({
  dryRun: result.dryRun,
  writesPerformed: result.writesPerformed,
  reports: result.reports,
  warnings,
  errors
}, null, 2));

process.exitCode = warnings.length > 0 || errors.length > 0 ? 1 : 0;
