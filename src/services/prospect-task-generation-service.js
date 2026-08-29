import { TaskService } from './task-service.js';

const DEFAULT_PRIORITY_MAP = [
  { threshold: 80, priority: 'high' },
  { threshold: 60, priority: 'medium' },
  { threshold: 0, priority: 'low' }
];

const TASK_CATEGORY_MAP = {
  guest_post: { category: 'guest_post', title: 'Prepare guest post outreach', requireApproval: true },
  resource_page: { category: 'outreach', title: 'Request resource page inclusion', requireApproval: true },
  directory: { category: 'directory_submission', title: 'Prepare directory submission', requireApproval: true },
  business_directory: { category: 'directory_submission', title: 'Prepare directory submission', requireApproval: true },
  startup_directory: { category: 'directory_submission', title: 'Prepare directory submission', requireApproval: true },
  ai_directory: { category: 'directory_submission', title: 'Prepare directory submission', requireApproval: true },
  competitor_backlink: { category: 'outreach', title: 'Assess backlink outreach opportunity', requireApproval: true },
  community: { category: 'outreach', title: 'Review community outreach opportunity', requireApproval: false },
  profile: { category: 'outreach', title: 'Review profile opportunity', requireApproval: true }
};

function normalizeText(value) {
  return String(value ?? '').trim();
}

function normalizeCategory(category) {
  const value = normalizeText(category).toLowerCase();
  if (!value) return 'general';
  return value.replace(/\s+/g, '_');
}

function normalizePriority(score) {
  const numericScore = Number(score);
  if (Number.isFinite(numericScore) && numericScore >= 80) return 'high';
  if (Number.isFinite(numericScore) && numericScore >= 60) return 'medium';
  return 'low';
}

function createActionId(projectId, prospectDomain, action) {
  const safeProject = normalizeText(projectId).replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || 'project';
  const safeDomain = normalizeText(prospectDomain).replace(/[^a-zA-Z0-9.-]/g, '').toLowerCase() || 'prospect';
  const safeAction = normalizeText(action).replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || 'task';
  return `${safeProject}:${safeDomain}:${safeAction}`;
}

function buildProspectTaskDescriptor(prospect, context = {}) {
  const category = normalizeCategory(prospect.category || prospect.queryCategory || 'general');
  const config = TASK_CATEGORY_MAP[category] || { category: 'outreach', title: 'Review prospect opportunity', requireApproval: true };

  const projectId = normalizeText(context.projectId || prospect.projectId || '');
  const workflowId = normalizeText(context.workflowId || 'workflow-qualification-tasks');
  const title = normalizeText(prospect.title || config.title || 'Review prospect opportunity');
  const description = [
    `Qualified prospect from ${normalizeText(prospect.domain || prospect.websiteUrl || 'unknown domain')}.`,
    normalizeText(prospect.notes || prospect.description || ''),
    `Target: ${normalizeText(prospect.websiteUrl || prospect.url || prospect.domain || '')}`
  ].filter(Boolean).join(' ');

  const prospectId = normalizeText(prospect.id || prospect.prospectId || prospect.domain || '');
  const taskPriority = normalizePriority(prospect.score ?? prospect.finalPriorityScore ?? prospect.qualificationScore ?? 0);

  return {
    projectId,
    workflowId,
    title: config.title || title,
    description,
    category: config.category,
    priority: taskPriority,
    status: 'pending',
    assignedRole: 'manager',
    estimatedHours: config.requireApproval ? 2 : 1,
    dependencies: [],
    sourceAgent: 'prospect-task-generation',
    sourceService: 'ProspectTaskGenerationService',
    prospectId: prospectId || undefined,
    prospectDomain: normalizeText(prospect.domain || prospect.websiteUrl || ''),
    targetUrl: normalizeText(prospect.websiteUrl || prospect.url || ''),
    requireApproval: config.requireApproval,
    actionKey: createActionId(projectId, prospect.domain || prospect.websiteUrl || 'unknown', config.title || title)
  };
}

function isDuplicateTaskError(error) {
  const message = String(error?.message || '').toLowerCase();
  return message.includes('duplicate task') || message.includes('task already exists') || message.includes('already exists for project');
}

export class ProspectTaskGenerationService {
  constructor({ taskService, approvalService, registry } = {}) {
    this.taskService = taskService || new TaskService();
    this.approvalService = approvalService;
    this.registry = registry;
  }

