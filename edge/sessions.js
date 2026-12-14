const {Pool}=require('pg')
const {randomBytes,randomUUID,scrypt,timingSafeEqual}=require('node:crypto')
const derive=require('node:util').promisify(scrypt)
const jwt=require('jsonwebtoken')

class SessionService {
  constructor(redis,secret){
    this.db=new Pool()
    this.redis=redis
    this.secret=secret
  }
  cookie(req,key){
    return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(key+'='))?.slice(key.length+1)
  }
  options(path,seconds){
    return {path,httpOnly:true,sameSite:'strict',secure:process.env.BEHIND_CADDY==='1',maxAge:seconds*1000}
  }
  async issue(res,account){
    const sid=randomUUID()
    await this.redis.set('session:'+sid,String(account.id),{EX:604800})
    for(const [kind,path,ttl] of [['access','/',900],['refresh','/auth',604800]]){
      const token=jwt.sign({sid,sub:String(account.id)},this.secret,{issuer:'margin',audience:kind,expiresIn:ttl})
      res.cookie('node_'+kind,token,this.options(path,ttl))
    }
    return {id:account.id,name:account.name,email:account.email}
  }
  async resolve(req,kind='access',consume=false){
    let claims
    try{
      claims=jwt.verify(this.cookie(req,'node_'+kind),this.secret,{issuer:'margin',audience:kind,algorithms:['HS256']})
    }catch{return null}
    const key='session:'+claims.sid
    if((consume?await this.redis.getDel(key):await this.redis.get(key))!==claims.sub) return null
    return (await this.db.query('SELECT id,name,email FROM accounts WHERE id=$1',[claims.sub])).rows[0]
  }
  async handle(req,res){
    const action=req.params.action
    const deny=()=>res.status(401).json({error:'Sign in again'})
    if(action==='me' && req.method==='GET'){
      const user=await this.resolve(req)
      return user?res.json(user):deny()
    }
    if(req.method!=='POST'||!req.is('application/json')) return res.status(400).json({error:'Expected JSON'})
    if(action==='logout'){
      await this.resolve(req,'refresh',true)
      await this.resolve(req,'access',true)
      res.cookie('node_access','',this.options('/',0))
      res.cookie('node_refresh','',this.options('/auth',0))
      return res.json({ok:true})
    }
    if(action==='refresh'){
      const user=await this.resolve(req,'refresh',true)
      return user?res.json(await this.issue(res,user)):deny()
    }
    const {password,name}=req.body
    const email=String(req.body.email||'').trim().toLowerCase()
    if(typeof password!=='string'||password.length<12||password.length>128||
       !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254){
      return res.status(400).json({error:'Use a valid email and a 12–128 character password'})
    }
    if(action==='register'){
      if(typeof name!=='string'||!/^[A-Za-z0-9]{1,64}$/.test(name))return res.status(400).json({error:'Invalid username'})
      const salt=randomBytes(16).toString('hex')
      const hash=salt+':'+(await derive(password,salt,64)).toString('hex')
      const user=(await this.db.query('INSERT INTO accounts(name,email,password_hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,name,email',[name,email,hash])).rows[0]
      if(!user)return res.status(409).json({error:'Account unavailable'})
      return res.status(201).json(await this.issue(res,user))
    }
    if(action!=='login')return res.status(404).json({error:'Unknown action'})
    const user=(await this.db.query('SELECT * FROM accounts WHERE email=$1',[email])).rows[0]
    const [salt,hash]=(user?.password_hash||'unused:').split(':')
    const attempt=await derive(password,salt,64)
    if(!user||!timingSafeEqual(attempt,Buffer.from(hash,'hex')))return deny()
    return res.json(await this.issue(res,user))
  }
}
module.exports=SessionService
