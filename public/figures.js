import * as THREE from './three.module.js';
import { RoundedBoxGeometry } from './RoundedBoxGeometry.js';

function sculpt(group, material, geometry) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function turn(profile) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 64);
}

function cone(base, neck, height, radius) {
  const body = turn([
    [0, 0], [base - .011, 0], [base - .003, .002], [base, .009],
    [base - .002, .015], [neck, height], [0, height],
  ]);
  const orb = new THREE.SphereGeometry(radius, 48, 32);
  orb.translate(0, height + Math.sqrt(radius * radius - neck * neck), 0);
  return [body, orb];
}

function soldier() {
  return cone(.281, .075, .478, .164);
}

function advisor() {
  return cone(.332, .062, 1.181, .128);
}

// Taper each face about the same axis. Keeping the bevel normals in the
// tapered frame gives the pyramid and the four castle teeth clean edges.
function taper(block, rate) {
  const { position, normal } = block.attributes;
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    const scale = 1 - rate * position.getY(i);
    position.setX(i, x * scale);
    position.setZ(i, z * scale);
    n.fromBufferAttribute(normal, i);
    n.y = n.y * scale + rate * (x * n.x + z * n.z);
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return block;
}

function king() {
  const block = new RoundedBoxGeometry(.635, 1.518, .635, 3, .013);
  return [taper(block.translate(0, .759, 0), .596)];
}

function chariot() {
  const lower = new THREE.BoxGeometry(.606, .746, .606, 1, 10, 1);
  const parts = [taper(lower.translate(0, .373, 0), .242)];
  for (const x of [-.17, .17]) {
    for (const z of [-.17, .17]) {
      const tooth = new THREE.BoxGeometry(.266, .255, .266);
      tooth.translate(x, .8735, z);
      parts.push(taper(tooth, .242));
    }
  }
  return parts;
}

function horse() {
  // Sweep a faceted cross-section along a constant-radius bend. The end
  // planes are radial cuts, giving the knight its sloping forehead.
  const profile = new THREE.Shape();
  profile.moveTo(-.13, .337);
  profile.lineTo(.13, .337);
  profile.lineTo(.215, .035);
  profile.lineTo(.191, -.226);
  profile.lineTo(-.191, -.226);
  profile.lineTo(-.215, .035);
  profile.closePath();
  const arch = new THREE.ExtrudeGeometry(profile, {
    depth: 1, steps: 48, bevelSegments: 3, bevelSize: .01, bevelThickness: .009,
  });
  arch.rotateX(-Math.PI / 2);
  const { position, normal } = arch.attributes;
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const angle = (position.getY(i) + .009) * 1.013;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const radius = .772 - position.getZ(i);
    const width = 1 - angle * .22;
    const x = position.getX(i);
    position.setXYZ(i, x * width, radius * sin, .772 - radius * cos);
    n.fromBufferAttribute(normal, i);
    n.x /= width;
    const tangent = (n.y / 1.013 + .22 * x * n.x) / radius;
    n.set(n.x, tangent * cos - n.z * sin, tangent * sin + n.z * cos).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return [arch.scale(1.25, 1, 1)];
}

const slit = .024;
const splitHeight = .664;
function elephant() {
  const stem = turn([
    [0, 0], [.251, 0], [.26, .003], [.264, .012], [.266, .035],
    [.301, .59], [.303, splitHeight],
  ]);
  const dome = [
    [.303, splitHeight], [.303, .707], [.298, .772], [.284, .833],
    [.262, .894], [.233, .953], [.201, 1.005], [.162, 1.054],
    [.118, 1.095], [.077, 1.123], [.049, 1.136], [.034, 1.137], [slit, 1.132],
  ];
  // Intersect every parallel with the same two planes to keep the saw
  // cut perfectly straight even as the crown tapers to a point.
  const cap = new THREE.LatheGeometry(dome.map(([r, y]) => new THREE.Vector2(r, y)), 40, 0, Math.PI);
  const { position } = cap.attributes;
  for (let i = 0; i < position.count; i++) {
    const [radius, y] = dome[i % dome.length];
    const start = Math.asin(slit / radius);
    const angle = start + (Math.PI - start * 2) * Math.floor(i / dome.length) / 40;
    position.setXYZ(i, radius * Math.sin(angle), y, radius * Math.cos(angle));
  }
  cap.computeVertexNormals();
  const edge = dome.map(([r, y]) => new THREE.Vector2(Math.sqrt(r * r - slit * slit), y));
  const channel = new THREE.Shape([...edge, ...edge.slice(0, -1).reverse().map(p => new THREE.Vector2(-p.x, p.y))]);
  const wall = new THREE.ShapeGeometry(channel).rotateY(-Math.PI / 2).translate(slit, 0, 0);
  const floor = new THREE.CircleGeometry(.303, 64).rotateX(-Math.PI / 2).translate(0, splitHeight, 0);
  floor.userData.shade = wall.userData.shade = .32;
  return [stem, cap, cap.clone().rotateY(Math.PI), floor, wall, wall.clone().rotateY(Math.PI)];
}

const rake = .57;
const muzzle = new THREE.Vector3(0, .788, .11);
function cannon() {
  // Cut an oblique face and drill a cylindrical recess normal to it.
  const base = [[0, 0], [.301, 0], [.314, .003], [.319, .012], [.319, .025]];
  const rim = [[.24, -.014], [.239, -.006], [.234, -.001], [.228, 0], [.16, 0], [.152, -.002]];
  const inside = [[.149, -.009], [.149, -.022], [.149, -.24]];
  const profile = [...base, ...rim, ...inside];
  const shell = turn(profile);
  const { position } = shell.attributes;
  const p = new THREE.Vector3();
  const axis = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < position.count; i++) {
    if (i % profile.length < base.length) continue;
    p.fromBufferAttribute(position, i).applyAxisAngle(axis, rake).add(muzzle);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  shell.computeVertexNormals();
  shell.userData.bore = { stride: profile.length, start: base.length + rim.length };
  return [shell];
}

const designs = { p: soldier, r: chariot, h: horse, e: elephant, a: advisor, k: king, c: cannon };

export function makeFigure(type, body, dark) {
  const group = new THREE.Group();
  const parts = designs[type]();
  for (const geometry of parts) {
    const { position: points, uv, normal } = geometry.attributes;
    // Project the fibres through the carving, including its flat top.
    const color = new Float32Array(points.count * 3);
    const { bore, shade = 1 } = geometry.userData;
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), z = points.getZ(i);
      const y = Math.max(0, points.getY(i));
      uv.setXY(i, .5 + .85 * x + .48 * z + .06 * y, .12 + y * .53 - .24 * z);
      let ambient = 1 - .44 * Math.exp(-y * 11) - .19 * Math.exp(-y * 2);
      if (type === 'r' && (x * normal.getX(i) < -.018 || z * normal.getZ(i) < -.018)) ambient *= .45;
      if (bore && i % bore.stride >= bore.start) ambient *= .12;
      color.fill(ambient * shade, i * 3, i * 3 + 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    sculpt(group, body, geometry);
  }
  if (type === 'c') {
    const bore = new THREE.CircleGeometry(.149, 64).rotateX(-Math.PI / 2);
    bore.translate(0, -.079, 0).rotateX(rake).translate(muzzle.x, muzzle.y, muzzle.z);
    sculpt(group, dark, bore);
  }
  return group;
}
