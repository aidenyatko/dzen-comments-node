const {randomUUID,createHmac}=require('node:crypto')
const messages={400:'Invalid request',401:'Authentication required',403:'Request denied',404:'Not found',
  405:'Method not allowed',409:'Account unavailable',413:'File too large',429:'Try again shortly',503:'Service unavailable'}
const codes={400:'invalid',401:'unauthorized',403:'forbidden',404:'not_found',405:'method',409:'conflict',413:'too_large',429:'rate_limited'}

class RequestPolicy {
  constructor(redis,pepper){
    this.redis=redis
    this.pepper=pepper
  }
  async handle(req,res,next){
    const start=Date.now()
    const requestId=randomUUID()
    res.set({'X-Request-ID':requestId,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'Cache-Control':'no-store','X-Frame-Options':'DENY'})
    const route=['/comments','/captcha','/preview','/graphql','/health','/search'].includes(req.path)?req.path:
      req.path.startsWith('/auth/')?'/auth':'/other'
    res.on('finish',()=>console.log(JSON.stringify({requestId,route,method:req.method,status:res.statusCode,ms:Date.now()-start})))
    const send=res.send.bind(res)
    res.send=value=>{
      if(res.statusCode<400) return send(value)
      let detail={}
      try{detail=JSON.parse(String(value))}catch{}
      const status=res.statusCode
      const error=status>=500?messages[503]:detail.error||messages[status]||'Invalid request'
      const code=status>=500?'unavailable':detail.code||codes[status]||'invalid'
      res.removeHeader('Content-Length')
      res.type('json')
      return send(JSON.stringify({error,code,requestId,...(route==='/graphql'?{errors:[{message:error}]}:{})}))
    }
    if(req.method==='POST' && (!req.is('application/json') || req.get('sec-fetch-site')==='cross-site')){
      return res.status(403).send('')
    }
    next()
  }
}
module.exports=RequestPolicy
