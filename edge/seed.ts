import { Client } from 'pg';
import { createClient } from 'redis';
async function seed() {
  if (process.env.TEST_DATA !== 'disposable') throw Error('Use an isolated Compose project');
  const db = new Client();
  await db.connect();
  const redis = createClient({ url: 'redis://redis:6379' });
  await redis.connect();
  if (await redis.get('worker')) throw Error('Stop worker and wait for the heartbeat to expire');
  await db.query('BEGIN');
  await db.query('LOCK TABLE comments IN EXCLUSIVE MODE');
  if ((await db.query('SELECT id FROM comments LIMIT 1')).rowCount)
    throw Error('Database must be empty');
  await db.query(`
    ALTER TABLE comments DISABLE TRIGGER USER;
    INSERT INTO comments(id,parent,root,name,email,home,body,created,ip,agent,attachment)
    SELECT i,
      CASE WHEN i%5<>1 THEN i-((i-1)%5) END,
      CASE WHEN i%5<>1 THEN i-((i-1)%5) END,
      'Visitor'||((i-1)%100000+1),
      'visitor'||((i-1)%100000+1)||'@example.org','',
      'Sample discussion entry '||i,1700000000000+i,'127.0.0.1','fixture',''
    FROM generate_series(1,1000000) AS sequence(i);
    SELECT setval(pg_get_serial_sequence('comments','id'),1000000);
    ALTER TABLE comments ENABLE TRIGGER USER;
    COMMIT;
    ANALYZE;
  `);
  console.log(
    (
      await db.query(
        'SELECT COUNT(*) AS posts,COUNT(DISTINCT name) AS authors,COUNT(*) FILTER(WHERE parent IS NULL) AS threads FROM comments',
      )
    ).rows,
  );
  await db.end();
  await redis.incr('generation');
  await redis.quit();
}
seed().catch((error) => {
  console.error(error);
  process.exit(1);
});
