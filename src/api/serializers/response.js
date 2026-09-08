export function successResponse(data, req, meta = {}) {
  return {
    success: true,
    data,
    meta: {
      requestId: req.context?.requestId,
      ...meta
    }
  };
}

export function errorResponse(error, req) {
  return {
    success: false,
    error: {
      code: error.code,
      message: error.message,
      details: error.details || null,
      requestId: req.context?.requestId || null
    }
  };
}

export function paginate(items, { limit, offset }) {
  const sliced = items.slice(offset, offset + limit);
  return {
    items: sliced,
    meta: {
      limit,
      offset,
      count: sliced.length
    }
  };
}
