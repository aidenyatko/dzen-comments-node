const {DatabaseSync}=require('node:sqlite')
const {createClient}=require('redis')
async function seed(){
  if(process.env.TEST_DATA!=='disposable') throw Error('Use an isolated Compose project')
  const db=new DatabaseSync('/data/comments.sqlite')
  const redis=createClient({url:'redis://redis:6379'})
  await redis.connect()
  if(await redis.get('worker')) throw Error('Stop worker and wait for the heartbeat to expire')
  db.exec('BEGIN IMMEDIATE')
  if(db.prepare('SELECT id FROM comments LIMIT 1').get()) throw Error('Database must be empty')
  db.exec(`
    WITH RECURSIVE sequence(i) AS (
      SELECT 1 UNION ALL SELECT i+1 FROM sequence WHERE i<1000000
    )
    INSERT INTO comments(id,parent,root,name,email,home,body,created,ip,agent,attachment)
    SELECT i,
      CASE WHEN i%5<>1 THEN i-((i-1)%5) END,
      CASE WHEN i%5<>1 THEN i-((i-1)%5) END,
      'Visitor'||((i-1)%100000+1),
      'visitor'||((i-1)%100000+1)||'@example.org','',
      'Sample discussion entry '||i,1700000000000+i,'127.0.0.1','fixture',''
    FROM sequence;
    COMMIT;
    ANALYZE;
  `)
  console.log(db.prepare('SELECT COUNT(*) AS posts,COUNT(DISTINCT name) AS authors,SUM(parent IS NULL) AS threads FROM comments').get())
  db.close()
  await redis.mSet({published:'1000000',processed:'1000000',generation:'1000000'})
  await redis.quit()
}
seed().catch(error=>{console.error(error);process.exit(1)})
