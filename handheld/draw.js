const colors={
  wood:[0xebe6dd,0x312d29,0x665d55,0xfff7e9,0x30261d],
  mono:[0xf3f3f3,0x28282a,0x535356,0xffffff,0x161618],
  clay:[0xffe4c9,0x653326,0x995c41,0xffead2,0x411d12],
  steel:[0xe2ebf3,0x293843,0x536574,0xf4f8fc,0x14212b]
};
let ink,muted,paper,edge,well,bg,tone;
function palette(){
  [ink,muted,paper,edge,well,bg]=prefs.light?[0x242424,0x605f5c,0xfdfbf7,0xe1ded8,0xeae8e4,0xf4f2ed]:
    [0xf3f2f0,0xb3b2af,0x232324,0x414142,0x353536,0x131314];
  tone=colors[prefs.theme];
}
const round=Math.round;
function stamp(a,x,y,w,h,color=0xffffff,alpha=255){
  blit(a[0],a[1],a[2],a[3],round(x)|0,round(y)|0,round(w)|0,round(h)|0,color|0,round(alpha)|0);
}
function image(key,x,y,w,h=w,color,alpha){
  stamp(atlas[key],x-w/2,y-h/2,w,h,color,alpha);
}
function rect(x,y,w,h,color,alpha=255){fill(x|0,y|0,w|0,h|0,color|0,alpha|0)}
function box(x,y,w,h,color,r=11){
  x=round(x);y=round(y);w=round(w);h=round(h);
  const a=atlas.tile;
  rect(x+r,y,w-2*r,h,color);
  rect(x,y+r,r,h-2*r,color);rect(x+w-r,y+r,r,h-2*r,color);
  for(let i=0;i<4;i++){
    const dx=i%2,dy=i>>1;
    blit(a[0]+14*dx,a[1]+14*dy,14,14,x+(w-r)*dx,y+(h-r)*dy,r,r,color,255);
  }
}
const glyph=c=>atlas['f'+c]||atlas['f?'];
function measure(s,size){
  let w=0;for(const ch of s)w+=glyph(ch)[4];return w*size/20;
}
function text(s,x,y,size=18,color=ink,align='left',limit=640){
  s=String(s);
  const natural=measure(s,size);
  const scale=Math.min(1,limit/(natural||1))*size/20;
  if(align!=='left')x-=Math.min(natural,limit)*(align==='center'?.5:1);
  for(const ch of s){
    const a=glyph(ch);
    if(ch!==' ')stamp(a,x-2*scale,y-14*scale,a[2]*scale,a[3]*scale,color);
    x+=a[4]*scale;
  }
}
function lines(s,w,size){
  const result=[];
  for(const paragraph of s.replace(/([a-i]\d+) → ([a-i]\d+)/g,'$1→$2').split('\n')){
    let row='';
    for(const word of (lang()?paragraph.match(/[a-zA-Z0-9]+|./gu):paragraph.match(/\S+\s*/g))||[]){
      if(row&&measure(row+word,size)>w&&!['，','。','？','！'].includes(word)){
        result.push(row.trim());row='';
      }
      row+=word;
    }
    if(row)result.push(row.trim());
  }
  return result;
}
function token(p,x,y,r=40,physical=false,lift=0,alpha=255){
  const white=p.side==='white';
  const id=p.side[0]+p.type;
  y-=lift;
  if(physical&&!lang()){
    image(prefs.theme+"_"+id,x,y-11*r/40,62*r/40,76*r/40,0xffffff,alpha);
    return;
  }
  const bgColor=white?tone[0]:tone[1],fg=white?tone[4]:tone[3];
  image('shadow',x,y+r*.084+lift,r*1.38,r*1.2,0,alpha*.7);
  image('disc',x,y,r,r,bgColor,alpha);
  if(white===prefs.light||!white)image('ring',x,y,r*1.016,r*1.016,white?0x514437:0xdedbd7,alpha*(white?.44:.31));
  image(lang()?'z'+id:'p'+p.type,x,y,r*(lang()?.90:.67),r*(lang()?.90:.67),fg,alpha);
}
function location(i){
  const p=flip()?89-i:i;
  return [(tutor()?221:320)+(p%9-4)*46,37+Math.floor(p/9)*45];
}
function tray(side,index,n){
  const top=(side==='black')!==flip();
  if(tutor()){
    return [467+21*(n%8),449-21*Math.floor(n/8)];
  }
  return [top?48:592,review?30+index*21:44+index*28];
}
const smooth=x=>x<0?0:x>=1?1:x*x*(3-2*x);
const lerp=(a,b,t)=>a+(b-a)*t;
function board(){
  const g=position(),middle=tutor()?221:320;
  const wood=prefs.wood;
  if(wood){
    image(prefs.theme+'_wood',middle,240,450,480);
  }else{
    image('grid',middle,239.5,414,450,tone[2],prefs.light?168:232);
  }
  const label=wood?0x39251b:muted;
  if(visibleCoords()){
    for(let x=0;x<9;x++){
      const i=flip()?8-x:x;
      text('abcdefghi'[i],middle+(x-4)*46,wood?465:469,14,label,'center');
    }
    for(let y=0;y<10;y++)text(flip()?y+1:10-y,middle-(wood?207:212),37+y*45,13,wood?0x302219:label,'center');
  }
  const counts={black:0,white:0};
  for(let i=0;i<g.captured.length;i++){
    const p=g.captured[i], idx=counts[p.side]++;
    if(motion?.capture&&i===g.captured.length-1)continue;
    const [x,y]=tray(p.side,idx,i);
    token(p,x,y,tutor()||review?21:27,false);
  }
  const active=canAct()&&!motion;
  const mark=wood?0x332114:ink;
  if(g.last&&!motion){
    const [x,y]=location(g.last.from);
    image('spot',x,y,36,36,mark,66);
    image('ring',x,y,10,10,mark,155);
  }
  for(let i=0;i<90;i++){
    const p=g.board[i],[x,y]=location(i);
    if(motion?.to===i)continue;
    const hovering=active&&cursor===i,picked=i===selected,canTake=legal.includes(i)&&(prefs.hints||guided>=0);
    const check=g.check&&p?.side===g.turn&&p?.type==='k';
    if(hovering||picked||check){
      image('spot',x,y,63,60,check?0xf88c62:wood?0xfff6df:mark,check?240:180);
      if(!p)image('ring',x,y,22,22,mark,224);
    }
    if(p){
      const lift=hovering||picked?6:0;
      if(lift)image('shadow',x,y+7,46,23,0x000000,190);
      token(p,x,y,wood&&!lang()?40:39,wood,lift);
      if(hovering||picked||check||canTake){
        const color=check?0xf07a54:mark;
        if(picked||hovering||check){
          image('disc',x,y+16,picked?22:15,5,color);
          if(wood)image('disc',x,y+16,picked?19:11,3,0xfff6dc);
        }
        if(canTake)image('disc',x+15,y-16,7,7,mark);
      }
    }else if(canTake)image('disc',x,y,guided>=0?9:6,guided>=0?9:6,mark,218);
  }
  if(motion){
    const m=motion,t=time-m.start;
    const [x,y]=location(m.from),[a,b]=location(m.to);
    const progress=smooth(t/m.duration);
    if(m.capture){
      const [u,v]=tray(m.capture.side,counts[m.capture.side]-1,g.captured.length-1);
      const flight=smooth((t-.52*m.duration)/(.48*m.duration+300));
      const size=lerp(40,tutor()?21:27,flight);
      const px=lerp(a,u,flight),py=lerp(b,v,flight)-Math.sin(flight*Math.PI)*30;
      if(wood&&!tutor())token(m.capture,px,py,size,true,0,255*(1-smooth((flight-.7)/.3)));
      if(!wood||tutor()||flight>.7)token(m.capture,px,py,size,false,0,wood&&!tutor()?255*smooth((flight-.7)/.3):255);
    }
    token(g.board[m.to],lerp(x,a,progress),lerp(y,b,progress),40,wood,Math.sin(progress*Math.PI)*9);
  }
}
function lessonPages(){
  if(!lessonNow)return [];
  return [lessonNow.reply,lessonNow.concept,...lessonNow.moves.map(m=>m.label+'\n'+m.reason)].filter(Boolean);
}
function tutorPane(){
  box(445,14,185,452,paper,15);
  if(review)return;
  image('itutor',467,39,23,23,ink);text(tr('tutor'),487,39,19);
  image('ibook',605,39,19,19,muted);
  rect(458,60,159,1,edge);
  if(!lessonNow){text(tr('thinking'),459,91,17,muted);return}
  const facts=lessonNow;
  const panel=guided>=0?facts.moves[guided].reason:facts.reply;
  const bottom=448-facts.moves.length*37-Math.ceil(position().captured.length/8)*21;
  let sz=17,leading=21;
  const wrapped=()=>panel.split('\n').map(p=>lines(p,159,sz));
  while(sz>15&&wrapped().reduce((a,b)=>a+b.length*leading+9,0)>bottom-67){sz--;leading--}
  let y=82;
  const groups=wrapped();
  outer:for(const [idx,group] of groups.entries()){
    for(const line of group){
      if(y>=bottom-18){text('…',460,bottom-14,sz,muted);break outer}
      text(line,458,y,sz,idx===2?muted:ink,'left',160);
      y+=leading;
    }
    y+=8;
  }
  facts.moves.forEach((m,i)=>{
    const y=bottom+37*i+12,on=i===guided;
    box(456,y-15,163,31,on?ink:well,9);
    const c=on?paper:ink;
    image('p'+position().board[m.from].type,476,y,20,20,c);
    text(coordinate(m.from)+' → '+coordinate(m.to),499,y,17,c);
  });
}
function popup(x,y,w,h){
  rect(0,0,640,480,0,127);
  box(x-1,y-1,w+2,h+2,edge,17);
  box(x,y,w,h,paper,16);
}
function list(title,items){
  const gap=items.length>8?Math.min(31,Math.floor(396/items.length)):42;
  const h=62+items.length*gap;
  const x=135,y=round((480-h)/2);
  popup(x,y,370,h);
  text(title,x+20,y+26,22);
  rect(x+14,y+49,342,1,edge);
  for(const [i,[name,value]] of items.entries()){
    const cy=y+55+i*gap+Math.floor(gap/2);
    const on=i===row;
    if(on)box(x+8,cy-Math.floor(gap/2),354,gap,well,10);
    text(name,x+20,cy,18,on?ink:muted);
    if(value)text(value,x+350,cy,18,on?ink:muted,'right',144);
  }
}
function usernamePanel(){
  popup(54,42,532,396);
  text(say('Username','玩家名稱'),80,74,23);
  text([...nameDraft].length+' / 16',558,74,17,muted,'right');
  box(78,104,484,53,well,12);
  text(nameDraft,94,130,23,ink,'left',448);
  if([...nameDraft].length<16)rect(96+Math.min(448,measure(nameDraft,23)),118,2,24,ink);
  const labels=[han?'ABC':upper?'abc':'中文',say('Space','空格'),say('Delete','刪除'),
    say('Guest','訪客'),say('Save','儲存')];
  const keys=nameKeys();
  for(let i=0;i<45;i++){
    const control=i>=40;
    const x=control?126+(i-40)*97:102+(i%10)*48.5;
    const y=control?392:195+Math.floor(i/10)*46;
    const on=i===row,w=control?91:43;
    box(x-w/2,y-20,w,40,on?ink:well,9);
    text(control?labels[i-40]:keys[i],x,y,control?17:20,on?paper:ink,'center',w-8);
  }
}
function statsPanel(){
  popup(40,18,560,444);
  text(say('Stats','戰績'),65,51,23);
  text(profile.name||say('Guest','訪客'),575,51,18,muted,'right',315);
  filters.forEach((key,i)=>{
    const x=108+i*106,active=i===filter;
    if(active)box(x-51,81,102,36,ink,11);
    text(key==='all'?say('All','全部'):tr(key),x,99,17,active?paper:muted,'center',96);
  });
  const scores=scoreSummary(records,filters[filter]),games=filtered();
  const metrics=[
    [say('Games','總局數'),scores.games],[say('Wins','勝局'),scores.wins],
    [say('Losses','敗局'),scores.losses],[say('Win rate','勝率'),scores.rate+'%']
  ];
  metrics.forEach(([label,value],i)=>{
    const x=122+i*132;
    text(value,x,157,27,ink,'center',123);
    text(label,x,186,16,muted,'center');
  });
  rect(63,211,514,1,edge);
  if(!games.length){
    text(say('No completed games','尚無已完成的對局'),320,321,19,muted,'center');
    return;
  }
  row=Math.min(row,games.length-1);
  text(say('Recent games','近期對局'),65,235,18);
  text((row+1)+' / '+games.length,575,235,16,muted,'right');
  const start=Math.floor(row/5)*5;
  games.slice(start,start+5).forEach((g,i)=>{
    const y=273+39*i,active=start+i===row;
    if(active)box(54,y-19,532,38,well,10);
    const detail=g.mode==='online'?g.opponent||say('Guest','訪客'):tr(g.difficulty||g.side);
    const date=new Date(g.at);
    const day=(date.getMonth()+1)+'/'+date.getDate();
    text(g.won?say('Win','勝'):say('Loss','敗'),66,y,17,ink);
    text(tr(g.mode),128,y,17,ink,'left',102);
    text(detail,235,y,16,muted,'left',146);
    text(tr(g.reason),390,y,16,muted,'left',111);
    text(day,574,y,16,muted,'right',65);
  });
}
function reviewBar(){
  const g=position(),last=review.games[review.games.length-1].ply;
  const action=reviewAction();
  const label=action?(online()?say('Request','請求'):tr('restore')):say('Resume','繼續');
  const x=tutor()?537:48,y=tutor()?94:375;
  text(say('Review','回顧'),x,y,17,muted,'center');
  text(g.ply+' / '+last,x,y+29,19,ink,'center',88);
  if(tutor()&&g.last)text(coordinate(g.last.from)+' → '+coordinate(g.last.to),x,y+70,18,muted,'center');
  const cx=tutor()?537:592,cy=tutor()?265:377;
  text('B  '+label,cx,cy,16,ink,'center',tutor()?150:86);
  text('A  '+tr('cancel'),cx,cy+29,16,muted,'center',tutor()?150:86);
}
function decision(title,labels,detail=''){
  const y=detail?146:164;
  popup(122,y,396,480-y*2);
  text(title,320,y+43,22,ink,'center',355);
  if(detail)text(detail,320,y+77,17,muted,'center',355);
  labels.forEach((s,i)=>{
    const cy=480-y-43;
    if(row===i)box(137+188*i,cy-23,178,46,ink,12);
    text(s,226+188*i,cy,18,i===row?paper:muted,'center',166);
  });
}
function modal(){
  switch(page){
    case 'review':reviewBar();break;
    case 'ended':{
      const g=livePosition();
      const result=tr(g.winner)+(lang()?'':' ')+tr('wins');
      decision(result,[tr('viewBoard'),tr('newGame')],tr(g.reason));break;
    }
    case 'newgame':list(tr('newGame'),newModes.map(m=>[tr(m),'›']));break;
    case 'username':usernamePanel();break;
    case 'stats':statsPanel();break;
    case 'menu':list(tr('settings'),options().map(([,title,value])=>[title,value]));break;
    case 'modes':list(tr('mode'),modes.map(k=>[tr(k),prefs.mode===k?'✓':'']));break;
    case 'online':list(tr('online'),['create','join','quick'].map(k=>[tr(k),'›']));break;
    case 'code':{
      popup(100,80,440,320);
      text(tr('code'),320,113,19,muted,'center');
      text((code+'-----').slice(0,5).split('').join('  '),320,159,29,ink,'center');
      for(let i=0;i<32;i++){
        const x=145+(i%8)*50,y=214+Math.floor(i/8)*49;
        if(i===letter)box(x-22,y-21,44,42,ink,10);
        text(alphabet[i],x,y,21,i===letter?paper:ink,'center');
      }
      break;
    }
    case 'confirm':{
      const resign=room?.ready&&!room.game?.winner;
      if(question==='offer'){
        const offer=room.offer;
        const title=offer.target==null?tr(offer.action==='undo'?'undoRequest':'redoRequest'):tr('incoming').replace('#',offer.target);
        decision(title,[say('Decline','拒絕'),tr('accept')],room.opponent);
      }else if(question==='restore'){
        decision(tr(online()?'requestConfirm':'restoreConfirm').replace('#',position().ply),
          [tr('cancel'),tr(online()?'request':'restore')]);
      }else if(question==='replace'){
        const title=say('Replace the '+tr(chosenMode)+' game?','取代'+tr(chosenMode)+'對局？');
        decision(resign?tr('leaveConfirm'):title,[tr('cancel'),tr('newGame')],resign&&replacing()?title:'');
      }else{
        const title=question==='leave'?(resign?tr('leaveConfirm'):tr('leave')+'?'):say('Exit to muOS?','返回 muOS？');
        decision(title,[tr('cancel'),say('Confirm','確認')]);
      }
      break;
    }
    case 'guide':{
      popup(39,22,562,436);text(tr('guide'),61,51,22);
      for(const [i,k] of [...'krahecp'].entries()){
        const y=100+i*52;
        if(prefs.wood&&!lang())image(prefs.theme+'_w'+k,87,y,54,65);
        else token({type:k,side:'white'},87,y,34,false);
        text(tr('names')[k],117,y,18,ink);
        const rule=lines(tr('rules')[k],351,16);
        rule.forEach((s,n)=>text(s,224,y+(n-(rule.length-1)*.5)*19,16,muted,'left',350));
      }
      break;
    }
    case 'lesson':{
      const pages=lessonPages();if(!pages.length)break;
      popup(54,57,532,366);
      text(overlayPage===1?tr('pattern'):tr('tutor'),81,91,22);
      text((overlayPage+1)+' / '+pages.length,559,91,18,muted,'right');
      rect(80,117,480,1,edge);
      let y=145;
      for(const p of pages[overlayPage].split('\n')){
        for(const line of lines(p,478,20)){text(line,81,y,20,ink,'left',480);y+=26}
        y+=9;
      }
    }
  }
}
function toast(message){
  const w=Math.min(428,measure(message,18)+38);
  box(320-w/2,408,w,48,ink,13);text(message,320,432,18,paper,'center',394);
}
function draw(){
  palette();
  rect(0,0,640,480,bg);
  if(tutor())tutorPane();
  board();
  const g=position();
  if(!page&&online()&&!g.winner){
    if(!room.ready){
      popup(135,161,370,158);
      text(room.queued?tr('search'):tr('waiting'),320,room.queued?240:201,20,ink,'center');
      if(room.room)text(room.room.split('').join('  '),320,261,33,ink,'center');
    }else{
      if(room.offer?.mine)toast(tr('waiting'));
      else if(!room.present||onlineLost)toast(tr(onlineLost?'network':'reconnect'));
      text(room.room,592,19,15,muted,'center');
      if(room.opponent)text(room.opponent,48,19,15,muted,'center',86);
      text(g.turn===room.side?tr('yourTurn'):tr('theirTurn'),48,453,14,ink,'center',87);
    }
  }
  if(!page&&g.winner&&room?.offer?.mine)toast(tr('waiting'));
  if(page)modal();
  if(flash)toast(flash);
  else if(pending&&pending!=='session'&&page)toast('…');
}
