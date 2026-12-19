import {createElement,Zap,RotateCcw,ChevronRight,Check} from 'lucide'
const labels={none:'无',minimal:'最低',low:'低',medium:'中',high:'高',xhigh:'超高',max:'极高'}
function label(value){return labels[value]||value||'默认'}
const $=id=>document.getElementById(id)
function make(tag,className,text=''){
 const node=document.createElement(tag);node.className=className;node.textContent=text;return node
}
export function modelControl(onConnect){
 const trigger=$('modelButton'),popup=$('modelPopup'),chooser=$('modelChoice'),range=$('intensity'),scale=$('scale'),speed=$('speed')
 const tiers=()=>[...(selected()?.serviceTiers||[]).map(t=>t.id),...(selected()?.additionalSpeedTiers||[])]
 const selected=()=>catalog.find(m=>m.model===model)
 let catalog=[],model='',effort='',fast=false,steps=[],key='',revision=0
 function init(){
  const button=(where,i)=>where.append(createElement(i))
  button(speed,Zap);button($('restoreModel'),RotateCcw)
  trigger.onclick=()=>{
   if(!key)return onConnect()
   if(!popup.hidden){hide();return}
   popup.hidden=false;chooser.hidden=true;paint();position()
  }
  $('modelTitle').onclick=()=>{
   chooser.hidden=!chooser.hidden
   if(chooser.hidden)return
   chooser.replaceChildren()
   for(const m of catalog){
    const b=make('button','modelRow')
    b.append(make('span','',m.displayName||m.model))
    b.title=m.description||m.model
    if(model===m.model)b.append(createElement(Check))
    b.onclick=()=>{model=m.model;effort='';fast=false;chooser.hidden=true;paint();remember()}
    chooser.append(b)
   }
   if(!catalog.length)chooser.append(make('div','unavailable','VPS 未返回可选模型，使用远端默认值'))
   position()
  }
  range.oninput=()=>{effort=steps[Number(range.value)];paint();remember()}
  speed.onclick=()=>{fast=!fast;paint();remember()}
  $('restoreModel').onclick=()=>{defaults();paint();remember()}
  document.addEventListener('pointerdown',e=>{if(!popup.contains(e.target)&&!trigger.contains(e.target))hide()})
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!chooser.hidden)chooser.hidden=true;else hide()}})
  window.addEventListener('resize',position)
 }
 function hide(){popup.hidden=chooser.hidden=true}
 function position(){
  if(popup.hidden)return
  const r=trigger.getBoundingClientRect()
  popup.style.right=Math.max(8,innerWidth-r.right)+'px'
  popup.style.bottom=innerHeight-r.top+6+'px'
  chooser.style.maxHeight=Math.max(120,r.top-56)+'px'
  chooser.classList.toggle('chooserLeft',r.right+246>innerWidth)
 }
 function defaults(){
  model=catalog.find(m=>m.isDefault)?.model||catalog[0]?.model||''
  effort='';fast=false
 }
 function remember(){
  if(key)localStorage.setItem(key,JSON.stringify({model,effort,fast}))
 }
 function paint(){
  const m=selected(),name=m?.displayName||model||'默认模型'
  steps=[...new Set((m?.supportedReasoningEfforts||[]).map(x=>x.reasoningEffort))]
  if(!steps.includes(effort))effort=steps.includes(m?.defaultReasoningEffort)?m.defaultReasoningEffort:(steps[0]||'')
  const ix=Math.max(0,steps.indexOf(effort)),pct=steps.length>1?ix/(steps.length-1)*100:50
  const hasFast=tiers().some(t=>['fast','priority'].includes(t))
  if(!hasFast)fast=false
  trigger.replaceChildren()
  if(fast)trigger.append(createElement(Zap))
  trigger.append(make('span','modelName',name))
  if(effort)trigger.append(make('span','effortTag',label(effort)))
  trigger.title=name+' · 思考强度 '+label(effort)
  $('strength').textContent=label(effort)
  $('modelTitle').replaceChildren(make('span','',name),createElement(ChevronRight))
  speed.disabled=!hasFast;speed.classList.toggle('selected',fast);speed.setAttribute('aria-pressed',String(fast))
  speed.title=hasFast?'快速模式':'此模型未提供快速模式'
  range.max=Math.max(1,steps.length-1);range.value=ix;range.disabled=steps.length<2
  range.setAttribute('aria-valuetext',label(effort))
  range.title=m?.supportedReasoningEfforts?.find(x=>x.reasoningEffort===effort)?.description||label(effort)
  scale.style.setProperty('--pct',pct+'%')
  scale.classList.toggle('single',range.disabled)
  $('ticks').replaceChildren(...steps.map((s,i)=>make('i',i<ix?'on':'')))
 }
 init();paint()
 return {
  clear(){revision++;catalog=[];key='';defaults();hide();paint()},
  async load(scope,api){
   const rev=++revision
   key='model-v2:'+scope
   let next=null,data=[]
   do{
    const res=await api('model/list',{...(next?{cursor:next}:{})})
    if(rev!==revision)return
    data.push(...res.data);next=res.nextCursor
   }while(next&&data.length<500)
   catalog=data.filter(m=>!m.hidden&&m.model)
   const pref=JSON.parse(localStorage.getItem(key)||'null')
   if(!model){
    defaults()
    if(catalog.some(m=>m.model===pref?.model)){model=pref.model;effort=pref.effort;fast=pref.fast===true}
   }
   paint()
  },
  restore(m,e,t){model=m||'';effort=e||'';fast=t==='fast'||t==='priority';paint()},
  get name(){return model},
  params(forTurn){
   const service=tiers().find(t=>t==='fast'||t==='priority')
   return {...(model?{model}:{}),...(forTurn&&effort?{effort}:{}),...(service?{serviceTier:fast?service:null}:{})}
  }
 }
}
