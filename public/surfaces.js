import * as THREE from 'three';
import { RoundedBoxGeometry } from './RoundedBoxGeometry.js';
import { characters } from './art.js';

const width = 9.28;
const depth = 10.28;
const rim = .34;
// The leather pull follows the outside lip. A second file fits behind
// the first when a player has lost more than eight pieces.
export const tray = { span: 8.38, first: 1.91, pitch: 1.13, inset: .775, bed: -.51 };
// Paint the full rim once. Crop the edges when coordinates are hidden.
const faceW = width + 2 * rim - .024;
const faceD = depth + 2 * rim - .024;
const finishes = {
  battle: {
    face: '#39414b', line: '#b99c6c', frame: '#1b202b', trim: '#88683a', strap: '#31272a',
    lining: '#25252b', white: '#ddd7cb', black: '#212536', mark: '#efca85',
  },
  wood: {
    face: '#f4cb9e', line: '#502c1a', frame: '#e5ae78', trim: '#bc916e', strap: '#935334', lining: '#e0c7a4',
    white: '#c86b35', black: '#41281b', mark: '#ffe5bb',
  },
  mono: {
    face: '#d6d4cb', line: '#5b574e',
    frame: '#39362e', trim: '#151411', strap: '#3b3733', lining: '#c4c0b5',
    white: '#fff8e8', black: '#292621', mark: '#352e26',
  },
  clay: {
    face: '#e69c73', line: '#74371f',
    frame: '#844127', trim: '#391e14', strap: '#bc5325', lining: '#dca680',
    white: '#fff1cf', black: '#542313', mark: '#421b0e',
  },
  steel: {
    face: '#c2cdd6', line: '#46535e',
    frame: '#364551', trim: '#17242b', strap: '#51616e', lining: '#acbbc6',
    white: '#f3f9ff', black: '#263645', mark: '#162834',
  },
};

