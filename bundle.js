const fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild')
const root=process.env.CP_BUILD||path.join(process.env.LOCALAPPDATA,'CodexPortable-Dev')
const app=path.join(root,'app')
fs.mkdirSync(app,{recursive:true})
for(const f of ['index.html','app.css','models.css','layout.css','preload.js','remote.js','main.js','windows.js','transfer.js','link.js'])fs.copyFileSync('src/'+f,path.join(app,f))
fs.writeFileSync(path.join(app,'package.json'),JSON.stringify({name:'codex-portable',productName:'Codex Portable',version:'0.2.6',main:'main.js'}))
esbuild.buildSync({entryPoints:['src/ui.js'],bundle:true,platform:'browser',outfile:path.join(app,'renderer.js'),nodePaths:[path.join(root,'node_modules')],minify:true})
for(const name of ['ssh2','asn1','bcrypt-pbkdf','safer-buffer','tweetnacl']){
 const src=path.dirname(require.resolve(name+'/package.json'))
 fs.cpSync(src,path.join(app,'node_modules',name),{recursive:true,filter:x=>!/(\\|\/)(test|tests|examples|benchmarks|\.github)(\\|\/|$)/.test(x)})
}
const math=path.join(root,'node_modules','katex','dist')
fs.copyFileSync(path.join(math,'katex.min.css'),path.join(app,'katex.min.css'))
fs.cpSync(path.join(math,'fonts'),path.join(app,'fonts'),{recursive:true})
for(const name of ['lucide','marked','dompurify','katex']){
 const p=path.join(root,'node_modules',name)
 for(const f of fs.readdirSync(p).filter(f=>/^license/i.test(f)))fs.copyFileSync(path.join(p,f),path.join(app,name+'-'+f))
}
