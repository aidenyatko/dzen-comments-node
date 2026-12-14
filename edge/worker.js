const {DatabaseSync}=require('node:sqlite')
const amqp=require('amqplib')
const {createClient}=require('redis')
const {writeFileSync}=require('node:fs')
const {setTimeout:sleep}=require('node:timers/promises')

const redis=createClient({url:'redis://redis:6379'})
const queue='comments.created'
const fatal=error=>{console.error(error);process.exit(1)}
redis.on('error',fatal)

async function run(){
  await redis.connect()
  const connection=await amqp.connect({hostname:'rabbit',username:'board',password:process.env.BROKER_PASSWORD})
  connection.on('close',()=>fatal('Broker disconnected'))
  const channel=await connection.createConfirmChannel()
  channel.on('close',()=>fatal('Queue closed'))
  await channel.assertQueue(queue,{durable:true})
  await channel.prefetch(1)
  await channel.consume(queue,async message=>{
    if(!message) return fatal('Consumer cancelled')
    try{
      const id=message.content.toString()
      await redis.eval(`
        local current = tonumber(redis.call('GET','processed') or '0')
        if tonumber(ARGV[1]) > current then
          redis.call('SET','processed',ARGV[1])
          redis.call('INCR','generation')
          redis.call('PUBLISH','updates',ARGV[1])
        end
        return 1`,{arguments:[id]})
      channel.ack(message)
    }catch(error){fatal(error)}
  })
  const db=new DatabaseSync('/data/comments.sqlite')
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE INDEX IF NOT EXISTS comment_parent_cursor ON comments(parent,id)')
  const next=db.prepare('SELECT id FROM comments WHERE id > ? ORDER BY id LIMIT 256')
  let cursor=Number(await redis.get('published'))
  let heartbeat=0
  while(true){
    const rows=next.all(cursor)
    for(const {id} of rows){
      channel.sendToQueue(queue,Buffer.from(String(id)),{persistent:true,messageId:String(id),type:'comment.created'})
    }
    if(rows.length){
      await channel.waitForConfirms()
      cursor=rows.at(-1).id
      await redis.set('published',String(cursor))
    }
    if(Date.now()-heartbeat>3000){
      heartbeat=Date.now()
      writeFileSync('/tmp/ready',String(heartbeat))
      await redis.set('worker','ready',{EX:15})
    }
    if(rows.length<256) await sleep(250)
  }
}
run().catch(fatal)
