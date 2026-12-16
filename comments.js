const {createHash}=require('node:crypto')
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
class PublicationConflict extends Error {}
const {Sequelize,DataTypes,Model,Op}=require('sequelize')
const {check}=require('./validation')
const db=new Sequelize(process.env.PGDATABASE,process.env.PGUSER,process.env.PGPASSWORD,{
  host:process.env.PGHOST, dialect:'postgres', logging:false
})
const required=type=>({type,allowNull:false})
class Comment extends Model {}
Comment.init({
  publication_key:{type:DataTypes.STRING(64),unique:true},publication_hash:DataTypes.STRING(64),
  author_id:DataTypes.INTEGER, name:required(DataTypes.STRING(64)), email:required(DataTypes.STRING(254)),
  home:required(DataTypes.STRING(500)), created:required(DataTypes.BIGINT),
  body:required(DataTypes.TEXT), attachment:required(DataTypes.TEXT),
  parent:{type:DataTypes.INTEGER,references:{model:'comments',key:'id'}},
  root:{type:DataTypes.INTEGER,references:{model:'comments',key:'id'}},
  ip:required(DataTypes.STRING(64)), agent:required(DataTypes.STRING(512))
}, {sequelize:db, tableName:'comments',timestamps:false})

class CommentRepository {
  constructor(model=Comment){ this.model=model }
  get(id,transaction){ return this.model.findByPk(id,{transaction}) }
  async publishOnce(key,hash,prepare){
    return db.transaction(async transaction=>{
      if(key){
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',{bind:[key],transaction})
        const prior=await this.model.findOne({where:{publication_key:key},attributes:['id','publication_hash'],transaction})
        if(prior){
          if(prior.publication_hash!==hash)throw new PublicationConflict()
          return prior
        }
      }
      const fields=await prepare(transaction)
      return this.model.create({...fields,publication_key:key,publication_hash:hash},{transaction})
    })
  }
  async list(query){
  const {sort='created',direction='desc',page='1'}=query
  check(['name','email','created'].includes(sort) && ['asc','desc'].includes(direction) && /^[1-9]\d{0,6}$/.test(page))
  const attributes={exclude:['ip','agent','attachment','author_id','publication_key','publication_hash']}
  const {rows,count}=await this.model.findAndCountAll({where:{root:null},attributes,order:[[sort,direction],['id',direction]],limit:25,offset:(page-1)*25})
  const replies=await this.model.findAll({where:{root:{[Op.in]:rows.map(r=>r.id)}},attributes,order:[['id','ASC']]})
  const result=rows.concat(replies)
  const files=await this.model.findAll({attributes:['id'],where:{id:result.map(r=>r.id),attachment:{[Op.ne]:''}}})
  const ids=new Set(files.map(f=>f.id))
  return {count,rows:result.map(r=>({...r.toJSON(),created:Number(r.created),file:ids.has(r.id)}))}
  }
}

class CommentService {
  constructor(repository, policy, files){
    this.repository=repository
    this.policy=policy
    this.files=files
  }
  async publish(data, client, requestKey, verify){
  const {name,email,home='',body,parent=null,attachment}=data
  check(requestKey===undefined || /^[A-Za-z0-9_-]{16,128}$/.test(requestKey))
  const key=requestKey?digest([client.authorId,requestKey]):null
  const hash=key?digest([name,email,home,body,parent,attachment??'']):null
  return this.repository.publishOnce(key,hash,async transaction=>{
  verify()
  this.policy.validate(data)
  check(parent===null || Number.isSafeInteger(parent))
  const target=parent===null ? null : await this.repository.get(parent,transaction)
  check(parent===null || target)
  return {author_id:client.authorId,name,email,home,body,parent,root:target?.root??parent,created:Date.now(),ip:client.fingerprint,agent:client.device,attachment:await this.files.decode(attachment)}
  })
  }
}
module.exports={PublicationConflict,db,CommentRepository,CommentService}
