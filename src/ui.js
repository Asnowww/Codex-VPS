import {createElement,PanelLeft,ChevronLeft,ChevronRight,ChevronDown,Minus,Square,X,ListFilter,Search,SquarePen,Badge,CirclePause,Folders,GitPullRequestArrow,Blend,LayoutGrid,SlidersHorizontal,CircleDashed,Upload,List,PanelRight,FolderOpen,Plus,Mic,ArrowUp,MessageCircle,Copy,CodeXml,MessageCircleQuestion,Check,Pin,ImagePlus} from 'lucide'
import {renderMessage} from './math'
import {renderAttachments,prepareAttachments,attachmentLabel} from './attachments'
import {quotaControl} from './quota'
import {modelControl} from './model'
const icons={PanelLeft,ChevronLeft,ChevronRight,ChevronDown,Minus,Square,X,ListFilter,Search,SquarePen,Badge,CirclePause,Folders,GitPullRequestArrow,Blend,LayoutGrid,SlidersHorizontal,CircleDashed,Upload,List,PanelRight,FolderOpen,Plus,Mic,ArrowUp,MessageCircle,Copy,CodeXml,MessageCircleQuestion,Check,Pin,ImagePlus}
const $=id=>document.getElementById(id),api=window.desktop.invoke,form=$('connection'),input=$('prompt'),scroll=$('scroll'),messages=$('messages'),menu=$('menu')
const icon=name=>createElement(icons[name])
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x}
function btn(text,fn,i){const n=el('button');n.type='button';if(i)n.append(icon(i));if(text)n.append(el('span',text));n.onclick=()=>run(fn);return n}
function run(fn){try{Promise.resolve(fn()).catch(err=>notice(err.message))}catch(e){notice(e.message)}}
for(const x of document.querySelectorAll('[data-i]'))x.append(icon(x.dataset.i))
let connected=false,host='',cwd='',version='',threads=[],thread='',turn='',sandbox='danger-full-access',account='',busy=false,waiting=false,loading=false,attachments=[],tasks=[],timer,pinned=[],reverse=false,showPins=true,historyStack=[''],pos=0,epoch=0
let localRoot='',localThreads={}
const picker=modelControl(setup)
const quota=quotaControl(api,()=>connected,setup)
const localLabels={win_list:'列出文件',win_read:'读取文件',win_write:'写入文件',win_powershell:'运行 PowerShell'}
const items=new Map()
const markers=document.createElement('div');markers.id='markers';scroll.after(markers)
function syncMarkers(){
 const users=[...messages.querySelectorAll('.user')]
 if(users.length<2){markers.replaceChildren();return}
 const visible=users.slice(-18)
 if(markers.childElementCount!==visible.length||markers.lastChild?.target!==visible.at(-1)){
  markers.replaceChildren()
  for(const u of visible){
   const mark=btn('',()=>u.scrollIntoView({block:'center',behavior:'smooth'}))
   mark.target=u;mark.title=u.textContent.slice(0,90);mark.setAttribute('aria-label',mark.title)
   markers.append(mark)
  }
 }
 const y=scroll.getBoundingClientRect().top+scroll.clientHeight/2
 const selected=$('down').hidden?visible.at(-1):visible.findLast(u=>u.getBoundingClientRect().top<=y)||visible[0]
 for(const el of markers.children)el.classList.toggle('current',el.target===selected)
}
new MutationObserver(syncMarkers).observe(messages,{childList:true})
scroll.addEventListener('scroll',()=>requestAnimationFrame(syncMarkers))
const active=()=>busy||waiting||loading
function notice(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,5400)}
function info(title,text){$('info').querySelector('strong').textContent=title;$('infoContent').textContent=text;$('info').showModal()}
function setup(){
 $('status').classList.remove('error');$('disconnect').hidden=!connected&&!reconnecting
 $('status').textContent=connected?host+'  ·  '+(localRoot||cwd)+'\n'+account:'请确认 VPS 已安装并登录 Codex。连接后可选择 Windows 文件夹，在本机执行操作。'
 $('setup').showModal()
}
function state(){
 $('send').replaceChildren(icon(busy?'Square':'ArrowUp'));$('send').classList.toggle('stop',busy)
 $('send').disabled=busy?!turn:waiting||loading||reconnecting||(!input.value.trim()&&!attachments.length)
 input.readOnly=loading||reconnecting||!!preparing||(!connected&&!!resumeAfterLoss)
 $('add').disabled=input.readOnly
 $('send').title=busy?'停止':'发送'
 $('empty').hidden=!!thread||!!messages.childElementCount
 $('project').querySelector('span').textContent=connected?localRoot||cwd:'连接 VPS'
 $('location').querySelector('span').textContent=localRoot?'Windows · '+localRoot.split('\\').pop():'VPS'
 $('location').title=localRoot||cwd||'选择项目'
 $('modelButton').hidden=busy
 $('permission').textContent=permissionName()
 $('permission').title=localRoot?(sandbox==='danger-full-access'?'完全访问 · 可跨目录读写、执行 PowerShell 和读取 VPS 技能说明，无需逐次批准':'文件工具限于项目目录，PowerShell 经批准后可访问项目外'):(sandbox==='danger-full-access'?'完全访问 · 以 SSH 用户权限执行命令，无需逐次批准':'VPS 权限')
 $('permission').classList.toggle('full',sandbox==='danger-full-access')
 $('permission').disabled=active()
 $('composer').classList.toggle('expanded',!!input.value||!!attachments.length||sandbox==='danger-full-access')
 $('user').textContent=connected?host:'连接 VPS'
 $('avatar').textContent=connected?host.slice(0,2).toUpperCase():'V'
 $('disconnect').hidden=!connected&&!reconnecting
 $('title').textContent=threads.find(x=>x.id===thread)?.name||threads.find(x=>x.id===thread)?.preview||'新聊天'
 $('down').hidden=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<130
 document.querySelector('[data-act=back]').disabled=pos===0
 document.querySelector('[data-act=forward]').disabled=pos===historyStack.length-1
 const pulse=$('thinking')
 if(busy||waiting){if(!pulse){const x=el('div','正在处理…','thinking');x.id='thinking';messages.append(x)}}else pulse?.remove()
}
function clear(){
 thread=turn='';busy=waiting=loading=false;tasks=[];items.clear();messages.replaceChildren();$('request').hidden=true;state()
}
let folders=[],lastOpened={},refreshId=0
let preparing=null
const drafts=new Map()
const draftKey=()=>JSON.stringify([scope,localRoot,thread])
function saveDraft(){
 if(!scope)return
 if(input.value||attachments.length)drafts.set(draftKey(),{text:input.value,attachments:attachments.slice()})
 else drafts.delete(draftKey())
}
function restoreDraft(){
 const draft=drafts.get(draftKey())
 input.value=draft?.text||'';attachments=draft?.attachments.slice()||[];preview();resize()
}
function remember(){
 localStorage.setItem('current:'+scope,JSON.stringify({root:localRoot,id:thread}))
 lastOpened[localRoot]=thread
 localStorage.setItem('last:'+scope,JSON.stringify(lastOpened))
}
function permissionName(){
 if(sandbox==='danger-full-access')return '完全访问'
 return localRoot?'逐次批准':sandbox==='workspace-write'?'工作区写入':'只读'
}
async function setAccess(mode){
 if(!connected)return setup()
 if(active())return notice('请先停止当前任务或等待结束')
 const token=epoch
 loading=true;state()
 try{const selected=await api('access',mode);if(token===epoch)sandbox=selected}
 finally{if(token===epoch){loading=false;state()}}
}
function track(id){
 const entry={id,root:localRoot}
 if(historyStack[pos]?.id!==id||historyStack[pos]?.root!==localRoot){historyStack.splice(++pos);historyStack.push(entry)}
 remember();state()
}
async function navigate(offset){
 if(active())return
 const dest=historyStack[pos+offset]
 if(!dest)return
 if(await openThread(dest.id,false,dest.root)){pos+=offset;state()}
}
function list(){
 const area=$('threads'),top=area.scrollTop;area.replaceChildren()
 const q=$('query').value.toLowerCase()
 const arr=threads.filter(t=>(t.name||t.preview||'').toLowerCase().includes(q))
 if(reverse)arr.reverse()
 function row(t,pin){
  const n=btn(t.name||t.preview||'新聊天',()=>openThread(t.id),pin?'MessageCircle':null)
  if(!pin)n.classList.add('chat')
  n.title=[localThreads[t.id]||cwd,t.name||t.preview||''].join('\n');n.classList.toggle('active',thread===t.id)
  n.dataset.thread=t.id
  n.oncontextmenu=e=>{e.preventDefault();pop(n,[[pin?'取消置顶':'置顶',()=>toggle(t.id)],['重命名',()=>rename(t)],['归档',()=>archive(t)]])}
  area.append(n)
 }
 if(showPins)arr.filter(x=>pinned.includes(x.id)).forEach(t=>row(t,true))
 if(connected){
  for(const root of new Set(['',...folders,...Object.values(localThreads)])){
   const rows=arr.filter(x=>(localThreads[x.id]||'')===root&&!pinned.includes(x.id))
   if(q&&!rows.length)continue
   const label=root?root.split('\\').pop():cwd.split('/').filter(Boolean).pop()||'/'
   const group=btn(label,()=>selectProject(root?'saved':'vps',root),'FolderOpen')
   group.className='group';group.classList.toggle('current',root===localRoot)
   group.title=(root?'Windows · ':'VPS · ')+(root||cwd)
   group.append(el('small',root?'Windows':'VPS'))
   area.append(group)
   for(const t of rows)row(t,false)
  }
  if(!arr.length)area.append(el('div','暂无聊天','empty'))
  if(cursor)area.append(btn('加载更多',()=>refresh(true)))
 }
 area.scrollTop=top;state()
}
let cursor=null,scope=''
function toggle(id){if(!connected)return setup();pinned=pinned.includes(id)?pinned.filter(p=>p!==id):[id,...pinned];localStorage.setItem(scope,JSON.stringify(pinned));list()}
async function refresh(more=false){
 const token=epoch,serial=++refreshId
 const wanted=more?60:Math.max(60,threads.length)
 const results=new Map(more?threads.map(t=>[t.id,t]):[])
 const start=results.size
 let next=more?cursor:null
 do{
   const r=await api('thread/list',{limit:60,cwd,modelProviders:[],...(next?{cursor:next}:{})})
   if(token!==epoch||serial!==refreshId)return
   for(const t of r.data)results.set(t.id,t)
   if(next===r.nextCursor)break
   next=r.nextCursor
 }while(next&&results.size-start<wanted)
 if(thread&&!results.has(thread)&&threads.some(t=>t.id===thread))results.set(thread,threads.find(t=>t.id===thread))
 threads=[...results.values()];cursor=next;list()
}
function rename(t){
 info('重命名聊天','')
 const field=el('input');field.value=t.name||t.preview||''
 $('infoContent').append(field,btn('保存',async()=>{if(!field.value.trim())return;await api('thread/name/set',{threadId:t.id,name:field.value.trim()});$('info').close();await refresh()}))
 field.focus();field.select()
}
async function archive(t){
 if(active())return notice('请等待当前任务结束')
 const token=epoch
 await api('thread/archive',{threadId:t.id})
 if(token!==epoch)return
 for(const root in lastOpened)if(lastOpened[root]===t.id)delete lastOpened[root]
 if(thread===t.id)await openThread('')
 if(token!==epoch)return
 localStorage.setItem('last:'+scope,JSON.stringify(lastOpened))
 await refresh()
}
function resetNav(){historyStack=[{id:'',root:''}];sandbox='danger-full-access';pos=0;cursor=null;threads=[];picker.clear();account='';clear();list()}
let reconnecting=false,resumeAfterLoss=null,restoring=null
function disconnectUI(reason){
 if(connected){
  if(!restoring)saveDraft()
  resumeAfterLoss={scope,root:localRoot,id:restoring?.id??thread,uncertain:waiting||busy}
  restoring=null
 }
 preparing?.abort();preparing=null
 $('transfer').hidden=true;$('add').disabled=false;input.readOnly=false
 quota.clear();++epoch;connected=false;picker.clear()
 menu.hidden=true;$('info').close();$('detail').hidden=true
 busy=waiting=loading=false;tasks=[];renderRequest()
 input.value='';attachments=[];preview();scope=''
 $('reconnect').hidden=true;reconnecting=false;state()
 if(!$('setup').open)notice(reason)
}
async function enter(result,automatic=false){
 const cfg=result.profile
 const token=++epoch
 quota.clear();connected=true;reconnecting=false;$('reconnect').hidden=true
 host=cfg.username+'@'+cfg.host;cwd=result.cwd;version=result.version
 scope=JSON.stringify([host,cfg.port,cwd])
 pinned=JSON.parse(localStorage.getItem(scope)||'[]')
 localRoot='';localThreads=result.localThreads||{};folders=result.folders||[]
 lastOpened=JSON.parse(localStorage.getItem('last:'+scope)||'{}')
 const prior=resumeAfterLoss?.scope===scope?resumeAfterLoss:null
 resumeAfterLoss=null
 const previous=prior||JSON.parse(localStorage.getItem('current:'+scope)||'null')
 resetNav();sandbox=result.mode;state()
 $('query').value='';$('filter').hidden=true
 $('setup').close();$('detail').hidden=true
 run(()=>refresh())
 run(()=>picker.load(scope,api))
 run(async()=>{const a=await api('account/read',{refreshToken:false});if(token!==epoch)return
   account=a.account?.type||'使用远端配置'
   if(!a.account&&a.requiresOpenaiAuth)notice('远端尚未登录，请先在 VPS 运行 codex login')
 })
 // Unaddressed text entered before the first connection belongs to a new chat only.
 if(!input.value&&!attachments.length){
  if(previous&&(previous.id||previous.root)&&(!previous.root||folders.includes(previous.root))&&
     (!previous.id||(localThreads[previous.id]||'')===previous.root)){
    try{await openThread(previous.id,true,previous.root,true)}
    catch(e){if(token===epoch)notice('已连接，无法恢复上次聊天 · '+e.message);return}
  }else restoreDraft()
 }else preview()
 if(token!==epoch)return
 notice((automatic?'已重新连接 ':'已连接 ')+host+(prior?.uncertain?' · 上次任务状态请核对，未自动重发':''))
 input.focus()
}
async function connect(e){
 e?.preventDefault()
 if(active())return notice('请先结束当前任务')
 const cfg=Object.fromEntries(new FormData(form));cfg.port=Number(cfg.port);cfg.host=cfg.host.trim();cfg.username=cfg.username.trim();cfg.auto=!!cfg.auto&&!cfg.secret
 cfg.reconnect=form.elements.reconnect.checked
 if(connected)disconnectUI('正在切换连接')
 $('reconnect').hidden=true;reconnecting=false
 $('status').textContent='正在连接 SSH 并启动 Codex…';$('status').classList.remove('error');$('connect').disabled=true
 try{
  const result=await api('connect',cfg);form.elements.secret.value=''
  await enter(result)
 }catch(e){$('status').textContent=e.message;$('status').classList.add('error');if(!$('setup').open)notice(e.message)}
 finally{$('connect').disabled=false}
}
form.onsubmit=connect
$('disconnect').onclick=$('stopRetry').onclick=async()=>{await api('disconnect');$('setup').close()}
$('settings').onclick=setup
async function selectProject(type,saved){
 if(!connected)return setup()
 if(active())return notice('请先结束当前任务')
 await openThread(null,true,saved||'',false,type)
}
function projects(anchor){
 if(!connected)return setup()
 pop(anchor,[['打开 Windows 文件夹…',()=>selectProject('windows')],['VPS 项目',()=>selectProject('vps'),!localRoot],...folders.map(f=>[f,()=>selectProject('saved',f),f===localRoot]),null,['连接设置…',setup]])
}
$('project').onclick=$('location').onclick=e=>projects(e.currentTarget)
$('pick').onclick=async()=>{const p=await api('pick');if(p)form.elements.key.value=p}
const bottom=()=>{scroll.scrollTop=scroll.scrollHeight}
scroll.onscroll=()=>{$('down').hidden=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<130}
$('down').onclick=bottom
function markdown(n,text){
 renderMessage(n,text)
 for(const pre of n.querySelectorAll('pre')){
  const code=pre.querySelector('code');if(!code)continue
  const bar=el('div',null,'codebar')
  bar.append(icon('CodeXml'),el('span',code.className.replace('language-','')||'纯文本'),el('em'),btn('',()=>copy(code.innerText),'Copy'))
  pre.prepend(bar)
 }
 for(const a of n.querySelectorAll('a'))a.onclick=e=>{e.preventDefault();copy(a.href)}
}
async function copy(text){await navigator.clipboard.writeText(text);notice('已复制')}
function update(item,done=false){
 const key=item.id
 if(!key)return
 const sticky=$('down').hidden
 let block=items.get(key)
 if(!block){
  const box=el('div',null,'msg'),body=el('div')
  box.append(body);messages.insertBefore(box,$('thinking'));block={box,body,text:''};items.set(key,block)
 }
 const {box,body}=block
 switch(item.type){
 case 'userMessage':
   box.className='msg user';renderMessage(body,item.content.map(x=>attachmentLabel(x.text||'')||x.path||(x.type==='image'?'[图片]':'')).join('\n'),true);break
 case 'dynamicToolCall':{
   const d=el('details')
   const label=localLabels[item.tool]||item.tool
   const status=item.success===false?'未完成':done?'已完成':'等待执行'
   d.append(el('summary','Windows · '+label+'  ·  '+status),el('pre',[item.arguments?.path||item.arguments?.command,...(item.contentItems||[]).map(x=>x.text)].filter(Boolean).join('\n')))
   body.replaceChildren(d);break
 }
 case 'agentMessage':case 'plan':
   block.text=item.text||block.text;markdown(body,block.text)
   if(done&&!box.querySelector('.copy')){const b=btn('',()=>copy(block.text),'Copy');b.className='copy';box.append(b)}
   break
 default:{
   let details=body.firstChild
   if(!details){details=el('details');details.append(el('summary'),el('pre'));body.append(details)}
   const names={commandExecution:'执行命令',fileChange:'文件改动',reasoning:'思考',webSearch:'网页搜索',mcpToolCall:'调用工具',collabAgentToolCall:'子任务',contextCompaction:'压缩上下文'}
   details.firstChild.textContent=(names[item.type]||item.type)+'  '+(item.command||item.query||item.tool||'').slice(0,90)+(item.exitCode!=null?' · '+item.exitCode:'')
   details.lastChild.textContent=item.aggregatedOutput||item.changes?.map(x=>x.path+'\n'+x.diff).join('\n')||item.summary?.join('\n')||item.command||item.status||''
 }}
 if(sticky)bottom()
}
function event({method:m,params:p}){
 if(m==='account/rateLimits/updated')return quota.update(p)
 if(m==='account/updated')return quota.clear()
 if(!p||p.threadId!==thread)return
 if(m==='turn/started'){busy=true;turn=p.turn.id;state()}
 if(m==='turn/completed'){
  busy=waiting=false;turn='';tasks=[];renderRequest();state()
  if(p.turn.error)messages.append(el('p',p.turn.error.message,'error'))
  if(p.turn.status==='interrupted')notice('已停止')
  run(()=>refresh())
 }
 if(m==='error'){notice(p.error.message)}
 if(m==='item/started'||m==='item/completed')update(p.item,m==='item/completed')
 if(m==='item/agentMessage/delta'||m==='item/plan/delta'){
  const b=items.get(p.itemId)
  update({id:p.itemId,type:'agentMessage',text:(b?.text||'')+p.delta})
 }
 if(m==='item/commandExecution/outputDelta'){
  const pre=items.get(p.itemId)?.body.querySelector('pre');if(pre)pre.append(document.createTextNode(p.delta))
 }
 if(m==='serverRequest/resolved'){tasks=tasks.filter(t=>t.id!==p.requestId);renderRequest()}
}
window.desktop.listen((type,data)=>{
 if(type==='maximized')document.documentElement.classList.toggle('maximized',data)
 else if(type==='closed')disconnectUI(data)
 else if(type==='retry'){
  reconnecting=true;$('reconnect').hidden=false;state()
  $('reconnect').querySelector('span').textContent='SSH 连接中断 · 正在重连（'+data.attempt+'/10）'
 }else if(type==='restored')run(()=>enter(data,true))
 else if(type==='exhausted'){disconnectUI('重连停止 · '+data);setup();$('status').textContent=data}
 else if(type==='event')event(data)
 else if(type==='request'){tasks.push(data);renderRequest()}
 else if(type==='localRequest'){tasks.push({...data,local:true});renderRequest()}
 else if(type==='localDone'||type==='localRunning'){
  tasks=tasks.filter(x=>!x.local||x.id!==data.id);renderRequest()
  if(type==='localRunning'&&$('thinking'))$('thinking').textContent='Windows · '+localLabels[data.tool]+'…'
  if(type==='localDone'&&$('thinking'))$('thinking').textContent='正在处理…'
 }
 else notice(data)
})
function renderRequest(){
 const panel=$('request'),req=tasks[0];panel.replaceChildren();panel.hidden=!req
 if(!req)return
 if(req.local){
  const ps=req.tool==='win_powershell'
  const head=el('div',null,'localTitle')
  head.append(icon(ps?'CodeXml':'FolderOpen'),el('strong','Windows · '+localLabels[req.tool]),el('em'),el('span',host,'root'))
  panel.append(head,el('div',req.root,'root'),el('pre',req.detail,'localCode'))
  if(req.content!=null)panel.append(el('div',req.replace?'替换文件内容':'新建文件'),el('pre',req.content,'localCode'))
  panel.append(el('p',ps?'命令以当前 Windows 用户权限运行，可访问项目外的文件。命令输出将发送给 VPS 和模型。':'仅允许本次操作，结果会发送给 VPS 和模型。','warning'))
  const row=el('div',null,'row')
  const decide=async value=>{
   for(const b of row.querySelectorAll('button'))b.disabled=true
   await api('local/approve',req.id,value)
  }
  const ok=btn('允许一次',()=>decide(true));ok.className='primary';ok.id='acceptLocal'
  row.append(el('em'),btn('拒绝',()=>decide(false)),ok);panel.append(row);panel.scrollTop=0
  return
 }
 const p=req.params,questions=p.questions||[]
 const top=el('div',null,'heading');top.append(icon('MessageCircleQuestion'),el('span',questions.length?'问题':'需要批准'),el('em'),el('span',host));panel.append(top)
 const answer=async v=>{await api('answer',req.id,v);tasks=tasks.filter(t=>t!==req);renderRequest()}
 const row=el('div',null,'row')
 if(!questions.length){
  panel.append(el('p',[p.reason,p.command,p.cwd,p.grantRoot].filter(Boolean).join('\n')||'允许本次文件修改？'))
  const ok=btn('允许一次',()=>answer(true));ok.className='primary';row.append(el('em'),btn('拒绝',()=>answer(false)),ok)
 }else{
  const fields=[]
  for(const q of questions){
   panel.append(el('p',q.question))
   const field=el('input');fields.push(field);field.placeholder='或自行撰写回复'
   if(q.isSecret)field.type='password'
   for(const [i,o] of (q.options||[]).entries()){
    const opt=btn((i+1)+'    '+o.label,()=>{field.value=o.label});opt.title=o.description||'';panel.append(opt)
   }
   panel.append(field)
  }
  row.append(el('em'),btn('跳过',()=>answer({})),btn('发送',()=>answer(Object.fromEntries(questions.map((q,i)=>[q.id,{answers:[fields[i].value]}])))))
 }
 panel.append(row)
}
async function openThread(id,record=true,root=id?localThreads[id]||'':localRoot,initial=false,selectType=''){
 if(active())return notice('请先停止当前任务或等待结束')
 if(!connected)return setup()
 const token=epoch
 loading=true;state()
 try{
  // Resolve the destination before changing the draft key. A cancelled chooser is a no-op.
  let dest
  if(selectType||root!==localRoot){
   dest=await api('project/select',selectType||(root?'saved':'vps'),root)
   if(!dest||token!==epoch)return
   root=dest.root
   if(root&&!folders.includes(root))folders.push(root)
  }
  if(id===null){
   id=lastOpened[root]||''
   if((localThreads[id]||'')!==root)id=''
  }
  if(!id&&!dest){
   dest=await api('project/unbind')
   if(token!==epoch)return
  }
  if(!initial)saveDraft()
  restoring={id}
  input.value='';attachments=[];preview()
  localRoot=root;if(dest)sandbox=dest.mode
  clear();loading=true;state()
  $('detail').hidden=true
  if(id){
   const result=await api('thread/resume',{threadId:id,cwd,sandbox,approvalPolicy:'on-request'})
   if(token!==epoch)return
   const {thread:t,model:m,reasoningEffort,serviceTier}=result
   thread=id;if(!threads.some(x=>x.id===id))threads.unshift(t)
   picker.restore(m,reasoningEffort,serviceTier)
   for(const tr of t.turns||[]){
    for(const item of tr.items||[])update(item,true)
    if(tr.status==='inProgress'){busy=true;turn=tr.id}
   }
  }
  if(record)track(id);else remember()
  list();restoreDraft();bottom();input.focus()
  return true
 }catch(e){
  if(token===epoch&&restoring&&!thread){restoreDraft();list()}
  throw e
 }finally{if(token===epoch){restoring=null;loading=false;state()}}
}
async function send(){
 if(!connected)return setup()
 if(busy&&turn)return api('turn/interrupt',{threadId:thread,turnId:turn})
 if(active()||(!input.value.trim()&&!attachments.length))return
 const text=input.value.trim(),token=epoch
 const batch=attachments.slice()
 waiting=true;state()
 try{
  let parts=[]
  if(batch.length){
   const controller=preparing=new AbortController(),panel=$('transfer')
   panel.hidden=false;input.readOnly=true;$('add').disabled=true
   try{
    parts=await prepareAttachments(batch,localRoot,thread,controller.signal,(label,pct)=>{
     panel.querySelector('span').textContent=label+' · '+pct+'%'
     panel.querySelector('progress').value=pct
    })
    if(controller.signal.aborted||epoch!==token)return
   }catch(e){
    if(controller.signal.aborted)return notice('已取消传输，附件仍保留在草稿中')
    throw e
   }finally{
    if(preparing===controller){preparing=null;panel.hidden=true;input.readOnly=false;$('add').disabled=false}
   }
  }
  if(text)parts.unshift({type:'text',text,text_elements:[]})
  const settings=picker.params(true)
  if(!thread){
    const r=await api('thread/start',{cwd,sandbox,approvalPolicy:'on-request',...picker.params(false)})
    if(token!==epoch)return
    if(localRoot)localThreads[r.thread.id]=localRoot
    drafts.delete(draftKey());thread=r.thread.id;threads.unshift({...r.thread,preview:text||batch[0]?.name||'附件'});track(thread);list()
  }
  const r=await api('turn/start',{threadId:thread,input:parts,...settings})
  if(token!==epoch)return
  if(waiting&&r.turn.status==='inProgress'){turn=r.turn.id;busy=true}
  drafts.delete(draftKey());if(input.value.trim()===text)input.value='';attachments=attachments.filter(f=>!batch.includes(f));preview();resize();bottom()
 }finally{if(token===epoch){waiting=false;state()}}
}
function resize(){state();input.style.height='auto';input.style.height=input.scrollHeight+'px'}
window.addEventListener('resize',resize)
input.oninput=resize
input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!busy)run(send)}}
$('send').onclick=()=>run(send)
$('add').onclick=()=>$('file').click()
$('cancelTransfer').onclick=()=>preparing?.abort()
function preview(){
 renderAttachments(attachments,localRoot,i=>{if(!waiting&&!loading){attachments.splice(i,1);preview()}})
 state()
}
function attach(files){
 if(!connected&&resumeAfterLoss)return setup()
 if(reconnecting||waiting||loading)return notice('请等待当前发送或切换完成后再添加附件')
 for(const f of files)attachments.push(f)
 preview();input.focus()
}
$('file').onchange=e=>{attach(e.target.files);e.target.value=''}
input.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();attach(e.clipboardData.files)}}
document.ondragover=e=>{
 e.preventDefault()
 if(e.dataTransfer.types.includes('Files'))$('composer').classList.add('dragging')
}
document.ondragleave=e=>{if(!e.relatedTarget)$('composer').classList.remove('dragging')}
document.ondrop=e=>{
 e.preventDefault();$('composer').classList.remove('dragging')
 const files=[...e.dataTransfer.items].filter(x=>x.kind==='file')
 if(files.some(x=>x.webkitGetAsEntry?.()?.isDirectory))notice('文件夹请先压缩后再添加')
 attach(files.length?files.filter(x=>!x.webkitGetAsEntry?.()?.isDirectory).map(x=>x.getAsFile()).filter(Boolean):e.dataTransfer.files)
}
$('mic').onclick=()=>notice('使用 Windows 语音输入可将文字填入输入框（Win + H）')
function pop(anchor,entries){
 menu.replaceChildren()
 for(const pair of entries){
  if(!pair){menu.append(el('hr'));continue}
  const [name,fn,check]=pair
  const opt=btn(name,()=>{menu.hidden=true;return fn()},check?'Check':null)
  menu.append(opt)
 }
 menu.hidden=false
 const r=anchor.getBoundingClientRect()
 menu.style.left=Math.max(6,Math.min(innerWidth-menu.offsetWidth-8,r.left))+'px'
 menu.style.top=Math.max(4,r.bottom+menu.offsetHeight+8>innerHeight?r.top-menu.offsetHeight-5:r.bottom+4)+'px'
}
function details(outline){
 const d=$('detail');d.hidden=!d.hidden&&d.dataset.mode===String(outline);d.dataset.mode=String(outline)
 d.replaceChildren()
 if(outline){
  d.append(el('strong','消息列表'))
  for(const n of messages.querySelectorAll('.user'))d.append(btn(n.innerText.slice(0,90),()=>n.scrollIntoView()))
 }else d.textContent=connected?['会话详情',host,localRoot||cwd,picker.name||'默认模型',permissionName(),version,thread].join('\n\n'):'尚未连接 VPS'
}
function download(){
 const a=el('a');a.href=URL.createObjectURL(new Blob([messages.innerText],{type:'text/plain;charset=utf-8'}));a.download='Codex.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
const act={
 sidebar:()=>{document.querySelector('aside').hidden=!document.querySelector('aside').hidden},
 back:()=>navigate(-1),
 forward:()=>navigate(1),
 new:()=>openThread(''),
 search:()=>{$('filter').hidden=!$('filter').hidden;$('query').value='';list();$('query').focus()},
 pins:()=>{showPins=!showPins;list()},
 export:download,detail:()=>details(false),outline:()=>details(true),
 review:()=>{if(input.readOnly)return;input.value='请审查当前项目中尚未提交的改动，按严重程度列出问题、文件和行号。请勿修改文件。';resize();input.focus()},
 dot:()=>info('dot','当前版本尚未接入 dot。'),
 library:()=>info('资料空间','远程客户端暂未接入资料空间。'),
 plugins:()=>info('插件','使用 VPS 上已配置的 Codex 工具。此版本暂不提供插件市场。')
}
function dropdown(k,anchor){
 const t=threads.find(t=>t.id===thread)
 const opts={
  文件:[['新聊天',act.new],['打开 Windows 文件夹…',()=>selectProject('windows')],['连接到 VPS…',setup],['导出聊天',download],null,['退出',()=>api('win','close')]],
  Codex:[['连接与设置',setup],['新聊天',act.new],['刷新聊天',()=>connected?refresh():setup()]],
  编辑:['撤销','重做','剪切','复制','粘贴','全选'].map((x,i)=>[x,()=>{input.focus();if(i===4)return navigator.clipboard.readText().then(v=>document.execCommand('insertText',false,v));document.execCommand(['undo','redo','cut','copy','','selectAll'][i])}]),
  视图:[['切换侧边栏',act.sidebar],['消息列表',act.outline],['会话详情',act.detail],['滚动至最新',bottom]],
  帮助:[['快捷键',()=>info('快捷键','Ctrl + N　新聊天\nCtrl + B　侧边栏\nCtrl + K　搜索聊天\nCtrl + ,　连接设置\nEnter　发送\nShift + Enter　换行')],['关于',()=>info('Codex Portable','0.2.6  ·  Windows x64\n独立开发的远程客户端。支持 VPS 和 Windows 项目。')]],
  更多:[['连接与设置',setup],['添加文件',()=>$('file').click()],['刷新聊天',()=>connected?refresh():setup()]],
  排序:[['最近更新',()=>{reverse=false;list()},!reverse],['较早更新',()=>{reverse=true;list()},reverse]],
  对话:t?[[pinned.includes(thread)?'取消置顶':'置顶',()=>toggle(thread)],['重命名',()=>rename(t)],['归档',()=>archive(t)],['会话详情',act.detail]]:[['新聊天',act.new],['连接 VPS',setup]],
  权限:[['read-only',localRoot?'逐次批准':'只读'],...(localRoot?[]:[['workspace-write','工作区写入']]),['danger-full-access','完全访问']].map(([s,x])=>[x,()=>setAccess(s),sandbox===s])
 }
 pop(anchor,opts[k])
}
$('query').oninput=list
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))menu.hidden=true})
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.dataset.win)api('win',b.dataset.win)
 if(b.hasAttribute('data-dismiss'))b.closest('dialog').close()
 if(b.dataset.act)run(act[b.dataset.act])
 if(b.dataset.menu)dropdown(b.dataset.menu,b)
})
window.onkeydown=e=>{
 if(e.key==='Escape')menu.hidden=true
 if(document.querySelector('dialog[open]'))return
 const fn={n:act.new,b:act.sidebar,k:act.search,',':setup}[e.key]
 if(e.ctrlKey&&fn){e.preventDefault();run(fn)}
}
list();state();window.readyUI=true
run(async()=>{
 const profile=await api('profile')
 if(profile){for(const [k,v] of Object.entries(profile))if(form.elements[k]){if(k==='auto'||k==='reconnect')form.elements[k].checked=v;else form.elements[k].value=v}
 if(profile.auto&&profile.key)await connect()
 }
})

