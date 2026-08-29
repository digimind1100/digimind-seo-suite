import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TaskRepository } from '../data/task-repository.js';
import { ApprovalRequestRepository } from '../data/approval-request-repository.js';
import { ExecutionRepository } from '../data/execution-repository.js';
import { TaskService } from './task-service.js';
import { ApprovalService } from './approval-service.js';
import { AccessControlService } from './access-control-service.js';
import { TaskExecutionService } from './task-execution-service.js';
import { ExecutionTrackingService } from './execution-tracking-service.js';
import { RetryPolicyService } from './retry-policy-service.js';
import { RecoveryService } from './recovery-service.js';
import { WorkerRegistry } from '../workers/worker-registry.js';
import { BaseWorker } from '../workers/base-worker.js';

class FailingWorker extends BaseWorker {
  constructor() {
    super({ workerName: 'FailingWorker', supportedTaskCategories: ['monitoring'] });
  }

  execute() {
    throw new Error('Deterministic worker failure.');
  }
}

class MonitoringWorker extends BaseWorker {
  constructor() {
    super({ workerName: 'MonitoringWorker', supportedTaskCategories: ['monitoring'] });
  }

  execute(task, context = {}) {
    this.validate(task);
    return {
      workerName: this.workerName,
      taskId: task.id,
      category: task.category,
      status: 'completed',
      message: 'MonitoringWorker simulated execution',
      context
    };
  }
}

async function buildRecoveryRuntime(tempDir) {
  const taskRepository = new TaskRepository({ filePath: path.join(tempDir, 'tasks.csv') });
  const approvalRepository = new ApprovalRequestRepository({ filePath: path.join(tempDir, 'approvals.csv') });
  const executionRepository = new ExecutionRepository({ filePath: path.join(tempDir, 'execution-records.csv') });
  const approvalService = new ApprovalService({ repository: approvalRepository, accessControlService: new AccessControlService() });
  const taskService = new TaskService({ repository: taskRepository, approvalService });
  const trackingService = new ExecutionTrackingService({ repository: executionRepository });
  const retryPolicyService = new RetryPolicyService();
  const registry = new WorkerRegistry();
  registry.register(new FailingWorker());
  registry.register(new MonitoringWorker());
  const executionService = new TaskExecutionService({ taskService, approvalService, registry, trackingService });
  const recoveryService = new RecoveryService({ taskService, approvalService, executionService, trackingService, retryPolicyService });

  return { taskService, approvalService, executionService, trackingService, retryPolicyService, recoveryService };
}

