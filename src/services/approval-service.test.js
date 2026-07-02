import test from 'node:test';
import assert from 'node:assert/strict';
import { ApprovalService } from './approval-service.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';

test('approval service creates, approves, rejects, and blocks decisions on non-pending requests', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-approval-test-'));
  const repository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
  const service = new ApprovalService({ repository });

  const created = await service.createApprovalRequest({
    projectId: 'project-1',
    actionType: 'outreach_email',
    requestedByRole: 'manager',
    requiredPermission: 'approve_outreach',
    title: 'Send outreach email',
    description: 'Request approval to send an outreach email',
    payload: { recipient: 'example.com' }
  });

  assert.equal(created.success, true);
  assert.equal(created.request.status, 'pending');

  const approved = await service.approveRequest(created.request.id, { role: 'owner', decisionNote: 'Approved by owner' });
  assert.equal(approved.success, true);
  assert.equal(approved.request.status, 'approved');

  const rejected = await service.createApprovalRequest({
    projectId: 'project-2',
    actionType: 'directory_submission',
    requestedByRole: 'editor',
    requiredPermission: 'approve_outreach',
    title: 'Submit to directory',
    description: 'Request approval to submit a directory listing',
    payload: { target: 'example-directory' }
  });

  const rejectResult = await service.rejectRequest(rejected.request.id, { role: 'admin', decisionNote: 'Rejected by admin' });
  assert.equal(rejectResult.success, true);
  assert.equal(rejectResult.request.status, 'rejected');

  const blocked = await service.approveRequest(rejected.request.id, { role: 'owner', decisionNote: 'Should fail' });
  assert.equal(blocked.success, false);
  assert.equal(blocked.error.code, 'REQUEST_NOT_PENDING');

  await rm(tempDir, { recursive: true, force: true });
});
