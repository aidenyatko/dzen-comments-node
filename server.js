const express = require('express')
const { Sequelize, DataTypes, Model, Op } = require('sequelize')
const { WebSocketServer } = require('ws')
const { SaxesParser } = require('saxes')
const { randomInt, randomUUID } = require('crypto')
const sharp = require('sharp')
const validator = require('validator')
const db = new Sequelize({ dialect:'sqlite', storage:process.env.DB || '/data/comments.sqlite', logging:false })
class Comment extends Model {}
Comment.init({
  name:DataTypes.STRING, email:DataTypes.STRING, home:DataTypes.STRING,
  created:DataTypes.BIGINT, body:DataTypes.TEXT, attachment:DataTypes.TEXT,
  parent:{type:DataTypes.INTEGER,references:{model:'comments',key:'id'}},
  root:DataTypes.INTEGER, ip:DataTypes.STRING, agent:DataTypes.STRING
}, {sequelize:db, tableName:'comments', timestamps:false,
  indexes:['created','name','email'].map(field=>({fields:['root',field]}))})

function check(ok) {
  if (!ok) throw Error('Invalid input')
}
function link(url) {
  return typeof url==='string' && /^https?:\/\/[^\s\\]+$/i.test(url) && new URL(url).hostname
}
function validate({name,email,home='',body}) {
  check(typeof name==='string' && /^[a-zA-Z0-9]{1,64}$/.test(name))
  check(typeof email==='string' && validator.isEmail(email) && email.length<=254)
  check(home==='' || (link(home) && home.length<=500))
  check(typeof body==='string' && body.length<=5000 && !/<[!?]|<[^>]*\/>/.test(body))
  let anchor=false, content=''
  const parser=new SaxesParser({fragment:true})
  parser.on('opentag',({name,attributes:a})=>{
    if(name==='a'){
      check(!anchor && link(a.href) && Object.keys(a).every(k=>['href','title'].includes(k)))
      anchor=true
    } else check(['strong','code','i'].includes(name) && !Object.keys(a).length)
  })
  parser.on('closetag',tag=>{if(tag.name==='a') anchor=false})
  parser.on('text',s=>content+=s)
  parser.write(body).close()
  check(content.trim())
}
async function file(value='') {
  if(!value) return ''
  const [,type,data]=/^data:(text\/plain|image\/(?:png|jpeg|gif));base64,([A-Za-z0-9+/]+=*)$/.exec(value)
  const buffer=Buffer.from(data,'base64')
  if(type==='text/plain'){
    check(buffer.length<=102400 && !buffer.includes(0))
    new TextDecoder('utf8',{fatal:true}).decode(buffer)
    return value
  }
  const image=sharp(buffer,{limitInputPixels:20000000})
  check(type==='image/'+(await image.metadata()).format)
  return 'data:image/png;base64,'+(await image.rotate().resize(320,240,{fit:'inside',withoutEnlargement:true}).png().toBuffer()).toString('base64')
}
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
app.get('/comments',async(req,res)=>{
  const {sort='created',direction='desc',page='1'}=req.query
  check(['name','email','created'].includes(sort) && ['asc','desc'].includes(direction) && /^[1-9]\d{0,6}$/.test(page))
  const attributes={exclude:['ip','agent','attachment']}
  const {rows,count}=await Comment.findAndCountAll({where:{root:null},attributes,order:[[sort,direction],['id',direction]],limit:25,offset:(page-1)*25})
  const replies=await Comment.findAll({where:{root:{[Op.in]:rows.map(r=>r.id)}},attributes,order:[['id','ASC']]})
  const result=rows.concat(replies)
  const files=await Comment.findAll({attributes:['id'],where:{id:result.map(r=>r.id),attachment:{[Op.ne]:''}}})
  const ids=new Set(files.map(f=>f.id))
  res.json({count,rows:result.map(r=>({...r.toJSON(),file:ids.has(r.id)}))})
})
app.get('/files/:id',async(req,res)=>{
  const row=await Comment.findByPk(req.params.id)
  if(!row?.attachment) return res.sendStatus(404)
  res.json({data:row.attachment})
})
app.post('/preview',(req,res)=>{validate(req.body);res.json({body:req.body.body})})
app.post('/comments',async(req,res)=>{
  const {id,code,name,email,home='',body,parent=null,attachment}=req.body
  const expected=codes.get(id)
  codes.delete(id)
  if(!expected || expected!==code?.toUpperCase()) return res.status(400).json({error:'Incorrect or expired CAPTCHA'})
  validate(req.body)
  check(parent===null || Number.isSafeInteger(parent))
  const target=parent===null ? null : await Comment.findByPk(parent)
  check(parent===null || target)
  const row=await Comment.create({name,email,home,body,parent,root:target?.root??parent,created:Date.now(),ip:req.get("x-client-ip")||req.ip,agent:(req.get('user-agent')||'').slice(0,512),attachment:await file(attachment)})
  res.status(201).json({id:row.id})
  for(const client of sockets.clients) if(client.readyState===1) client.send('updated')
})
app.use((err,req,res,next)=>res.status(400).json({error:'Check your fields, markup and attachment'}))
let sockets
async function start(port){
  await db.sync()
  const server=app.listen(port)
  sockets=new WebSocketServer({server,path:'/ws'})
  return server
}
if(require.main===module) start(8000)
module.exports={start,codes,db}


