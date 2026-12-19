'use strict'
const {Client}=require('ssh2')
const {cancelTransfer}=require('./transfer')
const {createHash}=require('node:crypto')
const fs=require('node:fs')
const {StringDecoder}=require('node:string_decoder')
const {WindowsProject,tools,instructions}=require('./windows')
const quote=x=>"'"+x.replaceAll("'","'\\''")+"'"
function command(c){
  const dir=c.cwd.trim()
  if(dir && !dir.startsWith('/') && dir!=='~')throw Error('请输入 VPS 绝对目录，例如 /home/dev/project')
  if(c.binary && !c.binary.startsWith('/'))throw Error('请填写 codex 可执行文件的绝对路径，或留空')
  if(/[\r\n\0]/.test(dir+c.binary))throw Error('路径含非法字符')
  const sh=[
    'export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:$HOME/.cargo/bin:/usr/local/bin:$PATH"',
    'cd '+(dir && dir!=='~'?quote(dir):'"$HOME"')+' || exit 21',
    'printf "CP_DIR=%s\\n" "$PWD"',
    c.binary?'bin='+quote(c.binary):'bin=$(command -v codex) || { echo "Codex not found in login PATH" >&2; exit 22; }',
    'exec "$bin" app-server'
  ].join('\n')
  return 'exec "$SHELL" -lc '+quote(sh)
}
class Remote {
  constructor(emit,verify){
    this.emit=emit;this.verify=verify;this.seq=0;this.pending=new Map();this.requests=new Map()
    this.local=new WindowsProject(emit,(file,signal)=>this.readSkill(file,signal))
    this.mode='danger-full-access';this.currentThread=''
  }
  close(reason='连接已关闭'){
    if(this.closed)return
    this.closed=true
    this.select('')
    this.openFail?.(Error(reason))
    for(const {fail} of this.pending.values())fail(Error(reason))
    this.pending.clear();this.requests.clear()
    this.stream?.end();this.client?.end()
    this.emit('closed',reason)
  }
  async open(c){
    if(!c.host||!c.username||!Number.isInteger(c.port)||c.port<1||c.port>65535)throw Error('请检查主机地址、端口和用户名')
    const cmd=command(c)
    const opt={host:c.host,port:c.port,username:c.username,keepaliveInterval:15000,keepaliveCountMax:3,readyTimeout:60000,
      hostVerifier:(key,cb)=>{
        const fingerprint='SHA256:'+createHash('sha256').update(key).digest('base64').replace(/=+$/,'')
        Promise.resolve(this.verify(fingerprint)).then(ok=>cb(!this.closed&&ok),e=>{this.failure=e.message;cb(false)})
      }}
    if(c.key){
      if(!fs.statSync(c.key).isFile()||fs.statSync(c.key).size>1048576)throw Error('请选择有效的本机私钥文件')
      opt.privateKey=fs.readFileSync(c.key); opt.passphrase=c.secret||undefined
    }else if(c.secret)opt.password=c.secret
    else throw Error('请输入 SSH 密码，或选择私钥')
    const client=this.client=new Client()
    await new Promise((resolve,reject)=>{
      this.openFail=reject
      client.on('error',e=>this.close(this.failure||e.message)).on('close',()=>this.close(this.failure||'SSH 连接中断'))
      client.once('ready',()=>client.exec(cmd,(err,stream)=>{
        if(err)return this.close(err.message)
        if(this.closed)return stream.end()
        this.stream=stream
        const decoder=new StringDecoder('utf8')
        let buf='',stderr=''
        stream.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-1200)})
        stream.on('error',e=>this.close(e.message)).on('close',code=>this.close('远程 Codex 已退出 '+(code??'')+' '+stderr))
        stream.on('data',chunk=>{
          buf+=decoder.write(chunk)
          let n
          while((n=buf.indexOf('\n'))>=0){
            const line=buf.slice(0,n).trim();buf=buf.slice(n+1)
            if(line.startsWith('CP_DIR='))this.cwd=line.slice(7)
            else if(line.startsWith('{')){let o;try{o=JSON.parse(line)}catch{continue} this.receive(o)}
          }
          if(buf.length>64*1024*1024)this.close('单条消息超过 64 MiB')
        })
        resolve()
      }))
      client.connect(opt)
    })
    this.info=await this.call('initialize',{clientInfo:{name:'codex_portable',version:'0.2.6',title:'Codex Portable'},capabilities:{experimentalApi:true}})
    this.write({method:'initialized'})
    if(!this.cwd)throw Error('无法核对远端项目目录')
    return {cwd:this.cwd,version:this.info.userAgent}
  }
  write(msg){
    if(this.closed||!this.stream?.writable)throw Error('未连接 VPS')
    this.stream.write(JSON.stringify(msg)+'\n')
  }
  select(root,mode='danger-full-access'){
    cancelTransfer(this)
    this.local.reset(root);this.currentThread='';this.awaitTurn=null
    this.setMode(mode)
  }
  async readSkill(file,signal){
    if(!/^(?:\/|[A-Za-z]:[\\/]).+[\\/]SKILL\.md$/.test(file))throw Error('仅支持已启用技能的 SKILL.md 绝对路径')
    const {data}=await this.rpc('skills/list',{cwds:[this.cwd]})
    if(!data.some(group=>group.skills.some(s=>s.enabled===true&&s.path===file)))throw Error('VPS 未列出该技能，请检查安装与启用状态')
    if(signal.aborted||this.mode!=='danger-full-access')throw Error('读取已取消')
    const {dataBase64}=await this.rpc('fs/readFile',{path:file})
    if(typeof dataBase64!=='string'||dataBase64.length>699052)throw Error('技能说明格式错误或超过 512 KiB')
    const bytes=Buffer.from(dataBase64,'base64')
    if(bytes.length>512*1024||bytes.includes(0))throw Error('技能说明不是有效文本或超过 512 KiB')
    return {source:'VPS',path:file,text:new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
  }
  setMode(mode){
    if(this.local.binding?.turnId||this.awaitTurn)throw Error('请等待当前任务结束后再切换权限')
    this.mode=mode
    if(this.local.binding)this.local.binding.full=mode==='danger-full-access'
    return mode
  }
  async call(method,params={}){
    const local=this.local,root=local.root
    if(method==='thread/start'||method==='thread/resume'){
      if(method==='thread/resume'||this.currentThread)this.select(root,this.mode)
      const mode=this.mode
      params={...params,sandbox:root?'read-only':mode,approvalPolicy:!root&&mode==='danger-full-access'?'never':'on-request'}
      if(root){
        params={...params,sandbox:'read-only',developerInstructions:instructions}
        if(method==='thread/start')Object.assign(params,{dynamicTools:tools,environments:[]})
      }
      const result=await this.rpc(method,params)
      if(root!==local.root||this.closed)throw Error('会话初始化时连接或项目发生变化')
      this.currentThread=result.thread.id
      if(root)local.bind(this.currentThread,this.mode==='danger-full-access')
      return result
    }
    if(method==='turn/start'){
      if(!this.currentThread||params.threadId!==this.currentThread)throw Error('请重新选择当前聊天')
      if(!root){
        const full=this.mode==='danger-full-access'
        const sandboxPolicy=full?{type:'dangerFullAccess'}:this.mode==='workspace-write'
          ?{type:'workspaceWrite',writableRoots:[],networkAccess:false,excludeTmpdirEnvVar:false,excludeSlashTmp:false}
          :{type:'readOnly',networkAccess:false}
        params={...params,sandboxPolicy,approvalPolicy:full?'never':'on-request'}
      }
    }
    if(method==='turn/interrupt'){this.awaitTurn=null;local.cancel()}
    if(method==='turn/start'&&root){
      if(local.binding?.threadId!==params.threadId)throw Error('请在当前 Windows 项目中新建或恢复会话')
      this.awaitTurn=params.threadId
      try{
        const result=await this.rpc(method,{...params,environments:[]})
        if(this.awaitTurn===params.threadId&&result.turn.status==='inProgress')local.start(params.threadId,result.turn.id)
        return result
      }finally{this.awaitTurn=null}
    }
    return this.rpc(method,params)
  }
  rpc(method,params){
    return new Promise((resolve,reject)=>{
      const id=++this.seq
      const finish=f=>x=>{clearTimeout(timer);this.pending.delete(id);f(x)}
      const timer=setTimeout(()=>this.pending.get(id)?.fail(Error(method+' 超时，请核对任务状态后再操作')),45000)
      this.pending.set(id,{done:finish(resolve),fail:finish(reject)})
      try{this.write({id,method,params})}catch(e){this.pending.get(id).fail(e)}
    })
  }
  receive(o){
    if(!o.method){
      const p=this.pending.get(o.id)
      if(p)o.error?p.fail(Error(o.error.message||JSON.stringify(o.error))):p.done(o.result)
    }else if(o.id!=null){
      if(o.method==='item/tool/call'){
        this.local.execute(o.params).then(result=>{
          if(!this.closed)this.write({id:o.id,result})
        }).catch(e=>this.close(e.message))
      }else if(this.local.root&&['item/commandExecution/requestApproval','item/fileChange/requestApproval'].includes(o.method)){
        this.write({id:o.id,result:{decision:'decline'}})
        this.emit('notice','Windows 项目已拒绝远程主机执行请求')
      }else if(['item/commandExecution/requestApproval','item/fileChange/requestApproval','item/tool/requestUserInput'].includes(o.method)){
        this.requests.set(o.id,o);this.emit('request',o)
      }else if(o.method==='item/permissions/requestApproval'){
        this.write({id:o.id,result:{permissions:{},scope:'turn'}})
        this.emit('notice','已拒绝额外权限申请，请检查任务状态')
      }else{
        this.write({id:o.id,error:{code:-32601,message:'Not supported'}})
        this.emit('notice','暂不支持远端请求 '+o.method)
      }
    }else{
      if(o.method==='turn/started'&&this.awaitTurn===o.params.threadId)this.local.start(o.params.threadId,o.params.turn.id)
      if(o.method==='turn/completed'&&this.local.binding?.turnId===o.params.turn.id){this.awaitTurn=null;this.local.cancel()}
      if(o.method==='serverRequest/resolved')this.requests.delete(o.params.requestId)
      if(o.method==='turn/completed')for(const [id,r] of this.requests)if(r.params.turnId===o.params.turn.id)this.requests.delete(id)
      this.emit('event',o)
    }
  }
  answer(id,value){
    const req=this.requests.get(id)
    if(!req)throw Error('请求已失效')
    const result=req.method==='item/tool/requestUserInput'?{answers:value}:{decision:value===true?'accept':'decline'}
    this.write({id,result});this.requests.delete(id)
  }
}
module.exports={Remote,command}
