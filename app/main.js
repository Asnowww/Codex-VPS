'use strict'
const {app,BrowserWindow,ipcMain,dialog,Menu,session}=require('electron')
const path=require('node:path'),fs=require('node:fs')
const {Remote}=require('./remote')
app.setName('Codex Portable')
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('disable-quic')
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND')
const smoke=process.argv.includes('--smoke-test')
if(smoke)app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'cp-check-')))
if(!app.requestSingleInstanceLock())app.quit()
let win,remote,config={},last,statusFile
const file=path.join(app.getPath('userData'),'connection.json')
try{config=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
function save(){
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file+'.new',JSON.stringify(config));fs.renameSync(file+'.new',file)
}
function send(type,data){if(win&&!win.isDestroyed())win.webContents.send('update',type,data)}
async function connect(c){
  remote?.close()
  const target=JSON.stringify([c.host,c.port])
  const r=remote=new Remote((type,data)=>{if(remote===r)send(type,data)},async fp=>{
    const known=config.pins?.[target]
    if(known && known!==fp)throw Error('主机指纹已改变，已阻止连接。请先向服务器管理员确认。')
    if(known)return true
    const {response}=await dialog.showMessageBox(win,{title:'首次连接 VPS',type:'question',message:c.host+':'+c.port,detail:'请通过可信渠道核对服务器 SSH 指纹，确认一致后再连接。\n\n'+fp,buttons:['取消','信任并连接'],defaultId:0,cancelId:0})
    if(response!==1||r!==remote||r.closed)return false
    config.pins={...config.pins,[target]:fp};save();return true
  })
  try{
    const info=await r.open(c)
    if(r!==remote)throw Error('连接已切换')
    const {secret,...safe}=c
    config.profile=safe;last=safe;save()
    return info
  }catch(e){r.close(e.message);throw e}
}
const methods=new Set(['thread/start','thread/list','thread/resume','turn/start','turn/interrupt','turn/steer','model/list','account/read','thread/name/set','thread/archive'])
async function action(op,a,b){
  if(op==='profile')return config.profile
  if(op==='pick'){
    const res=await dialog.showOpenDialog(win,{title:'选择 SSH 私钥文件',properties:['openFile']})
    return res.filePaths[0]
  }
  if(op==='connect')return connect(a)
  if(op==='disconnect')return remote?.close()
  if(op==='answer')return remote.answer(a,b)
  if(op==='win'){
    if(a==='close')win.close()
    if(a==='min')win.minimize()
    if(a==='max')win.isMaximized()?win.unmaximize():win.maximize()
    return
  }
  if(methods.has(op)&&remote&&!remote.closed)return remote.call(op,a)
  throw Error('请先连接 VPS')
}
ipcMain.handle('action',async(e,...args)=>{
  if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)return
  try{return {value:await action(...args)}}catch(err){return {error:err.message}}
})
app.on('second-instance',()=>{if(win){win.restore();win.focus()}})
app.on('window-all-closed',()=>app.quit())
app.on('before-quit',()=>remote?.close())
app.whenReady().then(async()=>{
  Menu.setApplicationMenu(null)
  session.defaultSession.setPermissionRequestHandler((wc,p,cb)=>cb(false))
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(d,cb)=>cb({cancel:true}))
  win=new BrowserWindow({title:'Codex Portable',width:1280,height:840,minWidth:820,minHeight:560,backgroundColor:'#fff',frame:false,show:!smoke,webPreferences:{preload:path.join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:false}})
  const wc=win.webContents
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  wc.on('will-navigate',e=>e.preventDefault())
  wc.on('render-process-gone',()=>remote?.close())
  if(smoke){
    statusFile=path.join(app.getPath('temp'),'codex-portable-smoke.json')
    wc.on('console-message',(e,d)=>{if(d?.level==='error')fs.appendFileSync(statusFile+'.log',d.message+'\n')})
  }
  await win.loadFile(path.join(__dirname,'index.html'))
  if(smoke){
    try{
      const result=await wc.executeJavaScript(`(async()=>{
        await new Promise(r=>setTimeout(r,450))
        const s={icons:document.querySelectorAll('svg').length,ready:window.readyUI,main:document.querySelector('h1')?.textContent}
        document.getElementById('settings').click()
        s.dialog=document.querySelector('dialog').open
        return s
      })()`)
      fs.writeFileSync(statusFile,JSON.stringify(result))
    }catch(e){fs.writeFileSync(statusFile,JSON.stringify({error:String(e)}))}
    app.quit()
  }
})
