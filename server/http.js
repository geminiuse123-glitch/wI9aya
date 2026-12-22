const DEFAULT_MAX_BODY_BYTES = 4_400_000;

export function respond(res, status, body) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.setHeader?.('Cache-Control', 'no-store');
    res.setHeader?.('X-Content-Type-Options', 'nosniff');
    return res.status(status).json(body);
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(body));
}

export async function readJsonBody(req, maxBytes = DEFAULT_MAX_BODY_BYTES) {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
        const err = new Error('body_too_large');
        err.code = 'body_too_large';
        throw err;
      }
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > maxBytes) {
        const err = new Error('body_too_large');
        err.code = 'body_too_large';
        throw err;
      }
      return req.body.length ? JSON.parse(req.body.toString('utf8')) : {};
    }
    return req.body ?? {};
  }

  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > maxBytes) {
      const err = new Error('body_too_large');
      err.code = 'body_too_large';
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

export function getClientIp(req) {
  const fwd = req.headers?.['x-forwarded-for'] || req.headers?.['X-Forwarded-For'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  const realIp = req.headers?.['x-real-ip'] || req.headers?.['X-Real-Ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function getQueryParam(req, key) {
  if (req.query && typeof req.query === 'object' && key in req.query) {
    const val = req.query[key];
    return Array.isArray(val) ? val[0] : val;
  }
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return url.searchParams.get(key);
  } catch {
    return null;
  }
}

export function isOriginAllowed(req, allowedOrigins = []) {
  if (!allowedOrigins.length) return true;
  const origin = req.headers?.origin || req.headers?.Origin;
  if (!origin) return true;
  return allowedOrigins.includes(String(origin).replace(/\/+$/, ''));
}

export function getBearerToken(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  if (typeof header !== 'string') return '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : '';
}
