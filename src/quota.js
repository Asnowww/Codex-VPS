import {createElement,RefreshCw} from 'lucide'

const node=(tag,cls,text)=>{
 const n=document.createElement(tag)
 n.className=cls
 if(text!=null)n.textContent=text
 return n
}
function duration(minutes,index){
 if(!Number.isFinite(minutes)||minutes<=0)return index?'次要额度':'主要额度'
 if(minutes%1440===0)return minutes/1440+' 天'
 if(minutes%60===0)return minutes/60+' 小时'
 return minutes+' 分钟'
}
function resetTime(seconds){
 if(!Number.isFinite(seconds)||seconds<=0)return ''
 const d=new Date(seconds*1000)
 if(!Number.isFinite(d.getTime()))return ''
 const time=d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
 return (d.toDateString()===new Date().toDateString()?'今天':(d.getMonth()+1)+'月'+d.getDate()+'日')+' '+time+' 重置'
}
function windowRow(w,index){
 const row=node('div','quotaWindow')
 const label=duration(w.windowDurationMins,index)
 const pct=Math.max(0,Math.min(100,Math.round((100-w.usedPercent)*10)/10))
 const line=node('div','quotaLine')
 line.append(node('span','',label),node('strong','',pct+'%'))
 const bar=node('progress','quotaBar')
 bar.max=100;bar.value=pct
 bar.setAttribute('aria-label',label+'剩余额度')
 if(pct<=10)bar.classList.add('low')
 row.append(line,bar)
 const reset=resetTime(w.resetsAt)
 if(reset)row.append(node('div','quotaMuted',reset))
 return row
}
function groupRows(bucket,showName){
 const group=node('div','quotaGroup')
 const windows=[bucket.primary,bucket.secondary].map((w,i)=>({w,i}))
  .filter(({w})=>Number.isFinite(w?.usedPercent))
  .sort((a,b)=>(a.w.windowDurationMins??Infinity)-(b.w.windowDurationMins??Infinity))
 if(showName&&windows.length)group.append(node('strong','quotaName',bucket.limitName||bucket.limitId||'Codex'))
 for(const {w,i} of windows)group.append(windowRow(w,i))
 return group
}
export function quotaControl(api,isConnected,setup){
 const trigger=document.getElementById('quotaButton'),popup=document.getElementById('quotaPopup')
 const head=node('div','quotaHead'),plan=node('span','quotaPlan'),body=node('div','quotaBody')
 const reload=node('button','quotaReload')
 reload.title='刷新额度';reload.setAttribute('aria-label',reload.title);reload.append(createElement(RefreshCw))
 head.append(node('strong','','剩余额度'),plan,node('em',''),reload)
 popup.append(head,body)
 let updates=[],generation=0,buckets=new Map(),available=null,loading=false,warning=''
 function position(){
  if(popup.hidden)return
  const r=trigger.getBoundingClientRect()
  popup.style.left=Math.max(8,Math.min(r.left,innerWidth-popup.offsetWidth-8))+'px'
  popup.style.top=r.bottom+5+'px'
 }
 function hide(){
  popup.hidden=true;trigger.setAttribute('aria-expanded','false')
 }
 function clear(){
  generation++;updates=[];buckets.clear();available=null;warning='';loading=false
  plan.textContent='';body.replaceChildren();hide()
 }
 function paint(){
  if(popup.hidden)return
  reload.disabled=loading
  popup.setAttribute('aria-busy',String(loading))
  body.replaceChildren()
  const list=[...buckets.values()].sort((a,b)=>Number(b.limitId==='codex')-Number(a.limitId==='codex'))
  const type=list.find(b=>b.planType)?.planType
  plan.textContent=typeof type==='string'&&type!=='unknown'?type.replaceAll('_',' '):''
  for(const b of list){
   const group=groupRows(b,list.length>1||b.limitId!=='codex')
   if(group.childElementCount)body.append(group)
  }
  if(!body.childElementCount&&!warning)body.append(node('div','quotaMuted',loading?'正在获取额度…':'当前账号未返回用量窗口。'))
  const credits=list.find(b=>b.credits?.unlimited||b.credits?.hasCredits||b.credits?.balance!=null)?.credits
  const balance=credits?.unlimited?'不限量':credits?.balance
  for(const [label,value] of [['剩余点数',balance],['可用重置次数',available]]){
   if(value==null||value==='')continue
   const line=node('div','quotaLine quotaExtra')
   line.append(node('span','',label),node('strong','',value));body.append(line)
  }
  if(warning)body.append(node('div','quotaMuted',warning))
  position()
 }
 function apply(data,replace){
  if(replace){buckets.clear();available=null}
  const put=(b,id)=>{
   if(!b||typeof b!=='object')return
   const key=b.limitId||id||'codex'
   buckets.set(key,{...buckets.get(key),...b,limitId:key})
  }
  put(data?.rateLimits)
  for(const [id,b] of Object.entries(data?.rateLimitsByLimitId||{}))put(b,id)
  if(data&&'rateLimitResetCredits' in data)available=data.rateLimitResetCredits?.availableCount
 }
 async function refresh(){
  if(loading||!isConnected())return
  const token=++generation
  loading=true;updates=[];warning='';paint()
  try{
   const data=await api('account/rateLimits/read')
   if(token!==generation)return
   apply(data,true)
   for(const event of updates)apply(event,false)
  }catch(e){
   if(token!==generation)return
   const reason=String(e.message)
   warning=/not supported|unknown method|method not found|invalid request/i.test(reason)
    ?'当前 VPS 的 Codex 不支持额度查询，请更新远端 CLI。'
    :/api.?key|chatgpt|login|auth|401/i.test(reason)
    ?'请确认 VPS 上的 Codex 已使用 ChatGPT 账号登录。API 密钥可能不提供订阅额度。'
    :'暂时无法获取额度，请检查 VPS 连接后刷新。'
   if(buckets.size)warning='显示上次获取的数据。'+warning
  }finally{
   if(token===generation){loading=false;updates=[];paint()}
  }
 }
 trigger.onclick=()=>{
  if(!isConnected())return setup()
  if(!popup.hidden)return hide()
  popup.hidden=false;trigger.setAttribute('aria-expanded','true')
  paint();refresh()
 }
 reload.onclick=refresh
 document.addEventListener('pointerdown',e=>{if(!popup.contains(e.target)&&!trigger.contains(e.target))hide()})
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!popup.hidden){hide();trigger.focus()}})
 window.addEventListener('resize',position)
 return {clear,update(data){
  if(!isConnected()||!data?.rateLimits&&!data?.rateLimitsByLimitId)return
  if(loading)updates.push(data)
  apply(data,false);warning='';paint()
 }}
}
