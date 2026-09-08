import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { AccessControlService } from './access-control-service.js';

const ALLOWED_APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];
const ALLOWED_ACTION_TYPES = ['outreach_email', 'directory_submission', 'browser_automation', 'guest_post_submission', 'external_api_action', 'report_export'];

function createId() {
  return `approval-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export class ApprovalService {
  constructor({ repository, accessControlService } = {}) {
    this.repository = repository || new ApprovalRequestRepository();
    this.accessControlService = accessControlService || new AccessControlService();
  }

  validateRequestData(request) {
    if (!request || typeof request !== 'object' || Array.isArray(request)) {
      throw new Error('Approval request data must be an object.');
    }

    const requiredFields = ['projectId', 'actionType', 'requestedByRole', 'requiredPermission', 'title', 'description'];
    const missing = requiredFields.filter((field) => {
      const value = request[field];
      return typeof value !== 'string' || value.trim() === '';
    });

    if (missing.length > 0) {
      throw new Error(`Missing required fields: ${missing.join(', ')}`);
    }

    if (!ALLOWED_ACTION_TYPES.includes(request.actionType)) {
      throw new Error(`Unsupported action type: ${request.actionType}`);
    }

    return true;
  }

  normalizeRequest(request) {
    this.validateRequestData(request);

    const now = new Date().toISOString();

    return {
      id: request.id || createId(),
      organizationId: String(request.organizationId || '').trim(),
      projectId: request.projectId.trim(),
      actionType: request.actionType.trim(),
      requestedByRole: request.requestedByRole.trim(),
      requiredPermission: request.requiredPermission.trim(),
      title: request.title.trim(),
      description: request.description.trim(),
      payload: request.payload && typeof request.payload === 'object' ? JSON.stringify(request.payload) : JSON.stringify({}),
      status: request.status && ALLOWED_APPROVAL_STATUSES.includes(request.status) ? request.status : 'pending',
      decisionBy: request.decisionBy || '',
      decisionNote: request.decisionNote || '',
      createdAt: request.createdAt || now,
      updatedAt: request.updatedAt || now
    };
  }

  async createApprovalRequest(request) {
    const normalized = this.normalizeRequest(request);
    const created = await this.repository.create(normalized);

    return {
      success: true,
      request: {
        ...created,
        payload: this.parsePayload(created.payload)
      }
    };
  }

  async listApprovalRequests(filters = {}) {
    const requests = await this.repository.list(filters);
    return {
      success: true,
      count: requests.length,
      requests
    };
  }

  async findApprovalRequestById(id) {
    const request = await this.repository.findById(id);
    return {
      success: Boolean(request),
      request: request || null
    };
  }

  async findApprovalRequestByTaskId(taskId) {
    const requests = await this.repository.list();
    const request = requests.find((candidate) => candidate.payload?.taskId === taskId) || null;
    return {
      success: Boolean(request),
      request
    };
  }

  async updateApprovalRequest(id, updates, { role, decisionNote } = {}) {
    const existing = await this.repository.findById(id);

    if (!existing) {
      return {
        success: false,
        error: {
          code: 'REQUEST_NOT_FOUND',
          message: 'Approval request was not found.'
        }
      };
    }

    if (existing.status !== 'pending') {
      return {
        success: false,
        error: {
          code: 'REQUEST_NOT_PENDING',
          message: `Approval request ${id} is no longer pending.`
        }
      };
    }

    if (role && typeof role === 'string') {
      if (!this.accessControlService.hasPermission(role.trim().toLowerCase(), existing.requiredPermission)) {
        return {
          success: false,
          error: {
            code: 'PERMISSION_DENIED',
            message: `Role ${role} does not have permission: ${existing.requiredPermission}`
          }
        };
      }
    }

    const updated = await this.repository.update(id, {
      ...updates,
      status: updates.status,
      decisionBy: role || existing.decisionBy,
      decisionNote: decisionNote || existing.decisionNote,
      updatedAt: new Date().toISOString()
    });

    return {
      success: true,
      request: {
        ...updated,
        payload: this.parsePayload(updated.payload)
      }
    };
  }

  async approveRequest(id, { role, decisionNote } = {}) {
    return this.updateApprovalRequest(id, { status: 'approved' }, { role, decisionNote });
  }

  async rejectRequest(id, { role, decisionNote } = {}) {
    return this.updateApprovalRequest(id, { status: 'rejected' }, { role, decisionNote });
  }

  async cancelRequest(id, { role, decisionNote } = {}) {
    return this.updateApprovalRequest(id, { status: 'cancelled' }, { role, decisionNote });
  }

  parsePayload(payload) {
    if (typeof payload !== 'string' || payload.trim() === '') {
      return {};
    }

    try {
      return JSON.parse(payload);
    } catch {
      return { raw: payload };
    }
  }
}
