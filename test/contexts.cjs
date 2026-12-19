'use strict'
const {app,dialog}=require('electron')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=process.env.CP_BUILD||path.join(process.env.LOCALAPPDATA,'CodexPortable-Dev')
const home=fs.mkdtempSync(path.join(root,'contexts-test-'))
app.setPath('userData',home)
app.disableHardwareAcceleration()
dialog.showOpenDialog=async()=>({filePaths:[home]})
const {Remote}=require(path.join(root,'app','remote.js'))
let remote
const calls=[]
Remote.prototype.open=async function(){remote=this;this.cwd='/offline';return {cwd:this.cwd,version:'fixture'}}
Remote.prototype.rpc=async function(method,params){
 calls.push({method,params})
 if(method==='account/read')return {account:{type:'chatgpt'}}
 if(method==='model/list')return {data:[]}
 if(method==='thread/list')return {data:calls.filter(x=>x.method==='thread/start').map((_,i)=>({id:i?'win':'vps',preview:i?'Windows hello':'VPS hello'}))}
 if(method==='thread/start'||method==='thread/resume'){const id=params.threadId||(this.local.root?'win':'vps');return {thread:{id,preview:id,turns:[{status:'completed',items:[{type:'agentMessage',text:'history '+id,id:'reply'}]}]}}}
 if(method==='turn/start')return {turn:{id:'turn',status:'completed'}}
 throw Error(method)
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
app.on('browser-window-created',(_,win)=>{
 win.hide();win.setSize(1190,748)
 const wc=win.webContents
 wc.setBackgroundThrottling(false)
 wc.on('console-message',e=>console.log(e.message))
 const js=source=>wc.executeJavaScript(source)
 async function wait(cond){
  for(let i=0;i<90;i++){if(await js("Boolean("+cond+")"))return;await sleep(50)}
  throw Error(cond+' '+await js('document.body.innerText.slice(-800)'))
 }
 wc.once('did-finish-load',async()=>{
  try{
   await wait('window.readyUI')
   await js("window.byId=x=>document.getElementById(x);true")
   assert.equal(await js("byId('permission').textContent"),'完全访问')
   await js("byId('settings').click();const fields=byId('connection').elements;fields.host.value='127.0.0.1';fields.username.value='tester';fields.secret.value='offline';byId('connect').click()")
   await wait('!byId("setup").open')
   const click=sel=>js('document.querySelector('+JSON.stringify(sel)+').click()')
   const draft=text=>js("byId('prompt').value="+JSON.stringify(text)+";byId('prompt').dispatchEvent(new Event('input'))")
   await draft('VPS hello');await click('#send');await wait("byId('prompt').value===''")
   await click('#location');await click('#menu button:first-child')
   await wait("byId('location').innerText.includes('Windows')")
   await draft('Windows hello');await click('#send');await wait("byId('prompt').value===''")
   assert.deepEqual(await js("Array.from(document.querySelectorAll('#threads .chat'),n=>n.dataset.thread)"),['vps','win'])
   await draft('Windows pending')
   await js("(()=>{const dt=new DataTransfer(); dt.items.add(new File(['dummy'],'test-local.txt',{type:'text/plain'}));byId('file').files=dt.files;byId('file').dispatchEvent(new Event('change'));return true})()")
   const value=()=>js("byId('prompt').value"),count=()=>js("byId('attachments').childElementCount")
   assert.equal(await count(),1)
   await click('#permission');await click('#menu button:first-child')
   await wait("byId('permission').textContent==='逐次批准'")
   dialog.showOpenDialog=async()=>({canceled:true})
   await click('#location');await click('#menu button:first-child')
   await wait("!byId('permission').disabled")
   assert.equal(await value(),'Windows pending')
   assert.equal(await count(),1)
   await click('#location');await click('#menu button:nth-child(2)')
   await wait("byId('messages').innerText.includes('history vps')")
   assert.equal(remote.currentThread,'vps')
   assert.equal(remote.mode,'danger-full-access')
   assert.equal(await value(),'');assert.equal(await count(),0)
   await draft('VPS pending')
   await click('[data-act=new]');await wait("!byId('messages').innerText && !byId('permission').disabled")
   assert.equal(await value(),'');assert.equal(await count(),0)
   await draft('VPS new')
   await click('[data-thread=win]');await wait("byId('messages').innerText.includes('history win')")
   assert.equal(await value(),'Windows pending');assert.equal(await count(),1)
   assert.equal(remote.mode,'read-only')
   const old=remote
   old.close('fixture')
   await wait("!byId('reconnect').hidden")
   await wait("byId('reconnect').hidden && byId('prompt').value==='Windows pending'")
   assert.notEqual(remote,old)
   assert.equal(remote.currentThread,'win');assert.equal(remote.local.root,home)
   assert.equal(remote.local.binding.full,false)
   assert.equal(await count(),1)
   assert.equal(calls.filter(x=>x.method==='turn/start').length,2)
   await click('[data-thread=vps]');await wait("byId('prompt').value==='VPS pending'")
   assert.equal(await count(),0)
   assert.equal(remote.mode,'danger-full-access')
   await draft('切换项目后，检查聊天记录、草稿和附件。\n在 Windows 和 VPS 之间保留上一次选择的权限。')
   await js("byId('toast').hidden=true")
   await sleep(300)
   const metrics=await js("['.brand button','.group svg','.chat span','#composer','main'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return [s,r.x+parseFloat(getComputedStyle(e).paddingLeft),r.width]})")
   console.log('layout',JSON.stringify(metrics))
   fs.writeFileSync(path.join(root,'layout.png'),(await wc.capturePage(undefined,{stayHidden:true})).toPNG())
   await click('[data-act=new]');await wait("byId('prompt').value==='VPS new'")
   await click('#settings');await click('#disconnect')
   await sleep(1200)
   assert(remote.closed)
   assert.equal(await js("byId('reconnect').hidden"),true)
   assert(!fs.readFileSync(path.join(home,'connection.json'),'utf8').includes('"secret"'))
   console.log('PASS history, drafts, attachment isolation, cancel, permissions, reconnect without replay, manual disconnect')
   app.exit(0)
  }catch(e){console.error(e);app.exit(1)}
 })
})
setTimeout(()=>app.exit(2),30000).unref()
require(path.join(root,'app','main.js'))
