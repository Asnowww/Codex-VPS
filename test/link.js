'use strict'
const assert=require('node:assert/strict')
const {Connection}=require('../src/link')
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))

function fixture(failures=[]){
 const events=[],sockets=[]
 const link=new Connection((config,emit)=>{
  const index=sockets.length
  const socket={
   async open(){
    if(index&&failures[index-1])throw Error(failures[index-1])
    return {cwd:'/demo'}
   },
   close(){
    if(this.closed)return
    this.closed=true;emit('closed','fixture')
   },
   late(){emit('event','stale')}
  }
  sockets.push(socket)
  return socket
 },type=>events.push(type),()=>1)
 return {link,events,sockets}
}
async function waitFor(events,name){
 for(let n=0;n<200;n++){
  if(events.includes(name))return
  await sleep(5)
 }
 assert.fail('missing '+name)
}
async function run(){
 const a=fixture(['network','timeout'])
 await a.link.connect({})
 a.sockets[0].close()
 await waitFor(a.events,'restored')
 a.sockets[0].late()
 assert.deepEqual(a.events,['closed','retry','retry','retry','restored'])
 a.link.stop()
 assert.equal(a.link.session,null)
 for(const err of ['主机指纹已改变','All configured authentication methods failed','network']){
  const b=fixture(Array(10).fill(err))
  await b.link.connect({})
  b.sockets[0].close()
  await waitFor(b.events,'exhausted')
  assert.equal(b.sockets.length,err==='network'?11:2)
  assert.equal(b.link.session,null)
 }
 const c=fixture()
 await c.link.connect({reconnect:false})
 c.sockets[0].close()
 assert.deepEqual(c.events,['closed'])
 await c.link.connect({})
 c.sockets[1].close()
 c.link.stop()
 await sleep(25)
 assert.equal(c.sockets.length,2)
 assert.deepEqual(c.events,['closed','closed','retry'])
 console.log('PASS retry cap, transient recovery, stale events, host key, authentication, disable, manual cancellation')
}
run().catch(e=>{console.error(e);process.exitCode=1})
