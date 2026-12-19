const {contextBridge,ipcRenderer,webUtils}=require('electron')
contextBridge.exposeInMainWorld('desktop',{
  filePath:file=>webUtils.getPathForFile(file),
  invoke:async(...args)=>{const r=await ipcRenderer.invoke('action',...args);if(r.error)throw Error(r.error);return r.value},
  listen:cb=>ipcRenderer.on('update',(ev,type,data)=>cb(type,data))
})
