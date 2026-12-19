'use strict'
const {app,dialog}=require('electron')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=process.env.CP_BUILD||path.join(process.env.LOCALAPPDATA,'CodexPortable-Dev')
const home=fs.mkdtempSync(path.join(root,'att-test-')),work=path.join(home,'work')
fs.mkdirSync(work)
app.setPath('userData',home)
app.disableHardwareAcceleration()
const files=['测试 文件.mp4','a.pdf','b.zip','c.docx','d.xlsx','e','f.dat'].map(name=>path.join(home,name))
for(const [i,file] of files.entries())fs.writeFileSync(file,Buffer.alloc(i?0:9*1024*1024))
dialog.showOpenDialog=async()=>({filePaths:[work]})
const {Remote}=require(path.join(root,'app','remote.js'))
let sent
Remote.prototype.open=async function(){this.cwd='/offline';return {cwd:this.cwd,version:'fixture'}}
Remote.prototype.rpc=async function(method,params){
 if(method==='account/read')return {account:{type:'chatgpt'}}
 if(method==='model/list'||method==='thread/list')return {data:[]}
 if(method==='thread/start')return {thread:{id:'thread'}}
 if(method==='turn/start'){sent=params.input;return {turn:{id:'turn',status:'inProgress'}}}
 throw Error(method)
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
app.on('browser-window-created',(_,win)=>{
 win.hide()
 const wc=win.webContents
 wc.setBackgroundThrottling(false)
 wc.on('console-message',ev=>console.log(ev.message))
 const js=code=>wc.executeJavaScript(code)
 async function wait(cond){
  for(let i=0;i<120;i++){if(await js(cond))return;await sleep(50)}
  throw Error(cond+' '+await js('document.body.innerText.slice(-600)'))
 }
 wc.once('did-finish-load',async()=>{
  try{
   await wait('window.readyUI')
   await js(`window.byId=x=>document.getElementById(x);byId('settings').click()
    const fields=byId('connection').elements
    fields.host.value='127.0.0.1';fields.username.value='fixture';fields.secret.value='offline'
    byId('connect').click()`)
   await wait('!byId("setup").open')
   await js(`byId('location').click();document.querySelector('#menu button').click()`)
   await wait('byId("location").innerText.includes("Windows")')
   wc.debugger.attach('1.3')
   const doc=await wc.debugger.sendCommand('DOM.getDocument')
   const {nodeId}=await wc.debugger.sendCommand('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#file'})
   await js(`window.filesForDrop=new DataTransfer()
    byId('file').addEventListener('change',e=>{
     for(const f of e.target.files)filesForDrop.items.add(f)
     e.stopImmediatePropagation()
    },{once:true,capture:true})`)
   await wc.debugger.sendCommand('DOM.setFileInputFiles',{nodeId,files})
   await js(`byId('prompt').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:filesForDrop}))`)
   await wait('document.querySelectorAll(".attachment").length===7')
   const text=await js('byId("attachments").innerText')
   console.log(text)
   assert(text.includes('本机引用')&&text.includes('9.0 MB'))
   await js(`document.querySelector('.attachment:last-child button').click()
    const data=new DataTransfer()
    data.items.add(new File(['clipboard'],'粘贴.txt',{type:'text/plain'}))
    const canvas=document.createElement('canvas')
    const blob=await new Promise(resolve=>canvas.toBlob(resolve))
    data.items.add(new File([blob],'pic.png',{type:'image/png'}))
    data.items.add(new File([blob,new Uint8Array(9*1024*1024)],'large.png',{type:'image/png'}))
    byId('prompt').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))
    byId('prompt').value='处理附件'
    byId('send').click()`.replace(/^/,'(async()=>{')+'})()')
   await wait('byId("attachments").hidden')
   assert.equal(sent[0].text,'处理附件')
   assert(sent[1].url.startsWith('data:image/png'))
   assert(sent[2].url.startsWith('data:image/jpeg'))
   const refs=sent[3].text.split('\n').slice(1).map(x=>JSON.parse(x))
   assert.deepEqual(refs.slice(0,6).map(x=>x.path),files.slice(0,6))
   assert.equal(refs[0].bytes,9*1024*1024)
   assert.equal(refs.length,8)
   assert.equal(refs[7].preview,'缩略图')
   assert(fs.statSync(refs[7].path).size>9*1024*1024)
   assert.equal(fs.readFileSync(refs[6].path,'utf8'),'clipboard')
   console.log('PASS Electron real Windows drag/drop, 7 items, 9 MiB, original paths, removal, clipboard text and image, large PNG original and thumbnail, turn payload')
   app.exit(0)
  }catch(e){console.error(e);app.exit(1)}
 })
})
setTimeout(()=>app.exit(2),30000).unref()
require(path.join(root,'app','main.js'))
