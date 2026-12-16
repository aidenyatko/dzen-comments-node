const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');

function sql(input) {
  if (process.env.TEST_DATA !== 'disposable') throw Error('Run on disposable Compose volumes only');
  return execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'db',
      'psql',
      '-X',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'margin',
      '-d',
      'margin',
    ],
    {
      cwd: path.resolve(__dirname, '..'),
      input,
      encoding: 'utf8',
    },
  ).trim();
}

test('preview survives verification and keeps a retry key', async ({ page }) => {
  await page.goto('/');
  await page.fill('[name=name]', 'Taylor');
  await page.fill('main [name=email]', 'taylor@example.org');
  await page.fill('textarea', 'Example xmlns <strong>preview</strong>');
  await page.click('[value=preview]');
  await page.fill('[name=code]', '00000');
  await expect(page.locator('main>form article strong')).toHaveText('preview');
  const keys = [];
  await page.route('**/comments', (route) => {
    keys.push(route.request().headers()['idempotency-key']);
    return route.abort();
  });
  for (const body of [null, null, 'Another comment']) {
    if (body) await page.fill('textarea', body);
    await page.fill('[name=code]', '00000');
    await page.click('[value=post]');
    await expect(page.locator('[value=post]')).toBeEnabled();
    await expect(page.locator('[role=alert]')).toBeVisible();
  }
  expect(keys).toHaveLength(3);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

test('signup persists across reload and logout restores guest mode', async ({ page }) => {
  const name = 'Person' + randomBytes(6).toString('hex');
  await page.goto('/');
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText('Create account', { exact: true }).click();
  await page.fill('.session [name=name]', name);
  await page.fill('.session [name=email]', name + '@example.org');
  await page.fill('.session [name=password]', randomBytes(20).toString('hex'));
  await page.click('.session .primary');
  await expect(page.locator('main [name=name]')).toHaveValue(name);
  await page.reload();
  await expect(page.locator('main [name=name]')).toHaveValue(name);
  await page.getByText('Sign out', { exact: true }).click();
  await expect(page.locator('main [name=name]')).toBeEditable();
});

test('loads replies lazily and refreshes just the open branch', async ({ page }) => {
  const title = 'Topic' + randomBytes(5).toString('hex');
  const root = Number(
    sql(
      "INSERT INTO comments(name,email,home,body,created,ip,agent,attachment) VALUES('QA','qa@example.org','','" +
        title +
        "'," +
        Date.now() +
        ",'fixture','test','') RETURNING id;",
    ),
  );
  expect(root).toBeGreaterThan(0);
  function add(count, label) {
    sql(
      "INSERT INTO comments(name,email,home,body,created,ip,agent,attachment,parent,root) SELECT 'QA','qa@example.org','','" +
        label +
        "'||i,100+i,'fixture','test',''," +
        root +
        ',' +
        root +
        ' FROM generate_series(1,' +
        count +
        ') i;',
    );
  }
  add(22, 'Reply');
  await expect
    .poll(async () => {
      const response = await page.request.get('/search?q=' + title);
      return response.ok() ? (await response.json()).count : 0;
    })
    .toBe(1);
  let lists = 0,
    replies = 0;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/comments') lists++;
    if (url.pathname.startsWith('/replies/')) replies++;
  });
  await page.goto('/');
  await expect(page.getByText(/Live updates/)).toBeAttached();
  const parent = page.locator('#post-' + root);
  const toggle = parent.locator('[aria-expanded]');
  await expect(toggle).toBeVisible();
  expect(replies).toBe(0);
  await toggle.click();
  await expect(page.locator('article.reply')).toHaveCount(20);
  await page.getByText('Load more replies').click();
  await expect(page.locator('article.reply')).toHaveCount(22);
  const initial = lists;
  add(1, 'Newest');
  await expect(page.getByText('Newest1', { exact: true })).toBeVisible();
  expect(lists).toBe(initial);
  await expect(page.locator('article.reply')).toHaveCount(23);
  await page.locator('article.reply .parent').first().click();
  expect(page.url()).toContain('#post-' + root);
  await toggle.click();
  await expect(page.locator('article.reply')).toHaveCount(0);
  await page.fill('[type=search]', title);
  await page.click('.search button');
  await expect(page.getByText('Clear', { exact: true })).toBeVisible();
  await expect(page.locator('tbody article')).toHaveCount(1);
  await expect(page.locator('tbody article')).toContainText(title);
});
