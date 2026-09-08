export function getStorageConfig(environment = process.env) {
  const provider = String(environment.DIGIMIND_STORAGE_PROVIDER || 'csv').trim().toLowerCase();
  return {
    provider: provider === 'mongodb' ? 'mongodb' : 'csv',
    mongoUri: String(environment.MONGODB_URI || '').trim(),
    mongoDbName: String(environment.MONGODB_DB_NAME || 'digimind_seo_suite').trim(),
    mongoConnectTimeoutMs: parseTimeout(environment.MONGODB_CONNECT_TIMEOUT_MS, 10000),
    mongoServerSelectionTimeoutMs: parseTimeout(environment.MONGODB_SERVER_SELECTION_TIMEOUT_MS, 10000)
  };
}

function parseTimeout(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