function paint(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// The annual growth is uneven. Small pores run along the long fibres.
function timber() {
  return paint(1024, 512, (ctx, w, h) => {
    const image = ctx.createImageData(w, h);
    const grain = Float32Array.from({length: h}, () => Math.random() - .5);
    const noise = v => {
      const k = Math.floor(v);
      return THREE.MathUtils.lerp(grain[k & 511], grain[(k + 1) & 511], v - k);
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = x / w * Math.PI * 2;
        const v = y + 12 * Math.sin(u + y / 82) + 3.5 * Math.cos(2 * u - y / 49)
          + 1.1 * Math.sin(4 * u + y / 23);
        const fibre = noise(v) * 18 + noise(v / 3) * 12;
        const growth = noise(v / 12) * 29 + noise(v / 40) * 29;
        const light = 231 + fibre + growth + 13 * (Math.random() - .5);
        const i = 4 * (y * w + x);
        image.data[i] = light + 4;
        image.data[i + 1] = light;
        image.data[i + 2] = light - 3;
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    for (let i = 0; i < 4600; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      ctx.fillStyle = Math.random() > .66 ? '#fff9df40' : '#52281224';
      ctx.fillRect(x, y, 2 + Math.random() * 21, .35 + Math.random() * .9);
    }
  });
}

function textureLeather(ctx, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  const image = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < image.data.length; i += 4) {
    const delta = (Math.random() + Math.random() - 1) * 13;
    image.data[i] += delta;
    image.data[i + 1] += delta;
    image.data[i + 2] += delta;
  }
  ctx.putImageData(image, 0, 0);
}

function veneer(ctx, w, h, theme, grain) {
  textureLeather(ctx, w, h, theme.face);
  const stepX = w / faceW;
  const stepZ = h / faceD;
  for (let row = -1; row <= 9; row++) {
    for (let col = -1; col <= 8; col++) {
      const x = w / 2 + (col - 4) * stepX;
      const y = h / 2 + (row - 4.5) * stepZ;
      const dark = (row + col) % 2 === 0;
      const river = row === 4;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, stepX + .5, stepZ + .5);
      ctx.clip();
      ctx.translate(x, y);
      ctx.fillStyle = theme.trim;
      ctx.globalAlpha = river ? .14 : (dark ? (theme === finishes.wood ? .9 : .20) : .012) + Math.random() * .046;
      ctx.fillRect(0, 0, stepX + 1, stepZ + 1);
      if (dark && !river) {
        ctx.translate(stepX, 0);
        ctx.rotate(Math.PI / 2);
      }
      // Cut each section from a different part of the same timber.
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = .48;
      ctx.drawImage(grain.image, Math.random() * 650, Math.random() * 300, 370, 210,
        0, 0, stepX + 1, stepZ + 1);
      ctx.globalCompositeOperation = 'source-over';
      const wave = Math.random() * 6.28;
      for (let n = 0; n < 590; n++) {
        const v = Math.random() * stepZ;
        const u = (Math.random() * 1.45 - .5) * stepX;
        const length = Math.random() * .68 * stepX;
        ctx.globalAlpha = Math.random() * (dark ? .086 : .10);
        ctx.lineWidth = Math.random() * 1.6 + .42;
        ctx.beginPath();
        ctx.moveTo(u, v);
        ctx.quadraticCurveTo(u + length / 2, v + Math.sin(wave + v / 72) * 2, u + length, v + Math.sin(wave + v / 60) * 4);
        ctx.strokeStyle = Math.random() > .52 ? '#fff1c6' : '#1b0c05';
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

// Veined basalt with a continuous double brass fillet at the perimeter.
function basalt(ctx, w, h) {
  const noise = Float32Array.from({length: 65536}, () => Math.random() - .5);
  const sample = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y);
    let a = x-i, b = y-j;
    a *= a*(3-2*a); b *= b*(3-2*b);
    const n = (i + j*193) & 65535;
    return ((1-a)*noise[n] + a*noise[(n+1)&65535])*(1-b)
        + ((1-a)*noise[(n+193)&65535] + a*noise[(n+194)&65535])*b;
  };
  const stone = ctx.createImageData(w,h);
  for (let i=0; i<w*h; ++i) {
    const x = (i % w) / 175, y = Math.floor(i/w) / 175;
    const a = sample(x*.85,y*.8), b = sample(x*2.4,y*2.7);
    const grain = sample(x*15,y*15) + sample(x*45,y*45)*.45;
    const f = sample(.88*x + .48*y + .56*b, .8*y+.33*a);
    const vein = Math.abs(f + .065*grain);
    const tone = 17*a+14*b+12*grain+16*(Math.random()-.5)+.22/(.008+vein);
    const offset = i*4;
    stone.data[offset] = 54+tone; stone.data[offset+1] = 62+tone;
    stone.data[offset+2] = 78+tone; stone.data[offset+3] = 255;
  }
  ctx.putImageData(stone,0,0);
}

function inlay(ctx, w, h, theme, grain) {
  const battle = theme === finishes.battle;
  if (battle) basalt(ctx,w,h);
  else veneer(ctx, w, h, theme, grain);
  ctx.scale(w / faceW, h / faceD);
  ctx.translate(faceW / 2, faceD / 2);
  if (battle) {
    ctx.strokeStyle = '#d7b77d';
    for (const inset of [.055,.1]) {
      ctx.lineWidth = inset === .055 ? .018 : .006;
      ctx.strokeRect(-width/2+inset,-depth/2+inset,width-2*inset,depth-2*inset);
    }
    ctx.fillStyle = '#10141e29';
    for (let i=0;i<8;i++) for(let j=0;j<9;j++) {
      if ((i+j)%2 && j !== 4) ctx.fillRect(i-4,j-4.5,1,1);
    }
  }
  ctx.translate(-4, -4.5);

  const line = (x, y, endX, endY) => {
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
  };
  ctx.beginPath();
  for (let row = 0; row < 10; row++) line(0, row, 8, row);
  for (let col = 0; col < 9; col++) {
    line(col, 0, col, 4);
    line(col, 5, col, 9);
  }
  for (const row of [0, 7]) {
    line(3, row, 5, row + 2);
    line(5, row, 3, row + 2);
  }
  // The four brackets remain visible once a soldier or cannon leaves its point.
  for (const row of [2, 3, 6, 7]) {
    const columns = (row === 3 || row === 6) ? [0, 2, 4, 6, 8] : [1, 7];
    for (const x of columns) {
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        if (x + dx < 0 || x + dx > 8) continue;
        line(x + dx * .16, row + dy * .06, x + dx * .06, row + dy * .06);
        ctx.lineTo(x + dx * .06, row + dy * .16);
      }
    }
  }
  ctx.lineWidth = .026;
  ctx.strokeStyle = theme.line;
  ctx.shadowColor = battle ? '#0f0b0ad0' : '#ffe8c77a';
  ctx.shadowOffsetY = 1.75;
  ctx.stroke();
  ctx.lineWidth = .035;
  ctx.strokeRect(0, 0, 8, 9);
}

function reliefMap() {
  return paint(512, 512, (ctx, w, h) => {
    textureLeather(ctx, w, h, '#969696');
    ctx.lineWidth = .8;
    ctx.strokeStyle = '#00000017';
    for (let i = 0; i < 22000; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.random() * 4, y + Math.random() * 3 - 1.5);
      ctx.stroke();
    }
  });
}

