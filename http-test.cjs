const assert=require('node:assert/strict')
const base='http://127.0.0.1:'+process.argv[2]
async function check(){
  for(const path of ['/missing','/comments?page=0']){
    const response=await fetch(base+path)
    assert.equal(response.status,path==='/missing'?404:400)
    const data=await response.json()
    assert.ok(data.code && data.error && data.requestId)
    assert.equal(data.requestId,response.headers.get('x-request-id'))
  }
  console.log('Error contract and request IDs OK')
}
check().catch(error=>{console.error(error);process.exit(1)})
