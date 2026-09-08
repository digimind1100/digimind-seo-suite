export async function applySecurityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  await next();
}

export function corsMiddleware({ allowedOrigins = [] } = {}) {
  return async (req, res, next) => {
    const origin = req.headers.origin;
    const localAllowed = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || '');
    const explicitlyAllowed = origin && allowedOrigins.includes(origin);

    if (explicitlyAllowed || (process.env.NODE_ENV !== 'production' && localAllowed)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-DigiMind-User-Id, X-Request-Id');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
    }

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    await next();
  };
}
