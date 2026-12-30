import * as THREE from 'three';
import { makeArmor, poseArmor } from './armor.js';
import { makeBeast, poseBeast } from './beasts.js';
import { createLens } from './lens.js';
import { createImpact } from './impact.js';
import { sound, strike } from './sound.js';

// Stretch the entire capture so the camera, weapons and debris keep the same cues.
const captureStretch = 1.16;

// A ring of high arched windows gives low shots a distant horizon. Every
// frame is painted once, then repeated around the outside of the table.
function gallery() {
  const wall = document.createElement('canvas');
  wall.width=1024; wall.height=512;
  const ctx = wall.getContext('2d');
  ctx.fillStyle='#0b111c';
  ctx.fillRect(0,0,1024,512);
  for (let x=0;x<1024;x+=256) {
    const stone = ctx.createLinearGradient(x,0,x+256,0);
    for (const [u,c] of [[0,'#0d121b'],[.08,'#2b3242'],[.15,'#13161d'],[.8,'#101522'],[.96,'#252b36'],[1,'#0d121b']]) stone.addColorStop(u,c);
    ctx.fillStyle=stone;
    ctx.fillRect(x,0,256,512);
    for (const r of [105,97,86,72]) {
      ctx.beginPath(); ctx.arc(x+128,160,r,Math.PI,0); ctx.lineTo(x+128+r,512);
      ctx.lineTo(x+128-r,512); ctx.closePath();
      ctx.strokeStyle='#343640';ctx.lineWidth=6;ctx.stroke();
      ctx.fillStyle= r===72?'#0b111d':'#151b27';ctx.fill();
    }
    for (let col=0;col<3;col++) {
      const gradient=ctx.createLinearGradient(0,130,0,310);
      gradient.addColorStop(0,'#43546b'); gradient.addColorStop(1,'#10131c');
      ctx.fillStyle=gradient;
      ctx.fillRect(x+77+col*37,125,29,210);
    }
    ctx.fillStyle='#0a0d17';ctx.fillRect(x+51,196,154,9);
    ctx.fillRect(x+51,258,154,9);
    for (const [size,c] of [[83,'#f0853659'],[25,'#ff833798'],[9,'#ffdfa7']]) {
      const fire=ctx.createRadialGradient(x+37,287,0,x+37,287,size);
      fire.addColorStop(0,c);fire.addColorStop(1,'#e5661300');
      ctx.fillStyle=fire;ctx.fillRect(x-46,203,166,173);
    }
    ctx.fillStyle='#fff4cb';ctx.fillRect(x+35,280,4,12);
  }
  const map = new THREE.CanvasTexture(wall);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.x = 7;
  const hall = new THREE.Mesh(new THREE.CylinderGeometry(14,14,16,96,1,true),
    new THREE.MeshBasicMaterial({map,side:THREE.BackSide,transparent:true,depthWrite:false,toneMapped:false}));
  hall.position.y=1.35;
  hall.renderOrder=-5;
  hall.visible=false;
  return hall;
}

const { lerp, smoothstep: smooth, smootherstep: ease } = THREE.MathUtils;
const V = (...args) => new THREE.Vector3(...args);
const isKnight = type => 'pak'.includes(type);
const stepHeight = .113;
const yawTo = (a, b, t) => a + t * Math.atan2(Math.sin(b-a), Math.cos(b-a));

// The strip lights are reflected by the ridges of the armor. The unlit
// areas between them are as important as the highlights on polished metal.
function foundry(renderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x252739);
  const plane = new THREE.PlaneGeometry(1, 1);
  function bank(x,y,z,w,h,color,strength) {
    const mat = new THREE.MeshBasicMaterial({ color });
    mat.color.multiplyScalar(strength);
    const softbox = new THREE.Mesh(plane, mat);
    softbox.position.set(x,y,z);
    softbox.lookAt(0,0,0);
    softbox.scale.set(w,h,1);
    room.add(softbox);
  }
  bank(-3,4,3,3.1,2.8,0xeaf5ff,4.8);
  bank(3,3,-3,.78,4.8,0xffd996,6);
  bank(-4,1,-2,1.5,4.2,0xadcfff,6);
  bank(.3,5,-1,3.5,1.2,0xe6efff,3);
  bank(4,1,2,2.5,4.8,0xffefdc,2.7);
  bank(.4,-.4,4,.4,3,0xffc385,3);
  bank(0,-3,0,11,11,0x373842,.42);
  const generator = new THREE.PMREMGenerator(renderer);
  const atlas = generator.fromScene(room, .025);
  generator.dispose();
  plane.dispose();
  for (const p of room.children) p.material.dispose();
  return atlas.texture;
}

