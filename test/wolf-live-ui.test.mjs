import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {_electron as electron} from 'playwright';
import {importWolf} from '../dist/wolf-io.js';
async function bounded(p,label){let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out: '+label)),8000)})])}finally{clearTimeout(timer)}}

test('写しのGame.exeの本文合図から執筆欄を開き、その本文だけ保存する',{timeout:90000},async()=>{
 await fs.mkdir('out/test-work',{recursive:true});const root=await fs.mkdtemp(path.resolve('out/test-work/live-ui-')),game=path.join(root,'game');
 await fs.cp('projects/wolf-sample',game,{recursive:true,filter:f=>path.basename(f)!=='.cowrite'});
 const file=path.join(game,'Data_AutoTXT/BasicData/CommonEvent.dat.Auto.txt');let source=await fs.readFile(file,'utf8');
 const next=source.indexOf('COMMON_ID=1\r\n');assert(next>0);
 let head=source.slice(0,next).replace(/COMMON_NAME=[^\r\n]*/,'COMMON_NAME=TXT_TEST_LIVE').replace('VALINPUT_NUM=3','VALINPUT_NUM=0');
 const commonCommands=[
  '[122][2,1]<0>(1600009,0)("TEST_EVENT")','[122][2,1]<0>(1600009,1536)(".cowrite/checkpoint.txt")',
  '[121][4,0]<0>(1600015,30,0,0)()','[220][2,0]<0>(0,1600015)()',
  '[122][2,1]<0>(1600009,0)("TXT_TEST_LIVE")','[122][2,1]<0>(1600009,1536)(".cowrite/current-slot.txt")',
  '[101][0,1]<0>()("【下書き】TEST<\\n>表示合図から開く本文")','[0][0,0]<0>()()'];
 head=head.replace(/^COMMAND_NUM=\d+/m,`COMMAND_NUM=${commonCommands.length}`).replace(/WoditorEvCOMMAND_START[\s\S]*?WoditorEvCOMMAND_END/,'WoditorEvCOMMAND_START\r\n'+commonCommands.join('\r\n')+'\r\nWoditorEvCOMMAND_END');
 await fs.writeFile(file,head+source.slice(next));
 const map=path.join(game,'Data_AutoTXT/MapData/TitleMap.mps.Auto.txt');source=await fs.readFile(map,'utf8');
 const commands=['[180][1,0]<0>(30)()','[210][2,0]<0>(500000,0)()','[180][1,0]<0>(600)()','[0][0,0]<0>()()'];
 source=source.replace(/^COMMAND_NUM=\d+/m,`COMMAND_NUM=${commands.length}`).replace(/WoditorEvCOMMAND_START[\s\S]*?WoditorEvCOMMAND_END/,'WoditorEvCOMMAND_START\r\n'+commands.join('\r\n')+'\r\nWoditorEvCOMMAND_END');await fs.writeFile(map,source);
 await importWolf(path.resolve('.'),game);
 const app=await electron.launch({args:['.'],timeout:25000,env:{...process.env,COWRITE_WORK_ROOT:root,COWRITE_PROFILE:path.join(root,'.profile')}});let pid;
 const appProcess=app.process();
 try{
  const page=await app.firstWindow();
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setBackgroundThrottling(false));
  console.log('live-ui: imported, app launched');
  await page.getByRole('button',{name:'このゲームに書く'}).click();
  await page.waitForFunction(()=>!document.getElementById('desk').hidden,{},{polling:100});
  const boot=await page.evaluate(()=>window.cowrite.call('wolf-play'));pid=boot.pid;
  let shown;for(let i=0;i<30;i++){try{shown=await page.evaluate(()=>window.cowrite.call('wolf-latest'));break}catch{await new Promise(r=>setTimeout(r,200))}}
  assert.equal(shown?.shown.commonName,'TXT_TEST_LIVE','Game.exe did not announce the text slot');
  console.log('live-ui: Game.exe signal received');
  await page.getByRole('button',{name:'直前の場面を書く',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('scene-title').textContent.includes('TXT_TEST_LIVE'),{},{polling:100});
  assert.equal(await page.locator('#speaker').innerText(),'文章');
  const id=await page.locator('#editor').getAttribute('data-slot-id');
  assert.equal(await page.locator('#editor').inputValue(),'【下書き】TEST\n表示合図から開く本文');
  const capture=await page.evaluate(id=>window.cowrite.call('wolf-shot',{id,verified:true}),id);
  const shot=capture.project.text_slots.find(s=>s.id===id).screen.shot;
  const before=await fs.readFile(file,'utf8');await page.locator('#editor').fill('透也\n遊びながら書いた本文');
  await page.getByRole('button',{name:/保存・書き戻す/}).click();
  await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('書き戻しました'),{},{timeout:30000,polling:100});
  console.log('live-ui: saved and reexport verified');
  assert.equal(await bounded(page.evaluate(()=>document.getElementById('speaker').textContent),'speaker after save'),'透也');
  console.log('live-ui: speaker updated');
  const after=await fs.readFile(file,'utf8'),afterLines=after.split('\n'),beforeLines=before.split('\n');assert.equal(beforeLines.length,afterLines.length);const changed=beforeLines.flatMap((line,i)=>line!==afterLines[i]?[{line:i+1,before:line,after:afterLines[i]}]:[]);console.log('live-ui: changed lines',JSON.stringify(changed));assert.equal(changed.length,1);
  const png=await bounded(app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64')),'writing screenshot');
  await fs.writeFile('out/wolf-live-writing.png',Buffer.from(png,'base64'));
  console.log('live-ui: screenshot recorded');
  assert.equal(await page.locator('#wolf-restart').innerText(),'保存して再開点へ');
  const oldPid=pid,resumed=await page.evaluate(()=>window.cowrite.call('wolf-restart'));pid=resumed.pid;
  assert.equal(resumed.checkpoint.event,'TEST_EVENT');assert.notEqual(pid,oldPid);assert.throws(()=>process.kill(oldPid,0));
  await fs.writeFile('out/wolf-live-proof.json',JSON.stringify({root:game,pid,oldPid,slot:id,signal:'TXT_TEST_LIVE',engineShot:shot,changedLines:1,restartVerified:true,checkpointTitleRestoreVerified:false},null,2));
  console.log('live-ui: checkpoint restart verified');
 }finally{if(pid){try{process.kill(pid)}catch{}}const close=app.close().catch(()=>{});await Promise.race([close,new Promise(r=>setTimeout(r,3000))]);if(appProcess.exitCode===null)appProcess.kill();}
});
