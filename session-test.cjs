const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const port = process.argv[2] || 3101;
const origin = 'http://127.0.0.1:' + port;
const call = (action, body, cookie = '') =>
  fetch(origin + '/auth/' + action, {
    method: body ? 'POST' : 'GET',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
const cookies = (r) =>
  r.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
async function test() {
  const name = 'Test' + crypto.randomBytes(6).toString('hex');
  const data = {
    name,
    email: name.toLowerCase() + '@example.org',
    password: crypto.randomBytes(18).toString('hex'),
  };
  const registration = await call('register', data);
  assert.equal(registration.status, 201);
  const pair = cookies(registration);
  assert.equal(registration.headers.getSetCookie().length, 2);
  assert.ok(
    registration.headers
      .getSetCookie()
      .every((c) => /HttpOnly/i.test(c) && /SameSite=Strict/i.test(c)),
  );
  assert.equal((await (await call('me', null, pair)).json()).name, name);
  if (process.env.TEST_RESTART === '1') {
    const { execFileSync } = require('node:child_process');
    execFileSync('docker', ['compose', 'restart', 'edge'], { stdio: 'inherit' });
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch(origin + '/health')).ok) break;
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    assert.equal((await call('me', null, pair)).status, 200);
  }
  const renewed = await call('refresh', {}, pair);
  assert.equal(renewed.status, 200);
  assert.equal((await call('refresh', {}, pair)).status, 401);
  assert.equal((await call('me', null, pair)).status, 401);
  const current = cookies(renewed);
  assert.equal((await call('me', null, current)).status, 200);
  assert.equal((await call('logout', {}, current)).status, 200);
  assert.equal((await call('me', null, current)).status, 401);
  assert.equal((await call('refresh', {}, current)).status, 401);
  assert.equal((await call('login', data)).status, 200);
  console.log('Account registration, signed cookies, rotation, revocation and login OK');
}
test().catch((error) => {
  console.error(error);
  process.exit(1);
});