async function scenarioA() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-retry-a-'));
  try {
    const { taskService, approvalService, executionService, trackingService, recoveryService } = await buildRecoveryRuntime(tempDir);
    const task = await taskService.createTask({
      projectId: 'project-retry-demo',
      workflowId: 'wf-retry-demo',
      title: 'Retryable worker failure',
      description: 'A single failed worker attempt should allow a controlled retry.',
      category: 'monitoring',
      priority: 'medium',
      assignedRole: 'manager',
      estimatedHours: 1,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'monitoring'
    });

    const failedExecution = await executionService.executeTask(task.task.id, { runId: 'scenario-a-fail' });

    const recoveryRegistry = new WorkerRegistry();
    recoveryRegistry.register(new MonitoringWorker());
    const recoveryExecutionService = new TaskExecutionService({
      taskService,
      approvalService,
      registry: recoveryRegistry,
      trackingService
    });
    const recoveryRuntime = new RecoveryService({
      taskService,
      approvalService,
      executionService: recoveryExecutionService,
      trackingService,
      retryPolicyService: new RetryPolicyService()
    });

    const recoveryDecision = await recoveryRuntime.evaluateRecovery(task.task.id);
    const manualRetry = await recoveryRuntime.retryTask(task.task.id, { requestedByRole: 'owner', runId: 'scenario-a-retry' });

    return {
      scenario: 'A',
      failedExecution,
      recoveryDecision,
      manualRetry,
      history: await trackingService.getExecutionHistory(task.task.id),
      warnings: [],
      errors: []
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function scenarioB() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-retry-b-'));
  try {
    const { taskService, approvalService, executionService, trackingService, recoveryService } = await buildRecoveryRuntime(tempDir);
    const task = await taskService.createTask({
      projectId: 'project-retry-demo',
      workflowId: 'wf-retry-demo',
      title: 'Max attempts failure',
      description: 'Three failures should exhaust retry eligibility.',
      category: 'monitoring',
      priority: 'medium',
      assignedRole: 'manager',
      estimatedHours: 1,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'monitoring'
    });

    const failingRegistry = new WorkerRegistry();
    failingRegistry.register(new FailingWorker());
    const failingExecutionService = new TaskExecutionService({ taskService, approvalService, registry: failingRegistry, trackingService });

    await failingExecutionService.executeTask(task.task.id, { runId: 'scenario-b-1' });
    await failingExecutionService.executeTask(task.task.id, { runId: 'scenario-b-2' });
    await failingExecutionService.executeTask(task.task.id, { runId: 'scenario-b-3' });

    const recoveryDecision = await recoveryService.evaluateRecovery(task.task.id);

    return {
      scenario: 'B',
      recoveryDecision,
      history: await trackingService.getExecutionHistory(task.task.id),
      warnings: [],
      errors: []
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function scenarioC() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-retry-c-'));
  try {
    const { taskService, approvalService, executionService, trackingService, recoveryService } = await buildRecoveryRuntime(tempDir);
    const task = await taskService.createTask({
      projectId: 'project-retry-demo',
      workflowId: 'wf-retry-demo',
      title: 'Pending approval recovery',
      description: 'Sensitive task blocked by pending approval should wait for approval.',
      category: 'outreach',
      priority: 'high',
      assignedRole: 'manager',
      estimatedHours: 2,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'qualification'
    });

    await taskService.markWaitingApproval(task.task.id);
    await approvalService.createApprovalRequest({
      projectId: task.task.projectId,
      actionType: 'outreach_email',
      requestedByRole: 'manager',
      requiredPermission: 'approve_outreach',
      title: `Approval required: ${task.task.title}`,
      description: task.task.description,
      payload: { taskId: task.task.id, projectId: task.task.projectId, category: task.task.category }
    });

    const blocked = await executionService.executeTask(task.task.id, { runId: 'scenario-c-block' });
    const recoveryDecision = await recoveryService.evaluateRecovery(task.task.id);

    return {
      scenario: 'C',
      blocked,
      recoveryDecision,
      history: await trackingService.getExecutionHistory(task.task.id),
      warnings: [],
      errors: []
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function scenarioD() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-retry-d-'));
  try {
    const { taskService, approvalService, executionService, trackingService, recoveryService } = await buildRecoveryRuntime(tempDir);
    const task = await taskService.createTask({
      projectId: 'project-retry-demo',
      workflowId: 'wf-retry-demo',
      title: 'Rejected approval recovery',
      description: 'Approval rejected should be marked not recoverable.',
      category: 'guest_post',
      priority: 'high',
      assignedRole: 'manager',
      estimatedHours: 2,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'qualification'
    });

    await taskService.markWaitingApproval(task.task.id);
    const approvalRequest = await approvalService.createApprovalRequest({
      projectId: task.task.projectId,
      actionType: 'guest_post_submission',
      requestedByRole: 'manager',
      requiredPermission: 'approve_outreach',
      title: `Approval required: ${task.task.title}`,
      description: task.task.description,
      payload: { taskId: task.task.id, projectId: task.task.projectId, category: task.task.category }
    });
    await approvalService.rejectRequest(approvalRequest.request.id, { role: 'owner', decisionNote: 'Rejected in recovery demo.' });

    const blocked = await executionService.executeTask(task.task.id, { runId: 'scenario-d-block' });
    const recoveryDecision = await recoveryService.evaluateRecovery(task.task.id);

    return {
      scenario: 'D',
      blocked,
      recoveryDecision,
      history: await trackingService.getExecutionHistory(task.task.id),
      warnings: [],
      errors: []
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function scenarioE() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-retry-e-'));
  try {
    const { taskService, approvalService, executionService, trackingService, recoveryService } = await buildRecoveryRuntime(tempDir);
    const task = await taskService.createTask({
      projectId: 'project-retry-demo',
      workflowId: 'wf-retry-demo',
      title: 'Worker not found recovery',
      description: 'No worker registered should produce a structured manual intervention decision.',
      category: 'planning',
      priority: 'medium',
      assignedRole: 'manager',
      estimatedHours: 1,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'monitoring'
    });

    const failedExecution = await executionService.executeTask(task.task.id, { runId: 'scenario-e-fail' });
    const recoveryDecision = await recoveryService.evaluateRecovery(task.task.id);

    return {
      scenario: 'E',
      failedExecution,
      recoveryDecision,
      history: await trackingService.getExecutionHistory(task.task.id),
      warnings: [],
      errors: []
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function scenarioF() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'digimind-retry-f-'));
  try {
    const { taskService, approvalService, executionService, trackingService, recoveryService } = await buildRecoveryRuntime(tempDir);
    const task = await taskService.createTask({
      projectId: 'project-retry-demo',
      workflowId: 'wf-retry-demo',
      title: 'Already completed task',
      description: 'Completed tasks should not be retried.',
      category: 'reporting',
      priority: 'low',
      assignedRole: 'manager',
      estimatedHours: 1,
      dueDate: '',
      dependencies: [],
      sourceAgent: 'reporting'
    });

    await taskService.updateStatus(task.task.id, 'completed');
    const recoveryDecision = await recoveryService.evaluateRecovery(task.task.id);

    return {
      scenario: 'F',
      recoveryDecision,
      warnings: [],
      errors: []
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function main() {
  const summary = {
    warnings: [],
    errors: []
  };

  summary.scenarioA = await scenarioA();
  summary.scenarioB = await scenarioB();
  summary.scenarioC = await scenarioC();
  summary.scenarioD = await scenarioD();
  summary.scenarioE = await scenarioE();
  summary.scenarioF = await scenarioF();

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error('Retry recovery demo failed:', error.message);
  process.exitCode = 1;
});
