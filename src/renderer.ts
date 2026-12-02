import type {Project,Slot} from './core.js';
import {screenOrder} from './screen-order.js';
declare global {interface Window{cowrite:{call:(action:string,args?:unknown)=>Promise<any>;onPending?:(cb:()=>void)=>void;onLive?:(cb:(data:any)=>void)=>void}}}
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const call=(action:string,args?:unknown)=>window.cowrite.call(action,args);
let p:Project|undefined,selected='',filter='all',dirty=false,answer='',answerMode='',viewMode='file';
let viewedId='',screenEditing=false,drawing=false,dragStart:{x:number;y:number}|undefined;
// 遊びながら書く state (author 2026-11-19); declared here because library() runs flush() while the module loads.
let liveOn=false,liveScene='';const liveDraft=new Map<string,string>();
const shotCache=new Map<string,string>();
const editor=$<HTMLTextAreaElement>('editor');
const liveTools=document.createElement('div');liveTools.className='write-actions';liveTools.hidden=true;
const lastButton=document.createElement('button');lastButton.textContent='直前の場面を書く';lastButton.id='wolf-latest';
const restartButton=document.createElement('button');restartButton.textContent='保存して再開点へ';restartButton.id='wolf-restart';restartButton.title='文章を保存し、この机で起動したゲームを起こし直します。タイトルで「再開点」を選ぶと事件の開始地点へ戻ります。結果の文章を見るには課題をやり直します。';
const liveChoices=document.createElement('div');liveChoices.id='wolf-live-choices';
liveTools.append(lastButton,restartButton,liveChoices);document.querySelector('.write-actions')!.after(liveTools);
restartButton.onclick=()=>void guarded(async()=>{
 await flush();restartButton.disabled=true;
 try{const result=await call('wolf-restart');p=result.project;dirty=false;render();notice(`保存しました。タイトルで「再開点」を選ぶと ${result.checkpoint.event} の開始地点へ戻れます。`);}
 finally{restartButton.disabled=false;}
});
lastButton.onclick=()=>void guarded(async()=>{
 await flush();const result=await call('wolf-latest');p=result.project;
 const ids=result.shown.ids as string[];
 const select=(id:string)=>{selected=id;viewedId=id;screenEditing=false;answer='';answerMode='';document.querySelector('.writing')!.classList.add('live-writing');render();editor.focus();notice('ゲームが直前に表示した本文を開きました。書きかけはそのまま保持しています。');};
 liveChoices.replaceChildren();
 if(ids.length===1)select(ids[0]);else{
  notice('この場面には本文が複数あります。書く文章を選んでください。');
  for(const id of ids){const slot=p!.text_slots.find(s=>s.id===id)!;const b=document.createElement('button');b.textContent=slot.text.slice(0,70)||'空の本文';b.onclick=()=>select(id);liveChoices.append(b);}
 }
});
const names={human:'作者',ai:'AI の下書き','human-edited-ai':'AI の下書きを作者が修正'};
const states={empty:'空き',draft:'下書き',confirmed:'確定'};
const current=()=>p?.text_slots.find(s=>s.id===selected);
function notice(text:string,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
async function guarded(fn:()=>Promise<void>){try{await fn();}catch(e){notice(String(e instanceof Error?e.message:e),true);}}
async function flush(){if(liveOn){await flushLive();return;}const s=current();if(s&&editor.value!==s.text){const result=await call('edit',{id:s.id,text:editor.value});p=result.project;dirty=true;}}
function tree(){if(!p)return;const parent=$('tree');parent.replaceChildren();const search=$<HTMLInputElement>('search').value.toLowerCase();const slots=p.text_slots.filter(s=>(filter==='all'||s.status===filter)&&[s.text,s.scene,s.speaker,s.file].join(' ').toLowerCase().includes(search));
 if(viewMode==='screen'){
  for(const s of screenOrder(slots)){const b=document.createElement('button');b.className='screen-card';b.dataset.slotId=s.id;b.dataset.order=String(s.screen.order??'');b.classList.toggle('selected',s.id===selected);if(s.screen.shot){const img=document.createElement('img');img.alt=s.screen.scene;b.append(img);void shotData(s).then(data=>{if(data)img.src=data;});}else{const empty=document.createElement('div');empty.className='no-shot';empty.textContent='未撮影';b.append(empty);}const caption=document.createElement('span');caption.className='caption';caption.textContent=`${s.screen.order===null?'順番未確認':`${s.screen.order} 番目`} · ${s.text||'（空き）'}`;const detail=document.createElement('small');detail.textContent=s.screen.scene;b.append(caption,detail);b.onclick=()=>void guarded(async()=>{await flush();screenEditing=false;await showShot(s);tree();});parent.append(b);}
  $('summary').textContent=`${slots.filter(s=>s.screen.shot).length} 撮影済み / ${slots.length} の場所`;return;
 }
 const groups=new Map<string,Slot[]>();for(const s of slots){const key=`${s.file} / ${s.scene}`;groups.set(key,[...(groups.get(key)??[]),s]);}for(const [key,list]of groups){const details=document.createElement('details');details.open=list.some(s=>s.id===selected)||!!search;const title=document.createElement('summary');title.textContent=key;details.append(title);for(const s of list){const b=document.createElement('button');b.classList.toggle('selected',s.id===selected);const dot=document.createElement('i');dot.className=`dot ${s.status}`;const label=document.createElement('span');label.textContent=s.text||`${s.kind}（空き）`;b.title=`${s.speaker||'地の文'} · ${s.locator.line}行`;b.append(dot,label);b.onclick=()=>void guarded(async()=>{await flush();selected=s.id;answer='';answerMode='';render();});details.append(b);}parent.append(details);}
 $('summary').textContent=`${p.text_slots.length} の場所 · ${p.text_slots.filter(s=>s.status==='empty').length} 空き · ${p.text_slots.filter(s=>s.status==='draft').length} 下書き`;
}
async function shotData(s:Slot){if(!s.screen.shot)return null;const key=s.screen.shot+':'+s.screen.capturedAt;if(shotCache.has(key))return shotCache.get(key)!;const result=await call('shot',{id:s.id});if(result.data)shotCache.set(key,result.data);return result.data as string|null;}
function overlay(){const s=p?.text_slots.find(s=>s.id===viewedId),frame=$('shot-frame'),hit=$('shot-hit'),input=$<HTMLTextAreaElement>('screen-editor');if(!s?.screen.frame||!s.screen.shot||drawing){frame.hidden=true;hit.hidden=true;input.hidden=true;return;}const [x,y,w,h]=s.screen.frame;const width=s.screen.width??1280,height=s.screen.height??720;for(const el of [frame,hit,input]){el.style.left=`${x/width*100}%`;el.style.top=`${y/height*100}%`;el.style.width=`${w/width*100}%`;el.style.height=`${h/height*100}%`;el.style.fontSize=`${28*$('shot-stage').clientWidth/width}px`;if(el!==hit)el.style.padding=`${8*$('shot-stage').clientWidth/width}px ${16*$('shot-stage').clientWidth/width}px`;}const text=selected===s.id?editor.value:s.text;frame.textContent=text;frame.hidden=!$<HTMLInputElement>('overlay-toggle').checked;hit.dataset.slotId=s.id;const editing=screenEditing&&selected===s.id;hit.hidden=editing;input.hidden=!editing;if(editing){if(input.value!==text)input.value=text;}}
async function showShot(s:Slot){viewedId=s.id;$('shot-stage').style.maxWidth=`${Math.max(300,window.innerHeight-420)*(s.screen.width??1280)/(s.screen.height??720)}px`;const image=$<HTMLImageElement>('shot-image');image.hidden=true;$('shot-empty').hidden=!!s.screen.shot;$('shot-state').textContent=s.screen.shot?`${s.screen.order} 番目${s.screen.capturedText!==s.text?' · 更新前の絵':''}`:'未撮影';if(s.screen.shot){const data=await shotData(s);if(viewedId!==s.id)return;if(data){image.src=data;image.hidden=false;}}overlay();}
function counts(){const s=current();const n=[...editor.value].length;$('count').textContent=`${n} 字`;$('remaining').textContent=s?.limits.characters?`残り ${s.limits.characters-n} 字`:'字数制限なし';$('remaining').classList.toggle('warn',!!s?.limits.characters&&n>s.limits.characters);}
function render(){if(!p)return;const s=current();$('game-name').textContent=p.name;$<HTMLSelectElement>('permission').value=p.permission;$<HTMLSelectElement>('permission').disabled=false;$<HTMLInputElement>('endpoint').value=p.endpoint;$<HTMLInputElement>('model').value=p.model;tree();
 liveTools.hidden=p.engine!=='wolf';
 $('preview').textContent=p.engine==='wolf'?'↗ 遊びながら書く':'↗ ゲーム内で見る';
 if(p.engine!=='wolf')document.querySelector('.writing')!.classList.remove('live-writing');
 $('home').hidden=true;$('desk').hidden=false;editor.dataset.slotId=selected;
 for(const id of ['save','inspect'])$<HTMLButtonElement>(id).disabled=!s;
 $<HTMLButtonElement>('suggest').disabled=!s||p.permission==='none';$<HTMLButtonElement>('draft').disabled=!s||p.permission!=='draft'||!!s.text;
 $('permission-note').textContent=p.permission==='none'?'文章はあなたが書きます。AI は空きや矛盾の指摘だけを行います。':p.permission==='suggest'?'候補は自動では入りません。採用すると下書きになり、見直して確定できます。':'AI が埋めるのは空きだけ。あなたが確定するまで下書きのままです。';
 $('wolf-import').hidden=p.engine!=='wolf';$('wolf-capture-controls').hidden=p.engine!=='wolf';$('capture').hidden=p.engine!=='tyrano'||!p.text_slots.some(s=>s.file.endsWith('fio_smoke.ks'));$<HTMLInputElement>('wolf-verified').checked=false;$<HTMLButtonElement>('wolf-shot').disabled=true;
 $('answer').textContent=answer||'まだ AI は呼び出していません。';$('adopt').hidden=answerMode!=='suggest'||!answer||p.permission==='none';
 const findings=p.text_slots.filter(x=>!x.text.trim()||(x.limits.characters&&[...x.text].length>x.limits.characters));$('finding-count').textContent=String(findings.length);$('findings').replaceChildren();for(const f of findings){const b=document.createElement('button');b.textContent=`${f.text?'字数超過':'空き'} · ${f.scene} · ${f.kind}`;b.onclick=()=>void guarded(async()=>{await flush();selected=f.id;render();});$('findings').append(b);}if(!findings.length)$('findings').textContent='登録済みの文章に空き・字数超過はありません。資料との抜けは「点検」で確認できます。';
 if(!s)return;editor.disabled=false;editor.value=s.text;$('scene-title').textContent=s.scene;$('slot-meta').textContent=`${s.file} / ${s.locator.line} 行目 / ${s.kind}${s.locator.wolf?' / '+s.locator.wolf.commandId:''}`;$('speaker').textContent=s.speaker||s.kind;$('state').textContent=states[s.status];$('author').textContent=names[s.author];$('context-place').textContent=`${s.speaker||'話し手なし'} / ${s.scene}`;$('before').textContent=s.context.before||'（前の行はありません）';$('after').textContent=s.context.after||'（次の行はありません）';$<HTMLInputElement>('limit').value=String(s.limits.characters??0);$<HTMLButtonElement>('confirm').disabled=!s.text;$<HTMLButtonElement>('preview').disabled=!s.file.endsWith('.ks')&&s.locator.codec!=='wolf'&&p.engine!=='manifest';void guarded(()=>showShot(p!.text_slots.find(x=>x.id===viewedId)??s));
 $('history-list').replaceChildren();for(const h of [...s.history].reverse()){const line=document.createElement('p');line.textContent=`${new Date(h.at).toLocaleString('ja-JP')} · ${names[h.author]} · ${h.action}\n${h.text||'（空き）'}`;$('history-list').append(line);}if(!s.history.length)$('history-list').textContent='まだ変更はありません。';counts();const id=s.id;void guarded(async()=>{const result=await call('context',{id});if(selected===id)$('documents').textContent=result.sections.map((x:any)=>`${x.file}\n${x.text}`).join('\n\n')||'この場所に関係する節は見つかりませんでした。設定資料はゲームの写しに Markdown で置けます。';});
}
for(const action of ['demo','wolf-demo','import','open'])$(action).onclick=()=>void guarded(async()=>{await flush();if(dirty){await call('save');dirty=false;}const result=await call(action);if(result){p=result.project;selected=p!.text_slots[0]?.id??'';viewedId='';screenEditing=false;answer='';answerMode='';render();notice('ゲームを開きました。選んだプロジェクトへ書き戻します。元の文は控えに残ります。');}});
$('save').onclick=()=>void guarded(async()=>{await flush();const result=await call('save');p=result.project;dirty=false;render();notice('文章と出どころ・履歴を保存し、選んだプロジェクトへ書き戻しました。');});
$('confirm').onclick=()=>void guarded(async()=>{await flush();p=(await call('confirm',{id:selected})).project;dirty=true;render();notice('この文章を確定しました。保存して書き戻せます。');});
$('preview').onclick=()=>void guarded(async()=>{await flush();if(p?.engine==='wolf'){await startLive();return;}{const result=await call('preview',{id:selected});dirty=false;notice(`ゲームを開きました。表示された行を撮影します。未到達の行は未撮影のままです。 ${result.url}`);}});
$('wolf-import').onclick=()=>void guarded(async()=>{await flush();notice('ウディタの公式読み戻しと再出力を照合しています…');const result=await call('wolf-import');p=result.project;dirty=false;render();notice(`ウディタへ反映し、${result.report.checked.length} ファイルの正本が一致しました。`);});
$('wolf-verified').onchange=()=>{$<HTMLButtonElement>('wolf-shot').disabled=!$<HTMLInputElement>('wolf-verified').checked;};
$('wolf-shot').onclick=()=>void guarded(async()=>{await flush();const result=await call('wolf-shot',{id:selected,verified:$<HTMLInputElement>('wolf-verified').checked});p=result.project;render();notice('この行に、実際のゲームの窓の写真を記録しました。枠の位置は未測定です。');});
$('capture').onclick=()=>void guarded(async()=>{await flush();notice('確かめ用の場面を実プレイして撮影しています…');$<HTMLButtonElement>('capture').disabled=true;try{const result=await call('capture');p=result.project;dirty=false;render();notice(`${result.observed.length} 行を実際の画面と結び付けました。${result.errors.join(' / ')}`);}finally{$<HTMLButtonElement>('capture').disabled=false;}});
$('refresh-shots').onclick=()=>void guarded(async()=>{await flush();p=(await call('refresh')).project;render();});
$('overlay-toggle').onchange=overlay;new ResizeObserver(overlay).observe($('shot-stage'));
for(const mode of ['file','screen'])$(mode+'-view').onclick=()=>{viewMode=mode;$('file-view').classList.toggle('active',mode==='file');$('screen-view').classList.toggle('active',mode==='screen');tree();};
$('permission').onchange=()=>void guarded(async()=>{await flush();p=(await call('permission',{value:$<HTMLSelectElement>('permission').value})).project;answer='';answerMode='';render();notice('このゲームの AI 権限を保存しました。');});
$('limit').onchange=()=>void guarded(async()=>{await flush();p=(await call('limit',{id:selected,value:$<HTMLInputElement>('limit').value})).project;dirty=true;render();});
$('settings').onclick=()=>void guarded(async()=>{p=(await call('settings',{endpoint:$<HTMLInputElement>('endpoint').value,model:$<HTMLInputElement>('model').value})).project;notice('手元の AI 接続設定を保存しました。');});
for(const mode of ['inspect','suggest','draft'])$(mode).onclick=()=>void guarded(async()=>{await flush();notice('手元の AI に確認しています…');for(const id of ['inspect','suggest','draft'])$<HTMLButtonElement>(id).disabled=true;try{const result=await call('ai',{id:selected,mode});p=result.project;answer=result.answer;answerMode=mode;if(mode==='draft')dirty=true;notice(mode==='inspect'?'点検結果を表示しました。':'AI の返事が届きました。見直してから確定してください。');}finally{render();}});
$('adopt').onclick=()=>void guarded(async()=>{await flush();p=(await call('adopt',{id:selected})).project;dirty=true;answerMode='';render();notice('候補を下書きに採りました。見直してから確定できます。');});
editor.oninput=()=>{dirty=true;counts();overlay();$<HTMLButtonElement>('confirm').disabled=!editor.value;};
$('search').oninput=tree;document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter!;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));tree();});
for(const direction of ['horizontal','vertical'])$(direction).onclick=()=>{editor.classList.toggle('vertical',direction==='vertical');$('horizontal').classList.toggle('active',direction==='horizontal');$('vertical').classList.toggle('active',direction==='vertical');};
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();$('save').click();}});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='未保存の文章があります';}});
async function library(){await flush();if(dirty){await call('save');dirty=false;}const data=await call('catalog');$('desk').hidden=true;$('home').hidden=false;$('work-path').textContent=data.workRoot;$('game-catalog').replaceChildren();for(const game of data.games){const card=document.createElement('article');card.className='game-entry';const title=document.createElement('h2');title.textContent=game.name;const type=document.createElement('span');type.className='badge';type.textContent=game.readable?({tyrano:'ティラノ',wolf:'ウディタ',strings:'文章表',manifest:'独自ゲーム'} as Record<string,string>)[game.engine]??game.engine:'まだ読めない';const location=document.createElement('p');location.textContent=game.root;const reason=document.createElement('p');reason.textContent=game.reason||'画面と文章を開いて、そのプロジェクトへ書きます。';card.append(type,title,location,reason);if(game.readable){const button=document.createElement('button');button.className='primary';button.textContent='このゲームに書く';button.onclick=()=>void guarded(async()=>{const result=await call('open-project',{root:game.root});p=result.project;selected=p!.text_slots[0]?.id??'';viewedId='';screenEditing=false;answer='';answerMode='';render();notice('ゲームを開きました。保存するとこのプロジェクトへ書き戻します。');});card.append(button);}$('game-catalog').append(card);}if(!data.games.length)$('game-catalog').textContent='読めるゲームはまだ見つかりませんでした。cowrite.json を置くと独自ゲームも一覧に出せます。';}
$('home-button').onclick=()=>void guarded(library);$('refresh-catalog').onclick=()=>void guarded(library);
$('reload-project').onclick=()=>void guarded(async()=>{await flush();const result=await call('reload');p=result.project;dirty=false;viewedId='';screenEditing=false;selected=p!.text_slots.find(s=>s.id===selected)?.id??p!.text_slots[0]?.id??'';render();notice(`書きかけを控えへ残して、最新ファイルを読み直しました。 ${result.recovery}`);});
const panel=document.querySelector('.screen-panel')!,paper=document.querySelector('.paper')!;paper.parentElement!.insertBefore(panel,paper);
$('shot-hit').onclick=()=>void guarded(async()=>{await flush();selected=viewedId;screenEditing=true;render();setTimeout(()=>$<HTMLTextAreaElement>('screen-editor').focus(),0);});
$('screen-editor').oninput=()=>{editor.value=$<HTMLTextAreaElement>('screen-editor').value;dirty=true;counts();overlay();};
$('frame-edit').onclick=()=>{drawing=!drawing;screenEditing=false;$('shot-stage').classList.toggle('drawing',drawing);notice(drawing?'画像の文章枠を、左上から右下へドラッグしてください。':'枠の指定を終えました。');overlay();};
$('shot-stage').onpointerdown=e=>{if(!drawing)return;const r=$('shot-stage').getBoundingClientRect();dragStart={x:e.clientX-r.left,y:e.clientY-r.top};$('shot-stage').setPointerCapture(e.pointerId);e.preventDefault();};
$('shot-stage').onpointerup=e=>{if(!drawing||!dragStart)return;const s=p?.text_slots.find(s=>s.id===viewedId);if(!s?.screen.shot)return;const r=$('shot-stage').getBoundingClientRect(),end={x:e.clientX-r.left,y:e.clientY-r.top};const frame=[Math.min(dragStart.x,end.x)/r.width*(s.screen.width??1280),Math.min(dragStart.y,end.y)/r.height*(s.screen.height??720),Math.abs(dragStart.x-end.x)/r.width*(s.screen.width??1280),Math.abs(dragStart.y-end.y)/r.height*(s.screen.height??720)];dragStart=undefined;if(frame[2]<5||frame[3]<5)return;drawing=false;$('shot-stage').classList.remove('drawing');void guarded(async()=>{await flush();p=(await call('frame',{id:s.id,frame})).project;render();notice('文章枠を記録しました。枠をクリックして書けます。');});};
// game-maker asked for one game (--project). library() saves a dirty edit first, as going home always does.
async function openPending(){const root=await call('pending-project');if(!root)return;await library();const result=await call('open-project',{root});p=result.project;selected=p!.text_slots[0]?.id??'';viewedId='';screenEditing=false;answer='';answerMode='';render();notice('ゲーム制作から、このゲームを開きました。保存するとこのプロジェクトへ書き戻します。');}
void guarded(async()=>{await library();await openPending();});
window.cowrite.onPending?.(()=>void guarded(openPending));

