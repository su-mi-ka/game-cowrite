import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {loadProject,parseKS,parseStrings,parseCSV,render,ai,change,confirm,saveMetadata,findings} from '../dist/core.js';
import {Workspace} from '../dist/service.js';
await fs.mkdir('out/test-work',{recursive:true});
const root=await fs.mkdtemp(path.resolve('out/test-work/core-'));
await fs.cp(path.resolve('test/fixtures/game'),root,{recursive:true,filter:src=>path.basename(src)!=='.cowrite'});
test('1: 実物の写しから二つの台本の台詞と地の文が出る',async()=>{
 const p=await loadProject(root);assert.equal(p.permission,'none');
 assert(p.text_slots.some(s=>s.file==='data/scenario/fio_smoke.ks'&&s.speaker==='あかね'&&s.text.includes('フィオが台本')));
 assert(p.text_slots.some(s=>s.file==='data/scenario/scene1.ks'&&s.kind==='地の文'&&s.text.includes('ゲームが簡単')));
 assert(p.text_slots.some(s=>s.file==='data/scenario/scene1.ks'&&s.kind==='選択肢'));
});
test('2: 一行だけ書き戻し、その他のバイト・BOM・改行・タグ・コメントは同一',async()=>{
 const original=await fs.readFile(path.join(root,'data/scenario/fio_smoke.ks'));const source=original.toString('utf8');const parsed=parseKS(source,'fixture','smoke.ks');const edit=structuredClone(parsed.slots[0]);edit.text='差し替えた一行です。';
 const result=render(parsed,[edit]);const a=Buffer.from(source.slice(0,edit.locator.start));const b=Buffer.from(source.slice(edit.locator.end));const out=Buffer.from(result);assert(out.subarray(0,a.length).equals(a));assert(out.subarray(out.length-b.length).equals(b));
 const other=parseKS('\uFEFF;コメント\r\n*intro\r\n#人\r\n前[font size=20]後[l]\r\n[glink text="" target="*x"]\r\n[iscript]\r\nlet text="見せない";\r\n[endscript]\r\n','g','x.ks');assert.equal(other.slots.length,3);const chosen=structuredClone(other.slots[2]);chosen.text='はい';assert.equal(render(other,[chosen]),other.source.replace('text=""','text="はい"'));assert.equal(parseKS(render(other,[chosen]),'g','x.ks').slots[2].id,chosen.id);
});
test('3: 任せない・提案・下書きの全内部操作と既存文章の保護',async()=>{
 const p=await loadProject(root);const s=structuredClone(p.text_slots[0]);let called=0;const fake=async()=>{called++;return {ok:true,json:async()=>({choices:[{message:{content:'候補の文章'}}]})};};
 for(const permission of ['none','suggest','draft']){p.permission=permission;for(const action of ['suggest','draft']) {const blocked=permission==='none'||action==='draft'&&permission!=='draft'||action==='draft'&&!!s.text;if(blocked)await assert.rejects(ai(p,s,action,fake));else await ai(p,s,action,fake);}}
 assert.equal(called,2);p.permission='none';assert.equal(await ai(p,s,'inspect',fake),'候補の文章');assert.equal(s.author,'human');
 p.permission='suggest';assert.equal(await ai(p,s,'suggest',fake),'候補の文章');assert.equal(s.author,'human');
 p.permission='draft';s.text='';await ai(p,s,'draft',fake);assert.equal(s.status,'draft');assert.equal(s.author,'ai');confirm(s);assert.equal(s.author,'ai');assert.equal(s.status,'confirmed');
});
test('4: 出どころ・履歴は保存と再読込で残る',async()=>{
 const dir=await fs.mkdtemp(path.resolve('out/test-work/history-'));await fs.writeFile(path.join(dir,'strings.json'),'{"npc":""}\r\n');const p=await loadProject(dir);let s=p.text_slots[0];change(s,'下書き','ai');change(s,'人が直した文章','human');confirm(s);const source=await fs.readFile(path.join(dir,'strings.json'),'utf8');await fs.writeFile(path.join(dir,'strings.json'),render(parseStrings(source,p.id,'strings.json'),p.text_slots));await saveMetadata(p);const again=await loadProject(dir);assert.deepEqual(again.text_slots[0].history,s.history);assert.equal(again.text_slots[0].author,'human-edited-ai');assert.equal(again.text_slots[0].id,s.id);
});
test('5: strings.json と Godot CSV の往復で内容も元のバイトも変わらない',()=>{
 for(const [source,parser] of [['\uFEFF{\r\n "a": "文章\\n二行目", "empty":"", "quote":"\\\""\r\n}\r\n',parseStrings],['\uFEFFkeys,ja,en\r\nnpc,"こんにちは, 世界",Hello\r\nitem,"二行\r\n説明","a ""quote"""\r\nempty,,\r\n',parseCSV]]){const p=parser(source,'g','table');assert.equal(render(p,p.slots),source);const changed=structuredClone(p.slots);changed[0].text='書き換え, "引用"';const updated=parser(render(p,changed),'g','table');assert.equal(updated.slots[0].text,changed[0].text);assert.deepEqual(updated.slots.slice(1).map(s=>s.text),p.slots.slice(1).map(s=>s.text));assert.deepEqual(updated.slots.map(s=>s.id),p.slots.map(s=>s.id));}
});
test('空き一覧はAIなしで作成できる',async()=>{const p=await loadProject(root);const s=structuredClone(p.text_slots[0]);s.text='';p.text_slots.push(s);assert(findings(p).some(x=>x.slot===s.id));});
test('日本語の画面文言がシェル経由の疑問符に潰れていない',async()=>{const html=await fs.readFile('ui/index.html','utf8');assert(!/\?{3,}/.test(html));for(const label of ['場所の表','画面の並び','未撮影','撮影結果を更新'])assert(html.includes(label));});
test('タグのパラメーター・配列式・複数行タグは本文に混じらない',async()=>{
 const source='; [未完のコメント\r\n[image storage=&tf.images[tf.index] folder="bgimage" ]\r\n[bg\r\n storage="room.jpg"\r\n time=10]\r\n#人\r\n本文です。[l]\r\n[iscript]\r\nlet a = [1,2];\r\n[endscript]\r\n';const p=parseKS(source,'g','test.ks');assert.deepEqual(p.slots.map(s=>s.text),['本文です。']);const project=await loadProject(root);assert(!project.text_slots.some(s=>s.text.includes('folder="bgimage"')));
});
test('実ファイルへ一行だけ保存し、空きにした行も再読込後に書き直せる',async()=>{
 const dir=await fs.mkdtemp(path.resolve('out/test-work/save-'));const source='\uFEFF;そのまま\r\n*start\r\n#人\r\n元の文章[l]\r\n次の文章[p]\r\n';await fs.writeFile(path.join(dir,'test.ks'),source);const w=new Workspace(path.resolve('.'));await w.open(dir);const id=w.get().text_slots[0].id;await w.run('edit',{id,text:'長さを変えた新しい文章'});await w.save();assert.equal(await fs.readFile(path.join(dir,'test.ks'),'utf8'),source.replace('元の文章','長さを変えた新しい文章'));
 await w.run('edit',{id,text:''});await w.save();await w.open(dir);assert.equal(w.slot(id).status,'empty');await w.run('edit',{id,text:'戻した文章'});await w.save();await w.open(dir);assert.equal(w.slot(id).text,'戻した文章');assert.equal(w.slot(id).history.length,3);assert.equal(w.slot(id).screen.shot,null);
});
