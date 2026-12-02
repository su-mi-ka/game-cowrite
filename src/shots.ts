import * as fs from 'node:fs/promises';
import path from 'node:path';
import {saveMetadata,type Project,type Slot} from './core.js';
export async function storeShot(p:Project,s:Slot,base:string,image:{getSize:()=>{width:number;height:number};toPNG:()=>Buffer},frame:[number,number,number,number]|null,order:number,run:string){const rel=`out/shots/${s.id}.png`,abs=path.join(base,rel);await fs.mkdir(path.dirname(abs),{recursive:true});try{await fs.copyFile(abs,abs+`.bak_${Date.now()}`);}catch(e:any){if(e.code!=='ENOENT')throw e;}await fs.writeFile(abs,image.toPNG());const size=image.getSize();s.screen={scene:s.scene,shot:rel,frame,order,capturedText:s.text,capturedAt:new Date().toISOString(),width:size.width,height:size.height,run};await saveMetadata(p);return rel;}