  async generateTasksFromProspects(prospects, context = {}) {
    if (!Array.isArray(prospects)) {
      throw new Error('Prospects must be an array.');
    }

    const totalProspects = prospects.length;
    const tasksGenerated = [];
    const skipped = [];
    const duplicates = [];
    const warnings = [];
    const errors = [];
    const taskIds = [];
    const seenTaskKeys = new Set();

    for (const prospect of prospects) {
      try {
        if (!prospect || typeof prospect !== 'object' || Array.isArray(prospect)) {
          skipped.push({ prospect, reason: 'Malformed prospect rejected.' });
          continue;
        }

        const decision = normalizeText(prospect.decision || 'review').toLowerCase();
        if (decision === 'rejected') {
          skipped.push({ prospect, reason: 'Rejected prospect skipped for task generation.' });
          continue;
        }

        if (decision === 'review' || decision === 'pending_review') {
          skipped.push({ prospect, reason: 'Review-only prospect skipped until explicitly approved or promoted.' });
          continue;
        }

        const descriptor = buildProspectTaskDescriptor(prospect, context);
        const projectId = normalizeText(context.projectId || prospect.projectId || '');
        if (!projectId) {
          skipped.push({ prospect, reason: 'Missing project context for task generation.' });
          continue;
        }

        const actionKey = descriptor.actionKey;
        if (seenTaskKeys.has(actionKey)) {
          duplicates.push({ prospect, reason: 'Duplicate task key prevented for same project + prospect + action.' });
          warnings.push(`Duplicate task prevented for ${descriptor.prospectDomain || descriptor.targetUrl || prospect.domain}.`);
          continue;
        }

        seenTaskKeys.add(actionKey);

        const taskData = {
          projectId,
          workflowId: descriptor.workflowId,
          title: descriptor.title,
          description: descriptor.description,
          category: descriptor.category,
          priority: descriptor.priority,
          status: 'pending',
          assignedRole: descriptor.assignedRole,
          estimatedHours: descriptor.estimatedHours,
          dueDate: normalizeText(context.dueDate || ''),
          dependencies: descriptor.dependencies,
          sourceAgent: 'qualification',
          sourceService: descriptor.sourceService,
          prospectId: descriptor.prospectId || undefined,
          prospectDomain: descriptor.prospectDomain || undefined,
          targetUrl: descriptor.targetUrl || undefined,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };

        let createdTask;
        try {
          createdTask = await this.taskService.createTask(taskData);
        } catch (error) {
          if (isDuplicateTaskError(error)) {
            duplicates.push({ prospect, reason: 'Existing task already present for same project + prospect + action.' });
            warnings.push(`Existing task already present for ${descriptor.prospectDomain || descriptor.targetUrl || prospect.domain}.`);
            continue;
          }
          throw error;
        }

        const task = createdTask.task;
        taskIds.push(task.id);

        if (descriptor.requireApproval) {
          const updatedTask = await this.taskService.updateStatus(task.id, 'waiting_approval');
          const approvalData = {
            projectId: task.projectId,
            actionType: task.category === 'guest_post' ? 'guest_post_submission' : task.category === 'directory_submission' ? 'directory_submission' : 'outreach_email',
            requestedByRole: task.assignedRole,
            requiredPermission: 'approve_outreach',
            title: `Approval required: ${task.title}`,
            description: `Approval required before ${task.category} task can execute for ${task.projectId}.`,
            payload: {
              taskId: task.id,
              projectId: task.projectId,
              category: task.category,
              workflowId: task.workflowId,
              prospectDomain: descriptor.prospectDomain,
              targetUrl: descriptor.targetUrl
            }
          };

          const approvalResult = this.approvalService
            ? await this.approvalService.createApprovalRequest(approvalData)
            : null;

          tasksGenerated.push({
            ...updatedTask.task,
            awaitingApproval: true,
            approvalRequest: approvalResult?.request || null
          });
        } else {
          tasksGenerated.push({ ...task, awaitingApproval: false });
        }
      } catch (error) {
        if (isDuplicateTaskError(error)) {
          duplicates.push({ prospect: prospect?.domain || prospect?.websiteUrl || 'unknown', reason: 'Existing task already present for same project + prospect + action.' });
          warnings.push(`Existing task already present for ${prospect?.domain || prospect?.websiteUrl || 'unknown'}.`);
          continue;
        }

        errors.push({ prospect: prospect?.domain || prospect?.websiteUrl || 'unknown', message: error.message });
      }
    }

    return {
      totalProspects,
      totalTasks: tasksGenerated.length,
      tasksGenerated: tasksGenerated.length,
      skipped: skipped.length,
      duplicates: duplicates.length,
      taskIds,
      warnings,
      errors,
      generatedTasks: tasksGenerated,
      skippedItems: skipped,
      duplicateItems: duplicates
    };
  }
}
