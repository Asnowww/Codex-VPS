'use strict'
const {app,dialog}=require('electron')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=process.env.CP_BUILD||path.join(process.env.LOCALAPPDATA,'CodexPortable-Dev')
const home=fs.mkdtempSync(path.join(root,'math-test-'))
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
 if(method==='model/list'||method==='thread/list')return {data:[]}
 if(method==='thread/start'||method==='thread/resume')return {thread:{id:'fixture',turns:[]}}
 if(method==='turn/start')return {turn:{id:'turn',status:'completed'}}
 throw Error(method)
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
app.on('browser-window-created',(_,win)=>{
 win.hide()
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
   assert.equal(remote.mode,'danger-full-access')
   await js("byId('prompt').value='test';byId('prompt').dispatchEvent(new Event('input'));byId('send').click()")
   await wait('byId("prompt").value===""')
   assert.equal(calls.find(x=>x.method==='thread/start').params.sandbox,'danger-full-access')
   const turn=calls.find(x=>x.method==='turn/start')
   assert.equal(turn.params.sandboxPolicy.type,'dangerFullAccess')
   assert.equal(turn.params.approvalPolicy,'never')
   const event=(method,data)=>remote.emit('event',{method,params:{threadId:'fixture',...data}})
   const equation='Start_i=(n+2^i)\\bmod 2^m'
   const sample='4. Finger Table（指状表）\n\n计算起始位置的公式为：\n\n[\n'+equation+'\n]'
   const put=(id,text)=>event('item/completed',{item:{id,text,type:'agentMessage'}})
   put('finger',sample)
   await wait('document.querySelector(".katex-display")')
   assert.equal(await js("document.querySelector('annotation').textContent"),equation)
   const stream=delta=>event('item/agentMessage/delta',{itemId:'stream',delta})
   stream('行内 \\(x_1\\) 和 $y^2$，独立公式：\n\\[\\frac{a}')
   await wait('document.querySelectorAll(".katex").length===3')
   stream('{b}\\]\n\n$$\\sqrt{x}$$')
   await wait('document.querySelectorAll(".katex").length===5')
   put('more','公式前没有空行\n[\n'+equation+'\n]\n下文\n\n\\[\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}\\]')
   await wait('document.querySelectorAll(".katex").length===7')
   put('code','价格 $5 到 $10，'+'\x60$x$\x60\n\n\x60\x60\x60js\n$$x^2$$\n\x60\x60\x60\n\n[普通链接](https://example.com)\n\n$\\invalidxyz{a}$\n\n<img src=x onerror=alert(1)>')
   await wait('document.querySelector(".mathSource")')
   console.log(await js("Array.from(document.querySelectorAll('annotation')).map(x=>x.textContent)"))
   assert.equal(await js("document.querySelectorAll('.katex').length"),7)
   assert.equal(await js("document.querySelector('pre code').textContent.trim()"),'$$x^2$$')
   assert.equal(await js("document.querySelectorAll('#messages img').length"),0)
   event('item/completed',{item:{id:'user',type:'userMessage',content:[{type:'text',text:sample}]}})
   await wait('document.querySelector(".user .katex")')
   const fonts=await js("document.fonts.ready.then(()=>Array.from(document.fonts).filter(x=>x.status==='loaded'&&x.family.includes('KaTeX')).map(x=>x.family))")
   assert(fonts.length>0)
   console.log('PASS formula, stream, matrix, stripped brackets, invalid syntax, currency, code, user message and fonts',fonts)
   await js("byId('location').click();document.querySelector('#menu button').click()")
   await wait('byId("location").innerText.includes("Windows")')
   await js("byId('prompt').value='windows';byId('prompt').dispatchEvent(new Event('input'));byId('send').click()")
   await wait('byId("prompt").value===""')
   assert.equal(remote.local.binding.full,true)
   assert.equal(calls.filter(x=>x.method==='thread/start').at(-1).params.sandbox,'read-only')
   await js("byId('permission').click();document.querySelector('#menu button').click()")
   await wait('byId("permission").textContent==="逐次批准"')
   assert.equal(remote.local.binding.full,false)
   await js("document.querySelector('[data-act=new]').click()")
   await wait('!byId("permission").disabled && byId("permission").textContent==="逐次批准"')
   assert.equal(remote.mode,'read-only')
   console.log('PASS full default, VPS policy, Windows binding, manual downgrade retained for new chat')
   app.exit(0)
  }catch(e){console.error(e);app.exit(1)}
 })
})
setTimeout(()=>app.exit(2),30000).unref()
require(path.join(root,'app','main.js'))
