const {buildSchema,parse,validate,execute,visit}=require('graphql')
const {DatabaseSync}=require('node:sqlite')

const schema=buildSchema(`
  type Comment {
    id: ID!
    parent: ID
    root: ID
    name: String!
    email: String!
    home: String!
    body: String!
    created: Float!
    file: Boolean!
  }
  type Connection {
    items: [Comment!]!
    next: ID
  }
  type Query {
    threads(before: ID, first: Int = 25): Connection!
    replies(parent: ID!, before: ID, first: Int = 25): Connection!
    comment(id: ID!): Comment
  }
`)
const columns="id,parent,root,name,email,home,body,created,attachment<>'' AS file"
function key(id){
  if(!/^[1-9][0-9]*$/.test(id)||!Number.isSafeInteger(Number(id))) throw Error('Invalid ID')
  return Number(id)
}
function page(statement,{first,before},...args){
  if(!Number.isInteger(first)||first<1||first>50) throw Error('Request between 1 and 50 items')
  const items=statement.all(...args,before==null?Number.MAX_SAFE_INTEGER:key(before),first+1)
  const more=items.length>first
  if(more) items.pop()
  return {items,next:more?items.at(-1).id:null}
}
module.exports=function(){
  const db=new DatabaseSync('/data/comments.sqlite',{readOnly:true})
  db.exec('PRAGMA busy_timeout=2000')
  const latest=db.prepare('SELECT '+columns+' FROM comments WHERE parent IS NULL AND id<? ORDER BY id DESC LIMIT ?')
  const children=db.prepare('SELECT '+columns+' FROM comments WHERE parent=? AND id<? ORDER BY id DESC LIMIT ?')
  const one=db.prepare('SELECT '+columns+' FROM comments WHERE id=?')
  const rootValue={
    threads:args=>page(latest,args),
    replies:args=>page(children,args,key(args.parent)),
    comment:({id})=>one.get(key(id))
  }
  return async(req,res)=>{
    const {query,variables,operationName}=req.body||{}
    try{
      if(typeof query!=='string'||query.length>4096) throw Error()
      const document=parse(query,{maxTokens:400})
      let fields=0
      visit(document,{Field(){fields++},FragmentSpread(){throw Error()}})
      if(fields>40||document.definitions.length!==1) throw Error()
      const errors=validate(schema,document)
      if(errors.length) return res.status(400).json({errors})
      const result=await execute({schema,document,rootValue,variableValues:variables,operationName})
      res.status(result.errors?400:200).json(result)
    }catch{
      res.status(400).json({errors:[{message:'Invalid or oversized query'}]})
    }
  }
}
