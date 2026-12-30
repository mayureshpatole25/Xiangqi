// Driver uses the same SDL renderer, QuickJS runtime and action handler as play.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const WORK=resolve(process.env.WORK || 'dist/work');
const OUT=resolve(process.env.OUT || 'dist/Xiangqi');
const env={...process.env};
if (!env.DYLD_LIBRARY_PATH) {
  const lib=resolve(env.LEAF_VENV || 'dist/toolchain','lib');
  const python=readdirSync(lib).find(dir=>dir.startsWith('python3.'));
  env.DYLD_LIBRARY_PATH=join(lib,python,'site-packages/pygame/.dylibs');
}
delete env.XIANGQI_TEST_SAVE;
delete env.XIANGQI_BMP;
const temp=mkdtempSync(join(WORK,'xh-check-'));
const file=join(temp,'game.json');
const read=()=>JSON.parse(readFileSync(file,'utf8'));
function test(path,expected,save=false,onboarding=false){
  const keys=path.split(' ').filter(Boolean);
  if(!save&&!onboarding)keys.unshift('back');
  const raw=execFileSync(join(WORK,'xiangqi-preview'),['--test',...keys],{
    cwd:OUT, encoding:'utf8',env:save?{...env,XIANGQI_TEST_SAVE:file}:env
  });
  const state=JSON.parse(raw);
  for(const [k,v] of Object.entries(expected))assert.deepEqual(state[k],v,path+' '+k);
}
try{
  const tutor='menu ok down ok',local='menu ok down down ok',turn=' select ok +1100 +2000';
  const stats='menu up up up up ok',username='menu up up up ok';
  test('',{page:'username',ply:0},false,true);
  test('up left left ok',{page:'',username:''},false,true);
  test('ok right ok select',{page:'',username:'Ab'},true);
  const id=read().profile.id;
  test(username+' undo right right ok select',{page:'menu',username:'Ac'},true);
  assert.equal(read().profile.id,id);
  test(stats+' left',{page:'stats',filter:'tutor',results:0},true);
  test(local+' menu down ok menu',{mode:'local',localSide:'black'},false);
  test('ok',{legal:[49],selected:58});
  test('ok up back',{selected:-1,cursor:58,ply:0});
  test('ok up ok +100',{motion:true,ply:1});
  test('ok up ok +400',{motion:false,ply:1});
  test('ok up ok +500 +2000',{ply:2,turn:'white',motion:false});
  const review='ok up ok +520 +2000 undo';
  test(review+' +4000',{page:'review',ply:1,livePly:2,turn:'black'});
  test(review+' undo redo ok',{page:'confirm',question:'restore',ply:1,livePly:2});
  test(review+' ok back back',{page:'',ply:2,livePly:2,review:false});
  test(review+' ok ok',{page:'',ply:1,turn:'black',livePly:1});
  test(review+' ok ok +500 +1100',{ply:2,turn:'white'});
  test(review+' undo ok ok',{ply:0,livePly:0});
  test(review+' redo back',{ply:2,review:false});
  test('menu down right menu ok up ok +1100 +2000',{difficulty:'hard',ply:2});
  test('menu down left menu ok up ok +1100 +2000',{difficulty:'easy',ply:2});
  test(tutor+' select',{selected:64,legal:[67],cursor:67,tutor:true});
  test(tutor+turn+' undo +3000',{mode:'tutor',page:'review',ply:1,livePly:2});
  test(tutor+turn+' undo ok ok +500 +1100',{mode:'tutor',ply:2,turn:'white'});
  test(tutor+turn.repeat(5)+' tip right',{ply:10,tutor:true,page:'lesson',last:{from:7,to:24}});
  test('menu down down ok down down down ok menu',{style:'flat',language:'zh'});
  test('menu ok up ok down ok',{page:'code'});
  test(local+' ok up ok +700',{ply:1,mode:'local',turn:'black'},true);
  test('',{ply:1,mode:'local',turn:'black'},true);
  const unmodified=readFileSync(file,'utf8');
  test('undo ok back back',{ply:1,mode:'local',review:false},true);
  assert.equal(readFileSync(file,'utf8'),unmodified);
  test('undo ok ok',{ply:0,mode:'local'},true);
  test('redo ok ok',{ply:1,mode:'local'},true);
  test('menu ok up ok',{ply:0,mode:'tutor'},true);
  test('menu ok down ok',{ply:1,mode:'local'},true);
  const fresh='menu up up ok';
  test(fresh,{page:'newgame',row:1,ply:1},true);
  test(fresh+' ok',{question:'replace',page:'confirm',ply:1},true);
  test(fresh+' ok ok',{page:'newgame',ply:1},true);
  test(fresh+' up ok',{page:'online',ply:1},true);
  test(fresh+' down ok',{mode:'computer',ply:0},true);
  test('menu ok down down ok',{mode:'local',ply:1},true);
  test(fresh+' ok right ok',{ply:0,mode:'local'},true);
  // Simulate a pre-profile save one move away from mate. Merely opening it
  // must leave every byte untouched, including the other timelines.
  const old={version:1,prefs:{mode:'local',language:'zh'},
    local:{pos:6,moves:[[64,67],[27,36],[67,31],[35,44],[70,52],[36,45]]},
    tutor:{pos:1,moves:[[64,67],[25,88]]},computer:{pos:0,moves:[]}};
  writeFileSync(file,JSON.stringify(old));
  test('',{page:'username',ply:6,language:'zh'},true);
  assert.equal(readFileSync(file,'utf8'),JSON.stringify(old));
  test('back '+'right '.repeat(7)+'ok left left left ok +900',{winner:'white',results:1,page:'ended'},true);
  assert.deepEqual(read().tutor,old.tutor);
  const result=read().records[0];
  assert.equal(result.won,true);
  test(stats+' right right',{filter:'local',stats:{games:1,wins:1,losses:0,rate:100,current:1,streak:1}},true);
  test('ok',{page:'newgame',results:1,winner:'white'},true);
  test('ok down down ok',{page:'confirm',question:'replace',mode:'local',ply:7},true);
  test('undo',{page:'review',results:1,ply:6,livePly:7},true);
  assert.deepEqual(read().records,[result]);
  test('undo ok ok',{results:0,ply:6},true);
  test('redo',{page:'review',results:0,ply:7,livePly:6},true);
  test('redo ok ok',{results:1,ply:7,page:'ended'},true);
  assert.deepEqual(read().records,[result]);
  test('undo ok ok down ok up ok +800',{results:0,ply:7,winner:null},true);
  test('redo',{results:0,ply:7,winner:null},true);
  writeFileSync(file,JSON.stringify({...old,profile:{id:'test',name:'A'},
    local:{pos:7,moves:[...old.local.moves,[52,49]]}}));
  test('ok ok',{results:1,ply:0,mode:'local',page:''},true);
  for(const broken of ['{"version":1,', '{"version":2}', '{"version":1,"prefs":{}}']){
    writeFileSync(file,broken);
    test('back menu down right',{readOnly:true},true);
    assert.equal(readFileSync(file,'utf8'),broken);
  }
  console.log('Handheld checks passed.');
}finally{rmSync(temp,{recursive:true,force:true})}
