// Test-only entry point. Run against the in-process SSH fixture and a clean data directory.
const {app}=require('electron'),path=require('path')
const home=process.env.CP_FIXTURE_HOME
if(!home||!path.basename(home).startsWith('cp-test-')) throw Error('Fixture required')
app.setPath('userData',home)
app.disableHardwareAcceleration()
const local=!!process.env.CP_WIN_TEST
let activeRemote
if(local){
 require('electron').dialog.showOpenDialog=async()=>({filePaths:[path.join(home,'work')]})
 const {Remote}=require(path.join(process.env.CP_BUILD||path.join(process.env.LOCALAPPDATA,'CodexPortable-Dev'),'app','remote.js'))
 const original=Remote.prototype.call
 Remote.prototype.call=function(op,p){
  activeRemote=this
  if(op==='model/list')return Promise.resolve({data:[
   {model:'offline-model',displayName:'GPT-6.3 Astra',isDefault:true,supportedReasoningEfforts:['low','medium','high','xhigh','max'].map(reasoningEffort=>({reasoningEffort})),defaultReasoningEffort:'medium'},
   {model:'other',displayName:'Test model',supportedReasoningEfforts:[{reasoningEffort:'medium'}]}
  ]})
  if(op==='turn/start'&&p.input[0]?.text==='你好，测试一下'&&(p.effort!=='high'||p.model!=='offline-model'))throw Error('incorrect model or effort')
  return original.apply(this,arguments)
 }
}
app.on('browser-window-created',(_,win)=>{
 win.hide()
 const wc=win.webContents
 wc.setBackgroundThrottling(false)
 wc.on('console-message',ev=>console.log(ev.message))
 wc.on('did-finish-load',async()=>{
  try{
   await wc.executeJavaScript(`(async()=>{
     const id=x=>document.getElementById(x)
     const wait=async (what,test)=>{for(let i=0;i<180;i++){
        if(test())return
        await new Promise(y=>setTimeout(y,100))
     }throw Error(what+' '+id('status').textContent+' '+id('toast').textContent+' '+id('messages').innerText)}
     await wait('init',()=>window.readyUI&&id('connection').elements.host.value==='127.0.0.1')
     id('settings').click()
     id('connection').elements.secret.value='unit-test'
     id('connect').click()
     await wait('connect',()=>!id('setup').open&&id('user').textContent.startsWith('tester'))
     if(${local}){
       id('location').click()
       document.querySelector('#menu button').click()
       await wait('selected',()=>id('location').innerText.includes('Windows'))
       if(id('permission').textContent!=='完全访问')throw Error('incorrect default')
       id('permission').click()
       document.querySelector('#menu button').click()
       await wait('manual approval',()=>id('permission').textContent==='逐次批准')
       id('modelButton').click()
       id('modelTitle').click()
       await wait('options',()=>document.querySelectorAll('.modelRow').length===2)
       document.querySelectorAll('.modelRow')[1].click()
       if(!id('intensity').disabled)throw Error('wrong single level')
       id('restoreModel').click()
       id('intensity').value=2;id('intensity').dispatchEvent(new Event('input'))
       if(id('strength').textContent!=='高')throw Error('wrong slider')
     }
   })()`)
   if(local){
    console.log('capturing model menu',await wc.executeJavaScript('document.getElementById("modelButton").innerText'))
    await new Promise(y=>setTimeout(y,200))
    const rect=await wc.executeJavaScript('(()=>{const r=document.getElementById("modelPopup").getBoundingClientRect();return {x:Math.floor(r.x)-8,y:Math.floor(r.y)-8,width:271,height:150}})()')
    wc.invalidate()
    const screenshot=await Promise.race([wc.capturePage(rect,{stayHidden:true}),new Promise(y=>setTimeout(y,2500))])
    if(screenshot)require('fs').writeFileSync(path.join(process.env.CP_BUILD||path.join(process.env.LOCALAPPDATA,'CodexPortable-Dev'),'model.png'),screenshot.toPNG())
    console.log('captured',screenshot?.getSize(),rect)
   }
   await wc.executeJavaScript(`(async()=>{
     const id=x=>document.getElementById(x)
     const wait=async (what,test)=>{for(let i=0;i<200;i++){
        if(test())return
        await new Promise(y=>setTimeout(y,100))
     }throw Error(what+' '+id('status').textContent+' '+id('toast').textContent+' '+id('messages').innerText)}
     if(${local})id('modelButton').click()
     const type=t=>{id('prompt').value=t;id('prompt').dispatchEvent(new Event('input'));id('send').click()}
     type('你好，测试一下')
     if(${local}){
       for(const op of ['写入文件','列出文件','读取文件','运行 PowerShell']){
         await wait(op,()=>id('acceptLocal')&&id('request').innerText.includes(op))
         id('acceptLocal').click()
       }
     }
     await wait('render',()=>id('messages').innerText.includes('本地测试成功')&&id('messages').innerText.includes('你好')&&!id('thinking'))
     await wait('history',()=>document.querySelector('#threads .chat'))
     document.querySelector('[data-act=new]').click()
     await wait('clear',()=>!id('messages').innerText)
     document.querySelector('#threads .chat').click()
     await wait('resume',()=>id('messages').innerText.includes('本地测试成功'))
     if(${local}){
       id('prompt').value='断线前的草稿'
       id('prompt').dispatchEvent(new Event('input'))
     }
   })()`)
   if(local)activeRemote.client.destroy()
   const end=await wc.executeJavaScript(`(async()=>{
     const id=x=>document.getElementById(x)
     const wait=async (what,test)=>{for(let i=0;i<300;i++){
       if(test())return
       await new Promise(y=>setTimeout(y,100))
     }throw Error(what+' '+id('toast').textContent)}
     if(${local}){
       await wait('SSH close',()=>!id('reconnect').hidden)
       await wait('SSH restore',()=>id('reconnect').hidden&&id('prompt').value==='断线前的草稿'&&id('messages').innerText.includes('本地测试成功')&&id('permission').textContent==='逐次批准')
       console.log('PASS automatic SSH reconnect to existing Windows chat')
     }
     id('prompt').value='中断测试';id('prompt').dispatchEvent(new Event('input'));id('send').click()
     await wait('stop',()=>id('send').classList.contains('stop')&&!id('send').disabled)
     id('send').click()
     await wait('interrupted',()=>!id('thinking'))
     return 'UI: SSH, new thread, Chinese response, history, resume, interrupt passed'
   })()`)
   console.log(end);app.quit()
  }catch(err){console.error(err);app.exit(1)}
 })
})
require(path.join(process.env.CP_BUILD||path.join(process.env.LOCALAPPDATA,'CodexPortable-Dev'),'app','main.js'))
