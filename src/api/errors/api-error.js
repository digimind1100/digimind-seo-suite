export const API_ERROR_CODES = {
  AUTHENTICATION_REQUIRED: 'AUTHENTICATION_REQUIRED',
  ACCESS_DENIED: 'ACCESS_DENIED',
  TENANT_CONTEXT_REQUIRED: 'TENANT_CONTEXT_REQUIRED',
  ORGANIZATION_ACCESS_DENIED: 'ORGANIZATION_ACCESS_DENIED',
  PROJECT_ACCESS_DENIED: 'PROJECT_ACCESS_DENIED',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  INTERNAL_ERROR: 'INTERNAL_ERROR'
};

export class ApiError extends Error {
  constructor(code, message, { status = 500, details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function authenticationRequired(message = 'Authentication is required.') {
  return new ApiError(API_ERROR_CODES.AUTHENTICATION_REQUIRED, message, { status: 401 });
}

export function accessDenied(message = 'Access denied.', details = null) {
  return new ApiError(API_ERROR_CODES.ACCESS_DENIED, message, { status: 403, details });
}

export function tenantContextRequired(message = 'Tenant context is required.') {
  return new ApiError(API_ERROR_CODES.TENANT_CONTEXT_REQUIRED, message, { status: 400 });
}

export function validationError(message, details = null) {
  return new ApiError(API_ERROR_CODES.VALIDATION_ERROR, message, { status: 400, details });
}

export function notFound(message = 'Resource not found.') {
  return new ApiError(API_ERROR_CODES.NOT_FOUND, message, { status: 404 });
}

export function conflict(message, details = null) {
  return new ApiError(API_ERROR_CODES.CONFLICT, message, { status: 409, details });
}

export function toApiError(error) {
  if (error instanceof ApiError) return error;
  return new ApiError(API_ERROR_CODES.INTERNAL_ERROR, 'Internal server error.', {
    status: 500,
    details: process.env.NODE_ENV === 'production' ? null : { message: error?.message || String(error) }
  });
}
