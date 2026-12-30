// Each mode gets its own timeline. Replay saved moves through the web rules.
const modes = ['computer','tutor','local','online'];
const newModes=['online','local','computer','tutor'];
const levels = ['easy','medium','hard'];
const schemes = ['wood','mono','clay','steel'];
const prefs = {mode:'computer',difficulty:'medium',language:'en',theme:'wood',wood:true,
  light:false,coords:null,hints:true,history:true,sound:true,localSide:'white'};
const boards = { computer:timeline(), tutor:timeline(), local:timeline() };
function timeline() { return { games:[newGame()], pos:0 } }
const filters=['all','computer','local','online','tutor'];
let profile={id:'',name:''},records=[],filter=0;
let nameDraft='', upper=true, han=false;
let owner, resumeRoom=false;
let readOnly=!!globalThis.saveBlocked;
try {
  const data=JSON.parse(saved);
  if(saved!=null&&data?.version!==1)readOnly=true;
  if(data?.version===1) {
    for(const [key,list] of Object.entries({mode:modes.slice(0,3),language:['en','zh'],theme:schemes,difficulty:levels,localSide:['white','black']}))
      if(list.includes(data.prefs?.[key]))prefs[key]=data.prefs[key];
    for(const key of Object.keys(prefs))if((typeof prefs[key]==='boolean'||key==='coords')&&typeof data.prefs?.[key]==='boolean')prefs[key]=data.prefs[key];
    if(data.profile?.id)profile={id:data.profile.id,name:cleanName(data.profile.name||'')};
    if(Array.isArray(data.records)){
      records=data.records.filter(r=>r?.id&&modes.includes(r.mode)&&typeof r.won==='boolean');
      if(records.length!==data.records.length)readOnly=true;
    }else if(data.records!=null)readOnly=true;
    if(/^[0-9a-f]{32}$/.test(data.owner)) {owner=data.owner;resumeRoom=!!data.resumeRoom}
    for(const m of Object.keys(boards)) {
      const {moves:list,pos,id,finishedAt,difficulty}=data[m]||{};
      if(!Array.isArray(list)){readOnly=true;continue}
      const b=boards[m];
      if(typeof id==='string')b.id=id;
      if(finishedAt)b.finishedAt=finishedAt;
      if(levels.includes(difficulty))b.difficulty=difficulty;
      for(const [f,t] of list){
        const game=play(b.games[b.games.length-1],f,t);
        if(!game){readOnly=true;break}
        b.games.push(game);
      }
      b.pos=Number.isInteger(pos)?Math.max(0,Math.min(b.games.length-1,pos)):0;
    }
  }
} catch { readOnly=true }
let time=0, page=profile.id?'':'username', row=0, question='', menuRow=0, overlayPage=0;
let cursor=58, selected=-1, legal=[], guided=-1, motion=null, cpuAfter=0, lessonNow=null;
let room=null, waiting='', pending='', retryAt=0, onlineLost=false, code='', letter=0;
let review=null, endedFor='', newFrom='', chosenMode='', afterLeave='';
let flash='', expires=0, stopping=false, lastAudio={};
const lang=()=>prefs.language==='zh';
const say=(en,zh)=>lang()?zh:en;
const tr=k=>words[prefs.language][k]||k;
const online=()=>!!room;
const automated=()=>!online()&&prefs.mode!=='local';
const current=()=>boards[prefs.mode];
const livePosition=()=>online()?(room.game||room.empty):current().games[current().pos];
const position=()=>review?review.games[review.index]:livePosition();
const flip=()=>online()?room.side==='black':prefs.mode==='local'&&prefs.localSide==='black';
const tutor=()=>!online() && prefs.mode==='tutor';
const visibleCoords=()=>prefs.coords??tutor();
const canAct=()=>!review&&!position().winner&&(!online()?(!automated()||position().turn==='white'):
  room.ready&&!room.offer&&!onlineLost&&position().turn===room.side);
