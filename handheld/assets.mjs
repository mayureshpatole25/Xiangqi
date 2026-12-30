import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { wood } from './wood.mjs';
import { sounds } from './sounds.mjs';

const dir = process.argv[2];
const read = name => readFileSync(name, 'utf8');
const target = file => join(dir, file);
const source = name => read('../public/' + name + '.js').replace(/^import .*;$/gm,'').replace(/^export /gm,'');
const logic = [
  '"use strict"; const performance={now:clock};',
  source('words'),source('rules'),source('record'),
  'const lesson=(()=>{',source('lesson'),'return lesson;})();',
  'const choose=(()=>{',source('computer').split('self.onmessage =')[0],'return choose;})();',
  read('play.js'), read('draw.js')
].join('\n');
let entries;
if (process.argv[3] !== 'js') {
  const {chromium} = await import(process.env.PW_MODULE || 'playwright-core');
  const browser = await chromium.launch({headless:true,executablePath:process.env.HEADLESS_SHELL,args:['--enable-unsafe-swiftshader','--mute-audio']});
  try {
    const page=await browser.newPage({viewport:{width:640,height:480}});
    await page.addInitScript(()=>localStorage.setItem('xiangqi-preferences',JSON.stringify({boardStyle:'flat'})));
    await page.goto(process.env.GAME_URL || 'http://127.0.0.1:4173/');
    const wav=await sounds(page);
    if(wav.length!==391680) throw Error('Invalid audio');
    writeFileSync(target('sounds.pcm'),wav);
    const carved={};
    for(const theme of ['wood','mono','clay','steel']) Object.assign(carved,await wood(page,theme));
    const alphabet = [...new Set([...Array.from({length:95},(_,i)=>String.fromCodePoint(i+32)), ...logic.replace(/[\x00-\x7f]/g,''), ...'帥仕相傌俥炮兵將士象馬車砲卒‹›·×✓↗–…→←↑↓'])].join('');
    const assets=await page.evaluate(async chars=>{
      const {icon,pieceIcon,characters,flatGrid}=await import('./art.js');
      const result={};
      const can=document.createElement('canvas');
      const c=can.getContext('2d',{willReadFrequently:true});
      function setup(w,h){can.width=w;can.height=h;c.fillStyle='white';c.strokeStyle='white'}
      function keep(key,advance){
        const bytes=c.getImageData(0,0,can.width,can.height).data;
        let data='';
        for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192));
        result[key]={w:can.width,h:can.height,rgba:btoa(data),advance};
      }
      async function svg(xml,w,h){
        setup(w,h);
        const img=new Image();
        const src=xml.replace('<svg','<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" color="white"');
        img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(src);
        await img.decode();c.drawImage(img,0,0,w,h);
      }
      const typeface='500 20px "Avenir Next","PingFang TC",sans-serif';
      await document.fonts.ready;
      for(const ch of chars){
        c.font=typeface;
        const advance=Math.round(c.measureText(ch).width*10)/10;
        setup(Math.ceil(advance)+5,30);c.font=typeface;c.fillText(ch,2,21);
        keep('f'+ch,advance);
      }
      for(const key of ['undo','redo','tutor','settings','sound','globe','layers','book','hints','coordinates','reset','moon','sun','cube','flat']){
        await svg(icon(key),30,30);keep('i'+key);
      }
      for(const t of 'khaercp'){
        await svg(pieceIcon(t),32,32);keep('p'+t);
        for (const side of ['white','black']){
          setup(36,36);c.font='600 26px "PingFang TC",sans-serif';c.textAlign='center';
          c.fillText(characters[side][t],18,27);keep('z'+side[0]+t);
        }
      }
      await svg(flatGrid().replace('stroke-width="1"','stroke-width="1.35"'),414,450);keep('grid');
      for(const key of ['disc','ring','shadow','spot']){
        setup(64,64);
        c.beginPath();c.arc(32,32,key==='shadow'||key==='spot'?31.8:key==='ring'?29:31,0,2*Math.PI);
        if(key==='ring'){c.lineWidth=2.5;c.stroke()}
        else {
          if(key==='shadow'||key==='spot'){
            const g=c.createRadialGradient(32,32,0,32,32,32);
            g.addColorStop(0,'white');g.addColorStop(.55,'rgba(255,255,255,.46)');g.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=g;
          }
          c.fill();
        }
        keep(key);
      }
      setup(28,28);c.beginPath();c.roundRect(0,0,28,28,12);c.fill();keep('tile');
      setup(90,90);c.beginPath();c.arc(45,45,42,0,Math.PI*2);c.fill();
      const disk=can.toDataURL();await svg(pieceIcon('k'),64,64);
      const logo=document.createElement('canvas');logo.width=logo.height=90;
      const ctx=logo.getContext('2d'),a=new Image();a.src=disk;await a.decode();ctx.drawImage(a,0,0);
      ctx.globalCompositeOperation='destination-out';ctx.drawImage(can,13,13);
      result.launch=logo.toDataURL().split(',')[1];
      return result;
    },alphabet);
    mkdirSync(target('glyph'),{recursive:true});
    writeFileSync(target('glyph/xiangqi.png'),Buffer.from(assets.launch,'base64'));
    delete assets.launch;
    const stride=1536*4;
    const raw=Buffer.alloc(stride*2048);
    entries={};
    let x=1,y=1,h=0;
    for(const [key,s] of Object.entries({...assets,...carved}).sort((a,b)=>b[1].h-a[1].h)){
      const data=Buffer.from(s.rgba,'base64');
      if(data.length!==s.w*s.h*4) throw Error(key);
      if(x+s.w>=1536){x=1;y+=h+2;h=0;}
      h=Math.max(h,s.h);
      entries[key]=[x,y,s.w,s.h,s.advance||0];
      for(let i=0;i<s.h;i++) data.copy(raw,stride*(y+i)+x*4,i*s.w*4,(i+1)*s.w*4);
      x+=s.w+2;
    }
    if(y+h>=2048)throw Error('Texture limit');
    console.log(Object.keys(entries).length+' glyphs / sprites, height '+(y+h+1));
    writeFileSync(target('atlas.rgba'),raw.subarray(0,stride*(y+h+1)));
  }finally{await browser.close()}
}else entries=JSON.parse(read(target('game.js')).split('\n')[1].slice('const atlas='.length,-1));
writeFileSync(target('game.js'),'"use strict";\nconst atlas='+JSON.stringify(entries)+';\n'+logic+'\n');
