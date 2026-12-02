import {createHash} from 'node:crypto';
import type {Parsed,Slot} from './core.js';
export interface WolfLocation {commandId:string;command:number;code:number;stringIndex:number;event?:number;eventName?:string;page?:number;map?:string;x?:number;y?:number;common?:number;commonName?:string;indent:number;}
export function decodeWolf(text:string){return text.replaceAll('<\\n>','\n').replaceAll('\\"','"');}
export function encodeWolf(text:string){return text.replace(/\r\n|\r|\n/g,'<\\n>').replaceAll('"','\\"');}
export function wolfSpeaker(text:string){const first=text.split('\n')[0];return text.includes('\n')&&!/^【(?:下書き|作者執筆)】/.test(first)?first:'';}
function stringSpans(source:string,start:number){const result:{start:number;end:number;text:string}[]=[];let i=start;while(i<source.length){if(source[i]!== '"'){i++;continue;}const a=++i;while(i<source.length){if(source[i]==='\\'&&i+1<source.length){i+=2;continue;}if(source[i]==='"')break;i++;}if(i===source.length)throw Error('ウディタの文字列の引用符が閉じていません');result.push({start:a,end:i,text:source.slice(a,i)});i++;}return result;}
export function parseWolf(source:string,game:string,file:string):Parsed {
 const rows=source.split(/\r\n|\n|\r/),slots:Slot[]=[];let offset=0,line=0,inCommands=false,command=0,event=0,eventName='',page=-1,x=0,y=0,common=0,commonName='';const map=file.split('/').at(-1)!.split('.')[0];const isCommon=file.endsWith('CommonEvent.dat.Auto.txt');
 for(const row of source.match(/[^\r\n]*(?:\r\n|\r|\n|$)/g)??[]){if(!row)continue;line++;const raw=row.replace(/[\r\n]+$/,'');
  if(raw.startsWith('EVENT_ID=')){event=Number(raw.slice(9));page=-1;}else if(raw.startsWith('EVENT_NAME='))eventName=raw.slice(11);else if(raw.startsWith('EVENT_X='))x=Number(raw.slice(8));else if(raw.startsWith('EVENT_Y='))y=Number(raw.slice(8));else if(raw.startsWith('COMMON_ID='))common=Number(raw.slice(10));else if(raw.startsWith('COMMON_NAME='))commonName=raw.slice(12);
  if(raw==='WoditorEvCOMMAND_START'){inCommands=true;command=0;page++;}
  else if(raw==='WoditorEvCOMMAND_END')inCommands=false;
  else if(inCommands){command++;const m=/^\[(101|102)\]\[(\d+),(\d+)\]<(\d+)>\([^)]*\)\(/.exec(raw);if(m){const strings=stringSpans(raw,m[0].length);if(strings.length!==Number(m[3]))throw Error(`ウディタの文字列数が一致しません: ${file}:${line}`);const commandId=isCommon?`common:${common}:c${command}`:`map:${map}:ev${event}:p${page}:c${command}`;
    strings.forEach((value,stringIndex)=>{const text=decodeWolf(value.text);const key=commandId+(stringIndex?`:s${stringIndex}`:'');const wolf:WolfLocation={commandId,command,code:Number(m[1]),stringIndex,indent:Number(m[4]),...(isCommon?{common,commonName}:{map,event,eventName,page,x,y})};const scene=isCommon?`コモン ${common} ${commonName}`:`${map} / イベント${event} ${eventName} / ページ${page} / (${x}, ${y})`;slots.push({id:createHash('sha256').update(`${game}/${key}`).digest('hex').slice(0,24),game,file,locator:{start:offset+value.start,end:offset+value.end,line,codec:'wolf',key,wolf},scene,speaker:m[1]==='101'?wolfSpeaker(text):'',kind:m[1]==='102'?'選択肢':'文章',context:{source:raw,before:rows.slice(Math.max(0,line-3),line-1).join('\n'),after:rows.slice(line,line+2).join('\n'),condition:`イベントページ${isCommon?'（コモン）':page} / 字下げ${m[4]}`},limits:{},text,author:'human',status:text?'confirmed':'empty',history:[],screen:{scene,shot:null,frame:null,order:null}});});
  }}offset+=row.length;
 }return {source,slots};
}
export function withoutWolfMirror(source:string){return source.replace(/\[COMMAND_TEXT_START\][\s\S]*?\[COMMAND_TEXT_END\]/g,'[COMMAND_TEXT_MIRROR]');}
