import * as THREE from 'three';

const { PI, sin, cos } = Math;
const signs = [-1, 1];
const up = new THREE.Vector3(0, 1, 0);
const vec = coords => new THREE.Vector3(...coords);

// Sculpt in the same rest space for all joints. Only the completed geometry
// is converted to joint-local coordinates, with one mesh per metal or fabric.
function joint(parent, name, pivot = [0, 0, 0]) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(...pivot);
  group.layersByMaterial = new Map();
  parent?.add(group);
  return group;
}

function add(group, material, geometry) {
  if (!group.layersByMaterial.has(material)) group.layersByMaterial.set(material, []);
  group.layersByMaterial.get(material).push(geometry);
}

function finish(group, origin = new THREE.Vector3()) {
  const pivot = group.position.clone();
  group.position.sub(origin);
  for (const child of group.children) finish(child, pivot);
  for (const [material, pieces] of group.layersByMaterial) {
    const vertices = pieces.reduce((sum, g) => sum + g.attributes.position.count, 0);
    const geometry = new THREE.BufferGeometry();
    for (const [key, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const values = new Float32Array(vertices * size);
      let cursor = 0;
      for (const piece of pieces) {
        if (piece.attributes[key]) values.set(piece.attributes[key].array, cursor);
        cursor += piece.attributes.position.count * size;
      }
      geometry.setAttribute(key, new THREE.BufferAttribute(values, size));
    }
    const indices = [];
    let offset = 0;
    for (const piece of pieces) {
      const count = piece.attributes.position.count;
      if (piece.index) {
        for (const index of piece.index.array) indices.push(index + offset);
      } else {
        for (let i = 0; i < count; i++) indices.push(i + offset);
      }
      offset += count;
      piece.dispose();
    }
    geometry.setIndex(indices);
    geometry.translate(-pivot.x, -pivot.y, -pivot.z);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  delete group.layersByMaterial;
  return group;
}

function oval(g, m, center, radii, pitch = 0, n = 12) {
  const shape = new THREE.SphereGeometry(1, n, Math.ceil(n * .66));
  add(g, m, shape.scale(...radii).rotateX(pitch).translate(...center));
}

function bar(g, m, center, size, pitch = 0, roll = 0) {
  add(g, m, new THREE.BoxGeometry(...size).rotateX(pitch).rotateZ(roll).translate(...center));
}

function rod(g, m, from, to, base, top = base, n = 10) {
  const a = vec(from), b = vec(to);
  const shape = new THREE.CylinderGeometry(top, base, a.distanceTo(b), n);
  shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
  add(g, m, shape.translate(...a.lerp(b, .5).toArray()));
}

function hoop(g, m, center, radius, gauge, axis = 'x', segments = 20) {
  const shape = new THREE.TorusGeometry(radius, gauge, 5, segments);
  if (axis === 'x') shape.rotateY(PI / 2);
  if (axis === 'y') shape.rotateX(PI / 2);
  add(g, m, shape.translate(...center));
}

// A swept spline with a circular section that tapers to a point for hair,
// tusks and filigree. Each knot is [x, y, z, radius].
function curve(g, m, knots, n = 7, steps = knots.length * 2) {
  const path = new THREE.CatmullRomCurve3(knots.map(vec));
  const tube = new THREE.TubeGeometry(path, steps, 1, n, false);
  const { position, normal } = tube.attributes;
  const center = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    path.getPointAt(t, center);
    const k = path.getUtoTmapping(t) * (knots.length - 1);
    const j = Math.min(Math.floor(k), knots.length - 2);
    const radius = THREE.MathUtils.lerp(knots[j][3], knots[j + 1][3], k - j);
    for (let s = 0; s <= n; s++) {
      const index = i * (n + 1) + s;
      p.fromBufferAttribute(normal, index).multiplyScalar(radius).add(center);
      position.setXYZ(index, p.x, p.y, p.z);
    }
  }
  add(g, m, tube);
}

// Horizontal elliptical sections [y, z, half-width, half-depth]. The
// silhouette, sweep and crown of every plate are independent.
function loft(g, m, x, rings, n = 16) {
  const coords = [], indices = [];
  rings.forEach(([y, z, width, depth], row) => {
    for (let i = 0; i < n; i++) {
      const a = PI * 2 * i / n;
      coords.push(x + width * sin(a), y, z + depth * cos(a));
      if (!row) continue;
      const u = (row - 1) * n + i;
      const v = (row - 1) * n + (i + 1) % n;
      indices.push(u, v, u + n, v, v + n, u + n);
    }
  });
  const last = (rings.length - 1) * n;
  for (let i = 1; i < n - 1; i++) {
    indices.push(0, i + 1, i, last, last + i, last + i + 1);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  add(g, m, shape);
}

function shield(g, m, outline, z, depth, bevel = .005) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const plate = new THREE.ExtrudeGeometry(shape, {
    depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1,
  });
  add(g, m, plate.translate(0, 0, z));
}

function jewel(g, m, x, y, z, size) {
  add(g, m, new THREE.OctahedronGeometry(size).scale(.72, 1.2, .46).translate(x, y, z));
}

function warhorse(frame, m) {
  const horse = joint(frame, 'horse', [0, .413, -.175]);
  const head = joint(horse, 'bridle', [0, .849, .098]);
  oval(horse, m.dark, [0, .503, -.04], [.164, .191, .294], -.35, 18);
  oval(horse, m.plate, [0, .446, -.173], [.172, .17, .155]);
  oval(horse, m.plate, [0, .57, .09], [.183, .196, .158]);
  // Curved neck under overlapping, forward-raked crinet lames.
  loft(horse, m.dark, 0, [[.53, .055, .135, .186], [.694, .029, .137, .16],
    [.841, .028, .106, .128], [.951, .073, .084, .116], [1.014, .114, .07, .066]]);
  for (let i = 0; i < 4; i++) {
    const y = .655 + .068 * i, z = .042 + .006 * i * i;
    const w = .153 - .013 * i, d = .154 - .017 * i;
    loft(horse, m.plate, 0, [[y, z, w, d], [y + .025, z, w + .003, d],
      [y + .085, z + .003, w - .014, d - .008]]);
    loft(horse, m.edge, 0, [[y, z, w + .001, d + .002], [y + .011, z, w + .004, d + .003]]);
    for (const s of signs) oval(horse, m.gold, [s * w * .91, y + .026, z + d * .45], [.01, .011, .01], 0, 7);
  }
  // Staggered, swept locks grow along the crest and break over the neck.
  for (let i = 0; i < 8; i++) {
    const y = 1.01 - i * .047;
    const z = .081 - i * .049 + .0029 * i * i;
    curve(horse, m.black, [[0, y - .02, z, .05], [0, y + .044, z - .091, .044],
      [0, y + .016, z - .172, .022], [0, y - .016, z - .19, .001]]);
    for (const s of signs) {
      const fall = i % 2 ? .103 : .078;
      curve(horse, m.dark, [[s * .043, y, z, .029], [s * .053, y + .021, z - .088, .023],
        [s * .062, y - .028, z - .159, .001]], 6);
      curve(horse, m.black, [[s * .043, y + .015, z, .014], [s * .081, y - .009, z - .061, .022],
        [s * .101, y - fall, z - .111, .008], [s * .109, y - fall - .017, z - .143, .001]], 6);
    }
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * .021;
    curve(horse, i % 2 ? m.dark : m.black, [[x, .506, -.28, .031], [x, .432, -.358, .033],
      [x * 1.6, .282, -.368, .024], [x * 1.8, .207 + Math.abs(i) * .015, -.427, .001]]);
  }
  // Head, chamfron, muzzle, bit, reins and ears.
  loft(head, m.dark, 0, [[.755, .324, .045, .044], [.79, .305, .085, .085],
    [.855, .275, .093, .104], [.917, .208, .108, .136],
    [.995, .177, .104, .111], [1.049, .133, .073, .074], [1.056, .137, .041, .043]]);
  oval(head, m.black, [0, .789, .348], [.089, .063, .075], -.42);
  loft(head, m.gold, 0, [[.801, .324, .094, .091], [.821, .311, .096, .092]]);
  loft(head, m.plate, 0, [[.838, .329, .064, .067], [.912, .275, .076, .09],
    [.968, .214, .115, .111], [1.025, .166, .106, .115], [1.055, .14, .072, .07]]);
  curve(head, m.gold, [[0, .842, .397, .006], [0, .942, .347, .012],
    [0, 1.021, .286, .013], [0, 1.051, .213, .008]]);
  for (const s of signs) {
    const x = s * .062;
    loft(head, m.plate, x, [[1.012, .129, .033, .047], [1.098, .111, .027, .034],
      [1.164, .095, .006, .006]], 10);
    curve(head, m.gold, [[x, 1.051, .163, .012], [x, 1.106, .14, .009], [x, 1.154, .106, .001]]);
    oval(head, m.black, [s * .103, .943, .252], [.018, .025, .045], -.36);
    oval(head, m.gold, [s * .12, .94, .262], [.008, .011, .016]);
    oval(head, m.dark, [s * .057, .792, .4], [.022, .017, .012]);
    oval(head, m.black, [s * .061, .792, .407], [.013, .01, .009]);
    curve(head, m.edge, [[s * .094, .804, .319, .012], [s * .111, .926, .179, .014],
      [s * .081, 1.034, .151, .012]]);
    hoop(head, m.gold, [s * .098, .781, .309], .029, .0075);
    curve(horse, m.dark, [[s * .105, .771, .298, .008], [s * .18, .672, .092, .009],
      [s * .121, .739, -.092, .008]], 6);
    // Planted hind legs, hocks and ferruled shoes.
    const hx = s * .087, hz = s * .04 - .137;
    oval(frame, m.plate, [hx, .366, -.145], [.091, .154, .115], -.26);
    loft(frame, m.dark, hx, [[.048, hz, .036, .038], [.112, hz - .039, .033, .035],
      [.226, hz - .093, .044, .047], [.309, -.129, .069, .086], [.398, -.138, .075, .105]]);
    loft(frame, m.edge, hx, [[.088, hz - .019, .039, .041], [.108, hz - .037, .048, .048],
      [.223, hz - .091, .051, .05]], 12);
    loft(frame, m.black, hx, [[0, hz + .009, .058, .071], [.02, hz + .009, .06, .071],
      [.074, hz, .044, .046]], 12);
    hoop(frame, m.gold, [hx, .073, hz], .044, .007, 'y');
    const leg = joint(horse, s === 1 ? 'strike' : 'paw', [hx, .571, .091]);
    const bend = s === 1 ? .024 : -.066;
    curve(leg, m.dark, [[hx, .578, .097, .074], [hx, .484, .274 + bend, .056],
      [hx, .321, .226 + bend, .036], [hx, .279, .248 + bend, .039]], 12);
    oval(leg, m.plate, [hx, .48, .278 + bend], [.064, .067, .069]);
    rod(leg, m.edge, [hx, .313, .223 + bend], [hx, .443, .263 + bend], .045, .055);
    rod(leg, m.gold, [hx, .313, .223 + bend], [hx, .327, .227 + bend], .049, .049);
    loft(leg, m.black, hx, [[.23, .285 + bend, .055, .058], [.25, .28 + bend, .054, .058],
      [.305, .247 + bend, .042, .05]], 10);
    if (s === 1) joint(leg, 'contact', [hx, .23, .335]);
    // Saddlery with an open stirrup and decorative bosses on the breast strap.
    curve(horse, m.cloth, [[s * .091, .66, -.097, .019], [s * .156, .593, -.089, .02],
      [s * .174, .468, -.077, .017]], 8);
    hoop(horse, m.gold, [s * .175, .419, -.077], .042, .008);
    bar(horse, m.edge, [s * .175, .381, -.077], [.037, .014, .064]);
    curve(horse, m.gold, [[s * .027, .597, .245, .012], [s * .142, .599, .192, .014],
      [s * .179, .624, .108, .014], [s * .139, .658, -.054, .011]]);
    oval(horse, m.plate, [s * .177, .625, .1], [.019, .037, .037]);
    oval(horse, m.gold, [s * .195, .625, .1], [.008, .019, .019], 0, 8);
  }
  jewel(horse, m.gold, 0, .597, .25, .052);
  oval(horse, m.cloth, [0, .614, -.128], [.158, .072, .142], -.16);
  oval(horse, m.dark, [0, .648, -.128], [.127, .044, .117], -.16);
  curve(horse, m.gold, [[-.125, .634, -.198, .011], [0, .705, -.223, .015], [.125, .634, -.198, .011]]);
}

function warElephant(frame, m) {
  const head = joint(frame, 'head', [0, .636, .088]);
  const trunk = joint(head, 'trunk', [0, .646, .308]);
  const ivory = m.blade.clone();
  ivory.color.setHex(0xffe6bc);
  ivory.metalness = .08;
  ivory.roughness = .34;
  oval(frame, m.dark, [0, .474, -.072], [.253, .276, .311], 0, 20);
  curve(frame, m.dark, [[0, .586, -.336, .024], [0, .38, -.383, .015], [.057, .184, -.375, .009]]);
  oval(frame, m.black, [.059, .161, -.375], [.021, .044, .021]);
  for (const s of signs) {
    for (const z of [-.203, .136]) {
      const x = s * .143;
      const limb = z > 0 ? joint(frame, s === 1 ? 'stamp' : 'step', [x, .46, z]) : frame;
      loft(limb, m.dark, x, [[0, z, .084, .096], [.039, z, .096, .099],
        [.145, z - .015, .078, .073], [.259, z - .007, .084, .087],
        [.419, z - .024, .101, .107], [.5, z - .025, .088, .095]]);
      loft(limb, m.plate, x, [[.09, z - .011, .091, .092], [.116, z - .012, .094, .095],
        [.18, z - .015, .088, .089], [.237, z - .01, .098, .099]]);
      for (const y of [.112, .231]) hoop(limb, m.gold, [x, y, z - .011], .095, .009, 'y');
      for (let i = -1; i <= 1; i++) oval(limb, m.edge, [x + .046 * i, .028, z + .093 - Math.abs(i) * .012],
        [.019, .026, .011], 0, 8);
    }
    // Ear fan and edge ribs.
    const ear = [[.082, .798], [.197, .844], [.29, .812], [.347, .742],
      [.335, .586], [.259, .475], [.17, .513], [.111, .621]];
    shield(head, m.dark, ear.map(([x, y]) => [s * x, y]), .104, .068, .016);
    for (let i = 0; i < 4; i++) {
      curve(head, m.plate, [[s * .162, .678, .185, .012], [s * .229, .743 - .051 * i, .193, .011],
        [s * (.31 - .035 * i), .763 - .076 * i, .178, .002]]);
    }
    // Armoured caparison and the stepped howdah on its back.
    const x = s * .25;
    bar(frame, m.cloth, [x, .507, -.091], [.026, .282, .339]);
    for (let i = -2; i <= 2; i++) {
      const z = -.087 + i * .066;
      const y = .353 + Math.abs(i) * .022;
      bar(frame, m.plate, [x + s * .013, y + .103, z], [.028, .215, .059]);
      bar(frame, m.gold, [x + s * .027, y + .015, z], [.011, .017, .06]);
      oval(frame, m.edge, [x + s * .031, y + .116, z], [.009, .019, .019], 0, 8);
      rod(frame, m.cloth, [x, y, z], [x, y - .052, z], .008, .018, 6);
    }
    for (const z of [-.247, .032]) {
      rod(frame, m.gold, [s * .162, .748, z], [s * .162, 1.003, z], .023, .027, 8);
      jewel(frame, m.gold, s * .162, 1.033, z, .036);
    }
    for (let i = 0; i < 3; i++) {
      const z = -.212 + i * .102;
      bar(frame, m.plate, [s * .17, .952, z], [.056, .091, .061]);
      bar(frame, m.gold, [s * .17, .999, z], [.062, .012, .065]);
      oval(frame, m.dark, [s * .19, .845, z], [.014, .051, .034], 0, 8);
      oval(frame, m.gold, [s * .199, .845, z], [.012, .039, .022], 0, 8);
    }
    // Socketed recurved tusks.
    curve(head, ivory, [[s * .106, .575, .256, .043], [s * .147, .495, .317, .038],
      [s * .205, .455, .399, .026], [s * .238, .478, .434, .013],
      [s * .25, .54, .441, .001]], 12, 18);
    rod(head, m.gold, [s * .11, .563, .267], [s * .141, .502, .314], .052, .045);
    oval(head, m.black, [s * .147, .673, .31], [.026, .026, .015]);
    oval(head, m.gold, [s * .147, .674, .323], [.008, .011, .006]);
  }
  oval(frame, m.cloth, [0, .644, -.103], [.279, .137, .247]);
  bar(frame, m.gold, [0, .758, -.107], [.408, .045, .347]);
  bar(frame, m.plate, [0, .846, -.107], [.379, .154, .317]);
  bar(frame, m.edge, [0, .789, -.107], [.394, .013, .33]);
  bar(frame, m.edge, [0, .915, -.107], [.4, .03, .33]);
  for (const z of [-.249, .04]) {
    for (let i = -1; i <= 1; i++) {
      bar(frame, m.plate, [i * .111, .954, z], [.063, .08, .06]);
      bar(frame, m.gold, [i * .111, .995, z], [.07, .01, .064]);
    }
    jewel(frame, m.gold, 0, .848, z + Math.sign(z) * .034, .052);
  }
  oval(head, m.dark, [0, .664, .194], [.19, .198, .184], 0, 18);
  loft(head, m.plate, 0, [[.705, .234, .183, .148], [.736, .217, .196, .174],
    [.839, .2, .144, .127], [.883, .194, .079, .079], [.902, .194, .021, .023]]);
  loft(head, m.gold, 0, [[.704, .238, .187, .152], [.719, .23, .198, .164]]);
  shield(head, m.edge, [[-.077, .762], [0, .817], [.077, .762], [.046, .665], [0, .604], [-.046, .665]], .348, .029);
  jewel(head, m.gold, 0, .727, .388, .048);
  rod(head, m.gold, [0, .877, .192], [0, .984, .192], .052, .002);
  // A segmented, curled trunk and chased bronze cuffs.
  const knots = [[0, .666, .289, .086], [0, .563, .333, .07], [0, .423, .355, .054],
    [0, .332, .364, .043], [0, .28, .4, .04], [0, .307, .441, .035]];
  curve(trunk, m.dark, knots, 14, 22);
  for (let i = 0; i < 7; i++) {
    hoop(trunk, i % 3 ? m.plate : m.gold, [0, .555 - .033 * i, .334 + .005 * i],
      .069 - i * .0037, i % 3 ? .005 : .009, 'y', 14);
  }
  oval(trunk, m.black, [0, .307, .441], [.035, .025, .021], -.61);
  joint(trunk, 'contact', [0, .283, .422]);
}

const wheelY = .216;

function wheels(frame, m, blades) {
  const axle = joint(frame, 'axle', [0, wheelY, 0]);
  rod(axle, m.dark, [-.35, wheelY, 0], [.35, wheelY, 0], .044);
  for (const s of signs) {
    const x = s * .27;
    const tire = new THREE.LatheGeometry([[.17, -.038], [.202, -.038], [.216, -.028],
      [.216, .028], [.202, .038], [.17, .038], [.17, -.038]].map(coords => new THREE.Vector2(...coords)), 36);
    add(axle, m.plate, tire.rotateZ(PI / 2).translate(x, wheelY, 0));
    hoop(axle, m.edge, [x + s * .028, wheelY, 0], .208, .008, 'x', 36);
    hoop(axle, m.gold, [x + s * .038, wheelY, 0], .175, .006, 'x', 36);
    for (let i = 0; i < 10; i++) {
      const a = i * PI / 5;
      const spoke = r => [x, wheelY + r * sin(a), r * cos(a)];
      rod(axle, m.edge, spoke(.045), spoke(.179), .022, .012, 6);
      const stud = spoke(.192);
      stud[0] += s * .039;
      oval(axle, m.gold, stud, [.009, .012, .012], 0, 6);
    }
    rod(axle, m.dark, [s * .219, wheelY, 0], [s * .31, wheelY, 0], .077, .067, 16);
    rod(axle, m.gold, [s * .31, wheelY, 0], [s * .337, wheelY, 0], .065, .047, 12);
    rod(axle, m.edge, [s * .337, wheelY, 0], [s * (blades ? .407 : .365), wheelY, 0], .043, .003, 8);
    if (!blades) continue;
    // Sickle-shaped blades on the outside of each hub.
    for (let i = 0; i < 3; i++) {
      const a = 2 * PI * i / 3;
      const points = [[0, .02], [.101, .002], [.159, -.071], [.114, -.041], [.08, -.04], [.022, -.018]];
      const blade = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(p => new THREE.Vector2(...p))), {
        depth: .012, bevelSize: .004, bevelThickness: .003, bevelSegments: 1,
      });
      add(axle, m.blade, blade.rotateZ(a).rotateY(s * PI / 2).translate(s * .333, wheelY, 0));
    }
  }
}

