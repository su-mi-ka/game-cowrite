import * as fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {ai,change,confirm,findings,loadProject,parse,render,relevant,saveMetadata,type Project,type Slot} from './core.js';
export class Workspace {
 project?:Project;
 sources=new Map<string,string>();
 fingerprints=new Map<string,string>();
 proposals=new Map<string,string>();
 constructor(public base:string){}
 async open(root:string){
  const resolved=await fs.realpath(root);const base=await fs.realpath(this.base);const relative=path.relative(base,resolved);if(relative.startsWith('..')||path.isAbsolute(relative))throw Error('この作業フォルダー内の写しを開いてください');
  this.project=await loadProject(resolved);this.sources.clear();this.proposals.clear();this.fingerprints.clear();for(const file of new Set(this.project.text_slots.map(s=>s.file)))this.sources.set(file,await fs.readFile(path.join(resolved,file),'utf8'));await this.snapshot();return this.view();
 }
 get(){if(!this.project)throw Error('先にゲームを開いてください');return this.project;}
 slot(id:string){const s=this.get().text_slots.find(s=>s.id===id);if(!s)throw Error('文章が見つかりません');return s;}
 parsed(source:string,file:string){const p=this.get(),parsed=parse(source,p.id,file,p.manifest);for(const s of p.text_slots.filter(s=>s.file===file&&s.sourceText===''&&!parsed.slots.some(x=>x.id===s.id)))parsed.slots.push({...s,text:''});return parsed;}
 async digest(file:string){return createHash('sha256').update(await fs.readFile(file)).digest('hex');}
 async snapshot(){const p=this.get();const inputs=[...this.sources.keys()].map(file=>path.join(p.root,file));if(p.manifest)inputs.push(path.join(p.root,'cowrite.json'));if(p.engine==='wolf'){const visit=async(dir:string)=>{for(const e of await fs.readdir(dir,{withFileTypes:true}).catch((e:any)=>{if(e.code==='ENOENT')return [];throw e;})){const f=path.join(dir,e.name);if(e.isDirectory())await visit(f);else if(/\.(?:dat|mps|project)$|\.Auto\.txt$/i.test(e.name))inputs.push(f);}};await visit(path.join(p.root,'Data'));await visit(path.join(p.root,'Data_AutoTXT'));}for(const file of inputs)this.fingerprints.set(file,await this.digest(file));}
 async assertUnchanged(){for(const [file,expected]of this.fingerprints){let actual='';try{actual=await this.digest(file);}catch{}if(actual!==expected)throw Error(`ファイルが外部で変わりました。書き込まずに停止しました: ${path.relative(this.get().root,file)}（再読込が必要です）`);}}
 view(){const p=this.get();return {project:p,findings:findings(p)};}
 async save(){const p=this.get();await this.assertUnchanged();const plans=[];
  for(const [file,source] of this.sources){const abs=path.join(p.root,file);if(await fs.readFile(abs,'utf8')!==source)throw Error(`${file} が外部で変わりました。保存前に再読込が必要です`);plans.push({file,abs,source,output:render(this.parsed(source,file),p.text_slots.filter(s=>s.file===file))});}
  const backup=path.join(p.root,'.cowrite','backups',new Date().toISOString().replaceAll(':','-')+'-'+Date.now());
  for(const plan of plans){if(plan.source===plan.output)continue;const dest=path.join(backup,plan.file);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,plan.source);await fs.writeFile(plan.abs+'.cowrite-tmp',plan.output);await this.assertUnchanged();await fs.rename(plan.abs+'.cowrite-tmp',plan.abs);this.fingerprints.set(plan.abs,await this.digest(plan.abs));}
  for(const plan of plans){this.sources.set(plan.file,plan.output);const fresh=parse(plan.output,p.id,plan.file,p.manifest);const edits=p.text_slots.filter(s=>s.file===plan.file);const original=parse(plan.source,p.id,plan.file,p.manifest);for(const s of edits){const n=fresh.slots.find(x=>x.id===s.id);if(n){s.locator=n.locator;s.context=n.context;s.sourceText=n.text;}else if(!s.text&&s.file.endsWith('.ks')){const before=edits.filter(e=>e.locator.start<s.locator.start);const prefix=render({source:plan.source.slice(0,s.locator.start),slots:original.slots},before);s.locator={...s.locator,start:prefix.length,end:prefix.length};s.sourceText='';}}}
  await saveMetadata(p);return this.view();
 }
 async run(action:string,args:any={}){const p=this.get();
  if(action==='edit'){const s=this.slot(args.id);const text=String(args.text);render(this.parsed(this.sources.get(s.file)!,s.file),[{...s,text}]);if(text!==s.text)change(s,text,'human');}
  else if(action==='confirm')confirm(this.slot(args.id));
  else if(action==='permission'){if(!['none','suggest','draft'].includes(args.value))throw Error('不明な権限です');p.permission=args.value;this.proposals.clear();await saveMetadata(p);}
  else if(action==='settings'){const endpoint=String(args.endpoint);const url=new URL(endpoint);if(url.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('手元の HTTP 接続先を指定してください');p.endpoint=endpoint;p.model=String(args.model||'opus');await saveMetadata(p);}
  else if(action==='limit'){const s=this.slot(args.id);const n=Number(args.value);if(!Number.isInteger(n)||n<0)throw Error('字数は0以上の整数にしてください');s.limits=n?{characters:n}:{};}
  else if(action==='ai'){
   const s=this.slot(args.id);const permission=p.permission;const text=await ai(p,structuredClone(s),args.mode);
   if(permission!==p.permission)throw Error('待機中に権限が変わりました。再実行してください');
   if(args.mode==='draft'){if(s.text)throw Error('待機中に文章が変わりました');render(this.parsed(this.sources.get(s.file)!,s.file),[{...s,text}]);change(s,text,'ai','draft');}
   if(args.mode==='suggest')this.proposals.set(s.id,text);
   return {...this.view(),answer:text};
  }
  else if(action==='adopt'){if(p.permission==='none')throw Error('AI に文章を任せない設定です');const s=this.slot(args.id);const proposal=this.proposals.get(s.id);if(!proposal)throw Error('採用する候補がありません');render(this.parsed(this.sources.get(s.file)!,s.file),[{...s,text:proposal}]);change(s,proposal,'ai','adopt');this.proposals.delete(s.id);}
  else if(action==='context')return {sections:relevant(p,this.slot(args.id))};
  else if(action==='save')return await this.save();
  else throw Error('不明な操作です');return this.view();
 }
}
