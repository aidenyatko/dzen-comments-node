import assert from 'node:assert/strict';
import { Client } from 'pg';
import { once } from 'node:events';
import WebSocket from 'ws';
const base = 'http://edge:8000';
const post = (path: string, data: object, token?: string) =>
  fetch(base + path, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  });

async function check() {
  const { token, id } = (await (await fetch(base + '/captcha')).json()) as {
    id: string;
    token: string;
  };
  assert.ok(token && id);
  assert.equal((await post('/comments', { id }, token + 'bad')).status, 401);
  assert.equal((await post('/comments', { id: 'wrong' }, token)).status, 401);
  assert.equal((await post('/comments', { id, code: '00000' }, token)).status, 400);
  assert.equal((await post('/comments', { id, code: '00000' }, token)).status, 401);
  const initial = (await (await fetch(base + '/comments')).json()) as { count: number };
  assert.equal((await fetch(base + '/comments')).headers.get('x-cache'), 'HIT');
  const socket = new WebSocket('ws://edge:8000/ws');
  await once(socket, 'open');
  const message = once(socket, 'message', { signal: AbortSignal.timeout(15000) });
  const db = new Client();
  await db.connect();
  await db.query(
    "INSERT INTO comments(name,email,home,body,created,ip,agent,attachment) VALUES('Tester','test@example.org','','Hello',123,'127.0.0.1','test','')",
  );
  await db.end();
  assert.equal(JSON.parse(String((await message)[0])).root, 0);
  socket.close();
  assert.equal(
    ((await (await fetch(base + '/comments')).json()) as { count: number }).count,
    initial.count + 1,
  );
  const graph = async (query: string) => post('/graphql', { query });
  const feed = (await (await graph('{threads(first:1){items{id body}}}')).json()) as {
    data: { threads: { items: { id: string; body: string }[] } };
  };
  const item = feed.data.threads.items[0];
  assert.equal(item.body, 'Hello');
  const result = await graph(
    '{replies(parent:' + item.id + '){items{id}} comment(id:' + item.id + '){name}}',
  );
  assert.equal(
    ((await result.json()) as { data: { comment: { name: string } } }).data.comment.name,
    'Tester',
  );
  assert.equal((await graph('{threads(first:51){next}}')).status, 400);
  assert.equal((await graph('{threads{items{ip}}}')).status, 400);
  console.log('JWT, replay protection, cache, queue and live events OK');
}
if (process.env.TEST_DATA !== 'disposable') throw Error('Requires disposable test database');
check().catch((error) => {
  console.error(error);
  process.exit(1);
});
