export class ExecutionMonitoringService {
  constructor({ trackingService, taskService, recoveryService } = {}) {
    this.trackingService = trackingService;
    this.taskService = taskService;
    this.recoveryService = recoveryService;
  }

  async getTaskHealth(taskId) {
    if (!this.trackingService) {
      return {
        taskId,
        health: 'unknown',
        latestExecution: null,
        retryable: false
      };
    }

    const history = await this.trackingService.getExecutionHistory(taskId);
    const latest = history.length > 0 ? history.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] : null;
    let task = null;

    if (this.taskService && typeof this.taskService.repository?.findById === 'function') {
      task = await this.taskService.repository.findById(taskId);
    }

    if (!latest) {
      return { taskId, health: task?.status === 'completed' ? 'completed' : 'waiting', latestExecution: null, retryable: false };
    }

    if (latest.executionStatus === 'failed') {
      return { taskId, health: 'failed', latestExecution: latest, retryable: Boolean(latest.retryable) };
    }

    if (latest.executionStatus === 'blocked') {
      return { taskId, health: latest.retryable ? 'attention' : 'waiting', latestExecution: latest, retryable: Boolean(latest.retryable) };
    }

    if (latest.executionStatus === 'executed') {
      const health = task?.status === 'completed' ? 'completed' : 'healthy';
      return { taskId, health, latestExecution: latest, retryable: false };
    }

