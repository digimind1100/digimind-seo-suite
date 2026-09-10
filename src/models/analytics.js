export const ANALYTICS_PERIODS = ['today', 'last_7_days', 'last_30_days', 'last_90_days', 'month_to_date', 'quarter_to_date', 'year_to_date', 'custom'];
export const TIME_SERIES_BUCKETS = ['day', 'week', 'month'];

export function normalizeAnalyticsFilter(input = {}, { clock = { now: () => new Date() }, config = {} } = {}) {
  const timezone = input.timezone || config.defaultTimezone || 'UTC';
  const period = input.period || config.defaultPeriod || 'last_30_days';
  if (!ANALYTICS_PERIODS.includes(period)) throw new Error(`Invalid analytics period: ${period}`);
  const range = normalizeTimeRange({ period, dateFrom: input.dateFrom, dateTo: input.dateTo }, { clock, maxCustomRangeDays: config.maxCustomRangeDays || 366 });
  return {
    organizationId: stringOr(input.organizationId),
    projectId: stringOr(input.projectId),
    dateFrom: range.dateFrom,
    dateTo: range.dateTo,
    period: range,
    timezone,
    status: stringOr(input.status),
    category: stringOr(input.category),
    source: stringOr(input.source),
    actorUserId: stringOr(input.actorUserId),
    limit: clamp(input.limit, 25, 1, 100),
    offset: clamp(input.offset, 0, 0, Number.MAX_SAFE_INTEGER)
  };
}

export function normalizeTimeRange({ period = 'last_30_days', dateFrom, dateTo } = {}, { clock = { now: () => new Date() }, maxCustomRangeDays = 366 } = {}) {
  const now = clock.now();
  const end = endOfDayUtc(now);
  let start;
  if (period === 'custom') {
    if (!dateFrom || !dateTo) throw new Error('Custom analytics period requires dateFrom and dateTo.');
    start = startOfDayUtc(new Date(dateFrom));
    const customEnd = endOfDayUtc(new Date(dateTo));
    if (customEnd < start) throw new Error('dateTo must be on or after dateFrom.');
    if ((customEnd - start) / 86400000 > maxCustomRangeDays) throw new Error('Custom analytics range exceeds maximum days.');
    return { key: period, dateFrom: start.toISOString(), dateTo: customEnd.toISOString(), timezone: 'UTC' };
  }
  if (period === 'today') start = startOfDayUtc(now);
  if (period === 'last_7_days') start = addDays(startOfDayUtc(now), -6);
  if (period === 'last_30_days') start = addDays(startOfDayUtc(now), -29);
  if (period === 'last_90_days') start = addDays(startOfDayUtc(now), -89);
  if (period === 'month_to_date') start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  if (period === 'quarter_to_date') start = new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3, 1));
  if (period === 'year_to_date') start = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  return { key: period, dateFrom: start.toISOString(), dateTo: end.toISOString(), timezone: 'UTC' };
}

export function calculateRate(numerator, denominator) {
  const top = Number(numerator) || 0;
  const bottom = Number(denominator) || 0;
  return bottom === 0 ? 0 : Number((top / bottom).toFixed(4));
}

export function calculateTrend(current, previous) {
  const currentValue = Number(current) || 0;
  const previousValue = Number(previous) || 0;
  const absoluteChange = currentValue - previousValue;
  return {
    current: currentValue,
    previous: previousValue,
    absoluteChange,
    percentageChange: previousValue === 0 ? (currentValue === 0 ? 0 : 100) : Number(((absoluteChange / previousValue) * 100).toFixed(2)),
    direction: absoluteChange > 0 ? 'up' : absoluteChange < 0 ? 'down' : 'flat'
  };
}

export function createKpi({ key, label, value, unit = 'count', previousValue = 0, period }) {
  const trend = calculateTrend(value, previousValue);
  return { key, label, value: trend.current, unit, previousValue: trend.previous, absoluteChange: trend.absoluteChange, percentageChange: trend.percentageChange, direction: trend.direction, period };
}

export function bucketTimeSeries(records = [], { dateField = 'createdAt', bucket = 'day' } = {}) {
  if (!TIME_SERIES_BUCKETS.includes(bucket)) throw new Error(`Invalid time-series bucket: ${bucket}`);
  const counts = new Map();
  for (const record of records) {
    const value = record[dateField];
    if (!value) continue;
    const key = bucketStart(new Date(value), bucket).toISOString();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([periodStart, value]) => ({ periodStart, value }));
}

export function previousRange(period) {
  const start = new Date(period.dateFrom);
  const end = new Date(period.dateTo);
  const length = end.getTime() - start.getTime();
  const previousEnd = new Date(start.getTime() - 1);
  const previousStart = new Date(previousEnd.getTime() - length);
  return { ...period, dateFrom: previousStart.toISOString(), dateTo: previousEnd.toISOString() };
}

function bucketStart(date, bucket) {
  const day = startOfDayUtc(date);
  if (bucket === 'day') return day;
  if (bucket === 'month') return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1));
  const offset = day.getUTCDay();
  return addDays(day, -offset);
}

function startOfDayUtc(date) { return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())); }
function endOfDayUtc(date) { return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999)); }
function addDays(date, days) { return new Date(date.getTime() + days * 86400000); }
function stringOr(value) { return value == null ? '' : String(value).trim(); }
function clamp(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.trunc(parsed), min), max);
}