function brushedMetal() {
  const data = new Uint8Array(256 * 256);
  for (let i = 0; i < data.length; i++) {
    data[i] = 180 + 43*Math.random() + (i%256 ? .32*(data[i-1]-204) : 0);
  }
  const map = new THREE.DataTexture(data,256,256,THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

function alloys(white, texture) {
  const metal = (color, roughness, metalness = .85) => new THREE.MeshStandardMaterial({
    color, roughness, metalness, bumpMap: texture, bumpScale: .0026,
  });
  return {
    plate: metal(white ? 0xb2baca : 0x67544a, .31),
    edge: metal(white ? 0xe4e1d1 : 0xae7951, .29),
    dark: metal(white ? 0x48535f : 0x262229, .42),
    gold: metal(white ? 0xc89d56 : 0xd59052, .33),
    cloth: metal(white ? 0x213559 : 0x571815, .69, .12),
    black: metal(0x101017, .58, .32),
    blade: metal(white ? 0xecf0f5 : 0xc7bdb1, .23),
  };
}

function pedestal(group, m) {
  const profile = (points, material) => {
    const lathe = new THREE.LatheGeometry(points.map(([x,y])=>new THREE.Vector2(x,y)), 48);
    group.add(new THREE.Mesh(lathe,material));
  };
  profile([[0,0],[.337,0],[.356,.014],[.356,.034],[.334,.05],[.324,.07],[.34,.089],[.338,.106],[.33,stepHeight],[0,stepHeight]], m.dark);
  profile([[.355,.017],[.358,.022],[.358,.03],[.355,.035]],m.edge);
  profile([[.334,.053],[.334,.061],[.33,.069]],m.gold);
  profile([[.34,.087],[.343,.09],[.343,.104],[.334,.109]],m.plate);
}

export function createBattle(scene, renderer) {
  const previous = { environment: scene.environment, intensity: scene.environmentIntensity,
    lights: scene.children.filter(c=>c.isLight), tone: renderer.toneMapping };
  const studio = foundry(renderer);
  const texture = brushedMetal();
  const set = { white: alloys(true,texture), black: alloys(false,texture) };
  const key = new THREE.DirectionalLight(0xdae9ff, 2.24);
  key.position.set(-5.5, 10, 4.8);
  key.castShadow = true;
  Object.assign(key.shadow.camera,{ left:-8,right:8,top:8,bottom:-8,near:.1,far:26 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1536,1536);
  key.shadow.bias = -.00038;
  key.shadow.normalBias = .012;
  key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0xffb979, 1.78);
  rim.position.set(4,2.8,-6);
  const fill = new THREE.HemisphereLight(0xdbe5ff,0xab8162,.27);
  const hall = gallery();
  scene.add(hall);
  const impact = createImpact(scene);
  const lamps = [key,rim,fill,impact.light];

  function activate(on) {
    scene.environment = on ? studio : previous.environment;
    scene.environmentIntensity = on ? .82 : previous.intensity;
    renderer.toneMapping = on ? THREE.ACESFilmicToneMapping : previous.tone;
    renderer.toneMappingExposure = on ? .91 : 1;
    renderer.shadowMap.enabled = on;
    for (const lamp of previous.lights) lamp.visible = !on;
    if (on) scene.add(...lamps);
    else scene.remove(...lamps);
  }

  function make(type, side) {
    const group = new THREE.Group();
    const m = set[side];
    const body = (isKnight(type) ? makeArmor : makeBeast)(type, m);
    body.position.y += stepHeight;
    group.add(body);
    pedestal(group,m);
    group.traverse(node=>{
      if (node.isMesh) node.castShadow = node.receiveShadow = true;
    });
    return group;
  }

  function duel(item, victim, x0,z0,x1,z1) {
    const { type } = item;
    const cannon = type === 'c';
    const length = Math.hypot(x1-x0,z1-z0);
    const dx = (x1-x0)/length, dz = (z1-z0)/length;
    const yaw = Math.atan2(dx,dz);
    const pose = isKnight(type) ? poseArmor : poseBeast;
    const camera = new THREE.PerspectiveCamera(32,1,.045,110);
    const facing = item.model.rotation.y;
    const defender = victim.model.rotation.y;
    const gap = cannon ? length : Math.min(.935,length);
    const windup = cannon ? 410 : 320 + 54 * Math.sqrt(length);
    const beat = {p:1110, a:1340, k:1510, h:1330, e:1480, c:1430, r:1040}[type];
    const fire = windup + .35*beat;
    const hit = windup + .55*beat;
    const end = hit + (cannon ? 1250 : 1060);
    const impactTime = hit * captureStretch;
    const approachEnd = windup + 120;
    const origin = V(x1,0,z1);
    const axis = V(dx,0,dz);
    const hidden = new Set();
    const shot = impact.prepare(victim.model, origin, axis, yaw + Math.PI);
    let fired = false, struck = false, direction = 0;
    // If the gun has to pass a screen, slide around its base on the
    // less crowded side of the file as the camera returns overhead.
    let detour;
    function aroundScreen(active,range) {
      if (!cannon || range>=length || range<=0) return 0;
      if (!detour) {
        const pieces = [...active.values()].filter(p=>p!==item).map(p=>p.group.position);
        const screen = pieces.find(p=>Math.abs((p.x-x1)*dz-(p.z-z1)*dx)<.1 &&
          (x1-p.x)*dx+(z1-p.z)*dz>0 && (x1-p.x)*dx+(z1-p.z)*dz<length);
        if (!screen) return 0;
        const free = sign => {
          const x = screen.x + dz*sign*.77, z = screen.z - dx*sign*.77;
          return Math.min(4.44-Math.abs(x),4.94-Math.abs(z),...pieces.filter(p=>p!==screen).map(p=>Math.hypot(p.x-x,p.z-z)));
        };
        detour = { at:(x1-screen.x)*dx+(z1-screen.z)*dz, side:free(1)>=free(-1)?1:-1 };
      }
      const span = range>detour.at ? length-detour.at : detour.at;
      return .77*detour.side*(1-smooth(Math.abs(range-detour.at),0,Math.min(span,1.48)));
    }
    const show = (piece, visible) => {
      piece.group.visible = piece.contact.visible = visible;
      if (visible) hidden.delete(piece); else hidden.add(piece);
    };
    function tick(elapsed, place, normal, active, captured) {
      // Keep the explicit contact frame exact even after floating-point scaling.
      const ms = elapsed === impactTime ? hit : elapsed / captureStretch;
      const t = THREE.MathUtils.clamp((ms-windup)/beat,0,1);
      const approach = ease(ms,0,approachEnd);
      const follow = ease(ms,hit+345,end-55);
      const angle = smooth(ms,0,windup*.84) * (1-smooth(ms,hit+468,end));
      const range = lerp(length,gap,approach)*(1-follow);
      const offset = aroundScreen(active,range);
      place(item,x1-dx*range+dz*offset,z1-dz*range-dx*offset);
      item.model.rotation.y = yawTo(facing,yaw,angle);
      victim.model.rotation.y = yawTo(defender,yaw+Math.PI,angle);
      pose(item.model.children[0],type,t);
      if (!fired && cannon && ms>=fire) {
        fired=true;
        strike('c');
      }
      if (!struck && ms>=hit) {
        struck = true;
        strike(type);
        sound('hit',item.side);
      }
      show(victim,ms<hit);
      shot.animate(ms-hit, cannon ? (ms-fire)/(hit-fire) : -1, length);

      // Track the blow broadside. Match the resting projection at both
      // ends of the shot, including an off-centre pinch zoom.
      const push = ease(ms,0,windup+115)*(1-ease(ms,hit+385,end));
      hall.visible = push>.7;
      hall.material.opacity = smooth(push,.7,1);
      const aspect = normal.aspect;
      const home = normal.position.length();
      const startYaw = Math.atan2(normal.position.x,normal.position.z);
      if (!direction) direction = Math.sin(startYaw-yaw)>=0 ? 1 : -1;
      const swing = yaw + direction*(1.18 + .47*smooth(ms,windup-100,hit+520));
      const bearing = yawTo(startYaw, swing, push);
      const tilt = lerp(Math.asin(normal.position.y/home),.145+.08*(1-smooth(ms,windup,hit+210)),push);
      const lens = normal.projectionMatrix.elements;
      const size = Math.max((Math.max(item.model.userData.height,victim.model.userData.height)+.54)*.5,1.12/aspect);
      const height = Math.exp(lerp(Math.log(home/lens[5]), Math.log(size*(1.09-.13*smooth(ms,windup,hit+200))),push));
      const distance = height*lerp(lens[5],3.9,push);
      const along = cannon ? lerp(length-.3,.12,smooth(ms,fire-52,hit+48)) : .50-.18*follow;
      const center = V(x1-dx*along, cannon ? .65+.84*Math.sin(Math.PI*smooth(ms,fire,hit+75)) :
        .46 + .12*item.model.userData.height,z1-dz*along).multiplyScalar(push);
      camera.userData.push = push;
      camera.userData.distance = distance;
      camera.aspect = aspect;
      camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(height/distance));
      camera.updateProjectionMatrix();
      camera.projectionMatrix.elements[8] = lens[8]*(1-push);
      camera.projectionMatrix.elements[9] = lens[9]*(1-push);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      const look = V(Math.sin(bearing)*Math.cos(tilt),Math.sin(tilt),Math.cos(bearing)*Math.cos(tilt));
      camera.position.copy(center).addScaledVector(look,distance);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      // A nearby file cannot block the lens at ground level.
      for (const list of [active.values(),captured]) for (const piece of list) {
        if (piece===item || piece===victim) continue;
        const offset = piece.group.position.clone().sub(center);
        const front = offset.x*look.x + offset.z*look.z;
        const cross = offset.x*Math.cos(bearing) - offset.z*Math.sin(bearing);
        const obstacle = front > .47 && front < distance+.48 &&
          Math.abs(cross)<1.55 && offset.y+piece.model.userData.height+.55 > front*Math.tan(tilt);
        show(piece,!obstacle || push<.52);
      }
    }

    function finish() {
      hall.visible = false;
      shot.dispose();
      pose(item.model.children[0],type,0);
      for (const piece of hidden) show(piece,true);
    }
    return {
      duration: end * captureStretch, impact: impactTime,
      slideDuration: approachEnd * captureStretch, tick, camera, finish,
    };
  }
  return { activate, make, duel, lens:createLens(renderer) };
}
