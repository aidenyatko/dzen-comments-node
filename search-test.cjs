const assert = require('node:assert/strict');
const { setTimeout: sleep } = require('node:timers/promises');
const url = 'http://127.0.0.1:' + process.argv[2] + '/search?q=';
async function test() {
  assert.equal((await fetch(url)).status, 400);
  for (let i = 0; i < 40; i++) {
    const result = await fetch(url + 'hello');
    if (result.ok) {
      const { rows } = await result.json();
      if (rows.some((row) => row.name === 'Tester' && row.body === 'Hello')) {
        assert.ok(
          rows.every((row) => !('attachment' in row) && !('ip' in row) && !('agent' in row)),
        );
        console.log('Full-text search returned the committed comment');
        return;
      }
    }
    await sleep(1000);
  }
  throw Error('Index did not receive the test document');
}
test().catch((error) => {
  console.error(error);
  process.exit(1);
});