// Integrate a broad studio light over the case footprint. Transparent
// margins keep even the long penumbra soft at the edge of its plane.
export function shadeMap(rectangular) {
  return paint(256, 256, (ctx, w, h) => {
    const shadow = ctx.createImageData(w, h);
    const edge = (r, blur) => .5 - .5 * Math.tanh((Math.abs(r) - .485) / blur);
    for (let i = 0; i < w * h; i++) {
      const x = (i % w + .5) / w - .5;
      const z = (Math.floor(i / w) + .5) / h - .5;
      let a;
      if (rectangular) {
        const u = 1.6 * x, v = 1.6 * z;
        a = .68 * edge(u + .015, .056) * edge(v + .01, .052)
          + .32 * edge(u + .046, .121) * edge(v + .02, .121);
      } else {
        // Tight ambient occlusion and a more diffuse, directional wash.
        const r = Math.hypot(x, z);
        a = .64 / (1 + Math.exp((r - .126) * 42))
          + .44 * Math.exp(-15 * ((x + .104) ** 2 + (z + .039) ** 2));
      }
      shadow.data.set([35, 16, 4, 255 * a * (rectangular ? 1 : 1 - THREE.MathUtils.smoothstep(Math.hypot(x,z), .38, .5))], 4 * i);
    }
    ctx.putImageData(shadow, 0, 0);
  });
}

// A softly lit patch of veneer. Its feathered edges leave the underlying
// grain and the intersection visible without drawing a symbol on top.
function inlayLight() {
  return paint(96, 96, (ctx, w, h) => {
    const layer = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const u = Math.abs((i % w + .5) / w * 2 - 1);
      const v = Math.abs((Math.floor(i / w) + .5) / h * 2 - 1);
      const distance = (u ** 12 + v ** 12) ** (1 / 12);
      layer.data.set([255, 255, 255, 255 * (1 - THREE.MathUtils.smoothstep(distance, .86, .99))], 4 * i);
    }
    ctx.putImageData(layer, 0, 0);
  });
}

