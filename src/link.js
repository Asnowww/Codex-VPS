'use strict'
// Own the SSH lifetime in the main process. Never retry a Codex request.
class Connection {
 constructor(open,send,delay=n=>Math.min(30000,1000*2**(n-1))){
  this.open=open;this.send=send;this.delay=delay;this.generation=0
 }
 stop(){
  this.generation++;clearTimeout(this.timer)
  this.session=null;this.ready=false
  const previous=this.active;this.active=null
  previous?.close()
 }
 async connect(config){
  this.stop()
  const generation=this.generation
  this.session={...config}
  this.attempt=0
  try{return await this.dial(generation)}
  catch(e){if(generation===this.generation)this.stop();throw e}
 }
 async dial(generation){
  const c=this.session
  let accepted=false
  const current=()=>generation===this.generation&&this.active===socket
  const socket=this.open(c,(type,data)=>{
   if(!current())return
   if(type!=='closed'){if(accepted)this.send(type,data);return}
   this.ready=false
   if(!accepted)return
   accepted=false
   this.active=null
   this.send('closed',data)
   if(c.reconnect!==false)this.retry(generation)
   else this.stop()
  })
  this.active=socket
  try{
   const info=await socket.open(c)
   if(!current()||socket.closed)throw Error('连接已中止')
   if(this.attempt&&info.cwd!==this.cwd)throw Error('VPS 工作目录已变化，请手动连接')
   this.cwd=info.cwd
   this.attempt=0;accepted=true;this.ready=true
   return info
  }catch(e){socket.close(e.message);throw e}
 }
 retry(generation){
  if(generation!==this.generation)return
  const attempt=++this.attempt,delay=this.delay(attempt)
  this.send('retry',{attempt,delay})
  this.timer=setTimeout(async()=>{
   if(this.generation!==generation)return
   try{
    const info=await this.dial(generation)
    if(this.generation===generation)this.send('restored',info)
   }catch(e){
    if(this.generation!==generation)return
    if(attempt>=10||/authentication|verification|指纹|口令|私钥|工作目录已变化|permission denied|codex not found|not configured/i.test(e.message)){
     this.stop();this.send('exhausted',e.message)
    }else this.retry(generation)
   }
  },delay)
 }
}
module.exports={Connection}
