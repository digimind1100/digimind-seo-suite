import { mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AuditEventRepository } from '../data/audit-event-repository.js';
import { AuditService } from './audit-service.js';

async function main() {
  const dir = path.join(os.tmpdir(), 'digimind-demo-audit-sanitization');
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const service = new AuditService({ repository: new AuditEventRepository({ filePath: path.join(dir, 'audit-events.csv') }) });
  const sensitiveValues = ['fake-token', 'fake-password', 'fake-api-key', 'Bearer fake-auth', 'fake-secret'];

  const event = await service.record({
    organizationId: 'demo-org',
    projectId: 'demo-project',
    actorUserId: 'demo-user',
    actorRole: 'owner',
    action: 'configuration_updated',
    category: 'configuration',
    targetType: 'configuration',
    targetId: 'demo-config',
    outcome: 'success',
    summary: 'Configuration updated',
    metadata: {
      token: sensitiveValues[0],
      password: sensitiveValues[1],
      apiKey: sensitiveValues[2],
      authorization: sensitiveValues[3],
      nested: { secret: sensitiveValues[4], safeValue: 'visible' }
    }
  });

  const stored = JSON.stringify(event.metadata);
  const sensitiveValuesStored = sensitiveValues.filter((value) => stored.includes(value)).length;
  const result = {
    sensitiveValuesStored,
    metadata: event.metadata,
    warnings: [],
    errors: sensitiveValuesStored === 0 ? [] : ['Sensitive audit metadata value was stored.']
  };

  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(JSON.stringify({ warnings: [], errors: [error.message] }, null, 2));
  process.exitCode = 1;
});
