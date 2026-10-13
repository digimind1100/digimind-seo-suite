import test from 'node:test';
import assert from 'node:assert/strict';
import { AccessControlService } from './access-control-service.js';

test('owner has full access and premium_user is limited', () => {
  const service = new AccessControlService();

  assert.equal(service.hasPermission('owner', 'create_project'), true);
  assert.equal(service.hasPermission('owner', 'manage_billing'), true);
  assert.equal(service.hasPermission('premium_user', 'manage_billing'), false);
  assert.equal(service.hasPermission('premium_user', 'export_reports'), true);
  assert.equal(service.hasPermission('viewer', 'view_project'), true);
  assert.equal(service.hasPermission('viewer', 'update_project'), false);
});

test('requirePermission throws for denied access and listPermissions is deterministic', () => {
  const service = new AccessControlService();

  assert.doesNotThrow(() => service.requirePermission('editor', 'update_project'));
  assert.throws(() => service.requirePermission('viewer', 'delete_project'), /does not have permission/i);

  const permissions = service.listPermissions('manager');
  assert.deepEqual(permissions, [
    'approve_outreach',
    'export_reports',
    'import_prospects',
    'run_discovery_engine',
    'run_planner_agent',
    'score_prospects',
    'seo_operations.read',
    'seo_operations.run',
    'update_project',
    'view_project'
  ]);
});
