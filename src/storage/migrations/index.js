import { initialIndexesMigration } from './001-initial-indexes.js';

export const migrations = [
  initialIndexesMigration
];

export { MigrationRunner } from './migration-runner.js';
