import {contextBridge,ipcRenderer} from 'electron';
contextBridge.exposeInMainWorld('cowrite',{call:(action:string,args:unknown)=>ipcRenderer.invoke('cowrite',action,args),onPending:(cb:()=>void)=>{ipcRenderer.on('cowrite:pending',()=>cb());},onLive:(cb:(data:unknown)=>void)=>{ipcRenderer.on('cowrite:live',(_event,data)=>cb(data));}});
