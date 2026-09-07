import os from 'node:os';
import path from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { OperationalOrchestratorService } from './operational-orchestrator-service.js';

class MemoryRepository {
  constructor() { this.runs = new Map(); }
  async create(run) { this.runs.set(run.id, structuredClone(run)); return structuredClone(run); }
  async findById(id) { return structuredClone(this.runs.get(id) || null); }
  async list(filters = {}) { return [...this.runs.values()].filter((run) => Object.entries(filters).every(([key, value]) => !value || run[key] === value)).map((run) => structuredClone(run)); }
  async update(id, changes) { const current = this.runs.get(id); if (!current) return null; const next = { ...current, ...structuredClone(changes), updatedAt: new Date().toISOString() }; this.runs.set(id, next); return structuredClone(next); }
  async findLatestByProject(projectId) { return (await this.list({ projectId })).at(-1) || null; }
}

class DemoTaskRepository {
  constructor() { this.tasks = new Map(); }
  async findById(id) { return this.tasks.get(id) || null; }
  async add(task) { this.tasks.set(task.id, task); return task; }
}

export async function createDemoContext({ sensitive = false, planningFailure = false, workerFailure = false } = {}) {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-operational-demo-'));
  const project = { id: 'demo-project', organizationName: 'Demo Org', projectName: 'Demo SEO Project', domain: 'demo.example', websiteUrl: 'https://demo.example', industry: 'software', language: 'en', targetCountry: 'US', status: 'active', goals: { targetMonthlyTraffic: 1000, targetMonthlyBacklinks: 20, targetAuthorityScore: 50, targetKeywords: ['seo'], targetCountry: 'US', timeframeMonths: 3 } };
  const tasks = new DemoTaskRepository();
  let approved = !sensitive;
  let executionCount = 0;
  const taskId = 'demo-task-1';
  const approvalId = 'demo-approval-1';
  const task = { id: taskId, projectId: project.id, workflowId: 'demo-workflow', category: sensitive ? 'outreach' : 'planning', status: sensitive ? 'waiting_approval' : 'pending', title: 'Demo operational task' };
  const projectService = { findProjectById: async () => project };
  const planner = { run: async () => { if (planningFailure) throw new Error('Deterministic planner failure.'); return { result: { monthlyTargetBreakdown: {}, warnings: [] } }; } };
  const discoveryEngine = { plan: async () => ({ opportunities: [{ domain: 'opportunity.example', url: 'https://opportunity.example/resource', title: 'Qualified opportunity', query: 'seo opportunity', queryCategory: 'guest_post', projectId: project.id, provider: 'demo' }], warnings: [] }) };
  const qualificationService = { qualifyOpportunities: async () => ({ qualified: [task], review: [], rejected: [], savedProspects: [{ id: 'prospect-1', domain: 'opportunity.example', category: 'guest_post', priority: 'high', decision: 'qualified' }], summary: { qualified: 1, review: 0, rejected: 0, prospectsSaved: 1 }, warnings: [] }) };
  const scoringService = { scoreProspects: (prospects) => prospects.map((prospect) => ({ prospect, score: { finalPriorityScore: 90 } })) };
  const taskGenerationService = { generateTasksFromProspects: async () => { await tasks.add(task); return { taskIds: [taskId], tasksGenerated: 1, generatedTasks: [task], warnings: [], errors: [] }; } };
  const approvalService = { findApprovalRequestByTaskId: async () => ({ request: approved ? { id: approvalId, status: 'approved', payload: { taskId } } : { id: approvalId, status: 'pending', payload: { taskId } } }) };
  const taskService = { repository: tasks, requiresApproval: (candidate) => candidate.category === 'outreach' };
  const executionService = { executeTask: async () => { if (!approved) return { executionStatus: 'blocked', approvalStatus: 'pending', taskId }; executionCount += 1; if (workerFailure) return { executionStatus: 'failed', approvalStatus: 'approved', taskId, errors: ['Deterministic worker failure.'] }; task.status = 'completed'; return { executionStatus: 'executed', approvalStatus: 'approved', taskId }; } };
  const trackingService = { listProjectExecutions: async () => [], getExecutionHistory: async () => [] };
  const recoveryService = { evaluateRecovery: async () => ({ recoverable: workerFailure, retryAllowed: false, reason: workerFailure ? 'worker_failure' : 'task_already_completed' }) };
  const monitoringService = { getExecutionSummary: async () => ({ successful: workerFailure ? 0 : executionCount, failed: workerFailure ? 1 : 0, blocked: approved ? 0 : 1, retryable: 0, health: workerFailure ? 'attention' : 'healthy' }) };
  const reportingService = { generateReport: (input) => ({ operationalRunSummary: input.operationalRunSummary, textSummary: 'Deterministic operational demo report.' }) };
  const repository = new MemoryRepository();
  const orchestrator = new OperationalOrchestratorService({ repository, projectService, planner, discoveryEngine, qualificationService, scoringService, taskGenerationService, approvalService, taskService, executionService, trackingService, recoveryService, monitoringService, reportingService });
  const approve = () => { approved = true; task.status = 'pending'; };
  return { orchestrator, repository, project, task, taskId, approvalId, approve, getExecutionCount: () => executionCount, tempDir };
}

export async function createPersistentRunRepository() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-operational-runs-'));
  return new OperationalRunRepository({ filePath: path.join(tempDir, 'operational-runs.csv') });
}
