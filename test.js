const {start,codes,db}=require('./server')
const assert=require('node:assert/strict')
require('node:test')('comment lifecycle',async t=>{
  if(process.env.PGDATABASE!=='margin_test') throw Error('Test database required')
  await db.sync({force:true})
  const server=await start(0)
  t.after(async()=>{server.close();await db.close()})
  const url='http://localhost:'+server.address().port
  const get=path=>fetch(url+path).then(r=>r.json())
  const post=async data=>{
    const {id}=await get('/captcha')
    return fetch(url+'/comments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,code:codes.get(id),name:'Jane',email:'j@example.com',body:'Hi',...data})})
  }
  const preview=await fetch(url+'/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Alice',email:'a@example.org',body:"Example xmlns value <a href=\"https://example.org\" title=\"xmlns\"><code><i><strong>Hi &amp; bye</strong></i></code></a>"})})
  assert.equal(preview.status,200)
  for(const body of [
  "<i>open",
  "<strong><i>x</strong></i>",
  "<i xmlns=\"urn:extra\">x</i>",
  "<a href=\"https://example.org\"><a href=\"https://example.net\">x</a></a>",
  "<code class=\"foo\">x</code>",
  "<script>bad</script>",
  "<a href=\"javascript:x\">x</a>"
])
    assert.equal((await post({body})).status,400)
  assert.equal((await post({code:''})).status,400)
  assert.equal((await post({body:'<strong>Hello</strong>'})).status,201)
  assert.equal((await post({parent:1,attachment:'data:text/plain;base64,SGk='})).status,201)
  const {count,rows}=await get('/comments')
  assert.equal(count,1)
  assert.equal(rows[1].parent,1)
  assert.equal(rows[1].file,true)
  assert.equal(rows[0].ip,undefined)
})
