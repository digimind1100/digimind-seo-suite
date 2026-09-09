const SENSITIVE_KEY_PATTERNS = [
  /password/i,
  /secret/i,
  /token/i,
  /authorization/i,
  /cookie/i,
  /api[-_]?key/i,
  /mongo.*uri/i,
  /connectionstring/i,
  /clerksecret/i,
  /hashkey/i
];

export function sanitizeAuditMetadata(value) {
  return sanitizeValue(value);
}

function sanitizeValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  const sanitized = {};
  for (const [key, nestedValue] of Object.entries(value)) {
    if (isSensitiveKey(key)) {
      sanitized[key] = '[redacted]';
    } else {
      sanitized[key] = sanitizeValue(nestedValue);
    }
  }
  return sanitized;
}

export function isSensitiveKey(key) {
  const normalized = String(key || '').replace(/[^a-z0-9]/gi, '');
  return SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key) || pattern.test(normalized));
}
