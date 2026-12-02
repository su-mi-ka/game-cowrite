import {desktopCapturer} from 'electron';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {spawn,execFile,type ChildProcess} from 'node:child_process';
import {promisify} from 'node:util';
import {saveMetadata,type Project,type Slot} from './core.js';
const execute=promisify(execFile);
export interface WolfPlay {process:ChildProcess;root:string;order:number;run:string;}
export async function startWolf(p:Project):Promise<WolfPlay>{const exe=path.join(p.root,'Game.exe');await fs.access(exe);const run=new Date().toISOString();const child=spawn(exe,[],{cwd:p.root,stdio:'ignore',windowsHide:false});await new Promise<void>((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});return {process:child,root:p.root,order:0,run};}
export async function stopOwnedWolf(play:WolfPlay){
 const child=play.process;if(child.exitCode!==null||child.signalCode)return;
 await new Promise<void>((resolve,reject)=>{
  const done=()=>{clearTimeout(timer);resolve();};
  const timer=setTimeout(()=>{child.off('exit',done);reject(Error('ゲームの終了を確認できません。再起動は行いませんでした'));},5000);
  child.once('exit',done);
  if(!child.kill()){clearTimeout(timer);child.off('exit',done);reject(Error('この机で起動したゲームを終了できませんでした'));}
 });
}
export async function captureWolf(p:Project,s:Slot,play:WolfPlay,base:string,verified:boolean){
 if(!verified)throw Error('選んだ文章が現在のゲーム画面に出ていることを確認してください');
 if(play.root!==p.root||play.process.exitCode!==null||!play.process.pid)throw Error('このゲームを先に起動してください');
 const {stdout}=await execute('python',['-I','-X','utf8',path.join(base,'scripts','wolf-window.py'),String(play.process.pid)],{windowsHide:true,timeout:10000});const windows=JSON.parse(stdout) as {hwnd:number;title:string}[];
 if(windows.length!==1)throw Error('ゲームの表示窓を一つに特定できません');
 const sources=await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:1280,height:960}});const source=sources.find(source=>source.id.startsWith(`window:${windows[0].hwnd}:`));if(!source||source.thumbnail.isEmpty())throw Error('ゲームの窓を撮影できませんでした');
 const image=source.thumbnail,size=image.getSize(),rel=`out/shots/${s.id}.png`,abs=path.join(base,rel);await fs.mkdir(path.dirname(abs),{recursive:true});try{await fs.copyFile(abs,abs+`.bak_${Date.now()}`);}catch(e:any){if(e.code!=='ENOENT')throw e;}await fs.writeFile(abs,image.toPNG());
 play.order++;s.screen={scene:s.scene,shot:rel,frame:null,order:play.order,capturedText:s.text,capturedAt:new Date().toISOString(),width:size.width,height:size.height,run:play.run};await saveMetadata(p);return {id:s.id,shot:rel,order:play.order,window:windows[0].title};
}