const slope = Math.atan2(.125, .42);
const boreLength = Math.hypot(.42, .125);

function siegeCannon(frame, m) {
  wheels(frame, m, false);
  const gun = joint(frame, 'gun', [0, .535, 0]);
  joint(gun, 'muzzle', [0, .66, .42]);
  // All chase sections share one bore axis. The rolled lip folds back into
  // the barrel so the interior is actually hollow even at very close range.
  function turn(material, profile) {
    const shell = new THREE.LatheGeometry(profile.map(pair => new THREE.Vector2(...pair)), 32);
    add(gun, material, shell.rotateX(PI / 2 - slope).translate(0, .535, 0));
  }
  const length = boreLength;
  turn(m.plate, [[0, -.415], [.032, -.409], [.047, -.388], [.037, -.36],
    [.075, -.349], [.12, -.321], [.146, -.267], [.144, -.185], [.122, .045],
    [.1, .286], [.106, .341], [.131, .403], [.131, length - .01],
    [.12, length], [.088, length], [.079, length - .012]]);
  turn(m.black, [[.079, length - .012], [.079, .086], [0, .086]]);
  for (const [at, radius, width] of [[-.306, .145, .019], [-.237, .159, .04], [-.106, .15, .025],
    [.059, .136, .037], [.266, .116, .019], [.347, .121, .026], [.41, .143, .019]]) {
    turn(m.gold, [[radius - .02, at - width], [radius, at - width * .64],
      [radius, at + width * .64], [radius - .021, at + width]]);
    turn(m.edge, [[radius, at - .006], [radius + .004, at], [radius, at + .006]]);
  }
  for (let i = 0; i < 12; i++) {
    const a = i * PI / 6;
    const along = (r, z) => [r * sin(a), .535 + z * sin(slope) + r * cos(a) * cos(slope),
      z * cos(slope) - r * cos(a) * sin(slope)];
    rod(gun, m.edge, along(.121, .082), along(.102, .25), .008, .004, 5);
    oval(gun, m.gold, along(.156, -.222), [.01, .01, .01], 0, 6);
    oval(gun, m.dark, along(.102, length), [.006, .006, .006], 0, 6);
  }
  for (const s of signs) {
    const x = s * .155;
    bar(frame, m.dark, [x, .178, -.132], [.077, .109, .565], -.474);
    bar(frame, m.plate, [x, .351, -.046], [.072, .182, .348], -.365);
    bar(frame, m.gold, [x, .276, -.022], [.084, .018, .331], -.365);
    rod(frame, m.edge, [x, .244, -.187], [x, .507, .004], .035, .046);
    rod(frame, m.edge, [x, .339, .123], [x, .516, 0], .037, .04);
    rod(frame, m.dark, [0, .517, -.03], [s * .194, .517, -.03], .064);
    rod(frame, m.gold, [s * .19, .517, -.03], [s * .216, .517, -.03], .053, .042);
    hoop(frame, m.edge, [s * .214, .517, -.03], .037, .006);
    rod(frame, m.dark, [s * .216, .517, -.03], [s * .222, .517, -.03], .019, .015, 6);
    jewel(frame, m.plate, x, .376, .132, .033);
  }
  bar(frame, m.edge, [0, .034, -.342], [.404, .062, .078]);
  bar(frame, m.dark, [0, .257, .076], [.392, .088, .163]);
  rod(gun, m.gold, [0, .55, -.28], [0, .611, -.289], .021, .025);
  curve(gun, m.black, [[0, .611, -.289, .009], [.01, .643, -.326, .008], [.046, .63, -.354, .007]]);
}

