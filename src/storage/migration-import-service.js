const ENTITY_REPOSITORY_METHODS = {
  organizations: { list: 'list', create: 'create' },
  users: { list: 'list', create: 'create' },
  externalIdentities: { list: 'list', create: 'create' },
  organizationMemberships: { list: 'list', create: 'create' },
  projects: { list: 'listProjects', create: 'createProject' },
  prospects: { list: 'listProspects', create: 'createProspect' },
  tasks: { list: 'listTasks', create: 'createTask' },
  approvals: { list: 'list', create: 'create' },
  executions: { list: 'list', create: 'create' },
  operationalRuns: { list: 'list', create: 'create' }
};

export class MigrationImportService {
  constructor({ sourceProvider, targetProvider, entityTypes = Object.keys(ENTITY_REPOSITORY_METHODS) } = {}) {
    this.sourceProvider = sourceProvider;
    this.targetProvider = targetProvider;
    this.entityTypes = entityTypes;
  }

  async dryRun() {
    return this.import({ dryRun: true });
  }

  async import({ dryRun = true } = {}) {
    const reports = [];
    let writesPerformed = 0;

    for (const entityType of this.entityTypes) {
      const report = await this.importEntityType(entityType, { dryRun });
      writesPerformed += report.writesPerformed;
      reports.push(report);
    }

    return {
      dryRun,
      writesPerformed,
      reports,
      warnings: reports.flatMap((report) => report.warnings),
      errors: reports.flatMap((report) => report.errors)
    };
  }

  async importEntityType(entityType, { dryRun }) {
    const methods = ENTITY_REPOSITORY_METHODS[entityType];
    const sourceRepository = this.sourceProvider.getRepository(entityType);
    const targetRepository = this.targetProvider.getRepository(entityType);
    const records = await sourceRepository[methods.list]({});
    const seenIds = new Set();
    const report = {
      entityType,
      totalRead: records.length,
      valid: 0,
      invalid: 0,
      duplicates: 0,
      conflicts: 0,
      wouldInsert: 0,
      wouldSkip: 0,
      writesPerformed: 0,
      warnings: [],
      errors: []
    };

    for (const record of records) {
      const validation = validateRecord(entityType, record);
      if (!validation.valid) {
        report.invalid += 1;
        report.errors.push(validation.reason);
        continue;
      }

      if (seenIds.has(record.id)) {
        report.duplicates += 1;
        report.wouldSkip += 1;
        report.warnings.push(`${entityType} duplicate source id skipped: ${record.id}`);
        continue;
      }
      seenIds.add(record.id);
      report.valid += 1;

      const existing = typeof targetRepository.findById === 'function' ? await targetRepository.findById(record.id) : null;
      if (existing) {
        report.conflicts += 1;
        report.wouldSkip += 1;
        report.warnings.push(`${entityType} target conflict skipped: ${record.id}`);
        continue;
      }

      report.wouldInsert += 1;
      if (!dryRun) {
        await targetRepository[methods.create](record);
        report.writesPerformed += 1;
      }
    }

    return report;
  }
}

export function validateRecord(entityType, record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return { valid: false, reason: `${entityType} record must be an object.` };
  }
  if (!record.id || !String(record.id).trim()) {
    return { valid: false, reason: `${entityType} record is missing id.` };
  }
  if (['projects', 'organizationMemberships'].includes(entityType) && (!record.organizationId || !String(record.organizationId).trim())) {
    return { valid: false, reason: `${entityType} record ${record.id} is missing organizationId.` };
  }
  if (['prospects', 'tasks', 'approvals', 'executions', 'operationalRuns'].includes(entityType) && (!record.projectId || !String(record.projectId).trim())) {
    return { valid: false, reason: `${entityType} record ${record.id} is missing projectId.` };
  }
  return { valid: true };
}
