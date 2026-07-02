import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { ApprovalService } from './approval-service.js';

async function main() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-approval-demo-'));
  const repository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
  const service = new ApprovalService({ repository });

  const requestOne = await service.createApprovalRequest({
    projectId: 'project-1',
    actionType: 'outreach_email',
    requestedByRole: 'manager',
    requiredPermission: 'approve_outreach',
    title: 'Send outreach email',
    description: 'Approve sending a first outreach email to a prospect.',
    payload: { recipient: 'example.com', template: 'intro' }
  });

  const requestTwo = await service.createApprovalRequest({
    projectId: 'project-1',
    actionType: 'directory_submission',
    requestedByRole: 'editor',
    requiredPermission: 'approve_outreach',
    title: 'Submit directory listing',
    description: 'Approve submitting a listing to a directory.',
    payload: { target: 'example-directory' }
  });

  const requestThree = await service.createApprovalRequest({
    projectId: 'project-2',
    actionType: 'report_export',
    requestedByRole: 'manager',
    requiredPermission: 'export_reports',
    title: 'Export report',
    description: 'Approve exporting a project report.',
    payload: { format: 'json' }
  });

  const approved = await service.approveRequest(requestOne.request.id, { role: 'owner', decisionNote: 'Approved by owner' });
  const rejected = await service.rejectRequest(requestTwo.request.id, { role: 'admin', decisionNote: 'Rejected by admin' });
  const blocked = await service.approveRequest(requestTwo.request.id, { role: 'owner', decisionNote: 'Should fail' });
  const pendingAndCompleted = await service.listApprovalRequests();

  console.log(JSON.stringify({
    approved: approved.success ? approved.request : approved.error,
    rejected: rejected.success ? rejected.request : rejected.error,
    blocked,
    pendingAndCompleted
  }, null, 2));

  await rm(tempDir, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
