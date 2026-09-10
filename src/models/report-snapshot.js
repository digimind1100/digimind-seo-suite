export const REPORT_TYPES = ['project_dashboard', 'organization_dashboard'];

export function createReportSnapshot(input = {}, { now = new Date().toISOString() } = {}) {
  return {
    id: stringOr(input.id, `report-snapshot-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    reportType: stringOr(input.reportType || 'project_dashboard'),
    periodStart: stringOr(input.periodStart),
    periodEnd: stringOr(input.periodEnd),
    generatedAt: input.generatedAt || now,
    generatedByUserId: stringOr(input.generatedByUserId),
    data: objectOr(input.data),
    metadata: objectOr(input.metadata),
    createdAt: input.createdAt || now
  };
}

export function validateReportSnapshot(snapshot) {
  const missing = ['id', 'organizationId', 'reportType', 'periodStart', 'periodEnd', 'generatedAt'].filter((field) => !snapshot[field]);
  if (missing.length > 0) throw new Error(`Missing report snapshot fields: ${missing.join(', ')}`);
  if (!REPORT_TYPES.includes(snapshot.reportType)) throw new Error(`Invalid report type: ${snapshot.reportType}`);
  return true;
}

function objectOr(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function stringOr(value, fallback = '') { return value == null || value === '' ? fallback : String(value).trim(); }
