const {Remote,command}=require('../src/remote')
const assert=require('node:assert/strict')
const {spawnSync}=require('node:child_process')
for(const cwd of ['/',"/tmp/a'b",'/home/demo/有空 格','/tmp/$(whoami)']){
 const cmd=command({cwd,binary:"/path to/codex"})
 const shell=process.platform==='win32'?'C:\\Program Files\\Git\\bin\\bash.exe':'/bin/bash'
 const check=spawnSync(shell,['-n'],{input:cmd,encoding:'utf8'})
 assert.equal(check.status,0,check.stderr)
}
assert.throws(()=>command({cwd:'relative',binary:''}))
assert.throws(()=>command({cwd:'/a\nb',binary:''}))
const writes=[]
const r=new Remote(()=>{},()=>false)
r.stream={writable:true,write:msg=>writes.push(JSON.parse(msg))}
for(const [id,kind,ok] of [[1,'commandExecution',true],[2,'fileChange',false]]){
 r.receive({id,method:'item/'+kind+'/requestApproval',params:{threadId:'a',turnId:'b'}})
 r.answer(id,ok)
 assert.deepEqual(writes.pop(),{id,result:{decision:ok?'accept':'decline'}})
 assert.throws(()=>r.answer(id,true))
}
r.receive({id:4,method:'item/commandExecution/requestApproval',params:{threadId:'a',turnId:'b'}})
r.receive({method:'turn/completed',params:{turn:{id:'b'}}})
assert.throws(()=>r.answer(4,true))
r.receive({id:5,method:'item/permissions/requestApproval',params:{}})
assert.deepEqual(writes.pop().result.permissions,{})
console.log('shell syntax, invalid paths, scoped approval, rejection and expired requests passed')