const show=(s,ms=1800)=>{flash=s;expires=time+ms};
const focus=i=>{cursor=i;selected=-1;legal=[];guided=-1};
function saveGame() {
  if(readOnly)return show(say('Save unreadable · Read only','存檔無法讀取，已停用儲存'));
  const data={version:1,prefs,owner,resumeRoom,profile,records};
  for(const [key,b] of Object.entries(boards)) data[key]={id:b.id,finishedAt:b.finishedAt,difficulty:b.difficulty,
    pos:b.pos,moves:b.games.slice(1).map(g=>[g.last.from,g.last.to])};
  if(!persist(JSON.stringify(data)))show(say('Couldn’t save','無法儲存'));
}
// A result belongs to a timeline, never to the current spelling of a name.
// Undo removes it. Redo restores it at its original time, including after restart.
function reconcile(id,mode,game,side,difficulty,opponent,at){
  const index=records.findIndex(r=>r.id===id);
  const entry=resultEntry(id,mode,game,side,difficulty,opponent,at||records[index]?.at||Date.now());
  if(!entry&&index<0)return false;
  if(index>=0){
    if(entry&&JSON.stringify(records[index])===JSON.stringify(entry))return false;
    records.splice(index,1);
  }
  if(entry){
    const before=records.findIndex(r=>r.at<entry.at);
    records.splice(before<0?records.length:before,0,entry);
  }
  return true;
}
function recordBoard(mode,branch=false){
  const b=boards[mode],game=b.games[b.pos];
  if(branch){b.finishedAt=undefined;b.difficulty=undefined}
  if(!game.winner&&!b.id)return;
  if(game.winner){
    b.id||=mode+'-'+identity();
    b.finishedAt||=Date.now();
    if(mode!=='local')b.difficulty||=prefs.difficulty;
  }
  reconcile(b.id,mode,game,mode==='local'?prefs.localSide:'white',b.difficulty,'',b.finishedAt);
}
function recordRoom(r){
  return !!(r?.gameId&&r.game&&r.side)&&reconcile('online-'+r.gameId,'online',r.game,r.side,
    undefined,cleanName(r.opponent||''),r.finishedAt);
}
const filtered=()=>filter?records.filter(r=>r.mode===filters[filter]):records;
function refresh(notes=true){
  const g=position();
  focus(g.last?.to??(online()&&flip()?31:58));
  overlayPage=0;motion=null;cpuAfter=time+220;
  if(notes)lessonNow=tutor()&&(g.turn==='white'||g.winner)?lesson(g,current().games[current().pos-1],prefs.language):null;
}
function cue(index) {
  if(!prefs.sound)return;
  let n=Math.floor(Math.random()*6);
  if(lastAudio[index]===n)n=(n+1)%6;
  lastAudio[index]=n;sfx(index*6+n);
}
function animate(before,g) {
  const {from,to}=g.last;
  const capture=before.board[to];
  motion={from,to,capture,start:time,duration:automated()&&g.turn==='white'?390:265,hit:false};
  cpuAfter=time+motion.duration+(capture?300:0)+210;
  cue(0);
}
function commit(from,to){
  const b=current(),before=position();
  const g=play(before,from,to);
  if(!g)return;
  b.games.splice(++b.pos,Infinity,g);
  recordBoard(prefs.mode,true);
  refresh();animate(before,g);saveGame();
}
function moveCursor(key){
  const dx=(key==='left'?-1:key==='right'?1:0)*(flip()?-1:1);
  const dy=(key==='up'?-1:key==='down'?1:0)*(flip()?-1:1);
  const x=Math.max(0,Math.min(8,cursor%9+dx)),y=Math.max(0,Math.min(9,Math.floor(cursor/9)+dy));
  cursor=point(x,y);guided=-1;
}
function pick(){
  if(!canAct()||motion)return;
  const g=position(),piece=g.board[cursor];
  if(selected===cursor) return focus(cursor);
  if(piece?.side===g.turn){
    focus(cursor);selected=cursor;legal=destinations(g.board,g.turn,cursor);
    return;
  }
  if(legal.includes(cursor)){
    if(online())send('move',{from:selected,to:cursor});
    else commit(selected,cursor);
  }
}
// The preview cursor never touches a live timeline, result, or computer turn.
function startReview(){
  if(!online())return {games:current().games,index:current().pos};
  const line=room.timeline;
  if(!room.ready||room.offer||!line||!Array.isArray(line.moves))return null;
  const games=[line.start||newGame()];
  for(const [from,to] of line.moves){
    const game=play(games[games.length-1],from,to);
    if(!game)return null;
    games.push(game);
  }
  const index=line.cursor-games[0].ply;
  if(!games[index]||room.game.ply!==line.cursor)return null;
  games[index]=room.game;
  return {games,index,revision:room.revision};
}
function historyStep(dir){
  if(!prefs.history||(pending&&pending!=='session'))return;
  const line=review||startReview();
  if(!line?.games[line.index+dir])return;
  review=line;review.index+=dir;
  page='review';flash='';motion=null;focus(position().last?.to??58);
  cue(3);
}
function reviewAction(){
  if(!review)return '';
  const diff=position().ply-livePosition().ply;
  if(!diff)return '';
  if(online()&&(onlineLost||room.offer||!(diff<0?room.canUndo:room.canRedo)))return '';
  return diff<0?'undo':'redo';
}
function closeReview(){
  review=null;page='';refresh();
}
function restoreReview(){
  const action=reviewAction(),target=position().ply;
  if(!action)return closeReview();
  if(online()){
    const revision=review.revision;
    closeReview();
    send(action,{target,revision});
  }else{
    current().pos=review.index;
    closeReview();recordBoard(prefs.mode);saveGame();
  }
}
function reviewInput(key){
  if(key==='back'||key==='menu')return closeReview();
  if(key==='undo'||key==='redo')return historyStep(key==='undo'?-1:1);
  if(key!=='ok')return;
  if(!reviewAction())return closeReview();
  question='restore';openPanel('confirm',1);
}
function newChooser(){
  newFrom=page;
  chosenMode=online()?'online':prefs.mode;
  openPanel('newgame',newModes.indexOf(chosenMode));
}
function replacing(){
  const b=boards[chosenMode];
  return b&&b.games.length>1&&!b.games[b.pos].winner;
}
function startNew(mode){
  if(room){
    if(pending&&pending!=='session')return;
    if(send(room.queued?'cancel':'leave')){afterLeave=mode;page='leaving'}
    return;
  }
  if(mode!=='online')boards[mode]=timeline();
  newFrom='';switchMode(mode);
}
function endPrompt(){
  const g=livePosition();
  if(!g.winner){endedFor='';return}
  const id=online()?room.gameId:current().id;
  if(endedFor===id||page||motion||room?.offer)return;
  endedFor=id;page='ended';row=1;
}
function preview(){
  if(!lessonNow?.moves.length||motion)return;
  guided=(guided+1)%lessonNow.moves.length;
  const m=lessonNow.moves[guided];
  selected=m.from;cursor=m.to;legal=[m.to];page='';
}
function options(){
  const on=v=>v?say('On','開'):say('Off','關');
  return [
    ['mode',tr('mode'),tr(online()?'online':prefs.mode)],
    ...(automated()?[['difficulty',tr('difficulty'),tr(prefs.difficulty)]]:[]),
    ...(!online()&&prefs.mode==='local'?[['localSide',say('Your side','你的陣營'),tr(prefs.localSide)]]:[]),
    ['wood',tr('boardStyle'),tr(prefs.wood?'realistic':'flat')],
    ['theme',tr('color'),tr(prefs.theme)],
    ['light',say('Appearance','外觀'),prefs.light?say('Light','淺色'):say('Dark','深色')],
    ['language',tr('language'),lang()?'繁體中文':'English'],
    ['coords',tr('coordinates'),on(visibleCoords())],
    ['hints',tr('hints'),on(prefs.hints)],
    ['history',say('Move review','棋局回顧'),on(prefs.history)],
    ['sound',tr('sound'),on(prefs.sound)],
    ['guide',tr('guide'),'›'],
    ['stats',say('Stats','戰績'),'›'],
    ['username',say('Username','玩家名稱'),profile.name||say('Guest','訪客')],
    ...(online()?[['leave',room.queued?tr('cancel'):tr('leave'),'›']]:[]),
    ['newgame',tr('newGame'),'›'],
    ['exit',say('Exit to muOS','返回 muOS'),'›']
  ];
}
function openMenu(){page='menu';row=0;menuRow=0;flash=''}
function openPanel(name,index=0){if(page==='menu')menuRow=row;page=name;row=index}
function backMenu(){page='menu';row=Math.min(menuRow,options().length-1)}
function confirmAction(q){question=q;openPanel('confirm',0)}
function applySetting(k,d){
  const cycle=(a,v)=>a[(a.indexOf(v)+d+a.length)%a.length];
  if(k==='difficulty')prefs.difficulty=cycle(levels,prefs.difficulty);
  else if(k==='localSide'){
    if(boards.local.games.length>1)return show(say('Choose a side before the first move','請在開局前選擇陣營'));
    prefs.localSide=other(prefs.localSide);refresh();
  }
  else if(k==='theme')prefs.theme=cycle(schemes,prefs.theme);
  else if(k==='language'){prefs.language=lang()?'en':'zh';refresh()}
  else if(k==='coords')prefs.coords=!visibleCoords();
  else prefs[k]=!prefs[k];
  saveGame();
}
function switchMode(mode){
  if(mode==='online'){
    openPanel('online');
    if(resumeRoom)send('profile');
  }else{
    prefs.mode=mode;page='';refresh();saveGame();
  }
}
function nameKeys(){
  const letters=han?'王李張林陳黃劉吳趙周小大明文美華志安怡君棋手帥馬龍虎風雨雲月山河星海雪花竹松石玉':
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ-._@1234567890';
  return upper?letters:letters.toLowerCase();
}
function finishName(name){
  const first=!profile.id;
  profile.id||=identity()||String(Date.now());
  profile.name=cleanName(name);
  if(first){page='';row=0}
  else backMenu();
  saveGame();
  if(online())send('profile');
}
function nameInput(key){
  if(key==='back'){
    if(profile.id)return backMenu();
    if(!nameDraft)return finishName('');
    key='undo';
  }
  if(key==='menu'||key==='select')return finishName(nameDraft);
  if(key==='tip')han=!han;
  const n=key==='up'?-1:key==='down'?1:0,d=key==='left'?-1:key==='right'?1:0;
  if(n||d){
    const y=row>=40?4:Math.floor(row/10),cols=y===4?5:10;
    const x=(row%cols+d+cols)%cols,next=(y+n+5)%5;
    row=next===4?40+Math.floor(x*5/cols):next*10+Math.floor(x*10/cols);
    return;
  }
  if(key==='undo'||(key==='ok'&&row===42)){nameDraft=[...nameDraft].slice(0,-1).join('');return}
  if(key!=='ok')return;
  if(row===40){
    if(han){han=false;upper=true}
    else if(upper)upper=false;
    else han=true;
    return;
  }
  if(row===43)return finishName('');
  if(row===44)return finishName(nameDraft);
  if([...nameDraft].length<16){
    nameDraft+=row===41?' ':nameKeys()[row];
    if(!han)upper=false;
  }
}
function menuInput(key){
  if(page==='leaving')return;
  if(page==='review')return reviewInput(key);
  if(page==='ended'){
    if(key==='menu')return openMenu();
    if(key==='undo'||key==='redo')return historyStep(key==='undo'?-1:1);
    if(key==='back'||(key==='ok'&&!row)){page='';return}
    if(key==='ok')return newChooser();
    if(['up','down','left','right'].includes(key))row=1-row;
    return;
  }
  if(page==='confirm'&&question==='restore'){
    if(key==='menu')return closeReview();
    if(key==='back'||(key==='ok'&&!row)){page='review';return}
    if(key==='ok')return restoreReview();
    if(['up','down','left','right'].includes(key))row=1-row;
    return;
  }
  if(page==='username')return nameInput(key);
  if(key==='menu'){page='';return}
  if(key==='back'){
    if(page==='newgame'){
      if(newFrom==='menu')backMenu();
      else {page='ended';row=1}
      return;
    }
    if(page==='confirm'&&question==='replace'){openPanel('newgame',newModes.indexOf(chosenMode));return}
    if(page==='code'&&code){code=code.slice(0,-1);return}
    if(page==='code'){openPanel('online',1);return}
    if(page==='online'){openPanel('modes',3);return}
    if(page==='confirm'&&question==='offer'){send('decline');return}
    if(['confirm','guide','modes','stats'].includes(page)){backMenu();return}
    page='';return;
  }
  const n=key==='up'?-1:key==='down'?1:0,d=key==='left'?-1:key==='right'?1:0;
  const ok=key==='ok';
  const scroll=count=>{row=(row+n+count)%count};
  if(page==='menu'){
    const items=options();scroll(items.length);
    if(!ok&&!d)return;
    const k=items[row][0];
    if(k==='mode'){
      if(online()){
        if(!onlineLost)return confirmAction('leave');
        room=null;page='';refresh();return;
      }
      openPanel('modes',modes.indexOf(prefs.mode));
    } else if(k==='guide')openPanel('guide');
    else if(k==='stats'){filter=0;openPanel('stats')}
    else if(k==='username'){nameDraft=profile.name;upper=!nameDraft;han=false;openPanel('username')}
    else if(k==='newgame'){if(ok)newChooser()}
    else if(['leave','exit'].includes(k)){if(ok)confirmAction(k)}
    else applySetting(k,d||1);
  }else if(page==='stats'){
    if(d){filter=(filter+d+filters.length)%filters.length;row=0}
    if(n)scroll(Math.max(1,filtered().length));
    if(key==='undo'||key==='redo')row=Math.max(0,Math.min(filtered().length-1,row+(key==='undo'?-5:5)));
  }else if(page==='newgame'){
    scroll(newModes.length);
    if(ok){
      chosenMode=newModes[row];
      if(replacing()||(room?.ready&&!room.game.winner))confirmAction('replace');
      else startNew(chosenMode);
    }
  }else if(page==='modes'){
    scroll(4);if(ok)switchMode(modes[row]);
  }else if(page==='online'){
    scroll(3);if(ok&&!pending){
      if(row===1){openPanel('code');code='';letter=0}
      else send(row===0?'create':'match');
    }
  }else if(page==='code'){
    letter=((Math.floor(letter/8)+n+4)%4)*8+(letter%8+d+8)%8;
    if(ok&&!pending){
      if(code.length<5)code+=alphabet[letter];
      if(code.length===5)send('join',{code});
    }
  }else if(page==='confirm'){
    if(n||d)row=1-row;
    if(!ok)return;
    if(question==='offer'){send(row?'accept':'decline');return}
    if(question==='replace'){
      if(row)startNew(chosenMode);
      else openPanel('newgame',newModes.indexOf(chosenMode));
      return;
    }
    if(!row){backMenu();return}
    if(question==='exit'){saveGame();stopping=true}
    if(question==='leave')send(room?.queued?'cancel':'leave');
  }else if(page==='lesson'){
    if(key==='select')preview();
    else if(ok||key==='tip'||d||n){
      overlayPage+=n||d||1;
      if(overlayPage<0||overlayPage>=lessonPages().length)page='';
    }
  }else if(page==='guide'&&ok)backMenu();
}
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function send(action,body={}){
  if(pending){
    if(pending==='session'&&action!=='session'){waiting={action,body};return true}
    return false;
  }
  if(!owner){owner=identity();saveGame()}
  const username=profile.name||(action==='profile'||online()?'':undefined);
  if(!owner||!request(action,JSON.stringify({revision:room?.revision,...body,username}),owner)){
    show(tr('network'));return false;
  }
  pending=action;
  return true;
}
function network(){
  if(pending){
    const raw=poll();
    if(!raw)return;
    const action=pending;pending='';let r;
    try{r=JSON.parse(raw)}catch{r={error:'offline'}}
    retryAt=time+1600;
    if(r.error){
      if(afterLeave){afterLeave='';page=''}
      if(r.error==='leaveFirst'){resumeRoom=true;send('session');return}
      onlineLost=r.error==='offline';
      show(onlineLost?tr('network'):tr(r.error));
      if(action==='join')code='';
      if(onlineLost){retryAt=time+4000;if(!room&&['create','match','join'].includes(action)){resumeRoom=true;saveGame()}}
    }else{
      onlineLost=false;
      if(r.room||r.queued){
        const before=room?.game;
        const changed=!before||r.revision!==room?.revision||r.ready!==room?.ready;
        const connected=!room;
        room=r;
        if(!r.game)room.empty=newGame();
        if(connected){page='';resumeRoom=true}
        if(recordRoom(r)||connected)saveGame();
        if(changed){
          if(review){review=null;page='';show(tr('turnError'))}
          if(page==='ended'&&!r.game?.winner)page='';
          refresh();
          if(before&&r.game?.ply===before.ply+1&&r.game.last)animate(before,r.game);
          if(r.offer&&!r.offer.mine){question='offer';page='confirm';row=0;menuRow=0}
          else if(page==='confirm'&&question==='offer')page='';
        }
      }else{
        const recorded=recordRoom(r.finished);
        if(room||resumeRoom||recorded){
          room=null;resumeRoom=false;review=null;saveGame();refresh();page='';
          if(afterLeave){
            const mode=afterLeave;afterLeave='';startNew(mode);
          }else if(action==='session')show(tr('expired'));
        }
      }
    }
    if(waiting){
      const job=waiting;waiting='';
      if(room&&!r.error){
        if(job.body.revision!==undefined&&job.body.revision!==room.revision)show(tr('turnError'));
        else if(!send(job.action,job.body)&&afterLeave){afterLeave='';page=''}
      }
    }
  }else if(online()&&time>=retryAt)send('session');
}
function handle(key){
  if(!key)return;
  if(page)return menuInput(key);
  if(key==='menu')return openMenu();
  if(key==='undo'||key==='redo')return historyStep(key==='undo'?-1:1);
  if(key==='back'){
    if(selected!==-1)focus(selected);
    else if(room&&!room.ready)confirmAction('leave');
    else openMenu();
    return;
  }
  if(key==='tip'||key==='select'){
    if(tutor()&&lessonNow){
      if(key==='select')preview();
      else {page='lesson';overlayPage=0}
    }else if(key==='tip'){page='guide';menuRow=0}
    else applySetting('coords',1);
    return;
  }
  if(key==='ok'){
    if(room?.offer){if(room.offer.mine)send('decline');else confirmAction('offer')}
    else if(position().winner){page='ended';row=1}
    else pick();
    return;
  }
  if(['up','down','left','right'].includes(key))moveCursor(key);
}
for(const mode of Object.keys(boards))recordBoard(mode);
refresh();
globalThis.frame=function(key,ms){
  time=ms;
  network();
  if(motion){
    const age=time-motion.start;
    if(!motion.hit&&age>=motion.duration*.78){motion.hit=true;cue(motion.capture?2:1)}
    if(age>=motion.duration+(motion.capture?300:0)){if(motion.capture)cue(3);motion=null}
  }
  handle(key);
  if(stopping)return -1;
  if(!motion&&!page&&automated()&&position().turn==='black'&&!position().winner&&time>=cpuAfter){
    const start=clock(),g=position();
    let move;
    if(typeof search==='function'){
      const cells=g.board.map(p=>!p?'.':p.side==='white'?p.type.toUpperCase():p.type).join('');
      const index=search(cells,[1,2,4][levels.indexOf(prefs.difficulty)]);
      const from=Math.floor(index/90),to=index%90;
      if(isLegal(g.board,'black',from,to))move={from,to};
    }
    if(!move)move=choose(g.board,'black',prefs.difficulty);
    if(move){commit(move.from,move.to);motion.start+=Math.max(0,Math.round(clock()-start))}
  }
  if(time>=expires)flash='';
  endPrompt();
  draw();
  const g=position();
  globalThis.summary=JSON.stringify({mode:room?'online':prefs.mode,style:prefs.wood?'wood':'flat',language:prefs.language,
    difficulty:prefs.difficulty,page,row,cursor,selected,legal,ply:g.ply,turn:g.turn,last:g.last,winner:g.winner,
    motion:!!motion,tutor:!!lessonNow,room:room?.room,side:room?.side,ready:room?.ready,pending,flash,
    username:profile.name,localSide:prefs.localSide,results:records.length,readOnly,
    livePly:livePosition().ply,review:!!review,question:page==='confirm'?question:undefined,
    ...(page==='stats'?{filter:filters[filter],stats:scoreSummary(records,filters[filter])}:{})});
  if(motion)return 16;
  if(pending)return 80;
  if(!page&&automated()&&g.turn==='black'&&!g.winner)return Math.max(1,cpuAfter-time);
  return Math.min(online()?Math.max(1,retryAt-time):30000,flash?Math.max(1,expires-time):30000);
};
