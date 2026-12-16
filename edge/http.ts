import type { Cache } from './sessions';
import type { Request, Response, NextFunction } from 'express';
declare global {
  namespace Express {
    interface Request {
      fingerprint?: string;
      verified?: boolean;
    }
  }
}
import { randomUUID, createHmac } from 'node:crypto';
const messages: Record<number, string> = {
  400: 'Invalid request',
  401: 'Authentication required',
  403: 'Request denied',
  404: 'Not found',
  405: 'Method not allowed',
  409: 'Account unavailable',
  413: 'File too large',
  429: 'Try again shortly',
  503: 'Service unavailable',
};
const codes: Record<number, string> = {
  400: 'invalid',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  405: 'method',
  409: 'conflict',
  413: 'too_large',
  429: 'rate_limited',
};

class RequestPolicy {
  constructor(
    private readonly redis: Cache,
    private readonly pepper: string,
  ) {}
  async handle(req: Request, res: Response, next: NextFunction) {
    const start = Date.now();
    const requestId = randomUUID();
    res.set({
      'X-Request-ID': requestId,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
    });
    const route = ['/comments', '/captcha', '/preview', '/graphql', '/health', '/search'].includes(
      req.path,
    )
      ? req.path
      : req.path.startsWith('/replies/')
        ? '/replies'
        : req.path.startsWith('/auth/')
          ? '/auth'
          : '/other';
    res.on('finish', () =>
      console.log(
        JSON.stringify({
          requestId,
          route,
          method: req.method,
          status: res.statusCode,
          ms: Date.now() - start,
        }),
      ),
    );
    const send = res.send.bind(res);
    res.send = (value) => {
      if (res.statusCode < 400) return send(value);
      let detail: { error?: string; code?: string } = {};
      try {
        detail = JSON.parse(String(value));
      } catch {}
      const status = res.statusCode;
      const error =
        status >= 500 ? messages[503] : detail.error || messages[status] || 'Invalid request';
      const code = status >= 500 ? 'unavailable' : detail.code || codes[status] || 'invalid';
      res.removeHeader('Content-Length');
      res.type('json');
      return send(
        JSON.stringify({
          error,
          code,
          requestId,
          ...(route === '/graphql' ? { errors: [{ message: error }] } : {}),
        }),
      );
    };
    if (
      req.method === 'POST' &&
      (!req.is('application/json') || req.get('sec-fetch-site') === 'cross-site')
    ) {
      return res.status(403).send('');
    }
    req.fingerprint = createHmac('sha256', this.pepper)
      .update(req.ip || 'unknown')
      .digest('hex');
    if (route === '/health' || route === '/other') return next();
    const limit =
      route === '/auth'
        ? 40
        : route === '/captcha'
          ? 30
          : route === '/comments' && req.method === 'POST'
            ? 20
            : Number(process.env.READS_PER_MINUTE || 300);
    const key = 'limit:' + req.fingerprint + ':' + route + ':' + req.method;
    const count = await this.redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
      { keys: [key] },
    );
    if (Number(count) > limit) {
      res.set('Retry-After', '60');
      return res.status(429).send('');
    }
    next();
  }
}
export default RequestPolicy;
