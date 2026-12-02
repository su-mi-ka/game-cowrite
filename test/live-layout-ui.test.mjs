import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {_electron as electron} from 'playwright';
import {importWolf} from '../dist/wolf-io.js';
const execute=promisify(execFile);

// Author 2026-11-19: 遊びながら書く puts the game on the right and the text it shows on the left,
// rewritable there, and dialogue slots are added from the same screen.
test('遊びながら書く: ゲームは右、出ている本文は左で書き換えられ、台詞を足して再開点へ戻れる',{timeout:120000},async()=>{
 await fs.mkdir('out/test-work',{recursive:true});const root=await fs.mkdtemp(path.resolve('out/test-work/live-layout-')),game=path.join(root,'game');
 await fs.cp('projects/wolf-sample',game,{recursive:true,filter:f=>path.basename(f)!=='.cowrite'});
 const file=path.join(game,'Data_AutoTXT/BasicData/CommonEvent.dat.Auto.txt');let source=await fs.readFile(file,'utf8');
 const next=source.indexOf('COMMON_ID=1\r\n');assert(next>0);
 let head=source.slice(0,next).replace(/COMMON_NAME=[^\r\n]*/,'COMMON_NAME=TXT_TEST_LIVE').replace('VALINPUT_NUM=3','VALINPUT_NUM=0');
 const commonCommands=[
  '[122][2,1]<0>(1600009,0)("TEST_EVENT")','[122][2,1]<0>(1600009,1536)(".cowrite/checkpoint.txt")',
  '[121][4,0]<0>(1600015,30,0,0)()','[220][2,0]<0>(0,1600015)()',
  '[122][2,1]<0>(1600009,0)("TXT_TEST_LIVE")','[122][2,1]<0>(1600009,1536)(".cowrite/current-slot.txt")',
  '[101][0,1]<0>()("透也<\\n>遊びながら書く一行目")','[0][0,0]<0>()()'];
 head=head.replace(/^COMMAND_NUM=\d+/m,`COMMAND_NUM=${commonCommands.length}`).replace(/WoditorEvCOMMAND_START[\s\S]*?WoditorEvCOMMAND_END/,'WoditorEvCOMMAND_START\r\n'+commonCommands.join('\r\n')+'\r\nWoditorEvCOMMAND_END');
 await fs.writeFile(file,head+source.slice(next));
 const map=path.join(game,'Data_AutoTXT/MapData/TitleMap.mps.Auto.txt');source=await fs.readFile(map,'utf8');
 const commands=['[180][1,0]<0>(30)()','[210][2,0]<0>(500000,0)()','[180][1,0]<0>(600)()','[0][0,0]<0>()()'];
 source=source.replace(/^COMMAND_NUM=\d+/m,`COMMAND_NUM=${commands.length}`).replace(/WoditorEvCOMMAND_START[\s\S]*?WoditorEvCOMMAND_END/,'WoditorEvCOMMAND_START\r\n'+commands.join('\r\n')+'\r\nWoditorEvCOMMAND_END');await fs.writeFile(map,source);
 await importWolf(path.resolve('.'),game);
 const app=await electron.launch({args:['.'],timeout:25000,env:{...process.env,COWRITE_WORK_ROOT:root,COWRITE_PROFILE:path.join(root,'.profile')}});
 const appProcess=app.process();let pids=[];
 try{
  const page=await app.firstWindow();
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setBackgroundThrottling(false));
  await page.getByRole('button',{name:'このゲームに書く'}).click();
  await page.waitForFunction(()=>!document.getElementById('desk').hidden,{},{polling:100});
  await page.getByRole('button',{name:'↗ 遊びながら書く'}).click();
  // the game announces the scene; its line appears on the left without pressing anything
  await page.waitForFunction(()=>[...document.querySelectorAll('#live-lines .live-line > textarea')].some(t=>t.value.includes('遊びながら書く一行目')),{},{timeout:40000,polling:200});
  assert.equal(await page.locator('#live-scene').innerText(),'TXT_TEST_LIVE');
  assert.ok(await page.locator('#live-panel').isVisible());assert.ok(!(await page.locator('.locations').isVisible()),'live mode shows one column');
  // window layout: the game against the right edge of the work area, the desk filling the left
  const desk=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getBounds());
  const found=(await execute('powershell.exe',['-NoProfile','-Command',`(Get-CimInstance Win32_Process -Filter "Name='Game.exe'" | Where-Object { $_.ExecutablePath -like '${game.replaceAll("'","''")}*' }).ProcessId`],{windowsHide:true})).stdout.trim().split(/\s+/).filter(Boolean).map(Number);
  assert.equal(found.length,1,'one Game.exe of the copy');pids=found;
  const placed=JSON.parse((await execute('python',['-I','-X','utf8','scripts/wolf-place.py',String(found[0]),'5'],{windowsHide:true})).stdout);
  const [gx,,gw]=placed.rect,[wx,,ww]=placed.work;
  assert.equal(gx+gw,wx+ww,'game is against the right edge');assert.equal(desk.x,wx,'desk starts at the left edge');assert.ok(Math.abs(desk.x+desk.width-gx)<=2,`desk ends where the game starts (${desk.x+desk.width} / ${gx})`);
  const shot=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'));
  await fs.writeFile('out/live-layout-desk.png',Buffer.from(shot,'base64'));
  // rewrite the shown line, then add a dialogue slot after it
  await page.locator('#live-lines .live-line > textarea').first().fill('透也\n左で書き換えた一行目');
  await page.getByRole('button',{name:'この後に台詞を足す'}).first().click();
  await page.getByLabel('足す台詞の話し手').fill('夜花');
  await page.getByLabel('足す台詞',{exact:true}).fill('足した二行目');
  await page.getByRole('button',{name:'足す',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('#live-lines .live-line').length===2&&!document.querySelector('.live-compose'),{},{timeout:20000,polling:100});
  assert.deepEqual(await page.locator('#live-lines .live-line > textarea').evaluateAll(t=>t.map(x=>x.value)),['透也\n左で書き換えた一行目','夜花\n足した二行目']);
  const written=await fs.readFile(file,'utf8');
  assert.ok(written.includes('[101][0,1]<0>()("透也<\\n>左で書き換えた一行目")\r\n[101][0,1]<0>()("夜花<\\n>足した二行目")\r\n[0][0,0]<0>()()'));
  assert.ok(written.includes(`COMMAND_NUM=${commonCommands.length+1}`));
  // into the game: the official import and re-export must agree, then the game restarts and announces the scene again
  await page.getByRole('button',{name:'保存して再開点へ'}).click();
  await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('再開点'),{},{timeout:60000,polling:200});
  const report=JSON.parse(await fs.readFile(path.join(game,'.cowrite','wolf-import-report.json'),'utf8'));assert.equal(report.verified,true);
  const again=(await execute('powershell.exe',['-NoProfile','-Command',`(Get-CimInstance Win32_Process -Filter "Name='Game.exe'" | Where-Object { $_.ExecutablePath -like '${game.replaceAll("'","''")}*' }).ProcessId`],{windowsHide:true})).stdout.trim().split(/\s+/).filter(Boolean).map(Number);
  assert.equal(again.length,1);assert.notEqual(again[0],found[0],'the game was started again');pids=again;
  const desk2=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getBounds());assert.deepEqual(desk2,desk,'still side by side after the restart');
  await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('いま画面に出ている本文'),{},{timeout:30000,polling:200});
  await page.waitForTimeout(800);
  await page.getByRole('button',{name:'遊びながら書くを終える'}).click();
  await page.waitForFunction(()=>!document.body.classList.contains('live-mode'),{},{timeout:10000,polling:100});
  const back=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getBounds());assert.ok(back.width>=1060,'the desk gets its own size back');
  await fs.writeFile('out/live-layout-proof.json',JSON.stringify({root:game,first:found[0],restarted:again[0],desk,placed,import:report.verified},null,2));
 }finally{for(const pid of pids){try{process.kill(pid)}catch{}}const close=app.close().catch(()=>{});await Promise.race([close,new Promise(r=>setTimeout(r,3000))]);if(appProcess.exitCode===null)appProcess.kill();}
});
