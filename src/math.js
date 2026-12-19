import {Marked} from 'marked'
import sanitize from 'dompurify'
import katex from 'katex'

// Recognize math before Markdown consumes backslash escapes. Code spans and
// fenced blocks stay in Marked's own tokenizers.
function token(raw,tex,display){
 if(tex.trim())return {type:display?'displayMath':'inlineMath',raw,tex:tex.trim(),display}
}
function bracketBlock(src){
 const m=/^ {0,3}\[[ \t]*\n([\s\S]+?)\n {0,3}\][ \t]*(?:\n|$)/.exec(src)
 if(!m||/^\s*(?:~~~|\x60\x60\x60)/m.test(m[1]))return
 // Recover stripped delimiters only for a standalone, formula-like block.
 if(!/\\[a-zA-Z]+|[=<>].*[\^_+\-*/]|[\^_].*=/.test(m[1]))return
 return token(m[0],m[1],true)
}
function mathAt(src){
 if(src.startsWith('\\[')||src.startsWith('\\(')){
  const display=src[1]==='['
  const end=src.indexOf(display?'\\]':'\\)',2)
  if(end>2)return token(src.slice(0,end+2),src.slice(2,end),display)
 }else if(src.startsWith('$$')){
  const end=src.indexOf('$$',2)
  if(end>2)return token(src.slice(0,end+2),src.slice(2,end),true)
 }else if(src[0]==='$'){
  const match=/^\$(?![\s$])((?:\\[^\n]|[^$\\\n\x60])+?)\$(?![\d$])/.exec(src)
  if(match&&!/\s$/.test(match[1])&&!/^\d+(?:[.,]\d+)?(?:[，。；、]|\s+[a-zA-Z\u4e00-\u9fff])/.test(match[1]))return token(match[0],match[1],false)
 }
}
const allowed={
 ALLOWED_TAGS:['p','pre','code','li','ul','ol','b','i','a','h1','h2','h3','h4','h5','em','strong','table','thead','tbody','th','td','tr','del','blockquote','br','hr','sup','sub','span'],
 ALLOWED_ATTR:['class','href'],ALLOW_DATA_ATTR:false
}
const cache=new WeakMap()
export function renderMessage(node,text,user=false){
 const formulas=[]
 const prefix='formula-'+crypto.randomUUID()+'-'
 const renderer=t=>{
  const i=formulas.push(t)-1
  return '<span class="'+prefix+i+'"></span>'
 }
 const md=new Marked({breaks:true,extensions:[
  {name:'displayMath',level:'block',start(src){
   const match=/\n {0,3}\[[ \t]*\n/.exec(src)
   if(match)return match.index+1
  },tokenizer:bracketBlock,renderer},
  {name:'inlineMath',level:'inline',start(src){
   const i=src.search(/\\[([]|\$/)
   if(i>=0)return i
  },tokenizer:mathAt,renderer}
 ]})
 const html=md.parse(text)
 if(user&&!formulas.length){node.textContent=text;return}
 node.innerHTML=sanitize.sanitize(html,allowed)
 if(!formulas.length)return
 const old=cache.get(node),next=new Map()
 // Only replace our own placeholders after sanitization. No untrusted HTML
 // is added to the allowlist for KaTeX's generated MathML or SVG.
 for(const slot of node.querySelectorAll('span[class^="'+prefix+'"]')){
  const t=formulas[Number(slot.className.slice(prefix.length))]
  if(!t)continue
  const key=(t.display?'block:':'inline:')+t.tex
  const previous=old?.get(key)||next.get(key)
  if(previous){const clone=previous.cloneNode(true);slot.replaceWith(clone);next.set(key,clone);continue}
  slot.className=t.display?'mathBlock':'mathInline'
  try{
   katex.render(t.tex,slot,{displayMode:t.display,throwOnError:true,trust:false,strict:'ignore',maxSize:30,maxExpand:1000})
   next.set(key,slot)
  }catch{
   slot.className='mathSource'
   slot.textContent=t.raw
  }
 }
 cache.set(node,next)
}
