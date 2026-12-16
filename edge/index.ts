import type { Request, Response, NextFunction } from 'express';
import SessionController from './session-controller';
import CommentIndex from './search';
import graph from './graph';
import DiscussionHub from './hub';
import express from 'express';
import jwt from 'jsonwebtoken';
import { signingKey } from './signing';
import { createClient } from 'redis';
import { WebSocketServer } from 'ws';
const redis = createClient({ url: 'redis://redis:6379' });
const app = express();
if (process.env.BEHIND_CADDY === '1') app.set('trust proxy', 1);
const secret = signingKey();
const sessions = new SessionController(redis, secret);
const authority = { audience: 'comments:create', issuer: 'margin' };
app.disable('x-powered-by');
import RequestPolicy from './http';
const policy = new RequestPolicy(redis, secret);
app.use(policy.handle.bind(policy));
app.use(express.json({ limit: '8mb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'no-store');
  next();
});

async function upstream(path: string, req?: Request) {
  const post = req?.method === 'POST';
  const response = await fetch('http://app:8000' + path, {
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: {
      ...(req?.get('idempotency-key') ? { 'idempotency-key': req.get('idempotency-key')! } : {}),
      'x-challenge-valid': String(Boolean(req?.verified)),
      'content-type': 'application/json',
      'user-agent': /mobile|android|iphone/i.test(req?.get('user-agent') || '')
        ? 'mobile'
        : 'other',
      'x-client-ip': req?.fingerprint || 'internal',
    },
    method: post ? 'POST' : 'GET',
    body: post ? JSON.stringify(req?.body) : undefined,
  });
  return response;
}

async function listing(
  { sort = 'created', direction = 'desc', page = '1' }: Record<string, unknown>,
  res: Response,
) {
  if (typeof sort !== 'string' || typeof direction !== 'string' || typeof page !== 'string')
    throw Error('Invalid page');
  if (
    !['created', 'name', 'email'].includes(sort) ||
    !['asc', 'desc'].includes(direction) ||
    !/^[1-9]\d{0,6}$/.test(String(page))
  )
    throw Error('Invalid page');
  const path = '/comments?' + new URLSearchParams({ sort, direction, page });
  const key = 'page:' + ((await redis.get('generation')) || 0) + ':' + path;
  const cached = await redis.get(key);
  if (cached) {
    res.set('X-Cache', 'HIT');
    return cached;
  }
  const response = await upstream(path);
  if (!response.ok) throw Error('Read failed');
  const data = await response.text();
  if (data.length < 500000 && Number(page) <= 100) await redis.set(key, data, { EX: 30 });
  res.set('X-Cache', 'MISS');
  return data;
}

app.all('/auth/:action', (req, res) => sessions.handle(req, res));
const search = new CommentIndex();
app.get('/search', (req, res) => search.query(req, res));
app.post('/graphql', graph());
app.get('/health', async (req, res) => {
  const ready = (await redis.get('worker')) && (await upstream('/')).ok;
  res.status(ready ? 200 : 503).json({ ready: Boolean(ready) });
});
app.get('/comments', async (req, res) => res.type('json').send(await listing(req.query, res)));
app.get('/replies/:id', async (req, res) => {
  if (!/^[1-9]\d{0,9}$/.test(req.params.id))
    return res.status(400).json({ error: 'Invalid parent' });
  const cursor = req.query.before;
  const response = await upstream(
    '/replies/' +
      req.params.id +
      (cursor === undefined ? '' : '?before=' + encodeURIComponent(String(cursor))),
  );
  res.status(response.status).json(await response.json());
});
app.get('/captcha', async (req, res) => {
  const response = await upstream('/captcha', req);
  if (!response.ok) throw Error('Challenge unavailable');
  const challenge = (await response.json()) as { id: string; image: string };
  const token = jwt.sign({ sub: challenge.id }, secret, { ...authority, expiresIn: 180 });
  res.json({ ...challenge, token });
});
app.post('/comments', async (req, res, next) => {
  delete req.body.author_id;
  if (req.body.member || sessions.cookie(req, 'node_access')) {
    const user = await sessions.resolve(req);
    if (!user) return res.status(401).json({ code: 'session_expired', error: 'Sign in again' });
    Object.assign(req.body, { name: user.name, email: user.email, author_id: user.id });
  }
  let subject;
  try {
    const token = req.get('authorization')?.match(/^Bearer ([\w.-]+)$/)?.[1];
    if (token) {
      const claims = jwt.verify(token, secret, { ...authority, algorithms: ['HS256'] });
      if (typeof claims !== 'string') subject = claims.sub;
    }
  } catch {}
  req.verified = Boolean(subject && subject === req.body?.id);
  if (!req.verified && !req.get('idempotency-key'))
    return res.status(401).json({ error: 'Refresh your verification code' });
  next();
});
app.use(async (req, res) => {
  const allowed =
    (req.method === 'GET' &&
      (['/', '/style.css', '/bundle.js'].includes(req.path) || /^\/files\/\d+$/.test(req.path))) ||
    (req.method === 'POST' && ['/preview', '/comments'].includes(req.path));
  if (!allowed) return res.sendStatus(404);
  const response = await upstream(req.path, req);
  if (response.status === 201)
    redis.incr('generation').catch(() => console.warn('{"event":"cache_invalidation_delayed"}'));
  res
    .status(response.status)
    .type(response.headers.get('content-type') || 'application/octet-stream')
    .send(Buffer.from(await response.arrayBuffer()));
});
app.use((err: Error & { status?: number }, req: Request, res: Response, next: NextFunction) => {
  const status = err.status || (err.message === 'Invalid page' ? 400 : 503);

  res.status(status).json({ error: status >= 500 ? 'Service unavailable' : 'Invalid request' });
});

async function main() {
  redis.on('error', () => console.error(JSON.stringify({ event: 'redis_unavailable' })));
  await redis.connect();
  const subscriber = redis.duplicate();
  subscriber.on('error', () => console.error(JSON.stringify({ event: 'redis_unavailable' })));
  await subscriber.connect();
  const sockets = new WebSocketServer({ server: app.listen(8000), path: '/ws', maxPayload: 1024 });
  const hub = new DiscussionHub(sockets);
  await subscriber.subscribe('updates', (message) => hub.enqueue(message));
}
main().catch((error) => {
  console.error(JSON.stringify({ event: 'startup_failed' }));
  process.exit(1);
});
