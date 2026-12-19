'use strict'
const assert=require('node:assert/strict')
const {generateKeyPairSync,randomBytes}=require('node:crypto')
const {Server,Client,utils}=require('ssh2')
const {transfer}=require('../src/transfer')
const {STATUS_CODE}=utils.sftp
const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs1',format:'pem'})
const store=new Map()
const server=new Server({hostKeys:[key]},c=>{
 c.on('authentication',ctx=>ctx.accept()).on('ready',()=>c.on('session',accept=>accept().on('sftp',accept=>{
  const s=accept()
  let file
  const ok=id=>s.status(id,STATUS_CODE.OK)
  s.on('MKDIR',(id,d,attrs)=>{assert.equal(attrs.mode&511,448);ok(id)})
  s.on('OPEN',(id,f,flags,attrs)=>{
   assert.equal(attrs.mode&511,384)
   file=f;store.set(f,Buffer.alloc(0));s.handle(id,Buffer.from('1'))
  })
  s.on('WRITE',(id,h,offset,b)=>{
   let data=store.get(file)
   if(data.length<offset+b.length){const buf=Buffer.alloc(offset+b.length);data.copy(buf);store.set(file,data=buf)}
   b.copy(data,offset);ok(id)
  })
  s.on('CLOSE',ok)
  s.on('STAT',(id,f)=>s.attrs(id,{size:store.get(f).length,mode:0o100600}))
  s.on('REMOVE',(id,f)=>{store.delete(f);ok(id)})
  s.on('RMDIR',ok)
 })))
})
const client=new Client()
const remote={client,cwd:'/test',local:{root:''},currentThread:'t'}
const begin=size=>transfer(remote,'file/begin',{thread:'t',name:'中文 sample.bin',root:'',size})
const send=(op,id,bytes)=>transfer(remote,'file/'+op,id,bytes)
const timeout=setTimeout(()=>process.exit(2),30000)
server.listen(0,'127.0.0.1',()=>client.on('ready',async()=>{
 try{
  const data=randomBytes(7*1024*1024+12345)
  const id=await begin(data.length)
  for(let i=0;i<data.length;i+=1024*1024)await send('chunk',id,data.subarray(i,i+1024*1024))
  const file=await send('end',id)
  assert(file.startsWith('/test/.codex-attachments-')&&file.endsWith('/中文 sample.bin'))
  assert.deepEqual(store.get(file),data)
  const empty=await send('end',await begin(0))
  assert.equal(store.get(empty).length,0)
  const aborted=await begin(100)
  await send('chunk',aborted,Buffer.from([1]))
  await send('cancel',aborted)
  await assert.rejects(send('end',aborted))
  const short=await begin(5)
  await assert.rejects(send('end',short),/未完整/)
  for(let i=0;i<100&&store.size>2;i++)await new Promise(r=>setTimeout(r,30))
  assert.equal(store.size,2)
  console.log('PASS loopback SSH/SFTP, 7 MiB+ binary byte comparison, Unicode, zero length, cancel, incomplete file cleanup')
 }catch(e){console.error(e);process.exitCode=1}
 finally{clearTimeout(timeout);client.end();server.close()}
}).connect({host:'127.0.0.1',port:server.address().port,username:'fixture',password:'fixture'}))
