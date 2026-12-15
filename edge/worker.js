const {Pool}=require('pg')
const db=new Pool()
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
        if redis.call('SET','event:'..ARGV[1],'1','NX','EX',86400) then
          redis.call('INCR','generation')
          redis.call('PUBLISH','updates',ARGV[1])
        end
        return 1`,{arguments:[id]})
      channel.ack(message)
    }catch(error){fatal(error)}
  })
  let heartbeat=0
  while(true){
    const {rows}=await db.query('SELECT id FROM comment_events ORDER BY id LIMIT 128')
    for(const {id} of rows){
      channel.sendToQueue(queue,Buffer.from(String(id)),{persistent:true,messageId:String(id),type:'comment.created'})
    }
    if(rows.length){
      await channel.waitForConfirms()
      await db.query('DELETE FROM comment_events WHERE id=ANY($1::int[])',[rows.map(row=>row.id)])
    }
    if(Date.now()-heartbeat>3000){
      heartbeat=Date.now()
      writeFileSync('/tmp/ready',String(heartbeat))
      await redis.set('worker','ready',{EX:15})
    }
    if(rows.length<128) await sleep(250)
  }
}
run().catch(fatal)
