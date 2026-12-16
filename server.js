const express = require('express')
const { WebSocketServer } = require('ws')
const { randomInt, randomUUID } = require('crypto')
const sharp = require('sharp')
const {db,CommentRepository,CommentService}=require('./comments')
const {CommentPolicy,AttachmentService}=require('./validation')
const repository=new CommentRepository()
const policy=new CommentPolicy()
const app=express()
app.use(express.json({limit:'8mb'}),express.static('public'))
const codes=new Map()
app.get('/captcha', async(req,res)=>{
  const id=randomUUID()
  const code=Array.from({length:5},()=> 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')
  codes.set(id,code)
  setTimeout(()=>codes.delete(id),180000).unref()
  const svg='<svg width="160" height="50"><rect width="160" height="50" fill="#edf1ff"/><text x="14" y="36" font-family="DejaVu Sans Mono" font-size="30" letter-spacing="4">'+code+'</text><path d="M0 30L160 14" stroke="#9685cf"/></svg>'
  const image=await sharp(Buffer.from(svg)).png().toBuffer()
  res.set('Cache-Control','no-store').json({id,image:'data:image/png;base64,'+image.toString('base64')})
})
const service=new CommentService(repository,policy,new AttachmentService())
app.get('/comments',async(req,res)=>res.json(await repository.list(req.query)))
app.get('/files/:id',async(req,res)=>{
  const row=await repository.get(req.params.id)
  if(!row?.attachment) return res.sendStatus(404)
  res.json({data:row.attachment})
})
app.post('/preview',(req,res)=>{policy.validate(req.body);res.json({body:req.body.body})})
app.post('/comments',async(req,res)=>{
  const {id,code}=req.body
  const expected=codes.get(id)
  codes.delete(id)
  if(!expected || expected!==code?.toUpperCase()) throw Error('Incorrect or expired CAPTCHA')
  const client={authorId:req.body.author_id??null,fingerprint:req.get('x-client-ip')||req.ip,device:(req.get('user-agent')||'').slice(0,512)}
  const row=await service.publish(req.body,client)
  res.status(201).json({id:row.id})
  for(const client of sockets.clients) if(client.readyState===1) client.send('updated')
})
app.use((err,req,res,next)=>res.status(err.name.startsWith('Sequelize')?503:400).json({error:err.message==='Incorrect or expired CAPTCHA'?err.message:'Check your fields, markup and attachment'}))
let sockets
async function start(port){
  await db.authenticate()
  const server=app.listen(port)
  sockets=new WebSocketServer({server,path:'/ws'})
  return server
}
if(require.main===module) start(8000)
module.exports={start,codes,db}
