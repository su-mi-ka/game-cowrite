import {_electron as electron} from 'playwright';
import * as fs from 'node:fs/promises';
const app=await electron.launch({args:['.'],timeout:25000});
try{const page=await app.firstWindow();await page.waitForSelector('.game-entry');await page.screenshot({path:'out/game-library.png'});const data=await page.evaluate(()=>window.cowrite.call('catalog'));await fs.writeFile('out/work-catalog.json',JSON.stringify(data,null,2));console.log(JSON.stringify(data.games.map(g=>({name:g.name,readable:g.readable,reason:g.reason}))));}finally{await app.close();}
