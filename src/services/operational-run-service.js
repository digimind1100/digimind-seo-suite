import { OperationalRunRepository } from '../data/operational-run-repository.js';
import { createOperationalRun, createStage } from '../models/operational-run.js';

function isoNow() {
  return new Date().toISOString();
}

function duration(startedAt) {
  return startedAt ? Math.max(0, Date.now() - new Date(startedAt).getTime()) : 0;
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

export class OperationalRunService {
  constructor({ repository } = {}) {
    this.repository = repository || new OperationalRunRepository();
  }

  async createRun(input = {}) {
    return this.repository.create(createOperationalRun(input));
  }

  async createOrFindActiveRun(input = {}) {
    const normalized = createOperationalRun(input);
    if (this.repository.createOrFindActiveEquivalent) {
      return this.repository.createOrFindActiveEquivalent(normalized);
    }
    return { run: await this.repository.create(normalized), created: true, coalesced: false, atomic: false };
  }

  async listRuns(filters = {}) {
    return this.repository.list(filters);
  }

  async startRun(scope = {}) {
    const run = await this.requireRun(scope);
    return this.repository.update({ ...scope, runId: run.id, expectedRecordVersion: scope.expectedRecordVersion ?? run.recordVersion, changes: { status: 'running', startedAt: run.startedAt || isoNow() } });
  }

  async startStage(scope = {}, stageName) {
    return this.updateStage(scope, stageName, { status: 'running', startedAt: isoNow() });
  }

  async completeStage(scope = {}, stageName, { inputCount = 0, outputCount = 0, warnings = [] } = {}) {
    const run = await this.requireRun(scope);
    const startedAt = run.stages?.[stageName]?.startedAt || isoNow();
    return this.updateStage({ ...scope, expectedRecordVersion: scope.expectedRecordVersion ?? run.recordVersion }, stageName, {
      status: 'completed',
      startedAt,
      completedAt: isoNow(),
      durationMs: duration(startedAt),
      inputCount,
      outputCount,
      warnings,
      errors: []
    });
  }

  async recordWarning(scope = {}, warning) {
    const run = await this.requireRun(scope);
    return this.repository.update({ ...scope, runId: run.id, expectedRecordVersion: scope.expectedRecordVersion ?? run.recordVersion, changes: { warnings: [...list(run.warnings), String(warning || '')].filter(Boolean) } });
  }

  async recordError(scope = {}, error) {
    const run = await this.requireRun(scope);
    return this.repository.update({ ...scope, runId: run.id, expectedRecordVersion: scope.expectedRecordVersion ?? run.recordVersion, changes: { errors: [...list(run.errors), String(error || '')].filter(Boolean) } });
  }

  async recordTimelineEvent(scope = {}, event = {}) {
    const run = await this.requireRun(scope);
    return this.repository.update({ ...scope, runId: run.id, expectedRecordVersion: scope.expectedRecordVersion ?? run.recordVersion, changes: { timeline: [...list(run.timeline), { timestamp: isoNow(), ...event }] } });
  }

  async completeRun(scope = {}, { status = 'completed', warnings = [], metrics = {}, metadata = {} } = {}) {
    const run = await this.requireRun(scope);
    return this.repository.update({
      ...scope,
      runId: run.id,
      expectedRecordVersion: scope.expectedRecordVersion ?? run.recordVersion,
      changes: {
        status,
        completedAt: isoNow(),
        durationMs: duration(run.startedAt),
        warnings: [...list(run.warnings), ...warnings],
        metrics: { ...(run.metrics || {}), ...metrics },
        metadata: { ...(run.metadata || {}), ...metadata }
      }
    });
  }

  async failRun(scope = {}, message, metadata = {}) {
    const run = await this.requireRun(scope);
    return this.repository.update({
      ...scope,
      runId: run.id,
      expectedRecordVersion: scope.expectedRecordVersion ?? run.recordVersion,
      changes: {
        status: 'failed',
        completedAt: isoNow(),
        durationMs: duration(run.startedAt),
        errors: [...list(run.errors), String(message || '')].filter(Boolean),
        metadata: { ...(run.metadata || {}), ...metadata }
      }
    });
  }

  async cancelRun(scope = {}) {
    const run = await this.requireRun(scope);
    return this.repository.update({
      ...scope,
      runId: run.id,
      expectedRecordVersion: scope.expectedRecordVersion ?? run.recordVersion,
      changes: {
        status: 'cancelled',
        completedAt: isoNow(),
        durationMs: duration(run.startedAt)
      }
    });
  }

  async updateStage(scope = {}, stageName, changes = {}) {
    const run = await this.requireRun(scope);
    const stages = {
      ...run.stages,
      [stageName]: { ...createStage(stageName), ...(run.stages?.[stageName] || {}), ...changes }
    };
    const timeline = [...list(run.timeline), {
      timestamp: isoNow(),
      stage: stageName,
      event: `${stageName}_${changes.status || 'updated'}`,
      status: changes.status || 'updated'
    }];
    return this.repository.update({ ...scope, runId: run.id, expectedRecordVersion: scope.expectedRecordVersion ?? run.recordVersion, changes: { currentStage: stageName, stages, timeline } });
  }

  async requireRun(scope = {}) {
    const run = await this.repository.findById(scope);
    if (!run) throw new Error('operational_run_not_found');
    return run;
  }
}
