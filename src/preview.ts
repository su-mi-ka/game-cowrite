import http from 'node:http';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import type {Slot} from './core.js';
const types:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.json':'application/json','.ks':'text/plain; charset=utf-8','.ogg':'audio/ogg','.mp3':'audio/mpeg','.woff2':'font/woff2'};
export function recorderScript(slots:Slot[]){return `(() => {
 const slots=${JSON.stringify(slots.map(s=>({id:s.id,file:s.file.split('/').pop(),line:s.locator.line-1,text:s.text,kind:s.kind})))};
 window.__cowrite={pending:null,events:[],ready:false,resume:null};
 const timer=setInterval(()=>{
  const k=window.TYRANO?.kag;if(!k?.ftag?.master_tag?.text)return;
  clearInterval(timer);const f=k.ftag,original=f.nextOrder;
  const seen=new Set();window.__cowrite.ready=true;
  f.nextOrder=function(...args){
   const tag=this.array_tag[this.current_order_index];const file=k.stat.current_scenario?.split('/').pop();
   const candidates=slots.filter(s=>s.file===file&&s.line===tag?.line&&(tag.name==='text'?s.text===tag.pm.val:['glink','link','button'].includes(tag.name)&&s.text===tag.pm.text));
   const s=candidates.find(s=>!seen.has(s.id));
   if(s){seen.add(s.id);const pending={id:s.id,text:s.text,file,line:tag.line,kind:s.kind};window.__cowrite.pending=pending;window.__cowrite.events.push(pending);
    window.__cowrite.resume=()=>{window.__cowrite.pending=null;window.__cowrite.resume=null;original.apply(this,args);};return;
   }return original.apply(this,args);
  };
 },5);
})();`;}
export async function preview(root:string,slots:Slot[],smoke=false){
 const script=recorderScript(slots);
 const server=http.createServer(async(req,res)=>{try{
  const pathname=decodeURIComponent(new URL(req.url!,'http://localhost').pathname);const rel=pathname==='/'?'index.html':pathname.slice(1);const abs=path.resolve(root,rel);const relative=path.relative(root,abs);if(relative.startsWith('..')||path.isAbsolute(relative)){res.writeHead(404).end();return;}
  let body:Buffer|string;if(rel==='__cowrite_recorder.js'){body=script;res.setHeader('Content-Type','text/javascript');}else{body=await fs.readFile(abs);if(rel==='index.html')body=body.toString('utf8').replace(/<head([^>]*)>/i,'<head$1><script src="/__cowrite_recorder.js"></script>');res.setHeader('Content-Type',types[path.extname(abs)]??'application/octet-stream');}
  res.setHeader('Cache-Control','no-store');res.end(body);
 }catch{res.writeHead(404).end('Not found');}});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const address=server.address() as import('node:net').AddressInfo;
 return {server,url:`http://127.0.0.1:${address.port}/index.html?${smoke?'smoke=1&':''}cowrite=1`};
}