export function createTable(scene) {
  const cabinet = new THREE.Group();
  scene.add(cabinet);
  const size = { width, depth };
  const grain = timber();
  const leather = reliefMap();
  const carving = grain.clone();
  carving.rotation = Math.PI / 2;
  carving.center.set(.5, .5);
  carving.wrapS = carving.wrapT = THREE.RepeatWrapping;
  carving.repeat.set(.83, .64);
  const material = (options = {}) => new THREE.MeshStandardMaterial(options);
  const frame = material({ map: grain, roughness: .51, bumpMap: grain, bumpScale: .006 });
  const trim = material({ map: grain, roughness: .56 });
  const edgeWood = material({ map: grain, roughness: .59 });
  const strap = material({ bumpMap: leather, bumpScale: .022, roughness: .7 });
  const lining = material({ bumpMap: leather, bumpScale: .018, roughness: .97,
    map: paint(256, 768, (ctx, w, h) => {
      textureLeather(ctx, w, h, '#f9f9f9');
      // Shade the inset at the three raised edges of each drawer.
      const shadow = (x, y, dx, dy) => {
        const gradient = ctx.createLinearGradient(x, y, x + dx, y + dy);
        gradient.addColorStop(0, '#24130585');
        gradient.addColorStop(.31, '#24130532');
        gradient.addColorStop(1, '#24130500');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, w, h);
      };
      shadow(w, 0, -32, 0);
      shadow(0, 0, 0, 27);
      shadow(0, h, 0, -27);
    }),
  });
  const stitch = material({ color: '#edd4a9', roughness: .84 });
  const face = material({ roughness: .54, bumpMap: leather, bumpScale: .025 });
  const pieces = {};
  for (const side of ['black', 'white']) {
    pieces[side] = material({ map: carving, roughness: .49, roughnessMap: carving, vertexColors: true, bumpMap: carving, bumpScale: .007 });
  }
  const dark = material({ color: 0x120f0c, roughness: .8 });
  const mark = new THREE.MeshBasicMaterial({ map: inlayLight(), transparent: true, opacity: .8, depthWrite: false });

  function add(geometry, surface, x, y, z) {
    const mesh = new THREE.Mesh(geometry, surface);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    cabinet.add(mesh);
    return mesh;
  }
  const slab = (w, h, d, y, surface, bevel) =>
    add(new RoundedBoxGeometry(w, h, d, 3, bevel), surface, 0, y, 0);

  // Veneered playing surface, drawer and four square feet.
  slab(width, .315, depth, -.158, trim, .014);
  slab(width - .058, .735, depth - .05, -.683, frame, .012);
  // End grain wraps down the exposed edges of the veneer.
  for (const side of [-1, 1]) {
    for (let row = -1; row <= 9; row++) {
      const length = row < 0 || row === 9 ? (depth - 9) / 2 : 1;
      const z = THREE.MathUtils.clamp(row - 4, -4.5 - length / 2, 4.5 + length / 2);
      if ((row + (side < 0 ? -1 : 8)) % 2) {
        add(new THREE.BoxGeometry(.014, .30, length), edgeWood, side * width / 2, -.155, z);
      }
    }
    for (let col = -1; col <= 8; col++) {
      if ((col + 1) % 2 === 0) continue;
      const length = col === 8 ? (width - 8) / 2 : 1;
      const x = col === 8 ? 4 + length / 2 : col - 3.5;
      add(new THREE.BoxGeometry(length, .30, .014), edgeWood, x, -.155, side * depth / 2);
    }
  }
  const surface = add(new THREE.PlaneGeometry(width - .024, depth - .024), face, 0, .003, 0);
  surface.rotation.x = -Math.PI / 2;
  surface.castShadow = false;
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      add(new RoundedBoxGeometry(.38, .98, .42, 2, .012), frame, side * (width / 2 - .2), -.817, end * (depth / 2 - .226));
    }
  }

  const caseShade = shadeMap(true);
  const drawerShade = new THREE.MeshBasicMaterial({
    map: caseShade, transparent: true, depthWrite: false, opacity: .26,
  });
  const revealShade = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, map: paint(64, 2, (ctx, w, h) => {
      const gradient = ctx.createLinearGradient(0, 0, w, 0);
      gradient.addColorStop(0, '#29140782');
      gradient.addColorStop(.3, '#29140737');
      gradient.addColorStop(1, '#29140700');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    }),
  });

  // Model the drawer once, then turn a matching copy towards the opposite edge.
  // Both rest below the veneer, so the unused depth slides inside the case.
  function makeDrawer() {
    const mount = new THREE.Group();
    const slide = new THREE.Group();
    mount.add(slide);
    const length = tray.first + tray.pitch;
    const box = (w, h, d, material, x, y, z) => {
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, .014), material);
      mesh.position.set(x, y, z);
      slide.add(mesh);
    };
    box(length, .35, tray.span, frame, -length / 2, tray.bed - .178, 0);
    for (const side of [-1, 1]) {
      box(length, .182, .117, frame, -length / 2, tray.bed + .079, side * (tray.span - .117) / 2);
    }
    box(.139, .55, tray.span + .025, frame, -.065, -.607, 0);
    box(.39, .058, 5.17, strap, .188, -.371, 0);
    const seam = new THREE.InstancedMesh(new THREE.BoxGeometry(.014, .006, .068), stitch, 51);
    for (let i = 0; i < 51; i++) {
      seam.setMatrixAt(i, new THREE.Matrix4().makeTranslation(.34, -.341, (i - 25) * .1));
    }
    slide.add(seam);
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(length - .129, tray.span - .226), lining);
    bed.rotation.x = -Math.PI / 2;
    bed.position.set(-(length + .129) / 2, tray.bed, 0);
    slide.add(bed);
    const lip = new THREE.Mesh(new THREE.PlaneGeometry(.47, tray.span - .23).translate(.235, 0, 0), revealShade);
    lip.rotation.x = -Math.PI / 2;
    lip.position.y = tray.bed + .002;
    mount.add(lip);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.6 * (length + .7), tray.span * 1.6), drawerShade);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(-(length + .7) / 2, -1.312, 0);
    slide.add(shadow);
    slide.name = 'drawer';
    lip.name = 'shade';
    return mount;
  }
  const drawer = makeDrawer();
  const pair = [drawer, drawer.clone()].map((mount, index) => {
    scene.add(mount);
    const slide = mount.getObjectByName('drawer');
    const lip = mount.getObjectByName('shade');
    const side = index === 0 ? 1 : -1;
    return (extension, portrait) => {
      mount.rotation.y = (portrait ? -Math.PI / 2 : 0) + index * Math.PI;
      mount.position.set(portrait ? 0 : side * size.width / 2, 0, portrait ? side * size.depth / 2 : 0);
      slide.position.x = extension;
      lip.visible = extension > .14;
      lip.scale.x = Math.min(1, (extension - .14) / .47);
    };
  });
  function openTrays(extension, portrait) {
    for (const open of pair) open(extension, portrait);
  }

  const ambient = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.6, depth * 1.6),
    new THREE.MeshBasicMaterial({ map: caseShade, transparent: true, depthWrite: false, opacity: .51 }));
  ambient.rotation.x = -Math.PI / 2;
  ambient.position.set(0, -1.311, 0);
  cabinet.add(ambient);
  const footMap = shadeMap(false);
  const footShade = new THREE.MeshBasicMaterial({ map: footMap, transparent: true, depthWrite: false, opacity: .43 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), footShade);
    foot.rotation.x = -Math.PI / 2;
    foot.position.set(x * (width / 2 - .20), -1.308, z * (depth / 2 - .22));
    cabinet.add(foot);
  }

  let style;
  function finish(theme) {
    if (theme === style) return;
    style = theme;
    const palette = finishes[theme];
    for (const [name, surface] of Object.entries({ ...pieces, trim, frame, strap, lining, mark })) {
      surface.color.set(palette[name]);
    }
    const battle = theme === 'battle';
    edgeWood.color.set(battle ? palette.trim : palette.face);
    trim.metalness = edgeWood.metalness = battle ? .72 : 0;
    face.metalness = battle ? .055 : 0;
    face.roughness = battle ? .61 : .54;
    face.bumpScale = battle ? .009 : .025;
    face.map?.dispose();
    face.map = paint(1792, 1984, (ctx, w, h) => inlay(ctx, w, h, palette, grain));
    face.needsUpdate = true;
  }
  function fitRim(visible) {
    size.width = width + (visible ? 2 * rim : 0);
    size.depth = depth + (visible ? 2 * rim : 0);
    cabinet.scale.set(size.width / width, 1, size.depth / depth);
    const sx = cabinet.scale.x * (width - .024) / faceW;
    const sy = cabinet.scale.z * (depth - .024) / faceD;
    face.map.repeat.set(sx, sy);
    face.map.offset.set((1 - sx) / 2, (1 - sy) / 2);
  }
  return { pieces, dark, mark, finish, openTrays, size, fitRim };
}

export function makeStone(type, side, body) {
  const profile = [[0, 0], [.356, 0], [.393, .014], [.41, .05], [.41, .218], [.404, .25], [.387, .267], [.36, .274], [0, .274]];
  const geometry = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 64);
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3));
  const base = new THREE.Mesh(geometry, body);
  base.castShadow = base.receiveShadow = true;
  const map = paint(192, 192, (ctx, w, h) => {
    ctx.fillStyle = side === 'black' ? '#fffaeb' : '#241e1a';
    ctx.font = 'bold 160px "Songti TC", "Noto Serif CJK TC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(characters[side][type], w / 2, h * .536);
  });
  const letter = new THREE.Mesh(new THREE.PlaneGeometry(.706, .706),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  letter.position.y = .277;
  letter.rotation.x = -Math.PI / 2;
  base.add(letter);
  return base;
}
