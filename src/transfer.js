'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {randomUUID}=require('node:crypto')
const {promisify}=require('node:util')

function nameFor(name){
 const clean=String(name).replace(/[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').replace(/[. ]+$/,'')
 if(!clean||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(clean))return 'attachment-'+(clean||'file')
 if(Buffer.byteLength(clean)<=245)return clean
 return Array.from(clean).slice(0,50).join('')+'-'+Array.from(clean).slice(-10).join('')
}
class Transfer{
 constructor(remote,meta){
  this.remote=remote
  this.id=randomUUID()
  this.local=!!remote.local.root
  this.size=meta.size
  if(!Number.isSafeInteger(this.size)||this.size<0)throw Error('无效的文件大小')
  this.name=nameFor(meta.name)
  this.offset=0
 }
 check(){
  if(this.remote.closed||this.remote.transfer!==this)throw Error('附件传输已取消')
 }
 async open(){
  this.check()
  if(this.local){
   this.dir=await fs.mkdtemp(path.join(os.tmpdir(),'codex-attachment-'))
   this.file=path.join(this.dir,this.name)
   this.handle=await fs.open(this.file,'wx',0o600)
  }else{
   const s=await promisify(this.remote.client.sftp.bind(this.remote.client))()
   this.sftp=s
   s.on('error',()=>{})
   this.call=(method,...args)=>promisify(s[method].bind(s))(...args)
   this.check()
   const dir=path.posix.join(this.remote.cwd,'.codex-attachments-'+this.id)
   await this.call('mkdir',dir,{mode:0o700})
   this.dir=dir
   this.file=path.posix.join(dir,this.name)
   this.handle=await this.call('open',this.file,'wx',0o600)
  }
  this.check()
  return this.id
 }
 async append(bytes){
  this.check()
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>1024*1024||this.offset+bytes.length>this.size)throw Error('附件分块大小异常')
  const data=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.length)
  if(this.local){
   let n=0
   while(n<data.length){
    const {bytesWritten}=await this.handle.write(data,n,data.length-n,this.offset+n)
    if(!bytesWritten)throw Error('无法写入临时文件')
    n+=bytesWritten
   }
  }else{
   // Keep at most one MiB in flight and pipeline writes across high-latency SSH links.
   const jobs=[]
   for(let n=0;n<data.length;n+=32768)jobs.push(this.call('write',this.handle,data,n,Math.min(32768,data.length-n),this.offset+n))
   await Promise.all(jobs)
  }
  this.check()
  this.offset+=data.length
 }
 async finish(){
  this.check()
  if(this.offset!==this.size)throw Error('附件未完整传输')
  if(this.local)await this.handle.close()
  else await this.call('close',this.handle)
  this.handle=null
  const stat=this.local?await fs.stat(this.file):await this.call('stat',this.file)
  if(stat.size!==this.size)throw Error('附件大小校验失败')
  this.check()
  this.sftp?.end()
  return this.file
 }
 async cleanup(){
  try{
   if(this.handle){
    if(this.local)await this.handle.close().catch(()=>{})
    else await this.call('close',this.handle).catch(()=>{})
   }
   if(this.file){
    if(this.local)await fs.unlink(this.file).catch(()=>{})
    else await this.call('unlink',this.file).catch(()=>{})
   }
   if(this.dir){
    if(this.local)await fs.rmdir(this.dir).catch(()=>{})
    else await this.call('rmdir',this.dir).catch(()=>{})
   }
  }finally{this.sftp?.end()}
 }
}
function cancelTransfer(remote){
 const t=remote.transfer
 if(!t)return
 remote.transfer=null
 if(!t.running)t.cleanup().catch(()=>{})
}
async function transfer(remote,op,a,b){
 if(!remote||remote.closed)throw Error('请先连接 VPS')
 if(op==='file/begin'){
  if(remote.transfer)throw Error('正在传输其他附件')
  if(a.root!==remote.local.root||a.thread!==remote.currentThread)throw Error('附件目标会话已切换')
  remote.transfer=new Transfer(remote,a)
 }
 const t=remote.transfer
 if(!t||op!=='file/begin'&&t.id!==a)throw Error('附件传输已失效')
 if(op==='file/cancel')return cancelTransfer(remote)
 if(t.running)throw Error('上一分块尚未完成')
 t.running=true
 try{
  if(op==='file/begin')return await t.open()
  if(op==='file/chunk')return await t.append(b)
  if(op!=='file/end')throw Error('未知附件操作')
  const result=await t.finish()
  remote.transfer=null
  return result
 }catch(e){
  if(remote.transfer===t)remote.transfer=null
  t.cleanup().catch(()=>{})
  throw Error((t.local?'本机附件保存失败':'VPS 附件上传失败，请检查 SFTP、目录权限和空间')+' · '+e.message)
 }finally{t.running=false}
}
module.exports={transfer,cancelTransfer}
