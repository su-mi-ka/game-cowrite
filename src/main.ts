import {app,BrowserWindow,dialog,ipcMain,screen} from 'electron';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {insertWolfMessage,shiftWolfIds} from './wolf-edit.js';
import {Workspace} from './service.js';
import {saveMetadata} from './core.js';
import {playAndCapture} from './game.js';
import {importWolf} from './wolf-io.js';
import {startWolf,captureWolf,stopOwnedWolf,type WolfPlay} from './wolf-game.js';
import {discoverGames,type GameEntry} from './catalog.js';
import {playDeclared} from './declared-game.js';
import {lastWolfSlot,wolfCheckpoint} from './wolf-live.js';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const workRoot=process.env.COWRITE_WORK_ROOT??path.dirname(base);
const profile=process.env.COWRITE_PROFILE??path.join(base,'.cache','profile');
app.setPath('userData',profile);app.setPath('sessionData',path.join(profile,'session'));app.setPath('logs',path.join(base,'.cache','logs'));app.setPath('crashDumps',path.join(base,'.cache','crashDumps'));
const primary=app.requestSingleInstanceLock();
// game-maker opens the desk on one game with --project=<root> (2026-11-18). A running desk receives the same argv.
const projectArg=(argv:string[])=>{const a=argv.find(x=>x.startsWith('--project='));return a?path.resolve(a.slice('--project='.length)):undefined;};
let pendingProject=projectArg(process.argv);
const workspace=new Workspace(workRoot);let window:BrowserWindow|undefined;let wolfPlay:WolfPlay|undefined;let catalog:GameEntry[]=[];let activations=0;
app.on('second-instance',(_event,argv)=>{activations++;const asked=projectArg(argv);if(asked){pendingProject=asked;if(window&&!window.isDestroyed())window.webContents.send('cowrite:pending');}if(window&&!window.isDestroyed()){if(window.isMinimized())window.restore();window.show();window.focus();}void fs.writeFile(path.join(base,'.cache','activation.json'),JSON.stringify({at:new Date().toISOString(),activations}));});
if(!primary)app.quit();
// 遊びながら書く (author 2026-11-19): the game against the right edge, the desk in the rest of the screen,
// and the text the game is showing followed through .cowrite/current-slot.txt.
const execute=promisify(execFile);
const python=process.env.COWRITE_PYTHON??'python';
let live:{normal:Electron.Rectangle;min:number[];timer?:NodeJS.Timeout;ended?:boolean}|undefined;
const sendLive=(data:unknown)=>{if(window&&!window.isDestroyed())window.webContents.send('cowrite:live',data);};
async function placeLive(){
 if(!wolfPlay?.process.pid||!window||window.isDestroyed())return null;
 const {stdout}=await execute(python,['-I','-X','utf8',path.join(base,'scripts','wolf-place.py'),String(wolfPlay.process.pid),'20'],{windowsHide:true,timeout:30000});
 const placed=JSON.parse(stdout);if(placed.error)throw Error(placed.error);
 const [gx]=placed.rect as number[],[wx,wy,,wh]=placed.work as number[];
 const area={x:wx,y:wy,width:Math.max(360,gx-wx),height:wh};
 const bounds=process.platform==='win32'?screen.screenToDipRect(null,area):area;
 window.setMinimumSize(360,480);if(window.isMaximized())window.unmaximize();window.setBounds(bounds);
 return placed;
}
async function watchLive(){
 if(!live)return;if(live.timer)clearInterval(live.timer);live.ended=false;
 const file=path.join(workspace.get().root,'.cowrite','current-slot.txt');
 let seen=(await fs.stat(file).catch(()=>undefined))?.mtimeMs??0;let busy=false;
 live.timer=setInterval(()=>{if(busy||!live)return;busy=true;void(async()=>{
  const play=wolfPlay;
  if(!play||play.process.exitCode!==null||play.process.signalCode){if(!live.ended){live.ended=true;sendLive({ended:true});}return;}
  const stat=await fs.stat(file).catch(()=>undefined);if(!stat||stat.mtimeMs===seen)return;seen=stat.mtimeMs;
  try{sendLive({shown:await lastWolfSlot(workspace.get(),play.run)});}catch(error:any){sendLive({error:String(error?.message??error)});}
 })().finally(()=>{busy=false;});},300);
}
function stopLive(){if(!live)return;if(live.timer)clearInterval(live.timer);const {normal,min}=live;live=undefined;if(window&&!window.isDestroyed()){window.setMinimumSize(min[0],min[1]);window.setBounds(normal);}}
async function saveProject(){await workspace.save();if(workspace.get().engine==='wolf'){await workspace.assertUnchanged();const report=await importWolf(workRoot,workspace.get().root);await workspace.snapshot();return {...workspace.view(),report};}return workspace.view();}
let queue=Promise.resolve<unknown>(undefined);
ipcMain.handle('cowrite',(_event,action:string,args:any={})=>{const task=queue.then(async()=>{
 if(action==='pending-project'){const r=pendingProject;pendingProject=undefined;return r??null;}
 if(action==='catalog'){catalog=await discoverGames(workRoot);return {workRoot,games:catalog};}
 if(action==='open-project'){const root=path.resolve(args.root);const found=catalog.find(g=>path.resolve(g.root)===root);if(!found?.readable)throw Error(found?.reason??'一覧からゲームを選んでください');return workspace.open(root);}
 if(action==='demo')return workspace.open(process.env.COWRITE_SAMPLE_ROOT??path.join(base,'test','fixtures','game'));
 if(action==='wolf-demo'){let root=process.env.COWRITE_WOLF_ROOT??path.join(base,'projects','wolf-sample');try{await fs.access(root);}catch{root=path.join(base,'test','fixtures','wolf');}return workspace.open(root);}
 if(action==='open'){const result=await dialog.showOpenDialog(window!,{title:'work のゲームを開く',defaultPath:workRoot,properties:['openDirectory']});if(result.canceled)return null;return workspace.open(result.filePaths[0]);}
 if(action==='import'){const result=await dialog.showOpenDialog(window!,{title:'ゲームを作業フォルダーへコピー',properties:['openDirectory']});if(result.canceled)return null;const source=await fs.realpath(result.filePaths[0]);const rel=path.relative(source,base);if(!rel.startsWith('..')&&!path.isAbsolute(rel))throw Error('このアプリを含むフォルダーはコピーできません');const destination=path.join(base,'projects',`${path.basename(source)}-${Date.now()}`);await fs.cp(source,destination,{recursive:true,filter:src=>!['node_modules','.git','.cowrite'].includes(path.basename(src))});return workspace.open(destination);}
 if(action==='save'||action==='wolf-import')return saveProject();
 if(action==='preview'||action==='capture'){await saveProject();const p=workspace.get();if(p.engine==='manifest')return {...workspace.view(),...await playDeclared(p,base)};if(p.engine==='wolf'){wolfPlay=await startWolf(p);return {...workspace.view(),pid:wolfPlay.process.pid};}if(action==='preview'&&!workspace.slot(args.id).file.endsWith('.ks'))throw Error('この文章表にはゲームの起動宣言がありません');return {...workspace.view(),...await playAndCapture(p,base,args.id,action==='capture')};}
 if(action==='wolf-play'){await saveProject();wolfPlay=await startWolf(workspace.get());return {...workspace.view(),pid:wolfPlay.process.pid};}
 if(action==='wolf-latest'){
  if(!wolfPlay||wolfPlay.root!==workspace.get().root||wolfPlay.process.exitCode!==null||wolfPlay.process.signalCode)throw Error('この机の「ゲーム内で見る」からゲームを起動してください');
  return {...workspace.view(),shown:await lastWolfSlot(workspace.get(),wolfPlay.run)};
 }
 if(action==='wolf-restart'){
  const checkpoint=await wolfCheckpoint(workspace.get());
  await saveProject();
  if(wolfPlay?.root===workspace.get().root)await stopOwnedWolf(wolfPlay);
  wolfPlay=await startWolf(workspace.get());
  let placed=null;if(live){placed=await placeLive();await watchLive();}
  return {...workspace.view(),checkpoint,pid:wolfPlay.process.pid,placed};
 }
 if(action==='live-start'){
  await saveProject();const p=workspace.get();if(p.engine!=='wolf')throw Error('遊びながら書くのは、ウディタのゲームだけです');
  if(!wolfPlay||wolfPlay.root!==p.root||wolfPlay.process.exitCode!==null||wolfPlay.process.signalCode)wolfPlay=await startWolf(p);
  if(!live&&window)live={normal:window.getBounds(),min:window.getMinimumSize()};
  const placed=await placeLive();await watchLive();
  return {...workspace.view(),pid:wolfPlay.process.pid,placed};
 }
 if(action==='live-stop'){stopLive();return workspace.view();}
 if(action==='add-line'){
  // Author 2026-11-19: a dialogue slot is added in the desk, right after the line the game shows.
  const p=workspace.get(),s=workspace.slot(args.after),w=s.locator.wolf;
  if(!w||w.code!==101||w.common===undefined)throw Error('台詞は、ウディタのコモンの本文の後ろに足せます');
  await workspace.save();
  const abs=path.join(p.root,s.file),source=await fs.readFile(abs,'utf8');
  const output=insertWolfMessage(source,w.common,w.command,String(args.text??''));
  const backup=path.join(p.root,'.cowrite','backups',new Date().toISOString().replaceAll(':','-')+'-add-line',s.file);
  await fs.mkdir(path.dirname(backup),{recursive:true});await fs.writeFile(backup,source);
  await fs.writeFile(abs+'.cowrite-tmp',output);await fs.rename(abs+'.cowrite-tmp',abs);
  shiftWolfIds(p.text_slots,s.file,w.common,w.command);await saveMetadata(p);
  const view=await workspace.open(p.root);
  const added=view.project.text_slots.find(x=>x.file===s.file&&x.locator.wolf?.common===w.common&&x.locator.wolf?.command===w.command+1);
  return {...view,added:added?.id??null};
 }
 if(action==='wolf-shot'){if(!wolfPlay)throw Error('先にこのゲームを起動してください');const s=workspace.slot(args.id);if(s.locator.codec!=='wolf')throw Error('ウディタの文章を選んでください');const capture=await captureWolf(workspace.get(),s,wolfPlay,base,args.verified===true);return {...workspace.view(),capture};}
 if(action==='frame'){const s=workspace.slot(args.id),frame=args.frame;if(!Array.isArray(frame)||frame.length!==4||!frame.every(Number.isFinite)||frame[0]<0||frame[1]<0||frame[2]<=0||frame[3]<=0)throw Error('画像の中に文章枠を指定してください');s.screen.frame=frame as [number,number,number,number];await saveMetadata(workspace.get());return workspace.view();}
 if(action==='refresh')return workspace.view();
 if(action==='reload'){const p=workspace.get(),folder=path.join(p.root,'.cowrite','recovery');await fs.mkdir(folder,{recursive:true});const recovery=path.join(folder,new Date().toISOString().replaceAll(':','-')+'.json');await fs.writeFile(recovery,JSON.stringify(p,null,2));return {...await workspace.open(p.root),recovery};}
 if(action==='shot'){const s=workspace.slot(args.id);if(!s.screen.shot)return {data:null};return {data:`data:image/png;base64,${(await fs.readFile(path.join(base,s.screen.shot))).toString('base64')}`};}
 return workspace.run(action,args);
 });queue=task.catch(()=>{});return task;});
if(primary)void app.whenReady().then(async()=>{window=new BrowserWindow({width:1540,height:1000,minWidth:1060,minHeight:700,backgroundColor:'#f6f3ed',title:'ゲーム執筆',webPreferences:{preload:path.join(base,'dist','preload.cjs'),contextIsolation:true,nodeIntegration:false}});window.on('closed',()=>{window=undefined;app.quit();});await window.loadFile(path.join(base,'ui','index.html'));if(activations)window.focus();await fs.writeFile(path.join(base,'.cache','startup.json'),JSON.stringify({at:new Date().toISOString(),pid:process.pid,executable:process.execPath,visible:window.isVisible()}));if(process.env.COWRITE_LAUNCH_PROOF==='1')setTimeout(()=>{if(window&&!window.isDestroyed())void window.webContents.capturePage().then(image=>fs.writeFile(path.join(base,'out','shortcut-first-start.png'),image.toPNG()));},500);});
app.on('window-all-closed',()=>app.quit());
