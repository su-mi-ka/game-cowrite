import * as fs from 'node:fs/promises';
import path from 'node:path';
export interface GameEntry {root:string;name:string;engine:string;readable:boolean;reason:string;}
const extraIgnored=()=>(process.env.COWRITE_IGNORE??'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
export const ignoredFolders=new Set(['game-cowrite','node_modules','.git','.cowrite','.cache','out','docs','tools','skills','.vscode','src','tests','test','__pycache__']);
export const isIgnoredFolder=(name:string)=>{const n=name.toLowerCase();return ignoredFolders.has(n)||extraIgnored().some(p=>n===p||n.startsWith(p+'-'));};
export async function discoverGames(work:string,onVisit?:(dir:string)=>void):Promise<GameEntry[]>{
 const result:GameEntry[]=[];
 async function visit(root:string,depth:number){if(depth>3)return;onVisit?.(root);let entries:import('node:fs').Dirent[];try{entries=await fs.readdir(root,{withFileTypes:true});}catch{return;}const names=new Set(entries.map(e=>e.name.toLowerCase()));let game:GameEntry|undefined;
  const base={root,name:path.relative(work,root).replaceAll('\\','/'),readable:true,reason:''};
  if(names.has('cowrite.json')){try{const manifest=JSON.parse((await fs.readFile(path.join(root,'cowrite.json'),'utf8')).replace(/^\uFEFF/,''));if(manifest.version!==1||!Array.isArray(manifest.slots))throw Error('version:1 と slots 配列が必要です');game={...base,name:manifest.name||base.name,engine:'manifest'};}catch(e){game={...base,engine:'manifest',readable:false,reason:`cowrite.json を直してください: ${String(e)}`};}}
  else if(names.has('editor.exe')&&names.has('data_autotxt'))game={...base,engine:'wolf'};
  else if(names.has('data')){try{const files=await fs.readdir(path.join(root,'data','scenario'));if(files.some(f=>f.endsWith('.ks')))game={...base,engine:'tyrano'};}catch{}}
  if(!game&&names.has('strings.json'))game={...base,engine:'strings'};
  if(!game){for(const e of entries.filter(e=>e.isFile()&&e.name.endsWith('.csv'))){const h=await fs.open(path.join(root,e.name),'r');try{const bytes=Buffer.alloc(512);const {bytesRead}=await h.read(bytes,0,512,0);const header=bytes.subarray(0,bytesRead).toString('utf8').replace(/^\uFEFF/,'').split(/\r?\n/)[0];if(/^(?:keys|key|id),[a-z]{2}(?:[-_][A-Za-z]+)?(?:,|$)/i.test(header)){game={...base,engine:'strings'};break;}}finally{await h.close();}}}
  if(!game&&(names.has('project.godot')||names.has('game.exe')||names.has('index.html'))){game={...base,engine:names.has('project.godot')?'Godot':names.has('game.exe')?'native':'HTML/JS',readable:false,reason:'まだ読めない — 文章の場所を申告する cowrite.json をプロジェクトの根に追加してください。'};}
  if(game){result.push(game);return;}
  for(const e of entries){if(!e.isDirectory()||e.isSymbolicLink()||isIgnoredFolder(e.name)||e.name.startsWith('.'))continue;await visit(path.join(root,e.name),depth+1);}
 }
 // 指定された非ゲームフォルダーは、ディレクトリの中を列挙する前に除外する。
 const entries=await fs.readdir(work,{withFileTypes:true});for(const e of entries){if(e.isDirectory()&&!e.isSymbolicLink()&&!isIgnoredFolder(e.name)&&!e.name.startsWith('.'))await visit(path.join(work,e.name),1);}
 return result.sort((a,b)=>a.name.localeCompare(b.name,'ja'));
}
