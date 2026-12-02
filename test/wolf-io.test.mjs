import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {Workspace} from '../dist/service.js';
import {importWolf} from '../dist/wolf-io.js';
const runtime=path.resolve('projects/wolf-sample');
const available=await fs.access(path.join(runtime,'Editor.exe')).then(()=>true,()=>false);
test('ウディタ公式TXT読み戻し→再出力で、変更した文章以外の正本が一致する',{skip:!available,timeout:60000},async()=>{
 await fs.mkdir('out/test-work',{recursive:true});const dir=await fs.mkdtemp(path.resolve('out/test-work/wolf-official-'));await fs.cp(runtime,dir,{recursive:true,filter:src=>path.basename(src)!=='.cowrite'});await fs.cp('test/fixtures/wolf/Data_AutoTXT',path.join(dir,'Data_AutoTXT'),{recursive:true});const w=new Workspace(path.resolve('.'));await w.open(dir);const s=w.get().text_slots.find(s=>s.locator.wolf?.commandId==='map:TitleMap:ev0:p0:c67');const before=await fs.readFile(path.join(dir,s.file),'utf8');await w.run('edit',{id:s.id,text:'フィオ\n「この文章は、共作の机から書き戻しました。'});await w.save();const changed=await fs.readFile(path.join(dir,s.file),'utf8');const a=before.split('\n'),b=changed.split('\n');assert.equal(a.length,b.length);assert.deepEqual(a.flatMap((line,i)=>line!==b[i]?[i+1]:[]),[s.locator.line]);
 const report=await importWolf(path.resolve('.'),dir);assert(report.verified);assert.equal(report.checked.length,10);assert.deepEqual(report.differences,[]);await w.open(dir);const again=w.slot(s.id);assert.equal(again.text,'フィオ\n「この文章は、共作の机から書き戻しました。');assert.equal(again.history.at(-1).text,s.history[0].text);await fs.writeFile('out/wolf-official-test.json',JSON.stringify({...report,root:dir,slot:s.id,commandId:s.locator.wolf.commandId,modifiedLine:s.locator.line},null,2));
});
