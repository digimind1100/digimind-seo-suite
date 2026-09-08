import { createHash } from 'node:crypto';

const MIGRATION_COLLECTION = 'digimind_migrations';

export class MigrationRunner {
  constructor({ database, migrations = [], collectionName = MIGRATION_COLLECTION } = {}) {
    this.database = database;
    this.migrations = migrations;
    this.collectionName = collectionName;
  }

  async listApplied() {
    return this.database.collection(this.collectionName).find({}).toArray();
  }

  async hasApplied(id) {
    return Boolean(await this.database.collection(this.collectionName).findOne({ id }));
  }

  async applyPending({ dryRun = false } = {}) {
    const applied = [];
    const skipped = [];

    for (const migration of this.migrations) {
      if (await this.hasApplied(migration.id)) {
        skipped.push(migration.id);
        continue;
      }

      if (dryRun) {
        applied.push({ id: migration.id, dryRun: true });
        continue;
      }

      await migration.up(this.database);
      if (typeof migration.verify === 'function') {
        await migration.verify(this.database);
      }
      await this.database.collection(this.collectionName).insertOne({
        id: migration.id,
        description: migration.description,
        checksum: checksum(migration),
        appliedAt: new Date().toISOString()
      });
      applied.push({ id: migration.id, dryRun: false });
    }

    return { success: true, dryRun, applied, skipped };
  }
}

export function checksum(migration) {
  return createHash('sha256').update(`${migration.id}:${migration.description}`).digest('hex');
}

export { MIGRATION_COLLECTION };
