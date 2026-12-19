import {createElement,File,FileText,FileArchive,FileVideo,FileAudio,Image,Sheet,X} from 'lucide'
const api=window.desktop.invoke
const MB=1024*1024
function readable(n){
 const units=['B','KB','MB','GB','TB','PB']
 let i=0
 while(n>=1024&&i<units.length-1){n/=1024;i++}
 return (i?n.toFixed(1):n)+' '+units[i]
}
function fileIcon(f){
 if(f.type.startsWith('image/'))return Image
 if(f.type.startsWith('video/'))return FileVideo
 if(f.type.startsWith('audio/'))return FileAudio
 if(/\.(xlsx?|csv|ods)$/i.test(f.name))return Sheet
 if(/\.(zip|rar|7z|tar|gz)$/i.test(f.name))return FileArchive
 return /\.(pdf|docx?|txt|md|json|py|js|log)$/i.test(f.name)?FileText:File
}
function layout(files,root){
 // Bound only the inline model payload. All other files keep their original bytes.
 let budget=8*MB
 return files.map(f=>{
  const inline=f.size>0&&f.size<=budget&&/^image\/(png|jpeg|webp)$/.test(f.type)
  if(inline)budget-=f.size
  const path=!inline&&root?window.desktop.filePath(f):''
  const action=inline?'图片直发':path?'本机引用':root?'临时保存':'上传至 VPS'
  return {f,path,inline,action}
 })
}
const previewable=f=>f.size>0&&f.size<=32*MB&&/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(f.type)
const urls=[]
export function renderAttachments(files,root,remove){
 while(urls.length)URL.revokeObjectURL(urls.pop())
 const box=document.getElementById('attachments')
 box.replaceChildren();box.hidden=!files.length
 for(const [index,{f,path,inline,action}] of layout(files,root).entries()){
  const card=document.createElement('div')
  card.className='attachment'
  card.title=(path||f.name)+' · '+action
  if(previewable(f)){
   const img=document.createElement('img')
   img.loading='lazy';img.decoding='async';img.alt='';img.src=URL.createObjectURL(f);urls.push(img.src)
   img.onerror=()=>img.replaceWith(createElement(fileIcon(f)))
   card.append(img)
  }else card.append(createElement(fileIcon(f)))
  const info=document.createElement('div'),name=document.createElement('div'),detail=document.createElement('small')
  name.textContent=f.name;detail.textContent=readable(f.size)+' · '+action
  info.append(name,detail)
  const del=document.createElement('button')
  del.type='button';del.title='移除 '+f.name;del.setAttribute('aria-label',del.title)
  del.append(createElement(X));del.onclick=()=>remove(index)
  card.append(info,del);box.append(card)
 }
}
function dataURL(blob){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result)
  reader.onerror=()=>reject(Error('无法读取图片，请重新添加'))
  reader.readAsDataURL(blob)
 })
}
async function thumbnail(f){
 let bitmap
 try{
  bitmap=await createImageBitmap(f)
  const scale=Math.min(1,1536/Math.max(bitmap.width,bitmap.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(bitmap.width*scale))
  canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/jpeg',.85)
 }catch{return null}
 finally{bitmap?.close()}
}
export function attachmentLabel(text){
 const match=/^(Windows 本机附件|VPS 附件)（[^\n]+）\n/.exec(text)
 if(!match)return text
 try{
  return text.slice(match[0].length).split('\n').map(line=>{
   const {name,bytes,path}=JSON.parse(line)
   if(typeof name!=='string'||!Number.isSafeInteger(bytes)||typeof path!=='string')throw Error()
   return '📎 '+name+'  ·  '+readable(bytes)+'  ·  '+(match[1]==='VPS 附件'?'VPS':'本机')
  }).join('\n')
 }catch{return text}
}
async function copyFile(f,root,thread,signal,progress){
 const id=await api('file/begin',{name:f.name,size:f.size,root,thread})
 const cancel=()=>api('file/cancel',id).catch(()=>{})
 signal.addEventListener('abort',cancel,{once:true})
 try{
  for(let offset=0;offset<f.size;offset+=MB){
   signal.throwIfAborted()
   const chunk=new Uint8Array(await f.slice(offset,offset+MB).arrayBuffer())
   signal.throwIfAborted()
   await api('file/chunk',id,chunk)
   progress(Math.floor((offset+chunk.length)/f.size*100))
  }
  signal.throwIfAborted()
  return await api('file/end',id)
 }catch(e){await cancel();throw e}
 finally{signal.removeEventListener('abort',cancel)}
}
export async function prepareAttachments(files,root,thread,signal,progress){
 const parts=[],refs=[]
 let previewBudget=3*MB
 for(const [i,{f,path,inline,action}] of layout(files,root).entries()){
  signal.throwIfAborted()
  const update=pct=>progress((i+1)+'/'+files.length+' · '+action+' · '+f.name,pct)
  update(0)
  if(inline){
   parts.push({type:'image',url:await dataURL(f)})
  }else{
   const location=path||await copyFile(f,root,thread,signal,update)
   signal.throwIfAborted()
   const ref={name:f.name,bytes:f.size,path:location}
   if(previewable(f)&&previewBudget>0){
    const url=await thumbnail(f)
    if(url&&url.length<=previewBudget){
     previewBudget-=url.length
     parts.push({type:'image',url})
     ref.preview='缩略图'
    }
   }
   refs.push(ref)
  }
 }
 if(refs.length){
  const header=root?'Windows 本机附件（用 Windows 工具按需读取，大文件请分段处理）':'VPS 附件（已上传，按需读取，大文件请分段处理）'
  parts.push({type:'text',text:header+'\n'+refs.map(x=>JSON.stringify(x)).join('\n'),text_elements:[]})
 }
 return parts
}
