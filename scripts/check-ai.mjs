import * as fs from 'node:fs/promises';
import path from 'node:path';
import {loadProject,ai} from '../dist/core.js';
const p=await loadProject(path.resolve('test/fixtures/game'));p.permission='none';
const s=p.text_slots.find(s=>s.file.endsWith('fio_smoke.ks'));
const before=JSON.stringify(s);
try{const answer=await ai(p,s,'inspect',(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(60000)}));if(before!==JSON.stringify(s))throw Error('点検が文章を変更しました');await fs.writeFile('out/ai-inspection.json',JSON.stringify({at:new Date().toISOString(),endpoint:p.endpoint,model:p.model,permission:p.permission,slot:s.id,unchanged:true,answer},null,2));console.log('Local opus inspection succeeded; text unchanged.');}catch(e){await fs.writeFile('out/ai-inspection.json',JSON.stringify({at:new Date().toISOString(),error:String(e)},null,2));console.error(String(e));process.exitCode=1;}
