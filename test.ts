import test from 'node:test';
import sharp from 'sharp';
import { AttachmentService } from './validation';
import { start, codes, db } from './server';
import assert from 'node:assert/strict';
test('comment lifecycle', async (t) => {
  if (process.env.PGDATABASE !== 'margin_test') throw Error('Test database required');
  await db.sync({ force: true });
  const server = await start(0);
  t.after(async () => {
    server.close();
    await db.close();
  });
  const url = 'http://localhost:' + (server.address() as { port: number }).port;
  const get = async (path: string) =>
    (await (await fetch(url + path)).json()) as {
      id: string;
      count: number;
      rows: Array<{ id: number; parent: number; hasReplies: boolean; file: boolean; ip?: string }>;
      next: number | null;
    };
  const post = async (data: Record<string, unknown>, key?: string) => {
    const { id } = await get('/captcha');
    return fetch(url + '/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
      body: JSON.stringify({
        id,
        code: codes.get(id),
        name: 'Jane',
        email: 'j@example.com',
        body: 'Hi',
        ...data,
      }),
    });
  };
  const preview = await fetch(url + '/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Alice',
      email: 'a@example.org',
      body: 'Example xmlns value <a href="https://example.org" title="xmlns"><code><i><strong>Hi &amp; bye</strong></i></code></a>',
    }),
  });
  assert.equal(preview.status, 200);
  for (const body of [
    '<i>open',
    '<strong><i>x</strong></i>',
    '<i xmlns="urn:extra">x</i>',
    '<a href="https://example.org"><a href="https://example.net">x</a></a>',
    '<code class="foo">x</code>',
    '<script>bad</script>',
    '<a href="javascript:x">x</a>',
  ])
    assert.equal((await post({ body })).status, 400);
  assert.equal((await post({ code: '' })).status, 400);
  assert.equal((await post({ body: '<strong>Hello</strong>' })).status, 201);
  assert.equal((await post({ parent: 1, attachment: 'data:text/plain;base64,SGk=' })).status, 201);
  const { count, rows } = await get('/comments');
  assert.equal(count, 1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].hasReplies, true);
  const child = (await get('/replies/1')).rows[0];
  assert.equal(child.parent, 1);
  assert.equal(child.file, true);
  for (let i = 0; i < 21; i++) await post({ parent: 1, body: 'Reply ' + i });
  const first = await get('/replies/1');
  const more = await get('/replies/1?before=' + first.next);
  assert.equal(first.rows.length, 20);
  assert.equal(more.next, null);
  assert.equal(new Set([...first.rows, ...more.rows].map((r) => r.id)).size, 22);
  assert.equal(rows[0].ip, undefined);
  const key = 'unique-retry-key-001';
  const responses = await Promise.all([post({ body: 'Once' }, key), post({ body: 'Once' }, key)]);
  assert.ok(responses.every((r) => r.status === 201));
  assert.deepEqual(await responses[0].json(), await responses[1].json());
  assert.equal((await post({ body: 'Other' }, key)).status, 409);
  assert.equal((await get('/comments')).count, 2);
});

test('resize supported images proportionally', async () => {
  for (const type of ['jpeg', 'gif', 'png'] as const) {
    const data = await sharp({
      create: { width: 1000, height: 500, channels: 3, background: 'white' },
    })
      .toFormat(type)
      .toBuffer();
    const output = await new AttachmentService().decode(
      'data:image/' + type + ';base64,' + data.toString('base64'),
    );
    const { width, height } = await sharp(Buffer.from(output.split(',')[1], 'base64')).metadata();
    assert.deepEqual([width, height], [320, 160]);
  }
});
