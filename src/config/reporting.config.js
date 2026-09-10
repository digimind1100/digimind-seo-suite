export const reportingConfig = {
  defaultPeriod: 'last_30_days',
  defaultTimezone: 'UTC',
  maxCustomRangeDays: 366,
  defaultActivityLimit: 10,
  defaultTopItemsLimit: 10,
  reportListLimit: 25,
  timeSeriesDefaultBucket: 'day',
  healthThresholds: {
    criticalFailedWorkflows: 1,
    criticalFailedJobs: 3,
    attentionPendingApprovals: 1,
    attentionBlockedExecutions: 1,
    staleClaimMinutes: 30
  }
};
