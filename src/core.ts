import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {parseWolf,encodeWolf,wolfSpeaker,type WolfLocation} from './wolf.js';
import {readManifest,parseDeclared,localFile,type Manifest,type Declaration} from './manifest.js';
import {csvCells} from './csv.js';

export type Permission = 'none' | 'suggest' | 'draft';
export type Author = 'human' | 'ai' | 'human-edited-ai';
export interface Slot {
 id:string; game:string; file:string; locator:{start:number;end:number;line:number;codec:string;key?:string;wolf?:WolfLocation;declared?:Declaration};
 scene:string; speaker:string; kind:string; context:{before:string;after:string;condition:string;source?:string}; limits:{characters?:number};
 text:string; sourceText?:string; author:Author; status:'empty'|'draft'|'confirmed'; history:{at:string;text:string;author:Author;status:string;action:string}[];
 screen:{scene:string;shot:string|null;frame:[number,number,number,number]|null;order:number|null;capturedText?:string;capturedAt?:string;width?:number;height?:number;run?:string};
}
export interface Project { version:1; id:string; name:string; root:string; engine?:'tyrano'|'wolf'|'strings'|'manifest'; manifest?:Manifest; permission:Permission; endpoint:string; model:string; text_slots:Slot[]; documents:{file:string;text:string}[]; }
export interface Parsed { source:string; slots:Slot[]; }
const hash = (s:string)=>createHash('sha256').update(s).digest('hex');
function slot(game:string,file:string,source:string,start:number,end:number,codec:string,key:string,scene:string,speaker:string,kind:string,text:string):Slot {
 const line=source.slice(0,start).split('\n').length;
 const rows=source.split(/\r\n|\n|\r/);
 return {id:hash(`${game}/${file}/${key}`).slice(0,24),game,file,locator:{start,end,line,codec,key},scene,speaker,kind,context:{source:rows[line-1],before:rows.slice(Math.max(0,line-3),line-1).join('\n'),after:rows.slice(line,line+2).join('\n'),condition:''},limits:{},text,author:'human',status:text?'confirmed':'empty',history:[],screen:{scene:`${file}#${scene}`,shot:null,frame:null,order:null}};
}
function ksTags(source:string){
 const tags:{index:number;0:string}[]=[];let i=0;
 while(i<source.length){
  const lineStart=source.lastIndexOf('\n',i-1)+1;
  if(source.slice(lineStart,i).trim()===''&&source[i]===';'){const next=source.indexOf('\n',i);i=next<0?source.length:next+1;continue;}
  if(source.slice(i,i+2)==='/*'){const next=source.indexOf('*/',i+2);i=next<0?source.length:next+2;continue;}
  if(source[i]!=='['){i++;continue;}
  const start=i++;let depth=1,quote='';while(i<source.length&&depth){const c=source[i++];if(quote){if(c===quote)quote='';}else if(c==='"'||c==="'")quote=c;else if(c==='[')depth++;else if(c===']')depth--;}
  if(depth)throw Error('閉じていないティラノのタグがあります');
  const token=source.slice(start,i);tags.push({index:start,0:token});
  if(/^\[iscript\b/.test(token)){const next=source.indexOf('[endscript',i);if(next>=0)i=next;}
 }return tags;
}
export function parseKS(source:string,game:string,file:string):Parsed {
 const slots:Slot[]=[]; let scene='開始',speaker='',block=false,script=false,offset=0;
 const globalTags=ksTags(source);
 for(const row of source.match(/[^\r\n]*(?:\r\n|\r|\n|$)/g)??[]) {
  if(!row)continue;
  const raw=row.replace(/[\r\n]+$/,''); const trimmed=raw.trim();
  if(trimmed==='/*'){block=true;offset+=row.length;continue;}
  if(trimmed==='*/'){block=false;offset+=row.length;continue;}
  if(block || trimmed.startsWith(';')){offset+=row.length;continue;}
  if(/^(?:\[|@)endscript\b/.test(trimmed)){script=false;offset+=row.length;continue;}
  if(script){offset+=row.length;continue;}
  if(/^(?:\[|@)iscript\b/.test(trimmed)){script=true;offset+=row.length;continue;}
  if(trimmed.startsWith('*')){scene=trimmed.slice(1).split('|')[0];speaker='';offset+=row.length;continue;}
  if(trimmed.startsWith('#')){speaker=trimmed.slice(1).split(':')[0];offset+=row.length;continue;}
  let cursor=0,part=0;
  const addText=(a:number,b:number)=>{const index=part++;const value=raw.slice(a,b);if(value.trim()) {const lead=value.length-value.trimStart().length;const tail=value.trimEnd().length;slots.push(slot(game,file,source,offset+a+lead,offset+a+tail,'ks',`${source.slice(0,offset).split('\n').length}:text:${index}`,scene,speaker,speaker?'台詞':'地の文',value.trim()));}};
  const tags=globalTags.filter(t=>t.index!<offset+raw.length&&t.index!+t[0].length>offset);
  for(const tag of tags){const at=tag.index!-offset; if(!trimmed.startsWith('@'))addText(cursor,Math.max(0,at)); const name=/^\[\s*(\w+)/.exec(tag[0])?.[1];
   if(at>=0&&['glink','link','button'].includes(name??'')) {
    const attr=/\btext\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))/.exec(tag[0]);
    if(attr){const value=attr[1]??attr[2]??attr[3];const rel=attr.index+attr[0].indexOf('=')+1; const rest=tag[0].slice(rel);const leading=rest.length-rest.trimStart().length;const quote=attr[1]!==undefined?'"':attr[2]!==undefined?"'":'';const a=offset+at+rel+leading+quote.length;slots.push(slot(game,file,source,a,a+value.length,`attr${quote}`,`${source.slice(0,offset).split('\n').length}:choice:${part++}`,scene,speaker,'選択肢',value));}
   } cursor=at+tag[0].length;
  }
  if(!trimmed.startsWith('@')&&cursor<raw.length)addText(cursor,raw.length);
  offset+=row.length;
 }
 return {source,slots};
}
export function parseStrings(source:string,game:string,file:string):Parsed {
 const data=JSON.parse(source.replace(/^\uFEFF/,''));
 if(!data||Array.isArray(data)||typeof data!=='object'||Object.values(data).some(x=>typeof x!=='string'))throw Error('strings.json は鍵→文章のオブジェクトにしてください');
 const slots:Slot[]=[];
 for(const m of source.matchAll(/("(?:\\.|[^"\\])*")\s*:\s*("(?:\\.|[^"\\])*")/g)){const key=JSON.parse(m[1]);const start=m.index!+m[0].lastIndexOf(m[2]);slots.push(slot(game,file,source,start,start+m[2].length,'json',key,'文章表','','UI',JSON.parse(m[2])));}
 if(slots.length!==Object.keys(data).length)throw Error('重複した鍵は読み込めません');
 return {source,slots};
}
export function parseCSV(source:string,game:string,file:string):Parsed {
 const cells=csvCells(source);
 const header=cells.filter(c=>c.row===0).map(c=>c.value);if(header.length<2)throw Error('CSV は keys,ja などの見出しが必要です');
 const slots=cells.filter(c=>c.row>0&&c.col>0).map(c=>{const key=cells.find(k=>k.row===c.row&&k.col===0)!.value;return slot(game,file,source,c.start,c.end,'csv',`${key}:${header[c.col]}`,key,'',`UI (${header[c.col]})`,c.value);});
 return {source,slots};
}
export function parse(source:string,game:string,file:string,manifest?:Manifest):Parsed {if(manifest)return parseDeclared(source,game,file,manifest);return file.endsWith('.Auto.txt')?parseWolf(source,game,file):file.endsWith('.ks')?parseKS(source,game,file):file.endsWith('.csv')?parseCSV(source,game,file):parseStrings(source,game,file);}
export function render(parsed:Parsed, edits:Slot[]):string {
 let result=parsed.source;
 for(const s of [...edits].sort((a,b)=>b.locator.start-a.locator.start)){
  const original=parsed.slots.find(x=>x.id===s.id);if(!original)throw Error('スロットの位置が変わりました。再読込してください');if(s.text===original.text)continue;
  const codec=original.locator.codec;let encoded=s.text;
  if(codec==='json')encoded=JSON.stringify(s.text);
  if(codec==='wolf')encoded=encodeWolf(s.text);
  if(original.locator.declared?.locator.type==='text'&&(s.text.includes(original.locator.declared.locator.start)||s.text.includes(original.locator.declared.locator.end)))throw Error('文章に範囲マーカーそのものは使えません');
  if(codec==='csv')encoded=/[",\r\n]/.test(s.text)?`"${s.text.replaceAll('"','""')}"`:s.text;
  if(codec==='ks'&&(/[\r\n\[\]]/.test(s.text)||/^[;#*@]/.test(s.text)))throw Error('台本文は一行で入力してください。タグは編集できません');
  if(codec.startsWith('attr')&&(/[\r\n\]]/.test(s.text)|| (codec.length===4?/\s|["']/.test(s.text):s.text.includes(codec.slice(4)))))throw Error('選択肢に使用できない記号があります');
  result=result.slice(0,original.locator.start)+encoded+result.slice(original.locator.end);
 } return result;
}
export function change(s:Slot,text:string,actor:'human'|'ai',action='edit') {
 s.history.push({at:new Date().toISOString(),text:s.text,author:s.author,status:s.status,action});
 s.author=actor==='ai'?'ai':s.author==='ai'||s.author==='human-edited-ai'?'human-edited-ai':'human';s.text=text;s.status=text?(actor==='ai'?'draft':'confirmed'):'empty';
 if(s.locator.wolf?.code===101)s.speaker=wolfSpeaker(text);
}
export function confirm(s:Slot){if(!s.text)throw Error('空欄は確定できません');s.history.push({at:new Date().toISOString(),text:s.text,author:s.author,status:s.status,action:'confirm'});s.status='confirmed';}
export function relevant(p:Project,s:Slot){const words=[s.scene,s.speaker,s.locator.key??''].filter(x=>x.length>1);return p.documents.flatMap(d=>d.text.split(/(?=^#{1,6} )/m).filter(section=>words.some(w=>section.includes(w))).map(text=>({file:d.file,text:text.slice(0,2000)}))).slice(0,3);}
export function findings(p:Project){return p.text_slots.flatMap(s=>!s.text.trim()?[{slot:s.id,type:'空き',message:`${s.scene} / ${s.kind} が空欄です`}]:s.limits.characters&&[...s.text].length>s.limits.characters?[{slot:s.id,type:'字数超過',message:`上限 ${s.limits.characters} 字を超えています`}]:[]);}
export async function ai(p:Project,s:Slot,action:'inspect'|'suggest'|'draft',transport:typeof fetch=fetch){
 if(!['inspect','suggest','draft'].includes(action))throw Error('不明な AI 操作');
 if(action!=='inspect'&&p.permission==='none')throw Error('このゲームでは AI に文章を任せません');
 if(action==='draft'&&p.permission!=='draft')throw Error('下書きの権限がありません');
 if(action==='draft'&&s.text.trim())throw Error('下書きは空欄だけに作れます');
 const url=new URL(p.endpoint);if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.protocol!=='http:')throw Error('第1段の AI 接続先は手元の HTTP サーバーのみです');
 const response=await transport(`${p.endpoint.replace(/\/$/,'')}/chat/completions`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:p.model,messages:[{role:'system',content:action==='inspect'?'文章の生成・書き換えは禁止。text は編集可能な文章だけを抽出したものです。タグの有無は context.source の原文で確認し、見えていない事実は断定しないでください。空き、字数、用語の揺れ、設定の矛盾だけを指摘してください。資料が必要とするのに存在しない NPC 台詞、アイテム説明、分岐も指摘してください。':'指定された場所の日本語の文章だけを返してください。タグは書かないでください。'},{role:'user',content:JSON.stringify({action,scene:s.scene,speaker:s.speaker,kind:s.kind,text:s.text,context:s.context,limits:s.limits,documents:relevant(p,s)})}]}),signal:AbortSignal.timeout(120000)});
 if(!response.ok)throw Error(`AI 接続エラー ${response.status}`);const data=await response.json() as any;const text=data.choices?.[0]?.message?.content;if(typeof text!=='string'||!text.trim())throw Error('AI の返事が空でした');
 if(action==='draft')change(s,text,'ai','draft');return text;
}
export async function scan(root:string):Promise<string[]> {let files:string[]=[];for(const e of await fs.readdir(root,{withFileTypes:true})){if(e.isSymbolicLink()||['node_modules','.git','.cowrite','tyrano','release'].includes(e.name))continue;const abs=path.join(root,e.name);if(e.isDirectory())files.push(...await scan(abs));else if(e.name.endsWith('.ks')||e.name==='strings.json'||e.name.endsWith('.csv')||e.name.endsWith('.md')||(e.name.endsWith('.mps.Auto.txt')&&root.replaceAll('\\','/').endsWith('Data_AutoTXT/MapData'))||(e.name==='CommonEvent.dat.Auto.txt'&&root.replaceAll('\\','/').endsWith('Data_AutoTXT/BasicData')))files.push(abs);}return files;}
export async function loadProject(root:string):Promise<Project>{
 const manifest=await readManifest(root);
 let saved:Project|undefined;try{saved=JSON.parse(await fs.readFile(path.join(root,'.cowrite','project.json'),'utf8'));}catch(e:any){if(e.code!=='ENOENT')throw e;}
 const id=saved?.id??hash(path.resolve(root)).slice(0,24);const p:Project={version:1,id,name:manifest?.name??saved?.name??path.basename(root),root,permission:saved?.permission??'none',endpoint:saved?.endpoint??'http://127.0.0.1:11435/v1',model:saved?.model??'opus',text_slots:[],documents:[],manifest};
 for(const abs of (manifest?[...new Set([...manifest.slots.map(s=>s.file),...(manifest.documents??[])])].map(f=>localFile(root,f)):await scan(root)).sort()){const file=path.relative(root,abs).replaceAll('\\','/');const bytes=await fs.readFile(abs);const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);if(file.endsWith('.md')){p.documents.push({file,text:source});continue;}for(const s of parse(source,id,file,manifest).slots){s.sourceText=s.text;const old=saved?.text_slots.find(x=>x.id===s.id);if(old){if((old.sourceText??old.text)!==s.text&&old.text!==s.text)change(old,s.text,'human','external-edit');Object.assign(s,{text:old.text,author:old.author,status:old.status,history:old.history,limits:old.limits,screen:old.screen??s.screen});}p.text_slots.push(s);}}
 for(const old of saved?.text_slots??[]){if(p.text_slots.some(s=>s.id===old.id)||old.sourceText!==''||!old.file.endsWith('.ks'))continue;const abs=path.join(root,old.file);const source=await fs.readFile(abs,'utf8');if(old.locator.start>source.length)continue;p.text_slots.push(old);}
 p.engine=manifest?'manifest':p.text_slots.some(s=>s.locator.codec==='wolf')?'wolf':p.text_slots.some(s=>s.file.endsWith('.ks'))?'tyrano':'strings'; return p;
}
const metadataWrites=new Map<string,Promise<void>>();
export async function saveMetadata(p:Project){const dir=path.join(p.root,'.cowrite'),file=path.join(dir,'project.json'),payload=JSON.stringify(p,null,2);const task=(metadataWrites.get(file)??Promise.resolve()).catch(()=>{}).then(async()=>{await fs.mkdir(dir,{recursive:true});const tmp=file+'.tmp';await fs.writeFile(tmp,payload);await fs.rename(tmp,file);});metadataWrites.set(file,task);await task;}