// 遊びながら書く (author 2026-11-19): the game on the right, the text it is showing on the left, rewritten here.
// The scene comes from the game's own signal (.cowrite/current-slot.txt): every line of that common is listed
// in order. A dialogue slot is added right after a line and goes into the game with 保存して再開点へ.
const livePanel=document.createElement('section');livePanel.id='live-panel';livePanel.hidden=true;
livePanel.innerHTML='<div class="live-head"><div class="eyebrow">遊びながら書く</div><h2 id="live-scene"></h2><small id="live-meta"></small></div><div id="live-lines"></div><div class="live-actions"><button id="live-restart" class="primary">保存して再開点へ</button><button id="live-save">保存</button><button id="live-end">遊びながら書くを終える</button></div><p class="live-note">1行目は名前の欄に出ます（空なら地の文）。足した台詞は「保存して再開点へ」でゲームに入ります。</p>';
$('desk').append(livePanel);
function liveLinesOf(name:string){return (p?.text_slots??[]).filter(s=>s.locator.wolf?.commonName===name&&s.locator.wolf.code===101).sort((a,b)=>a.locator.wolf!.command-b.locator.wolf!.command);}
async function flushLive(){for(const [id,text] of [...liveDraft]){const s=p?.text_slots.find(x=>x.id===id);if(s&&s.text!==text){const result=await call('edit',{id,text});p=result.project;dirty=true;}}liveDraft.clear();}
function renderLive(){
 const box=$('live-lines');box.replaceChildren();const lines=liveScene?liveLinesOf(liveScene):[];
 $('live-scene').textContent=liveScene||'右のゲームを進めると、いま画面に出ている本文がここに出ます';
 $('live-meta').textContent=lines.length?`${lines.length} 行 ・ ${lines[0].scene}`:'';
 lines.forEach((s,i)=>{
  const card=document.createElement('article');card.className='live-line';card.dataset.slotId=s.id;
  const label=document.createElement('div');label.className='live-label';
  const area=document.createElement('textarea');area.value=liveDraft.get(s.id)??s.text;area.dataset.slotId=s.id;area.spellcheck=false;area.setAttribute('aria-label',`${i+1} 行目の本文`);
  const tell=()=>{const t=area.value,first=t.split('\n')[0];label.textContent=`${i+1} 行目 ・ ${t.includes('\n')&&first&&!/^【(?:下書き|作者執筆)】/.test(first)?'話し手 '+first:'話し手なし'} ・ ${[...t].length} 字`;};
  area.oninput=()=>{liveDraft.set(s.id,area.value);dirty=true;tell();};tell();
  const add=document.createElement('button');add.textContent='この後に台詞を足す';add.onclick=()=>composer(card,s);
  card.append(label,area,add);box.append(card);
 });
}
function composer(card:HTMLElement,s:Slot){
 card.querySelector('.live-compose')?.remove();
 const form=document.createElement('div');form.className='live-compose';
 const who=document.createElement('input');who.placeholder='話し手（名前の欄・空なら地の文）';who.setAttribute('aria-label','足す台詞の話し手');
 const body=document.createElement('textarea');body.placeholder='足す台詞';body.setAttribute('aria-label','足す台詞');
 const ok=document.createElement('button');ok.className='primary';ok.textContent='足す';
 const cancel=document.createElement('button');cancel.textContent='やめる';cancel.onclick=()=>form.remove();
 ok.onclick=()=>void guarded(async()=>{if(!body.value.trim())throw Error('足す台詞を書いてください');await flushLive();const result=await call('add-line',{after:s.id,text:`${who.value.trim()}\n${body.value}`});p=result.project;dirty=true;renderLive();notice('台詞を足しました。「保存して再開点へ」を押すとゲームに入ります。');});
 form.append(who,body,ok,cancel);card.append(form);who.focus();
}
async function startLive(){
 liveOn=true;liveScene='';document.body.classList.add('live-mode');livePanel.hidden=false;renderLive();
 notice('ゲームを右に、いま出ている本文を左に並べています…');
 try{const result=await call('live-start');p=result.project;dirty=false;notice('右のゲームで場面を進めると、出ている本文がここに出ます。');}
 catch(e){await endLive(false).catch(()=>{});throw e;}
}
async function endLive(save=true){if(save)await flushLive();liveOn=false;document.body.classList.remove('live-mode');livePanel.hidden=true;await call('live-stop');render();}
$('live-restart').onclick=()=>void guarded(async()=>{await flushLive();$<HTMLButtonElement>('live-restart').disabled=true;try{notice('保存してウディタへ反映し、ゲームを起こし直しています…');const result=await call('wolf-restart');p=result.project;dirty=false;renderLive();notice(`保存しました。右のゲームのタイトルで「再開点」を選ぶと ${result.checkpoint.event} の始めへ戻ります。`);}finally{$<HTMLButtonElement>('live-restart').disabled=false;}});
$('live-save').onclick=()=>void guarded(async()=>{await flushLive();notice('保存してウディタへ反映しています…');const result=await call('save');p=result.project;dirty=false;renderLive();notice('保存しました。ゲームの画面に出るのは、起こし直した後です。');});
$('live-end').onclick=()=>void guarded(()=>endLive());
window.cowrite.onLive?.(data=>void guarded(async()=>{
 if(!liveOn)return;
 if(data.ended){notice('ゲームが閉じました。続けるには「保存して再開点へ」を押してください。');return;}
 if(data.error){notice(data.error,true);return;}
 await flushLive();liveScene=data.shown.commonName;renderLive();notice(`いま画面に出ている本文: ${liveScene}`);
}));
