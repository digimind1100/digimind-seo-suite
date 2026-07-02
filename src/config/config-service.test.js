import test from 'node:test';
import assert from 'node:assert/strict';
import { ConfigService } from './config-service.js';

test('config service loads sections and validates required config', () => {
  const service = new ConfigService();

  const loaded = service.loadAllConfig();
  assert.equal(typeof loaded.project, 'object');
  assert.equal(typeof loaded.scoring, 'object');

  const validated = service.validateRequiredConfig();
  assert.equal(validated.success, true);

  const missing = service.validateRequiredConfig(['project', 'missing']);
  assert.equal(missing.success, false);
  assert.equal(missing.error.code, 'MISSING_CONFIG_SECTIONS');
});
