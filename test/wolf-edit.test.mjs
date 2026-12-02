import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseWolf} from '../dist/wolf.js';
import {insertWolfMessage,shiftWolfIds} from '../dist/wolf-edit.js';

const FILE='Data_AutoTXT/BasicData/CommonEvent.dat.Auto.txt';
const common=(id,name,commands)=>[`COMMON_ID=${id}`,`COMMON_NAME=${name}`,`COMMAND_NUM=${commands.length}`,'WoditorEvCOMMAND_START',...commands,'WoditorEvCOMMAND_END','--','[COMMAND_TEXT_START]','[COMMAND_TEXT_END]'];
const source=(eol)=>['[COMMON_EVENT_TEXT_OUTPUT]','COMMON_EVENT_NUM=2','--------------------------',
 ...common(600,'TXT_A',['[101][0,1]<0>()("透也<\\n>一行目")','[101][0,1]<0>()("夜花<\\n>二行目")','[0][0,0]<0>()()']),
 '--------------------------',...common(601,'TXT_B',['[101][0,1]<0>()("別の場面")','[0][0,0]<0>()()']),''].join(eol);

for(const eol of ['\r\n','\n'])test(`本文の後ろに台詞を一つ足し、命令の数だけ増やす (${JSON.stringify(eol)})`,()=>{
 const before=source(eol),after=insertWolfMessage(before,600,1,'灯\n「足した台詞」');
 const lines=after.split(eol),old=before.split(eol);
 assert.equal(lines.length,old.length+1);
 assert.equal(lines[lines.indexOf('COMMON_ID=600')+2],'COMMAND_NUM=4');
 assert.equal(lines[lines.indexOf('COMMON_ID=601')+2],'COMMAND_NUM=2','別のコモンは変わらない');
 const parsed=parseWolf(after,'g',FILE).slots.filter(s=>s.locator.wolf.common===600).map(s=>s.text);
 assert.deepEqual(parsed,['透也\n一行目','灯\n「足した台詞」','夜花\n二行目']);
 assert.ok(!after.includes('\r\r'),'改行を混ぜない');
});

test('足した後ろの行は、前と同じ記録（id）を持ち越す',()=>{
 const before=source('\r\n'),slots=parseWolf(before,'g',FILE).slots;
 const second=slots.find(s=>s.text==='夜花\n二行目'),other=slots.find(s=>s.text==='別の場面'),first=slots[0];
 const ids={first:first.id,other:other.id};
 shiftWolfIds(slots,FILE,600,1);
 const fresh=parseWolf(insertWolfMessage(before,600,1,'\n地の文'),'g',FILE).slots;
 assert.equal(fresh.find(s=>s.text==='夜花\n二行目').id,second.id,'後ろの行のidは新しい位置のid');
 assert.equal(first.id,ids.first);assert.equal(other.id,ids.other,'前の行と別のコモンは動かない');
 const added=fresh.find(s=>s.text==='\n地の文');assert.ok(!slots.some(s=>s.id===added.id),'足した行は誰の記録も受け継がない');
});

test('当て推量をしない: 空の台詞・選択肢の後ろ・命令の数が合わない時は断る',()=>{
 const before=source('\n');
 assert.throws(()=>insertWolfMessage(before,600,1,'  \n '),/空の台詞/);
 assert.throws(()=>insertWolfMessage(before,600,3,'x'),/本文/);
 assert.throws(()=>insertWolfMessage(before,700,1,'x'),/見つかりません/);
 assert.throws(()=>insertWolfMessage(before.replace('COMMAND_NUM=3','COMMAND_NUM=5'),600,1,'x'),/数が合いません/);
 assert.throws(()=>insertWolfMessage(before,600,9,'x'),/位置/);
});

test('引用符と改行はウディタの書き方に直す',()=>{
 const after=insertWolfMessage(source('\n'),601,1,'"引用"\n二行');
 assert.ok(after.includes('[101][0,1]<0>()("\\"引用\\"<\\n>二行")'));
});
