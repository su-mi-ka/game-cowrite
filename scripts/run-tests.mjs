// 見本（ティラノ・ウディタ）が無い時は、それを使うテストのファイルを飛ばして残りを回す。
// 見本はエンジンの規約で再配布できないので、このリポジトリには入っていない（test/fixtures/README.md）。
//   node scripts/run-tests.mjs           … 回す
//   node scripts/run-tests.mjs --list    … 何を回し何を飛ばすかだけ出す
import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import path from 'node:path';

const needs = {
 'core.test.mjs': ['test/fixtures/game'],
 'ui.test.mjs': ['test/fixtures/game'],
 'desktop-flow.test.mjs': ['projects/wolf-sample'],
 'live-layout-ui.test.mjs': ['projects/wolf-sample'],
 'wolf-live-ui.test.mjs': ['projects/wolf-sample'],
 'wolf-io.test.mjs': ['projects/wolf-sample', 'test/fixtures/wolf'],
 'wolf.test.mjs': ['test/fixtures/wolf', 'docs/ウディタ見本/slots.json', 'docs/ウディタ見本/TitleMap.mps.Auto.txt'],
};
const files = fs.readdirSync('test').filter(f => f.endsWith('.test.mjs')).sort();
const run = [], skipped = [];
for (const f of files) {
 const missing = (needs[f] ?? []).filter(p => !fs.existsSync(p));
 if (missing.length) skipped.push(`${f}（無い: ${missing.join(', ')}）`); else run.push(path.join('test', f));
}
for (const s of skipped) console.log(`飛ばす: ${s}`);
console.log(`回す: ${run.length} ファイル／飛ばす: ${skipped.length} ファイル`);
if (process.argv.includes('--list') || !run.length) process.exit(0);
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...run], {stdio: 'inherit'});
process.exit(r.status ?? 1);
