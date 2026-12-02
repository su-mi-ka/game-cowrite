import * as fs from 'node:fs/promises';
import path from 'node:path';
import type {Project} from './core.js';

/** The game announces the most recently shown common, not a save/restart point.
 * A named common may contain several messages: return them all rather than guessing.
 */
export async function lastWolfSlot(project:Project,startedAt:string){
 if(project.engine!=='wolf')throw Error('ウディタのゲームを開いてください');
 const file=path.join(project.root,'.cowrite','current-slot.txt');
 let text:string,modified:number;
 try{const handle=await fs.open(file,'r');try{const stat=await handle.stat();if(stat.size>512)throw Error('本文の合図が長すぎます');modified=stat.mtimeMs;text=await handle.readFile('utf8');}finally{await handle.close();}}
 catch(error:any){if(error.code==='ENOENT')throw Error('まだ本文の合図が届いていません。ゲームで場面を進めてください');throw error;}
 if(modified<Date.parse(startedAt))throw Error('前回のプレイの合図です。今回のゲームで本文を表示してください');
 const name=text.replace(/^\uFEFF/,'').trim();
 if(!name)throw Error('現在は本文の合図がありません');
 if(!/^[A-Za-z0-9_]+$/.test(name))throw Error('本文の合図を読めません。ゲーム側の書き出しを確認してください');
 const matches=project.text_slots.filter(s=>s.locator.wolf?.commonName===name&&s.locator.wolf.code===101);
 if(!matches.length)throw Error(`本文枠 ${name} が見つかりません。控えを残して再読込してください`);
 return {commonName:name,ids:matches.map(s=>s.id),observedAt:new Date(modified).toISOString()};
}

/** Fio's 2026-11-18 contract: slot 30 is the event entrance, not the last line. */
export async function wolfCheckpoint(project:Project){
 if(project.engine!=='wolf')throw Error('ウディタのゲームを開いてください');
 let event:string;
 try{
  const text=await fs.readFile(path.join(project.root,'.cowrite','checkpoint.txt'),'utf8');
  event=text.replace(/^\uFEFF/,'').trim();
  if(!/^[A-Za-z0-9_]{1,100}$/.test(event))throw Error('再開点の事件名を読めません');
  const save=await fs.stat(path.join(project.root,'Save','SaveData30.sav'));
  if(!save.isFile()||save.size===0)throw Error('再開点の保存が空です');
 }catch(error:any){if(error.code==='ENOENT')throw Error('再開点がまだありません。ゲームで事件を始めてから使ってください');throw error;}
 return {event,saveSlot:30,titleChoice:'再開点'};
}
