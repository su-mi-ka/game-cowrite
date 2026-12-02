import {test} from 'node:test';
import assert from 'node:assert/strict';
import {_electron as electron} from 'playwright';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {screenOrder} from '../dist/screen-order.js';
test('6〜8: Electron画面・実プレイ撮影・サムネイルの表示順',{timeout:60000},async()=>{
 await fs.mkdir('out/test-work',{recursive:true});
 const root=await fs.mkdtemp(path.resolve('out/test-work/ui-'));await fs.cp('test/fixtures/game',root,{recursive:true,filter:src=>path.basename(src)!=='.cowrite'});
 const app=await electron.launch({args:['.'],timeout:25000,env:{...process.env,ELECTRON_ENABLE_LOGGING:'0',COWRITE_SAMPLE_ROOT:root}});
 try{const page=await app.firstWindow();await page.getByRole('button',{name:'サンプルを開く',exact:true}).click();await page.waitForFunction(()=>document.getElementById('editor').disabled===false);
  assert.equal(await page.getByLabel('AIの権限').inputValue(),'none');assert(await page.getByRole('button',{name:'候補をもらう'}).isDisabled());assert(await page.getByRole('button',{name:'空きに下書き'}).isDisabled());
  for(const mode of ['suggest','draft']){const error=await page.evaluate(async mode=>{const data=await window.cowrite.call('demo');try{await window.cowrite.call('ai',{id:data.project.text_slots[0].id,mode});return '';}catch(e){return e.message;}},mode);assert.match(error,/任せません/);}
  await page.getByRole('button',{name:'縦書き',exact:true}).click();assert.equal(await page.getByLabel('文章を書く',{exact:true}).evaluate(e=>getComputedStyle(e).writingMode),'vertical-rl');await page.screenshot({path:'out/writing-desk-vertical.png'});await page.getByRole('button',{name:'横書き',exact:true}).click();
  await page.getByLabel('AIの権限').selectOption('suggest');await page.waitForFunction(()=>!document.getElementById('suggest').disabled);assert(await page.getByRole('button',{name:'空きに下書き'}).isDisabled());
  await page.getByLabel('AIの権限').selectOption('none');await page.waitForFunction(()=>document.getElementById('suggest').disabled);await page.screenshot({path:'out/writing-desk.png'});
  assert.equal(await page.title(),'game-cowrite | 書くための机');
  const result=await page.evaluate(()=>window.cowrite.call('capture'));
  await fs.writeFile('out/capture-diagnostics.json',JSON.stringify(result,null,2));
  const smoke=result.project.text_slots.filter(s=>s.file.endsWith('fio_smoke.ks'));
  assert.equal(smoke.length,2);assert.equal(result.observed.length,2,JSON.stringify(result.errors));
  for(const s of smoke){assert(s.screen.shot);assert.deepEqual(s.screen.shot,`out/shots/${s.id}.png`);assert((await fs.stat(s.screen.shot)).size>10000);assert(s.screen.frame);assert.equal(s.screen.capturedText,s.text);}
  assert.deepEqual(screenOrder([...smoke].reverse()).map(s=>s.id),result.observed);
  assert(smoke[0].screen.order<smoke[1].screen.order);
  const proof=JSON.parse(await fs.readFile('out/paint-proof.json','utf8'));assert(proof.chars.every(c=>c.opacity==='1'));assert(proof.text.includes(smoke[1].text));
  const tailInk=await app.evaluate(({nativeImage},{file,bounds})=>{const image=nativeImage.createFromPath(file),pixels=image.toBitmap(),width=image.getSize().width;const [x,y,w,h]=bounds;let ink=0;for(let row=Math.ceil(y);row<Math.floor(y+h);row++)for(let col=Math.ceil(x);col<Math.floor(x+w);col++){const i=(row*width+col)*4;if(pixels[i]>210&&pixels[i+1]>210&&pixels[i+2]>210)ink++;}return ink;},{file:path.resolve(smoke[1].screen.shot),bounds:proof.lastCharBounds});assert(tailInk>5,'撮影画像の末尾の句点がまだ描画されていない');
  assert(result.project.text_slots.filter(s=>!s.file.endsWith('fio_smoke.ks')).some(s=>s.screen.shot===null));
  const reopened=await page.evaluate(()=>window.cowrite.call('demo'));assert.deepEqual(reopened.project.text_slots.filter(s=>s.file.endsWith('fio_smoke.ks')).map(s=>s.screen),smoke.map(s=>s.screen));
  await page.getByRole('button',{name:'撮影結果を更新'}).click();await page.getByRole('button',{name:'画面の並び',exact:true}).click();await page.waitForSelector('.screen-card[data-order="1"] img');
  assert.deepEqual(await page.locator('.screen-card').evaluateAll(cards=>cards.filter(c=>c.dataset.order).map(c=>c.dataset.slotId)),result.observed);
  await page.locator('.screen-card[data-order="2"]').click();await page.waitForFunction(()=>!document.getElementById('shot-image').hidden);await page.getByLabel('書いている文章を枠へ重ねる').check();assert(await page.locator('#shot-frame').isVisible());assert.equal(await page.locator('#shot-frame').textContent(),smoke[1].text);
  await page.locator('.screen-panel').scrollIntoViewIfNeeded();await page.screenshot({path:'out/screen-correspondence.png'});await page.getByLabel('書いている文章を枠へ重ねる').uncheck();
  await page.locator('#shot-hit').click();assert.equal(await page.locator('#editor').getAttribute('data-slot-id'),smoke[1].id);await page.getByLabel('画面の枠で文章を書く').fill('画面をクリックして、台詞を書きました。');await page.getByRole('button',{name:/保存・書き戻す/}).click();await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('書き戻しました'));const updated=await fs.readFile(path.join(root,smoke[1].file),'utf8');assert(updated.includes('画面をクリックして、台詞を書きました。'));assert(!updated.includes(smoke[1].text));await fs.writeFile('out/novel-flow-proof.json',JSON.stringify({root,slot:smoke[1].id,text:'画面をクリックして、台詞を書きました。',shot:smoke[1].screen.shot,frame:smoke[1].screen.frame},null,2));
  await page.getByRole('button',{name:'場所の表',exact:true}).click();await page.locator('#scene-title').scrollIntoViewIfNeeded();await page.screenshot({path:'out/writing-desk.png'});
 }finally{await app.close();}
});
