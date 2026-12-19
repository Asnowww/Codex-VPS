// Test fixture only. Uses real Electron main, preload, renderer and mocked App Server replies.
const {app}=require('electron')
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
const root=process.env.CP_BUILD||path.join(process.env.LOCALAPPDATA,'CodexPortable-Dev')
const home=fs.mkdtempSync(path.join(root,'quota-test-'))
app.setPath('userData',home)
app.disableHardwareAcceleration()
const {Remote}=require(path.join(root,'app','remote.js'))
let remote,reads=0,fail=false,release
const windowData=(mins,used)=>({windowDurationMins:mins,usedPercent:used,resetsAt:Math.floor(Date.now()/1000)+mins*60})
const limits={limitId:'codex',primary:windowData(300,24),secondary:windowData(10080,65),planType:'plus'}
Remote.prototype.open=async function(){
 remote=this;this.cwd='/offline'
 return {cwd:this.cwd,version:'fixture'}
}
Remote.prototype.rpc=async function(method){
 if(method==='account/read')return {account:{type:'chatgpt'}}
 if(method==='model/list'||method==='thread/list')return {data:[]}
 assert.equal(method,'account/rateLimits/read')
 reads++
 if(fail)throw Error('ChatGPT login required')
 if(reads===1)return {rateLimits:limits,rateLimitsByLimitId:{codex:limits},rateLimitResetCredits:{availableCount:1}}
 if(reads===2)return {rateLimits:{...limits,primary:windowData(300,100),secondary:windowData(10080,0)}}
 return new Promise(resolve=>{release=resolve})
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
app.on('browser-window-created',(_,win)=>{
 win.hide()
 const wc=win.webContents
 wc.setBackgroundThrottling(false)
 const js=code=>wc.executeJavaScript(code)
 async function wait(cond){
  for(let i=0;i<100;i++){if(await js(cond))return;await sleep(50)}
  throw Error(cond+' '+await js('document.body.innerText.slice(-600)'))
 }
 wc.once('did-finish-load',async()=>{
  try{
   await wait('window.readyUI')
   await js(`document.getElementById('quotaButton').click()`)
   await wait('document.getElementById("setup").open')
   await js(`{
    const f=document.getElementById('connection').elements
    f.host.value='127.0.0.1';f.username.value='test';f.secret.value='offline'
    document.getElementById('connect').click()
   }`)
   await wait('!document.getElementById("setup").open')
   await js(`document.getElementById('quotaButton').click()`)
   await wait('document.querySelectorAll(".quotaBar").length===2')
   const inspect=()=>js(`[...document.querySelectorAll('.quotaBar')].map(b=>b.value)`)
   assert.deepEqual(await inspect(),[76,35])
   const text=await js('document.getElementById("quotaPopup").innerText')
   console.log(text)
   for(const x of ['5 小时','7 天','76%','35%','重置','可用重置次数'])assert(text.includes(x))
   assert(await js(`(()=>{const p=document.getElementById('quotaPopup'),b=document.getElementById('quotaButton')
    return b.previousElementSibling.innerText==='帮助'&&p.scrollWidth===p.clientWidth&&p.scrollHeight===p.clientHeight&&p.getBoundingClientRect().top>b.getBoundingClientRect().bottom})()`))
   const refresh=()=>js('document.querySelector(".quotaReload").click()')
   await refresh();await wait('document.querySelector(".quotaBar").value===0')
   assert.deepEqual(await inspect(),[0,100])
   const push=()=>remote.emit('event',{method:'account/rateLimits/updated',params:{rateLimits:{limitId:'codex',primary:windowData(300,7)}}})
   push();await wait('document.querySelector(".quotaBar").value===93')
   assert.deepEqual(await inspect(),[93,100])
   fail=true;await refresh()
   await wait('document.getElementById("quotaPopup").innerText.includes("ChatGPT")')
   fail=false;await refresh()
   await wait('document.querySelector(".quotaReload").disabled')
   for(let i=0;!release&&i<50;i++)await sleep(20)
   remote.emit('event',{method:'account/updated',params:{authMode:null}})
   release({rateLimits:limits})
   await wait('document.getElementById("quotaPopup").hidden')
   await sleep(100)
   assert.deepEqual(await inspect(),[])
   console.log('PASS quota UI: connection, layout, remaining %, refresh, push, error, account change and stale reply')
   app.exit(0)
  }catch(e){console.error(e);app.exit(1)}
 })
})
setTimeout(()=>app.exit(2),25000).unref()
require(path.join(root,'app','main.js'))
