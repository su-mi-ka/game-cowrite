import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {loadProject,render} from '../dist/core.js';
import {parseWolf,encodeWolf,decodeWolf,withoutWolfMirror} from '../dist/wolf.js';
const root=path.resolve('test/fixtures/wolf');
test('ウディタ見本270コマンドがすべて同じ場所・文字列で読める',async()=>{
 const expected=JSON.parse(await fs.readFile('docs/ウディタ見本/slots.json','utf8'));const p=await loadProject(root);assert.equal(p.engine,'wolf');const groups=new Set(p.text_slots.map(s=>s.locator.wolf.commandId));assert.equal(groups.size,expected.length);
 for(const row of expected){const actual=p.text_slots.filter(s=>s.locator.wolf.commandId===row.id);assert.deepEqual(actual.map(s=>s.text),row.text.map(decodeWolf),row.id);assert(actual.every(s=>s.file===row.file&&s.locator.line===row.line));for(const s of actual){assert.equal(s.locator.wolf.event,row.event);assert.equal(s.locator.wolf.common,row.common);assert.equal(s.screen.shot,null);}}
 assert.equal(p.text_slots.length,new Set(p.text_slots.map(s=>s.id)).size);
});
test('ウディタの変更はコマンド内の文字列一箇所だけ。説明文の写しや数値は不変',async()=>{
 const source=await fs.readFile('docs/ウディタ見本/TitleMap.mps.Auto.txt','utf8');const parsed=parseWolf(source,'wolf','Data_AutoTXT/MapData/TitleMap.mps.Auto.txt');const chosen=structuredClone(parsed.slots.find(s=>s.locator.wolf.command===67));chosen.text='フィオ\n「この文章は、共作の机から書き戻しました。';const output=render(parsed,[chosen]);assert.equal(output,source.slice(0,chosen.locator.start)+encodeWolf(chosen.text)+source.slice(chosen.locator.end));assert.equal(output.split('\n').length,source.split('\n').length);assert.equal(output.slice(output.indexOf('[COMMAND_TEXT_START]')),source.slice(source.indexOf('[COMMAND_TEXT_START]')));assert.equal(parseWolf(output,'wolf','Data_AutoTXT/MapData/TitleMap.mps.Auto.txt').slots.find(s=>s.locator.wolf.command===67).id,chosen.id);
});
test('ウディタ選択肢を一つずつ編集し、空欄・改行・制御文字を保つ',()=>{
 const source='EVENT_ID=4\r\nEVENT_NAME=案内人\r\nEVENT_X=3\r\nEVENT_Y=2\r\nWoditorEvCOMMAND_START\r\n[102][1,2]<1>(2)("はい","")\r\n[101][0,1]<1>()("\\c[1]色<\\n>次の行")\r\nWoditorEvCOMMAND_END\r\n';const parsed=parseWolf(source,'g','Data_AutoTXT/MapData/MapA.mps.Auto.txt');assert.equal(parsed.slots.length,3);assert.equal(parsed.slots[1].status,'empty');const s=structuredClone(parsed.slots[1]);s.text='いいえ';const after=render(parsed,[s]);assert.equal(after,source.replace('("はい","")','("はい","いいえ")'));assert.equal(parseWolf(after,'g','Data_AutoTXT/MapData/MapA.mps.Auto.txt').slots[2].text,'\\c[1]色\n次の行');assert.equal(withoutWolfMirror(source),source);
});
