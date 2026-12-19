'use strict'
const {app,BrowserWindow,ipcMain,dialog,Menu,session}=require('electron')
const path=require('node:path'),fs=require('node:fs')
const {Remote}=require('./remote')
const {Connection}=require('./link')
const {project}=require('./windows')
const {transfer}=require('./transfer')
const legacy=path.join(app.getPath('appData'),'Codex Portable','connection.json')
app.setName('Codex Portable')
if(app.isPackaged)app.setPath('userData',path.join(app.getPath('appData'),'Codex Portable 0.2'))
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('disable-quic')
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND')
const smoke=process.argv.includes('--smoke-test')
if(smoke)app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'cp-check-')))
if(!app.requestSingleInstanceLock()){
  dialog.showErrorBox('Codex Portable','已有客户端正在运行。若正在升级，请保存草稿并退出旧版，再打开新版。')
  app.exit()
}
let win,remote,config={},last,statusFile
const file=path.join(app.getPath('userData'),'connection.json')
try{
 const source=fs.existsSync(file)||smoke||!app.isPackaged?file:legacy
 config=JSON.parse(fs.readFileSync(source,'utf8'))
 if(source!==file&&config.profile)config.profile.auto=false
}catch{}
function save(){
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file+'.new',JSON.stringify(config));fs.renameSync(file+'.new',file)
}
function send(type,data){if(win&&!win.isDestroyed())win.webContents.send('update',type,data)}
function createRemote(c,emit){
  const target=JSON.stringify([c.host,c.port])
  const r=remote=new Remote(emit,async fp=>{
    const known=config.pins?.[target]
    if(known && known!==fp)throw Error('主机指纹已改变，已阻止连接。请先向服务器管理员确认。')
    if(known)return true
    const {response}=await dialog.showMessageBox(win,{title:'首次连接 VPS',type:'question',message:c.host+':'+c.port,detail:'请通过可信渠道核对服务器 SSH 指纹，确认一致后再连接。\n\n'+fp,buttons:['取消','信任并连接'],defaultId:0,cancelId:0})
    if(response!==1||r!==remote||r.closed)return false
    config.pins={...config.pins,[target]:fp};save();return true
  })
  return r
}
const link=new Connection(createRemote,(type,data)=>{
 if(type==='restored')send(type,connectionInfo(data))
 else send(type,data)
})
function permissionKey(root){return JSON.stringify([profileKey(),root.toLowerCase()])}
function selectRoot(root){
 const saved=config.permissions?.[permissionKey(root)]
 const mode=['read-only','workspace-write','danger-full-access'].includes(saved)?saved:'danger-full-access'
 remote.select(root,mode)
 return {root,mode}
}
function connectionInfo(info){
 const {mode}=selectRoot('')
 return {...info,mode,profile:last,localThreads:localThreads(),folders:folders()}
}
async function connect(c){
 const info=await link.connect(c)
 const {secret,...safe}=c
 config.profile=safe;last=safe
 try{save();return connectionInfo(info)}catch(e){link.stop();throw e}
}
function disconnect(){link.stop();send('closed','已断开连接')}
const methods=new Set(['thread/start','thread/list','thread/resume','turn/start','turn/interrupt','turn/steer','model/list','account/read','account/rateLimits/read','thread/name/set','thread/archive'])
function profileKey(){return JSON.stringify([last.host,last.port,last.username,remote.cwd])}
function localThreads(){
  const key=profileKey()
  config.projects??={}
  return config.projects[key]??={}
}
function folders(){
  config.folders??={}
  return config.folders[profileKey()]??=[...new Set(Object.values(localThreads()))]
}
async function access(mode){
  const r=remote
  if(!r||r.closed)throw Error('请先连接 VPS')
  const root=r.local.root,thread=r.currentThread
  if(!['read-only','workspace-write','danger-full-access'].includes(mode))throw Error('未知权限')
  if(mode===r.mode)return mode
  if(mode==='danger-full-access'){
    const destination=root?'Windows · '+root:'VPS · '+r.cwd
    const detail=root?'允许当前聊天直接读写项目外的本机文件，以当前 Windows 账号运行 PowerShell、联网，并读取 VPS 已启用技能的说明。文件内容和命令结果会发送给 VPS 和模型。':'允许本次会话以 SSH 用户的权限在 VPS 执行命令并修改工作区外的文件。'
    const res=await dialog.showMessageBox(win,{title:'完全访问',type:'warning',message:'为当前项目开启完全访问？',detail:[last.username+'@'+last.host,destination,'',detail,'操作不再逐项询问，可能造成数据丢失。仅在信任服务器和项目时开启。选择将保存在当前项目，下次打开仍然生效。'].join('\n'),buttons:['取消','开启完全访问'],defaultId:0,cancelId:0})
    if(res.response!==1)return r.mode
  }
  if(r!==remote||r.closed||root!==r.local.root||thread!==r.currentThread)throw Error('项目或连接已切换')
  const key=permissionKey(root),before=config.permissions,previous=r.mode
  r.setMode(mode)
  config.permissions={...before,[key]:mode}
  try{save()}catch(e){config.permissions=before;r.setMode(previous);throw e}
  return mode
}
async function action(op,a,b){
  if(!link.ready&&!['profile','pick','connect','disconnect','win'].includes(op))throw Error('请先连接 VPS')
  if(op.startsWith('file/'))return transfer(remote,op,a,b)
  if(op==='profile')return config.profile
  if(op==='pick'){
    const res=await dialog.showOpenDialog(win,{title:'选择 SSH 私钥文件',properties:['openFile']})
    return res.filePaths[0]
  }
  if(op==='connect')return connect(a)
  if(op==='disconnect')return disconnect()
  if(op==='answer')return remote.answer(a,b)
  if(op==='local/approve')return remote.local.approve(a,b)
  if(op==='access')return access(a)
  if(op==='project/select'){
    const r=remote
    if(!r||r.closed)throw Error('请先连接 VPS')
    let root=''
    if(a==='windows'){
      const res=await dialog.showOpenDialog(win,{title:'选择 Windows 项目文件夹',properties:['openDirectory']})
      if(res.canceled)return null
      root=project(res.filePaths[0])
    }else if(a==='saved'){
      if(!folders().includes(b)||project(b)!==b)throw Error('原文件夹不可用，请检查路径后重新选择')
      root=b
    }else if(a!=='vps'){
      throw Error('无效项目类型')
    }
    if(r!==remote||r.closed)throw Error('连接已切换')
    if(root&&!folders().includes(root)){folders().push(root);save()}
    return selectRoot(root)
  }
  if(op==='project/unbind')return selectRoot(remote.local.root)
  if(op==='win'){
    if(a==='close')win.close()
    if(a==='min')win.minimize()
    if(a==='max')win.isMaximized()?win.unmaximize():win.maximize()
    return
  }
  if(methods.has(op)&&remote&&!remote.closed){
    const r=remote
    if(op==='thread/resume'&&(localThreads()[a.threadId]||'')!==r.local.root)throw Error('请先选中此会话原来的项目目录')
    const result=await r.call(op,a)
    if(op==='thread/start'&&r.local.root&&r===remote&&!r.closed){
      localThreads()[result.thread.id]=r.local.root;save()
    }
    return result
  }
  throw Error('请先连接 VPS')
}
ipcMain.handle('action',async(e,...args)=>{
  if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)return
  try{return {value:await action(...args)}}catch(err){return {error:err.message}}
})
app.on('second-instance',()=>{if(win){win.restore();win.focus()}})
app.on('window-all-closed',()=>app.quit())
app.on('before-quit',()=>link.stop())
app.whenReady().then(async()=>{
  Menu.setApplicationMenu(null)
  session.defaultSession.setPermissionRequestHandler((wc,p,cb)=>cb(false))
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(d,cb)=>cb({cancel:true}))
  win=new BrowserWindow({title:'Codex Portable',width:1280,height:840,minWidth:820,minHeight:560,backgroundColor:'#00000000',transparent:true,roundedCorners:true,frame:false,show:!smoke,webPreferences:{preload:path.join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:false}})
  const wc=win.webContents
  win.on('maximize',()=>send('maximized',true))
  win.on('unmaximize',()=>send('maximized',false))
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  wc.on('will-navigate',e=>e.preventDefault())
  wc.on('render-process-gone',()=>link.stop())
  if(smoke){
    statusFile=path.join(app.getPath('temp'),'codex-portable-smoke.json')
    wc.on('console-message',e=>{if(e.level==='error')fs.appendFileSync(statusFile+'.log',e.message+'\n')})
  }
  await win.loadFile(path.join(__dirname,'index.html'))
  if(smoke){
    try{
      const result=await wc.executeJavaScript(`(async()=>{
        await new Promise(r=>setTimeout(r,450))
        const s={version:'0.2.6',icons:document.querySelectorAll('svg').length,ready:window.readyUI,main:document.querySelector('h1')?.textContent,model:!!document.getElementById('intensity'),location:!!document.getElementById('location'),access:!!document.getElementById('permission'),defaultMode:document.getElementById('permission').textContent,reconnect:document.getElementById('connection').elements.reconnect.checked,corners:getComputedStyle(document.getElementById('frame')).borderRadius,quota:!!document.getElementById('quotaButton'),attachments:document.getElementById('file').accept===''&&!!document.getElementById('transfer')}
        document.getElementById('settings').click()
        s.dialog=document.querySelector('dialog').open
        return s
      })()`)
      fs.writeFileSync(statusFile,JSON.stringify(result))
    }catch(e){fs.writeFileSync(statusFile,JSON.stringify({error:String(e)}))}
    app.quit()
  }
})
