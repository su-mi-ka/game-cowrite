import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {_electron as electron} from 'playwright';
// game-maker opens the desk on one game with --project=<root> (2026-11-18).
async function scratch(label){await fs.mkdir('out/test-work',{recursive:true});return fs.mkdtemp(path.resolve(`out/test-work/${label}-`));}
test('--project で起こすと、一覧を経ずにそのゲームの机が開く',{timeout:60000},async()=>{
 const root=await scratch('project-arg');const game=path.join(root,'courier');await fs.cp('test/fixtures/custom-game',game,{recursive:true});
 const app=await electron.launch({args:['.',`--project=${game}`],timeout:25000,env:{...process.env,COWRITE_WORK_ROOT:root,COWRITE_PROFILE:path.join(root,'.profile')}});
 try{
  const page=await app.firstWindow();
  await page.waitForFunction(()=>!document.getElementById('desk').hidden,null,{timeout:20000});
  assert.match(await page.locator('#notice').textContent(),/ゲーム制作から/);
  const state=await page.evaluate(()=>window.cowrite.call('refresh'));
  assert.equal(path.resolve(state.project.root),path.resolve(game));
  assert.equal(await page.evaluate(()=>window.cowrite.call('pending-project')),null,'一度開いた願いは二度使わない');
 }finally{await app.close();}
});
test('--project が無ければ、今までどおり一覧から始まる',{timeout:60000},async()=>{
 const root=await scratch('project-none');await fs.cp('test/fixtures/custom-game',path.join(root,'courier'),{recursive:true});
 const app=await electron.launch({args:['.'],timeout:25000,env:{...process.env,COWRITE_WORK_ROOT:root,COWRITE_PROFILE:path.join(root,'.profile')}});
 try{
  const page=await app.firstWindow();
  await page.getByRole('button',{name:'このゲームに書く'}).waitFor();
  assert.equal(await page.locator('#desk').isHidden(),true);
 }finally{await app.close();}
});
