const {SessionService,AccountConflict}=require('./sessions')
class SessionController{
  constructor(redis,secret){
    this.service=new SessionService(redis,secret)
  }
  cookie(req,key){
    return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(key+'='))?.slice(key.length+1)
  }
  options(path,seconds){
    return {path,httpOnly:true,sameSite:'strict',secure:process.env.BEHIND_CADDY==='1',maxAge:seconds*1000}
  }
  async issue(res,user){
    for(const {kind,path,ttl,token} of await this.service.issue(user))
      res.cookie('node_'+kind,token,this.options(path,ttl))
    return user
  }
  resolve(req,kind='access',consume=false){
    return this.service.resolve(this.cookie(req,'node_'+kind),kind,consume)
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
    try{
      const user=await this.service.authenticate(action,req.body)
      if(!user)return deny()
      res.status(action==='register'?201:200).json(await this.issue(res,user))
    }catch(error){
      if(error instanceof AccountConflict)return res.status(409).json({error:'Account unavailable'})
      if(error instanceof TypeError)return res.status(400).json({error:'Invalid account details'})
      throw error
    }
  }
}
module.exports=SessionController
