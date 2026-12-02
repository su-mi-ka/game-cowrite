import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {keepLatestRuns,KEEP_WOLF_RUNS} from '../dist/wolf-io.js';
test('保存のたびの控えは新しい方から残し、古い控えだけを消す',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cowrite-runs-'));
 const names=['2026-11-18T20-13-10.355Z','2026-11-19T04-54-54.075Z','2026-11-19T04-55-54.302Z','2026-11-20T01-00-00.000Z'];
 for(const n of names){await fs.mkdir(path.join(dir,n,'Data'),{recursive:true});await fs.writeFile(path.join(dir,n,'Data/a.dat'),n);}
 await fs.writeFile(path.join(dir,'note.txt'),'keep');
 assert.equal(await keepLatestRuns(dir,KEEP_WOLF_RUNS-1),2);
 assert.deepEqual((await fs.readdir(dir)).sort(),[names[2],names[3],'note.txt'].sort());
 assert.equal(await keepLatestRuns(dir,KEEP_WOLF_RUNS-1),0);
 assert.equal(await keepLatestRuns(path.join(dir,'missing'),2),0);
 await fs.rm(dir,{recursive:true,force:true});
});
