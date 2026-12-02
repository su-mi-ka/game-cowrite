import {createHash} from 'node:crypto';
import {encodeWolf,type WolfLocation} from './wolf.js';

// Author 2026-11-19: dialogue slots are added in the desk, at the line the game is showing.
// A line is one message command ([101]) of a common in CommonEvent.dat.Auto.txt. The new one goes right
// after the line it was asked for, at the same indent, and COMMAND_NUM grows by one. Nothing else moves.

/** Returns the new source. Refuses rather than guesses: the common, the line and the command count must all be found. */
export function insertWolfMessage(source:string,common:number,after:number,text:string){
 if(!text.trim())throw Error('空の台詞は足せません');
 const eol=source.includes('\r\n')?'\r\n':'\n';
 const head=`COMMON_ID=${common}${eol}`;
 let start=source.startsWith(head)?0:source.indexOf(eol+head);
 if(start<0)throw Error(`コモン ${common} が見つかりません`);
 if(start>0)start+=eol.length;
 const next=source.indexOf(eol+'COMMON_ID=',start+head.length);
 const end=next<0?source.length:next+eol.length;
 const block=source.slice(start,end);
 const count=/^COMMAND_NUM=(\d+)\r?$/m.exec(block);
 const open='WoditorEvCOMMAND_START'+eol,close='WoditorEvCOMMAND_END';
 const a=block.indexOf(open),b=block.indexOf(close,a+open.length);
 if(!count||a<0||b<0||count.index>a)throw Error(`コモン ${common} の命令の並びを読めません`);
 const lines=block.slice(a+open.length,b).split(eol);
 if(lines.at(-1)==='')lines.pop();
 if(lines.length!==Number(count[1]))throw Error(`コモン ${common} の命令の数が合いません（${count[1]} と ${lines.length}）`);
 if(!Number.isInteger(after)||after<1||after>lines.length)throw Error('台詞を足す位置が見つかりません');
 const anchor=/^\[101\]\[\d+,\d+\]<(\d+)>/.exec(lines[after-1]);
 if(!anchor)throw Error('台詞は、本文（文章の表示）の後ろにだけ足せます');
 lines.splice(after,0,`[101][0,1]<${anchor[1]}>()("${encodeWolf(text)}")`);
 const commands=block.slice(0,a).replace(/^COMMAND_NUM=\d+/m,`COMMAND_NUM=${lines.length}`)+open+lines.join(eol)+eol+block.slice(b);
 return source.slice(0,start)+commands+source.slice(end);
}

/** The id the desk gives a WOLF text (wolf.ts parseWolf): it is keyed by the command's place in the common. */
export function wolfSlotId(game:string,key:string){return createHash('sha256').update(`${game}/${key}`).digest('hex').slice(0,24);}

/** After a line is inserted, the lines below it are one command further down. Give their saved records
 * (history, author, shots) the ids they will have, so nothing is attached to the wrong line. */
export function shiftWolfIds(slots:{id:string;game:string;file:string;locator:{key?:string;wolf?:WolfLocation}}[],file:string,common:number,after:number){
 const moved:string[]=[];
 for(const s of slots){const w=s.locator.wolf;if(s.file!==file||!w||w.common!==common||w.command<=after)continue;
  const command=w.command+1,commandId=`common:${common}:c${command}`,key=commandId+(w.stringIndex?`:s${w.stringIndex}`:'');
  s.locator.wolf={...w,command,commandId};s.locator.key=key;s.id=wolfSlotId(s.game,key);moved.push(s.id);}
 return moved;
}
