import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { CsvStorageProvider } from './csv-storage-provider.js';
import { MockDatabaseStorageProvider } from './mock-database-storage-provider.js';
import { ProjectService } from '../services/project-service.js';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-storage-switch-'));
try {
  const projectInput = { id: 'switch-project-1', organizationName: 'Switch Demo', projectName: 'Provider Switch Project', domain: 'switch.demo', websiteUrl: 'https://switch.demo', industry: 'SEO', language: 'English', targetCountry: 'US' };
  const csv = new CsvStorageProvider({ dataDirectory: tempDir });
  const mock = new MockDatabaseStorageProvider();
  const csvProject = await new ProjectService({ repository: csv.getRepository('projects') }).createProject(projectInput);
  const mockProject = await new ProjectService({ repository: mock.getRepository('projects') }).createProject(projectInput);
  const result = { providers: [csv.name, mock.name], csv: csvProject.project.id, mock: mockProject.project.id, sameLogicalId: csvProject.project.id === mockProject.project.id, warnings: [], errors: [] };
  console.log(JSON.stringify(result, null, 2));
  if (!result.sameLogicalId) process.exitCode = 1;
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