function chariot(frame, m) {
  wheels(frame, m, true);
  const ram = joint(frame, 'ram', [0, .56, 0]);
  joint(ram, 'contact', [0, .56, .435]);
  // Fighting basket, rail ends, recessed deck and gilded bow shield.
  bar(frame, m.dark, [0, .295, -.061], [.44, .107, .476]);
  bar(frame, m.gold, [0, .345, -.061], [.46, .024, .489]);
  for (let i = -2; i <= 2; i++) bar(frame, m.plate, [i * .083, .363, -.064], [.077, .018, .462]);
  const bow = [[-.223, .378], [-.223, .764], [-.151, .705], [0, .81],
    [.151, .705], [.223, .764], [.223, .378], [0, .32]];
  shield(frame, m.plate, bow, .107, .054, .012);
  for (const s of signs) {
    const x = s * .204;
    bar(frame, m.plate, [x, .486, -.048], [.05, .281, .354], -.238);
    bar(frame, m.gold, [x, .617, -.08], [.057, .029, .393], -.238);
    for (let i = 0; i < 5; i++) {
      const z = i * .075 - .21;
      bar(frame, m.edge, [s * .233, .515 + .22 * z, z], [.016, .176 + .46 * z, .038]);
      oval(frame, m.gold, [s * .243, .577 + .46 * z, z], [.009, .015, .015], 0, 6);
    }
    curve(frame, m.gold, [[0, .817, .169, .013], [s * .15, .718, .169, .014],
      [s * .225, .769, .169, .011], [s * .224, .376, .169, .012], [0, .321, .169, .008]], 7, 20);
    for (let i = 0; i < 3; i++) {
      const y = .472 + .061 * i;
      curve(frame, m.edge, [[s * .077, y, .181, .018], [s * .147, y + .026, .184, .017],
        [s * .204, y + .088, .181, .001]]);
    }
    // Paired regimental pennants on sloping spears.
    rod(frame, m.dark, [s * .166, .343, -.187], [s * .191, 1.011, -.263], .022, .013);
    rod(frame, m.gold, [s * .188, .968, -.258], [s * .191, 1.012, -.263], .032, .021);
    jewel(frame, m.blade, s * .191, 1.05, -.263, .052);
    const flag = [[.19, .988], [.262, .968], [.352, .991], [.306, .916], [.352, .841], [.269, .869], [.19, .85]];
    shield(frame, m.cloth, flag.map(([u, v]) => [s * u, v]), -.264, .013);
    jewel(frame, m.gold, s * .249, .918, -.245, .026);
    // Prow lances either side of the sliding ram.
    rod(frame, m.dark, [s * .138, .291, .116], [s * .154, .301, .341], .027, .023);
    rod(frame, m.blade, [s * .154, .301, .341], [s * .165, .313, .43], .034, 0, 5);
  }
  jewel(frame, m.gold, 0, .731, .176, .042);
  hoop(frame, m.gold, [0, .56, .181], .099, .019, 'z');
  rod(frame, m.black, [0, .56, .16], [0, .56, .21], .086, .08, 16);
  rod(ram, m.edge, [0, .56, -.185], [0, .56, .316], .048, .052, 12);
  rod(ram, m.gold, [0, .56, .247], [0, .56, .302], .062, .077, 12);
  rod(ram, m.blade, [0, .56, .302], [0, .56, .435], .083, 0, 5);
}

