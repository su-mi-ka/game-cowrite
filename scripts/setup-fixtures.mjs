// 手元のティラノスクリプトとウディタから、テストの見本を作る。
//   node scripts/setup-fixtures.mjs --tyrano <ティラノスクリプト v6.00 のフォルダ> --wolf <WOLF RPG エディター 3.736 のフォルダ>
// どちらか片方だけでもよい。既に在る見本は消さずに止まる（作り直す時は --force）。
// ウディタの側は Editor.exe -txtoutput を走らせるので Windows が要る（窓は出ない）。
import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import path from 'node:path';

const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const force = process.argv.includes('--force');
const tyrano = arg('--tyrano'), wolf = arg('--wolf');
if (!tyrano && !wolf) { console.error('--tyrano か --wolf を渡してください'); process.exit(2); }

function fresh(dest) {
 if (fs.existsSync(dest)) { if (!force) throw Error(`${dest} は既に在ります（作り直すなら --force）`); fs.rmSync(dest, {recursive: true, force: true}); }
}

if (tyrano) {
 const dest = 'test/fixtures/game';
 if (!fs.existsSync(path.join(tyrano, 'data', 'scenario', 'first.ks')) || !fs.existsSync(path.join(tyrano, 'tyrano'))) throw Error(`${tyrano} にティラノスクリプトの data/scenario/first.ks と tyrano/ が見つかりません`);
 fresh(dest);
 fs.cpSync(tyrano, dest, {recursive: true, filter: s => path.basename(s) !== '.cowrite'});
 fs.copyFileSync('test/fixtures/setup/fio_smoke.ks', path.join(dest, 'data', 'scenario', 'fio_smoke.ks'));
 const first = path.join(dest, 'data', 'scenario', 'first.ks');
 let ks = fs.readFileSync(first, 'utf8');
 const hook = '@jump storage="fio_smoke.ks" cond="location.search.indexOf(\'smoke\')>=0"';
 if (!ks.includes(hook)) {
  const nl = ks.includes('\r\n') ? '\r\n' : '\n';
  const at = ks.indexOf('@jump storage="title.ks"');
  if (at < 0) throw Error('first.ks に @jump storage="title.ks" が見つかりません');
  ks = ks.slice(0, at) + ';フィオの確かめ用（?smoke を付けて開いた時だけ）' + nl + hook + nl + ks.slice(at);
  fs.writeFileSync(first, ks);
 }
 console.log(`ティラノの見本: ${dest}`);
}

const CMD = /^\[(\d+)\]\[(\d+),(\d+)\]<(\d+)>\(([^)]*)\)\((.*)\)$/;
function stringsOf(arg) {
 const out = []; let i = 0;
 while (i < arg.length) {
  if (arg[i] === '"') { let j = i + 1, buf = '';
   while (j < arg.length) { if (arg[j] === '\\' && j + 1 < arg.length) { buf += arg.slice(j, j + 2); j += 2; continue; } if (arg[j] === '"') break; buf += arg[j]; j++; }
   out.push(buf); i = j + 1; } else i++;
 }
 return out;
}
// tools と同じ形の slots.json（マップのイベントとコモンイベントの 101 文章・102 選択肢）。
function slots(game) {
 const base = path.join(game, 'Data_AutoTXT'), res = [];
 for (const f of fs.readdirSync(path.join(base, 'MapData')).sort()) {
  const L = fs.readFileSync(path.join(base, 'MapData', f), 'utf8').split(/\r?\n/);
  if (L.length && L[L.length - 1] === '') L.pop();
  let ev = null, name = null, x = null, y = null, page = null, incmd = false, n = 0; const map = f.split('.')[0];
  L.forEach((s, k) => { const ln = k + 1;
   if (s.startsWith('EVENT_ID=')) { ev = Number(s.slice(9)); page = -1; }
   else if (s.startsWith('EVENT_NAME=')) name = s.slice(11);
   else if (s.startsWith('EVENT_X=')) x = Number(s.slice(8));
   else if (s.startsWith('EVENT_Y=')) y = Number(s.slice(8));
   else if (s === 'WoditorEvCOMMAND_START') { incmd = true; page += 1; n = 0; }
   else if (s === 'WoditorEvCOMMAND_END') incmd = false;
   else if (incmd) { const m = CMD.exec(s); n += 1;
    if (m && (m[1] === '101' || m[1] === '102')) res.push({id: `map:${map}:ev${ev}:p${page}:c${n}`, kind: m[1] === '101' ? '文章' : '選択肢', file: `Data_AutoTXT/MapData/${f}`, line: ln, map, event: ev, event_name: name, x, y, page, indent: Number(m[4]), text: stringsOf(m[6])}); }
  });
 }
 const common = path.join(base, 'BasicData', 'CommonEvent.dat.Auto.txt');
 if (fs.existsSync(common)) {
  const L = fs.readFileSync(common, 'utf8').split(/\r?\n/); let cid = null, cname = null, incmd = false, n = 0;
  L.forEach((s, k) => { const ln = k + 1;
   if (s.startsWith('COMMON_ID=')) cid = Number(s.slice(10));
   else if (s.startsWith('COMMON_NAME=')) cname = s.slice(12);
   else if (s === 'WoditorEvCOMMAND_START') { incmd = true; n = 0; }
   else if (s === 'WoditorEvCOMMAND_END') incmd = false;
   else if (incmd) { const m = CMD.exec(s); n += 1;
    if (m && (m[1] === '101' || m[1] === '102')) res.push({id: `common:${cid}:c${n}`, kind: m[1] === '101' ? '文章' : '選択肢', file: 'Data_AutoTXT/BasicData/CommonEvent.dat.Auto.txt', line: ln, common: cid, common_name: cname, indent: Number(m[4]), text: stringsOf(m[6])}); }
  });
 }
 return res;
}

if (wolf) {
 const dest = 'projects/wolf-sample', fixture = 'test/fixtures/wolf', docs = 'docs/ウディタ見本';
 if (!fs.existsSync(path.join(wolf, 'Editor.exe')) || !fs.existsSync(path.join(wolf, 'Data'))) throw Error(`${wolf} に Editor.exe と Data が見つかりません`);
 fresh(dest); fresh(fixture); fresh(docs);
 fs.cpSync(wolf, dest, {recursive: true, filter: s => path.basename(s) !== '.cowrite'});
 const r = spawnSync(path.resolve(dest, 'Editor.exe'), ['-txtoutput', '-target', 'ALL', '-txt_folder', 'Data_AutoTXT'], {cwd: dest, stdio: 'ignore', timeout: 120000});
 if (r.status !== 0 || !fs.existsSync(path.join(dest, 'Data_AutoTXT', 'MapData'))) throw Error(`Editor.exe -txtoutput が通りませんでした（終了 ${r.status}）`);
 fs.cpSync(path.join(dest, 'Data_AutoTXT'), path.join(fixture, 'Data_AutoTXT'), {recursive: true});
 fs.mkdirSync(docs, {recursive: true});
 fs.copyFileSync(path.join(dest, 'Data_AutoTXT', 'MapData', 'TitleMap.mps.Auto.txt'), path.join(docs, 'TitleMap.mps.Auto.txt'));
 const s = slots(dest);
 fs.writeFileSync(path.join(docs, 'slots.json'), JSON.stringify(s, null, 1));
 console.log(`ウディタの見本: ${dest}・${fixture}・${docs}（文章と選択肢 ${s.length} 件）`);
}
