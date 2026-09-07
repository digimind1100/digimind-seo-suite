export const TASK_CATEGORIES = ['planning', 'discovery', 'qualification', 'content', 'outreach', 'directory_submission', 'guest_post', 'browser_automation', 'external_api_action', 'reporting', 'monitoring', 'optimization'];
export const TASK_STATUSES = ['pending', 'ready', 'in_progress', 'waiting_approval', 'completed', 'cancelled'];
export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'];

export function createTaskModel(task = {}) {
  const now = new Date().toISOString();

  return {
    id: task.id || `task-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    organizationId: String(task.organizationId || '').trim(),
    projectId: String(task.projectId || '').trim(),
    workflowId: String(task.workflowId || '').trim(),
    title: String(task.title || '').trim(),
    description: String(task.description || '').trim(),
    category: TASK_CATEGORIES.includes(task.category) ? task.category : 'planning',
    priority: String(task.priority || 'medium').trim(),
    status: TASK_STATUSES.includes(task.status) ? task.status : 'pending',
    assignedRole: String(task.assignedRole || '').trim(),
    estimatedHours: Number(task.estimatedHours) || 0,
    dueDate: String(task.dueDate || '').trim(),
    dependencies: Array.isArray(task.dependencies) ? task.dependencies.map((dependency) => String(dependency).trim()).filter(Boolean) : [],
    sourceAgent: String(task.sourceAgent || '').trim(),
    createdAt: task.createdAt || now,
    updatedAt: task.updatedAt || now
  };
}
