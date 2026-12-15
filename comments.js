const {Sequelize,DataTypes,Model,Op}=require('sequelize')
const {check}=require('./validation')
const db=new Sequelize(process.env.PGDATABASE,process.env.PGUSER,process.env.PGPASSWORD,{
  host:process.env.PGHOST, dialect:'postgres', logging:false
})
const required=type=>({type,allowNull:false})
class Comment extends Model {}
Comment.init({
  author_id:DataTypes.INTEGER, name:required(DataTypes.STRING(64)), email:required(DataTypes.STRING(254)),
  home:required(DataTypes.STRING(500)), created:required(DataTypes.BIGINT),
  body:required(DataTypes.TEXT), attachment:required(DataTypes.TEXT),
  parent:{type:DataTypes.INTEGER,references:{model:'comments',key:'id'}},
  root:{type:DataTypes.INTEGER,references:{model:'comments',key:'id'}},
  ip:required(DataTypes.STRING(64)), agent:required(DataTypes.STRING(512))
}, {sequelize:db, tableName:'comments',timestamps:false})

class CommentRepository {
  constructor(model=Comment){ this.model=model }
  get(id){ return this.model.findByPk(id) }
  create(fields){ return this.model.create(fields) }
  async list(query){
  const {sort='created',direction='desc',page='1'}=query
  check(['name','email','created'].includes(sort) && ['asc','desc'].includes(direction) && /^[1-9]\d{0,6}$/.test(page))
  const attributes={exclude:['ip','agent','attachment','author_id']}
  const {rows,count}=await this.model.findAndCountAll({where:{root:null},attributes,order:[[sort,direction],['id',direction]],limit:25,offset:(page-1)*25})
  const replies=await this.model.findAll({where:{root:{[Op.in]:rows.map(r=>r.id)}},attributes,order:[['id','ASC']]})
  const result=rows.concat(replies)
  const files=await this.model.findAll({attributes:['id'],where:{id:result.map(r=>r.id),attachment:{[Op.ne]:''}}})
  const ids=new Set(files.map(f=>f.id))
  return {count,rows:result.map(r=>({...r.toJSON(),created:Number(r.created),file:ids.has(r.id)}))}
  }
}

class CommentService {
  constructor(repository, policy, files, codes){
    this.repository=repository
    this.policy=policy
    this.files=files
    this.codes=codes
  }
  async publish(req){
  const {id,code,name,email,home='',body,parent=null,attachment}=req.body
  const expected=this.codes.get(id)
  this.codes.delete(id)
  if(!expected || expected!==code?.toUpperCase()) throw Error('Incorrect or expired CAPTCHA')
  this.policy.validate(req.body)
  check(parent===null || Number.isSafeInteger(parent))
  const target=parent===null ? null : await this.repository.get(parent)
  check(parent===null || target)
  return this.repository.create({author_id:req.body.author_id??null,name,email,home,body,parent,root:target?.root??parent,created:Date.now(),ip:req.get("x-client-ip")||req.ip,agent:(req.get('user-agent')||'').slice(0,512),attachment:await this.files.decode(attachment)})
  }
}
module.exports={db,CommentRepository,CommentService}
