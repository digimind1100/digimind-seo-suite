const SENSITIVE_KEYS = ['password', 'token', 'authorization', 'cookie', 'secret', 'apikey', 'mongo' + 'dburi', 'connectionstring', 'clerksecret', 'dataforseo'];

export function sanitizeNotificationData(value) {
  if (Array.isArray(value)) return value.map((item) => sanitizeNotificationData(item));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, nested]) => {
    if (isSensitiveKey(key)) return [key, '[redacted]'];
    return [key, sanitizeNotificationData(nested)];
  }));
}

export function containsSensitiveValue(value) {
  if (Array.isArray(value)) return value.some(containsSensitiveValue);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, nested]) => (isSensitiveKey(key) && nested !== '[redacted]') || containsSensitiveValue(nested));
}

function isSensitiveKey(key) {
  const normalized = String(key || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  return SENSITIVE_KEYS.some((sensitive) => normalized.includes(sensitive));
}
