import * as fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {withoutWolfMirror} from './wolf.js';
const execute=promisify(execFile);
async function files(root:string):Promise<string[]>{let out:string[]=[];for(const e of await fs.readdir(root,{withFileTypes:true})){const abs=path.join(root,e.name);if(e.isDirectory())out.push(...await files(abs));else if(e.name.endsWith('.Auto.txt'))out.push(abs);}return out.sort();}
export async function wolfEditor(base:string,root:string,mode:'input'|'output',folder:string){
 const real=await fs.realpath(root);const rel=path.relative(await fs.realpath(base),real);if(rel.startsWith('..')||path.isAbsolute(rel))throw Error('ウディタの操作は作業フォルダー内の写しだけで行えます');
 const folderRel=path.relative(real,path.resolve(real,folder));if(folderRel.startsWith('..')||path.isAbsolute(folderRel))throw Error('TXTの置き場もゲームの写しの中にしてください');
 await execute(path.join(real,'Editor.exe'),[`-txt${mode}`,'-target','ALL','-txt_folder',folderRel],{cwd:real,windowsHide:true,timeout:120000,maxBuffer:1024*1024});
}
// Every save writes a whole copy of Data, so only the latest runs are kept (2026-11-27: 19 backups, 2.7 GiB in the game folder).
export const KEEP_WOLF_RUNS=3;
export async function keepLatestRuns(dir:string,keep:number){
 let names:string[];try{names=(await fs.readdir(dir,{withFileTypes:true})).filter(e=>e.isDirectory()).map(e=>e.name).sort();}catch(e:any){if(e?.code==='ENOENT')return 0;throw e;}
 let removed=0;for(const n of names.slice(0,Math.max(0,names.length-keep))){try{await fs.rm(path.join(dir,n),{recursive:true,force:true,maxRetries:2});removed++;}catch{}}return removed;
}
export async function importWolf(base:string,root:string){
 // Removing old runs must never stop a save; a run that cannot be removed now is tried again next time.
 for(const kind of ['wolf-backups','wolf-reexport'])await keepLatestRuns(path.join(root,'.cowrite',kind),KEEP_WOLF_RUNS-1).catch(()=>0);
 const stamp=new Date().toISOString().replaceAll(':','-');const backup=path.join(root,'.cowrite','wolf-backups',stamp);await fs.mkdir(backup,{recursive:true});
 await fs.cp(path.join(root,'Data'),path.join(backup,'Data'),{recursive:true});await fs.cp(path.join(root,'Data_AutoTXT'),path.join(backup,'Data_AutoTXT'),{recursive:true});
 await wolfEditor(base,root,'input','Data_AutoTXT');const output=path.join(root,'.cowrite','wolf-reexport',stamp);await fs.mkdir(output,{recursive:true});await wolfEditor(base,root,'output',path.relative(root,output));
 const differences:string[]=[],checked:string[]=[];const sourceRoot=path.join(root,'Data_AutoTXT');const sourceFiles=await files(sourceRoot);const actualFiles=await files(output);for(const source of sourceFiles){const rel=path.relative(sourceRoot,source);const original=await fs.readFile(source,'utf8');let actual='';try{actual=await fs.readFile(path.join(output,rel),'utf8');}catch{differences.push(`${rel}: 再出力がありません`);continue;}checked.push(rel);if(withoutWolfMirror(original)!==withoutWolfMirror(actual))differences.push(`${rel}: 説明用の写し以外に意図しない差があります`);}
 if(actualFiles.length!==sourceFiles.length)differences.push('再出力のファイル数が一致しません');
 const report={at:new Date().toISOString(),verified:differences.length===0,checked,differences,backup:path.relative(base,backup),reexport:path.relative(base,output)};await fs.writeFile(path.join(root,'.cowrite','wolf-import-report.json'),JSON.stringify(report,null,2));
 if(!report.verified)throw Error(`ウディタへ読み戻した後の照合が不一致です。バックアップと報告を残しました: ${differences.join(' / ')}`);return report;
}
