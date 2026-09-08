import { validationError } from '../errors/api-error.js';

const SENSITIVE_FIELDS = ['role', 'roles', 'permissions', 'organizationOwner', 'organizationOwnership', 'membershipStatus'];

export function requireId(value, name) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw validationError(`${name} is required.`);
  }
  return value.trim();
}

export function parsePagination(query = {}) {
  const rawLimit = query.limit ?? '25';
  const rawOffset = query.offset ?? '0';
  const limit = Number(rawLimit);
  const offset = Number(rawOffset);

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw validationError('limit must be an integer from 1 to 100.');
  }

  if (!Number.isInteger(offset) || offset < 0) {
    throw validationError('offset must be a non-negative integer.');
  }

  return { limit, offset };
}

export function rejectSensitiveFields(source = {}, location = 'request') {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return;
  const found = SENSITIVE_FIELDS.filter((field) => Object.prototype.hasOwnProperty.call(source, field));
  if (found.length > 0) {
    throw validationError(`Sensitive authorization fields are not accepted in ${location}.`, { fields: found });
  }
}

export function requireBodyFields(body = {}, fields = []) {
  rejectSensitiveFields(body, 'request body');
  const missing = fields.filter((field) => typeof body[field] !== 'string' || body[field].trim() === '');
  if (missing.length > 0) {
    throw validationError(`Missing required fields: ${missing.join(', ')}.`, { fields: missing });
  }
}
