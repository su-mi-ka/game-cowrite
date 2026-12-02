import {BrowserWindow} from 'electron';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {preview} from './preview.js';
import {saveMetadata,type Project} from './core.js';

export async function playAndCapture(p:Project,base:string,targetId?:string,auto=false){
 const target=p.text_slots.find(s=>s.id===targetId);const smoke=auto||target?.file.endsWith('fio_smoke.ks');
 const host=await preview(p.root,p.text_slots,smoke);
 const game=new BrowserWindow({width:1280,height:720,useContentSize:true,show:true,title:'ゲームの画面 — 表示された文章を記録',webPreferences:{nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});
 game.setMenu(null);let closed=false;game.on('closed',()=>{closed=true;host.server.close();});
 await game.loadURL(host.url);
 const run=new Date().toISOString();let sequence=0;const observed:string[]=[];const errors:string[]=[];
 const capture=async()=>{
  const data=await game.webContents.executeJavaScript(`(() => {
   const r=window.__cowrite;if(!r?.pending)return null;
   const k=window.TYRANO.kag;const el=r.pending.kind==='選択肢'?[...document.querySelectorAll('.glink_button, .button_graphic, .link_button')].find(x=>x.textContent===r.pending.text):k.getMessageInnerLayer()?.[0];
   const box=el?.getBoundingClientRect();return {...r.pending,frame:box?[box.x,box.y,box.width,box.height]:null,visible:document.body.innerText.includes(r.pending.text)};
  })()`);
  if(!data)return false;const s=p.text_slots.find(s=>s.id===data.id);if(!s)return false;
  if(!data.visible){errors.push(`${s.id}: 文章の可視表示を確認できません`);await game.webContents.executeJavaScript('window.__cowrite.resume?.()');return false;}
  const paintDeadline=Date.now()+10000;let painted=false;
  while(!closed&&Date.now()<paintDeadline){painted=await game.webContents.executeJavaScript(`(() => {const layer=window.TYRANO.kag.getMessageInnerLayer()?.[0];return !layer||[...layer.querySelectorAll('.char')].every(c=>Number(getComputedStyle(c).opacity)>.99&&getComputedStyle(c).visibility!=='hidden');})()`);if(painted)break;await new Promise(resolve=>setTimeout(resolve,80));}
  if(!painted){errors.push(`${s.id}: 文字の描画完了を確認できません`);await game.webContents.executeJavaScript('window.__cowrite.resume?.()');return false;}
  await new Promise(resolve=>setTimeout(resolve,80));
  const proof=await game.webContents.executeJavaScript(`(() => {const el=window.TYRANO.kag.getMessageInnerLayer()?.[0];const tail=el?.querySelector('.char:last-child');const last=el?[...el.querySelectorAll('.char')].at(-1):null;const rect=last?.getBoundingClientRect();return {text:el?.innerText,lastCharBounds:rect?[rect.x,rect.y,rect.width,rect.height]:null,chars:el?[...el.querySelectorAll('.char')].map(c=>({text:c.textContent,opacity:getComputedStyle(c).opacity})):[]};})()`);
  await fs.mkdir(path.join(base,'out'),{recursive:true});await fs.writeFile(path.join(base,'out','paint-proof.json'),JSON.stringify(proof,null,2));
  await game.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const image=await game.webContents.capturePage();const size=image.getSize();const rel=`out/shots/${s.id}.png`;const abs=path.join(base,rel);await fs.mkdir(path.dirname(abs),{recursive:true});
  try{await fs.copyFile(abs,abs+`.bak_${Date.now()}`);}catch(e:any){if(e.code!=='ENOENT')throw e;}
  await fs.writeFile(abs,image.toPNG());sequence++;s.screen={scene:`${s.file}#${s.scene}`,shot:rel,frame:data.frame,order:sequence,capturedText:s.text,capturedAt:new Date().toISOString(),width:size.width,height:size.height,run};observed.push(s.id);await saveMetadata(p);
  return true;
 };
 if(auto){
  const deadline=Date.now()+30000;let lastPending='';try{while(!closed&&Date.now()<deadline){const captured=await capture();if(captured){const current=observed.at(-1)!;if(current===lastPending)break;lastPending=current;if(p.text_slots.filter(s=>s.file.endsWith('fio_smoke.ks')).every(s=>observed.includes(s.id)))break;await game.webContents.executeJavaScript('window.__cowrite.resume?.()');}
   if(!closed){game.webContents.sendInputEvent({type:'mouseDown',x:640,y:360,button:'left',clickCount:1});game.webContents.sendInputEvent({type:'mouseUp',x:640,y:360,button:'left',clickCount:1});}
   await new Promise(resolve=>setTimeout(resolve,120));
  }}finally{if(!closed)game.close();host.server.close();}
  await fs.mkdir(path.join(base,'out'),{recursive:true});await fs.writeFile(path.join(base,'out','play-trace.json'),JSON.stringify({run,observed,errors},null,2));return {observed,errors,url:host.url};
 }
 let busy=false;
 const interval=setInterval(()=>{if(closed){clearInterval(interval);return;}if(busy)return;busy=true;void capture().then(async captured=>{if(captured&&!closed)await game.webContents.executeJavaScript('window.__cowrite.resume?.()');}).catch(e=>errors.push(String(e))).finally(()=>{busy=false;});},200);
 return {observed,errors,url:host.url};
}