export function makeBeast(type, materials) {
  const model = joint(null, 'beast');
  const frame = joint(model, 'frame');
  const build = { h: warhorse, e: warElephant, c: siegeCannon, r: chariot }[type];
  build(frame, materials);
  finish(model);
  if (type !== 'c') {
    // Solve the lunge displacement once. All clones can then replay or
    // reverse the strike in local space without re-solving each frame.
    frame.userData.reach = [0, 0, 0];
    poseBeast(model, type, .55);
    const contact = frame.getObjectByName('contact').getWorldPosition(new THREE.Vector3());
    frame.userData.reach = new THREE.Vector3(0, .56, .87).sub(contact).toArray();
    poseBeast(model, type, 0);
  }
  return model;
}

const ease = (t, a, b) => THREE.MathUtils.smoothstep(t, a, b);
const pulse = (t, start, peak, end) => ease(t, start, peak) - ease(t, peak, end);

export function poseBeast(model, type, t) {
  const frame = model.getObjectByName('frame');
  const part = name => frame.getObjectByName(name);
  const draw = pulse(t, 0, .25, .49);
  const hit = pulse(t, .27, .55, .92);
  const follow = pulse(t, .55, .68, 1);
  if (type === 'c') {
    const recoil = pulse(t, .35, .425, .84);
    const travel = -.134 * recoil;
    const gun = part('gun');
    gun.position.set(0, .535 + travel * sin(slope), travel * cos(slope));
    gun.rotation.x = -.111 * recoil + .033 * follow;
    frame.position.z = -.086 * recoil + .02 * follow;
    part('axle').rotation.x = frame.position.z / wheelY;
    return;
  }
  frame.position.fromArray(frame.userData.reach).multiplyScalar(hit);
  if (type === 'h') {
    part('horse').rotation.x = -.326 * draw + .04 * hit + .082 * follow;
    part('bridle').rotation.set(-.192 * draw + .289 * hit, -.174 * draw, .096 * follow);
    part('strike').rotation.x = .398 * draw - .98 * hit - .204 * follow;
    part('paw').rotation.x = -.34 * draw + .302 * hit - .435 * follow;
    frame.position.y += .047 * pulse(t, .26, .419, .55) + .038 * follow;
    frame.position.z -= .024 * draw;
  } else if (type === 'e') {
    part('head').rotation.set(-.248 * draw + .077 * hit + .17 * follow, -.286 * draw + .25 * follow, 0);
    part('trunk').rotation.x = .47 * draw - 1.156 * hit - .24 * follow;
    part('stamp').rotation.x = -.58 * draw + .12 * hit;
    part('step').rotation.x = -.32 * hit + .16 * follow;
    frame.position.z -= .044 * draw;
  } else {
    part('ram').position.z = -.033 * draw + .235 * pulse(t, .407, .55, .737);
    frame.position.z -= .088 * draw;
    part('axle').rotation.x = frame.position.z / wheelY;
  }
}
