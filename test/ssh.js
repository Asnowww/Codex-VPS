const {Server}=require('ssh2'),{generateKeyPairSync}=require('crypto'),{spawn}=require('child_process')
const {Remote}=require('../src/remote'),assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cp-test-'))
const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs1',format:'pem'})
const srv=new Server({hostKeys:[key]},client=>{
 client.on('error',()=>{}).on('authentication',ctx=>ctx.method==='password'&&ctx.password==='unit-test'?ctx.accept():ctx.reject())
 client.on('ready',()=>client.on('session',accept=>accept().on('exec',(accept,reject,info)=>{
   assert(info.command.includes('app-server'))
   const s=accept()
   s.write('CP_DIR='+tmp+'\n')
   const p=spawn(process.env.CLI,['app-server'],{cwd:tmp,env:{...process.env,NO_PROXY:'localhost,127.0.0.1',HTTP_PROXY:'',HTTPS_PROXY:'',ALL_PROXY:'',CODEX_HOME:tmp,OPENAI_API_KEY:'offline-test',OPENAI_BASE_URL:base},windowsHide:true})
   s.pipe(p.stdin);p.stdout.pipe(s,{end:false});p.stderr.pipe(s.stderr,{end:false})
   s.on('close',()=>p.kill());p.on('close',()=>{s.exit(0);s.end()})
 })))
})
let base,turn=0
const local=process.env.CP_WIN_TEST
const workspace=path.join(tmp,'work')
const demo=path.join(tmp,'skills','demo','SKILL.md')
if(local){
 fs.mkdirSync(workspace)
 fs.mkdirSync(path.dirname(demo),{recursive:true})
 fs.writeFileSync(demo,'---\nname: demo\ndescription: Offline test\n---\nSkill bridge OK')
}
const api=require('http').createServer((req,res)=>{
 let body='';req.on('data',x=>body+=x)
 req.on('end',()=>{
 if(!req.url.includes('responses')){res.writeHead(404);res.end();return}
 turn++
 console.log('offline model',req.url,turn)
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'})
 function event(type,fields){res.write('event: '+type+'\ndata: '+JSON.stringify({type,...fields})+'\n\n')}
 const item={id:'msg_'+turn,type:'message',role:'assistant',content:[]}
 event('response.created',{response:{id:'rsp_'+turn,status:'in_progress'}})
 if(local&&turn<=4){
   const [name,args]=[
     ['win_write',{path:'中文.txt',text:'测试成功',expected:'new'}],
     ['win_list',{path:'.'}],
     ['win_read',{path:'中文.txt'}],
     ['win_powershell',{command:"Get-Location; Write-Output 'PowerShell 已完成'"}]
   ][turn-1]
   const reqData=JSON.parse(body)
   if(turn===1)console.log('model tools',reqData.tools.map(t=>t.name||t.type).slice(0,24))
   assert(body.includes(name))
   const call={type:'function_call',call_id:'call_'+turn,id:'fc_'+turn,name,arguments:JSON.stringify(args),status:'completed'}
   event('response.output_item.added',{output_index:0,item:{...call,arguments:'',status:'in_progress'}})
   event('response.output_item.done',{output_index:0,item:call})
   event('response.completed',{response:{id:'rsp_'+turn,status:'completed',output:[call],usage:{input_tokens:1,output_tokens:1,total_tokens:2}}})
   res.end();return
 }
 if(local&&turn===5){
   assert(body.includes('PowerShell 已完成'))
   assert(body.includes('测试成功'))
   console.log('real tool outputs returned')
 }
 if(turn===(local?6:2))return
 event('response.output_item.added',{output_index:0,item})
 event('response.output_text.delta',{item_id:item.id,output_index:0,content_index:0,delta:'本地测试成功'})
 item.content=[{type:'output_text',text:'本地测试成功'}]
 event('response.output_item.done',{output_index:0,item})
 event('response.completed',{response:{id:'rsp_'+turn,status:'completed',output:[item],usage:{input_tokens:1,output_tokens:1,total_tokens:2}}})
 res.end()
 })
})
fs.writeFileSync(path.join(tmp,'config.toml'),'model="offline-model"\nmodel_provider="fixture"\n[model_providers.fixture]\nname="fixture"\nwire_api="responses"\nsupports_websockets=false\n')
const limit=setTimeout(()=>{console.error('timeout');process.exit(2)},120000)
api.listen(0,'127.0.0.1',()=>{
 base='http://127.0.0.1:'+api.address().port+'/v1'
 fs.appendFileSync(path.join(tmp,'config.toml'),'base_url="'+base+'"\n')
 srv.listen(0,'127.0.0.1',async()=>{
 let events=[],r,finish
 const c={username:'tester',host:'127.0.0.1',port:srv.address().port,secret:'unit-test',cwd:'',binary:''}
 const make=()=>new Remote((type,o)=>{
  if(type==='localRequest'){console.log('approve',o.tool);r.local.approve(o.id,true)}
  if(type==='event'){events.push(o);if(o.method==='turn/completed')finish(o.params.turn);if(o.method==='error')console.error(o.params)}
  else if(type==='closed')console.log(o)
 },fp=>/^SHA256:/.test(fp))
 try{
  const refused=new Remote(()=>{},()=>false)
  await assert.rejects(()=>refused.open(c)); console.log('fingerprint blocked')
  if(process.env.CP_UI_TEST){
    const root=process.env.CP_BUILD||path.join(process.env.LOCALAPPDATA,'CodexPortable-Dev')
    const {createPublicKey,createHash}=require('crypto')
    const keyBits=require('ssh2').utils.parseKey(key).getPublicSSH()
    const fp='SHA256:'+createHash('sha256').update(keyBits).digest('base64').replace(/=+$/,'')
    const profile={...c};delete profile.secret
    fs.writeFileSync(path.join(tmp,'connection.json'),JSON.stringify({profile,pins:{[JSON.stringify([c.host,c.port])]:fp}}))
    const proc=spawn(path.join(root,'runtime','electron.exe'),[path.join(__dirname,'ui.cjs')],{env:{...process.env,CP_FIXTURE_HOME:tmp},windowsHide:true,stdio:'inherit'})
    const code=await new Promise(y=>proc.once('exit',y))
    assert.equal(code,0)
    clearTimeout(limit);return
  }
  r=make(); console.log(await r.open(c))
  if(local){
   r.select(workspace)
   assert.equal(r.mode,'danger-full-access')
   const signal=new AbortController().signal
   assert((await r.readSkill(demo,signal)).text.includes('Skill bridge OK'))
   await assert.rejects(r.readSkill(path.join(tmp,'private','SKILL.md'),signal),/未列出/)
   r.setMode('read-only')
   console.log('enabled skill read and unlisted path rejection passed')
  }
  const params={cwd:tmp,approvalPolicy:'on-request',sandbox:'read-only'}
  const {thread}=await r.call('thread/start',params);console.log('thread',thread.id)
  const ask={threadId:thread.id,input:[{type:'text',text:'离线连通性测试',text_elements:[]}]}
  let completed=new Promise(y=>finish=y)
  await r.call('turn/start',ask)
  assert.equal((await completed).status,'completed')
  assert(events.some(x=>x.method==='item/agentMessage/delta'&&x.params.delta.includes('测试成功')))
  console.log('stream passed')
  if(local)assert.equal(fs.readFileSync(path.join(workspace,'中文.txt'),'utf8'),'测试成功')
  r.close();r=make();await r.open(c)
  if(local)r.local.reset(workspace)
  const list=await r.call('thread/list',{cwd:tmp,limit:50,modelProviders:[]})
  assert(list.data.some(x=>x.id===thread.id))
  const resumed=await r.call('thread/resume',{threadId:thread.id,...params})
  assert.equal(r.mode,'danger-full-access')
  if(local)assert.equal(r.local.binding.full,true)
  assert(JSON.stringify(resumed.thread.turns).includes('本地测试成功'));console.log('resume passed')
  completed=new Promise(y=>finish=y)
  const result=await r.call('turn/start',ask)
  await new Promise(y=>setTimeout(y,500))
  await r.call('turn/interrupt',{threadId:thread.id,turnId:result.turn.id})
  assert.equal((await completed).status,'interrupted');console.log('interrupt passed')
  clearTimeout(limit)
 }catch(e){console.error(e);process.exitCode=1}
 finally{r?.close();srv.close();api.closeAllConnections();api.close();setTimeout(()=>process.exit(process.exitCode||0),700)}
 })
})