    return { taskId, health: 'waiting', latestExecution: latest, retryable: Boolean(latest.retryable) };
  }

  async getProjectHealth(projectId) {
    if (!this.trackingService) {
      return {
        projectId,
        totalExecutionRecords: 0,
        successfulExecutions: 0,
        failedExecutions: 0,
        blockedExecutions: 0,
        retryableExecutions: 0,
        completedTasks: 0,
        waitingTasks: 0,
        failureRate: 0,
        successRate: 0,
        health: 'healthy'
      };
    }

    const records = await this.trackingService.listProjectExecutions(projectId);
    const successfulExecutions = records.filter((record) => record.executionStatus === 'executed').length;
    const failedExecutions = records.filter((record) => record.executionStatus === 'failed').length;
    const blockedExecutions = records.filter((record) => record.executionStatus === 'blocked').length;
    const retryableExecutions = records.filter((record) => record.retryable).length;
    const completedTasks = new Set(records.filter((record) => record.executionStatus === 'executed').map((record) => record.taskId)).size;
    const waitingTasks = new Set(records.filter((record) => record.executionStatus === 'blocked').map((record) => record.taskId)).size;
    const totalExecutionRecords = records.length;
    const failureRate = totalExecutionRecords === 0 ? 0 : Number(((failedExecutions / totalExecutionRecords) * 100).toFixed(2));
    const successRate = totalExecutionRecords === 0 ? 0 : Number(((successfulExecutions / totalExecutionRecords) * 100).toFixed(2));

    let health = 'healthy';
    if (failedExecutions > 0 || retryableExecutions > 0) {
      health = failedExecutions >= 2 || retryableExecutions >= 2 ? 'degraded' : 'attention';
    }

    return {
      projectId,
      totalExecutionRecords,
      successfulExecutions,
      failedExecutions,
      blockedExecutions,
      retryableExecutions,
      completedTasks,
      waitingTasks,
      failureRate,
      successRate,
      health
    };
  }

  async getExecutionSummary(projectId) {
    const projectHealth = await this.getProjectHealth(projectId);
    return {
      projectId,
      successful: projectHealth.successfulExecutions,
      failed: projectHealth.failedExecutions,
      blocked: projectHealth.blockedExecutions,
      retryable: projectHealth.retryableExecutions,
      health: projectHealth.health
    };
  }

  async getFailedExecutions(projectId) {
    const records = await this.trackingService.listProjectExecutions(projectId);
    return records.filter((record) => record.executionStatus === 'failed');
  }

  async getBlockedExecutions(projectId) {
    const records = await this.trackingService.listProjectExecutions(projectId);
    return records.filter((record) => record.executionStatus === 'blocked');
  }

  async getRetryableExecutions(projectId) {
    const records = await this.trackingService.listProjectExecutions(projectId);
    return records.filter((record) => record.retryable);
  }

  async getExecutionTimeline(projectId) {
    const records = await this.trackingService.listProjectExecutions(projectId);
    return records
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      .map((record) => ({
        timestamp: record.createdAt,
        taskId: record.taskId,
        workerName: record.workerName,
        event: record.executionStatus,
        executionStatus: record.executionStatus,
        reason: record.reason || record.resultSummary || 'n/a'
      }));
  }

  async getRecoverySummary(projectId) {
    const tasks = this.taskService ? (await this.taskService.listTasks()).tasks : [];
    const projectTasks = tasks.filter((task) => task.projectId === projectId);

    const summary = {
      projectId,
      totalTasks: projectTasks.length,
      recoverable: 0,
      retryExhausted: 0,
      waitingApproval: 0,
      manualIntervention: 0,
      warnings: [],
      errors: []
    };

    for (const task of projectTasks) {
      if (!this.recoveryService) {
        const latest = this.trackingService
          ? (await this.trackingService.getExecutionHistory(task.id)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0]
          : null;

        if (task.status === 'waiting_approval' || latest?.reason === 'approval_pending' || latest?.reason === 'approval_required') {
          summary.waitingApproval += 1;
        }

        if (latest?.executionStatus === 'failed' && (latest.reason === 'worker_not_found' || latest.retryable)) {
          summary.recoverable += 1;
        }

        if (latest?.reason === 'worker_not_found') {
          summary.manualIntervention += 1;
        }

        continue;
      }

      const evaluation = await this.recoveryService.evaluateRecovery(task.id);
      if (evaluation.recoverable || evaluation.retryAllowed) {
        summary.recoverable += 1;
      }

      if (evaluation.reason === 'max_attempts_reached') {
        summary.retryExhausted += 1;
      }

      if (task.status === 'waiting_approval' || evaluation.reason === 'approval_pending' || evaluation.reason === 'approval_required') {
        summary.waitingApproval += 1;
      }

      if (evaluation.reason === 'worker_not_found' || evaluation.recoveryAction === 'manual_intervention') {
        summary.manualIntervention += 1;
      }
    }

    return summary;
  }

  async getRecoverableExecutions(projectId) {
    if (!this.taskService || !this.recoveryService) {
      return [];
    }

    const tasks = (await this.taskService.listTasks()).tasks.filter((task) => task.projectId === projectId);
    const results = [];

    for (const task of tasks) {
      const evaluation = await this.recoveryService.evaluateRecovery(task.id);
      if (evaluation.recoverable || evaluation.retryAllowed) {
        results.push({ taskId: task.id, projectId: task.projectId, recoveryAction: evaluation.recoveryAction, reason: evaluation.reason, nextAttemptNumber: evaluation.nextAttemptNumber, remainingAttempts: evaluation.remainingAttempts });
      }
    }

    return results;
  }

  async getRetryExhaustedTasks(projectId) {
    if (!this.taskService || !this.recoveryService) {
      return [];
    }

    const tasks = (await this.taskService.listTasks()).tasks.filter((task) => task.projectId === projectId);
    const results = [];

    for (const task of tasks) {
      const evaluation = await this.recoveryService.evaluateRecovery(task.id);
      if (evaluation.reason === 'max_attempts_reached') {
        results.push({ taskId: task.id, projectId: task.projectId, reason: evaluation.reason, remainingAttempts: evaluation.remainingAttempts });
      }
    }

    return results;
  }

  async getWaitingApprovalTasks(projectId) {
    if (!this.taskService) {
      return [];
    }

    const tasks = (await this.taskService.listTasks()).tasks.filter((task) => task.projectId === projectId);
    const results = [];

    for (const task of tasks) {
      if (task.status === 'waiting_approval') {
        results.push({ taskId: task.id, projectId: task.projectId, status: task.status });
        continue;
      }

      if (this.recoveryService) {
        const evaluation = await this.recoveryService.evaluateRecovery(task.id);
        if (evaluation.reason === 'approval_pending' || evaluation.reason === 'approval_required') {
          results.push({ taskId: task.id, projectId: task.projectId, status: 'waiting_approval', reason: evaluation.reason });
        }
      }
    }

    return results;
  }

  async getManualInterventionTasks(projectId) {
    if (!this.taskService || !this.recoveryService) {
      return [];
    }

    const tasks = (await this.taskService.listTasks()).tasks.filter((task) => task.projectId === projectId);
    const results = [];

    for (const task of tasks) {
      const evaluation = await this.recoveryService.evaluateRecovery(task.id);
      if (evaluation.reason === 'worker_not_found' || evaluation.recoveryAction === 'manual_intervention') {
        results.push({ taskId: task.id, projectId: task.projectId, reason: evaluation.reason, recoveryAction: evaluation.recoveryAction });
      }
    }

    return results;
  }
}
