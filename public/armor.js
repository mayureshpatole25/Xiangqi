import * as THREE from 'three';

const { sin, cos, abs, max, min, PI } = Math;
const tau = 2 * PI;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const up = V(0, 1, 0);
const scales = { p: .93, a: 1, k: 1.285 };
const reaches = { p: .527, a: .48, k: .457 };
const waist = .458;
const collar = .802;
const arm = .18;

function joint(parent, name) {
  const node = new THREE.Group();
  node.name = name;
  parent.add(node);
  return node;
}

// Accumulate indexed surfaces directly into one buffer per metal per joint.
// Each shell can have its own elliptical sections, rolled edges and fluting.
function forge(node, materials, pivot = 0) {
  const bins = new Map();
  function surface(m, n, rows, point, wrap = true) {
    if (!bins.has(m)) bins.set(m, { xyz: [], uv: [], indices: [], seams: [] });
    const { xyz, uv, indices, seams } = bins.get(m);
    for (let j = 0; j < rows; ++j) {
      const start = xyz.length / 3;
      if (wrap) seams.push(start, start + n);
      for (let i = 0; i <= n; ++i) {
        const [x, y, z] = point(i / n, j);
        xyz.push(x, y - pivot, z);
        uv.push(i / n, j / (rows - 1));
        if (j && i) {
          const b = start + i, a = b - n - 1;
          indices.push(a - 1, a, b, a - 1, b, b - 1);
        }
      }
    }
  }
  function shell(m, n, profile, warp) {
    surface(m, n, profile.length, (u, j) => {
      const [y, w, d = w, z = 0, x = 0] = profile[j];
      const a = tau * u;
      const p = [x + w * sin(a), y, z + d * cos(a)];
      return warp ? warp(p, a, j) : p;
    });
  }
  function stud(m, x, y, z, w, h = w, d = w, n = 6, rows = 3) {
    surface(m, n, rows + 1, (u, i) => {
      const a = u * tau, b = (i / rows - .5) * 3.14;
      return [x + w * sin(a) * cos(b), y + h * sin(b), z + d * cos(a) * cos(b)];
    });
  }
  // Swept rounded beads, ridges and hand-forged quillons.
  function cord(m, path, radius, n = 5) {
    const points = path.map(a => V(...a));
    let right;
    const axes = points.map((p, i) => {
      const f = points[min(i + 1, points.length - 1)].clone().sub(points[max(i - 1, 0)]).normalize();
      if (!right) right = abs(f.z) < .9 ? V(0, 0, 1) : up;
      const u = V().crossVectors(f, right).normalize();
      right = V().crossVectors(u, f);
      return [u, right];
    });
    surface(m, n, path.length, (u, i) => {
      const size = path[i][3] ?? radius;
      return points[i].clone().addScaledVector(axes[i][0], size * sin(tau * u))
        .addScaledVector(axes[i][1], size * cos(tau * u)).toArray();
    });
  }
  function finish() {
    const a = V(), b = V();
    for (const [name, { xyz, uv, indices, seams }] of bins) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const normals = geometry.attributes.normal;
      for (let i = 0; i < seams.length; i += 2) {
        const j = seams[i], k = seams[i + 1];
        a.fromBufferAttribute(normals, j).add(b.fromBufferAttribute(normals, k)).normalize();
        normals.setXYZ(j, a.x, a.y, a.z);
        normals.setXYZ(k, a.x, a.y, a.z);
      }
      const mesh = new THREE.Mesh(geometry, materials[name]);
      mesh.castShadow = mesh.receiveShadow = true;
      node.add(mesh);
    }
  }
  return { surface, shell, stud, cord, finish };
}

function harness(f, type) {
  const { surface, shell, stud, cord } = f;
  for (const s of [-1, 1]) {
    const x = s * .108, z = s * .057;
    const boot = (m, rows) => surface(m, 12, rows.length, (u, i) => {
      const [forward, width, height] = rows[i], a = u * tau;
      return [x + forward * s * .24 - width * sin(a), max(0, height * (.32 + .68 * cos(a))), z + forward];
    });
    boot('plate', [[-.061, .002, .042], [-.054, .041, .066], [.014, .05, .065],
      [.09, .046, .03], [.134, .026, .021], [.141, .001, .008]]);
    for (let i = 0; i < 5; ++i) {
      const t = i * .022, w = .052 - .012 * (i / 4) ** 2, h = .081 - .011 * i;
      boot('plate', [[t, w - .007, h - .004], [t + .005, w, h], [t + .031, w, h - .013],
        [t + .033, w - .005, h - .018]]);
      stud('edge', x + t * s * .24 + s * w * .81, .65 * h, z + t + .016, .0032);
    }
    boot('edge', [[.11, .04, .03], [.137, .031, .024], [.145, .001, .007]]);
    const knee = z + .046;
    const ridge = ([x, y, z], a) => [x, y, z + .012 * max(0, cos(a)) ** 20];
    shell('plate', 16, [[.047, .044, .047, z, x], [.056, .055, .061, z, x],
      [.084, .044, .05, z, x], [.127, .043, .052, z + .012, x],
      [.182, .056, .064, z + .024, x], [.238, .054, .056, knee, x]], ridge);
    shell('edge', 16, [[.054, .056, .062, z, x], [.059, .056, .062, z, x],
      [.064, .053, .058, z, x]], ridge);
    shell('dark', 12, [[.202, .044, .047, knee, x], [.272, .05, .049, knee, x],
      [.448, .067, .064, 0, s * .069]]);
    shell('plate', 16, [[.261, .062, .066, knee, x], [.302, .064, .069, knee * .8, s * .098],
      [.383, .077, .082, knee * .34, s * .084], [.441, .078, .08, 0, s * .075]], ridge);
    for (const d of [-1, 1]) {
      cord('edge', [[x + d * .018, .074, z + .055, .001], [x + d * .022, .127, z + .057],
        [x + d * .029, .182, z + .079], [x + d * .031, .21, z + .087, .001]], .0026);
    }
    // Nested poleyn lames with a pointed lower lip.
    for (let i = 0; i < 3; i++) {
      const y = .203 + i * .021, r = .06 + .003 * i;
      shell('plate', 16, [[y, r - .004, r, knee, x], [y + .003, r, r + .008, knee, x],
        [y + .017, r + .002, r + .011, knee, x], [y + .046, r - .004, r - .004, knee, x]],
      ([x, y, z], a, j) => [x, y - (3 - j) * .005 * max(0, cos(a)) ** 7, z]);
      stud('edge', x + s * (r + .002), y + .01, knee, .004);
    }
    stud('plate', x + s * .058, .249, knee - .002, .013, .036, .047, 10, 6);
    stud('edge', x + s * .07, .249, knee, .004, .011, .011);
    cord('edge', [[x, .064, z + .071], [x, .127, z + .076], [x, .18, z + .1], [x, .2, knee + .073]], .002);
  }
  shell('dark', 20, [[.365, .146, .079], [.418, .143, .102], [.493, .111, .076]]);
  if (type === 'p') {
    // The soldier wears a culet rather than a cloak over the back of the hips.
    for (let i = 0; i < 3; i++) {
      const h = .341 + i * .036, w = .177 - i * .011;
      const row = (u, j) => {
        const a = (u - .5) * PI;
        const r = w + [-.007, .004, -.001, -.025][j];
        return [-r * sin(a), h + [0, .004, .025, .062][j] + .018 * abs(sin(a)),
          -.78 * r * cos(a) - .021 * sin(a)];
      };
      surface('plate', 22, 4, row, false);
      cord('edge', Array.from({ length: 23 }, (_, k) => row(k / 22, 1)), .0027);
      for (const v of [.09, .34, .66, .91]) stud('edge', ...row(v, 1), .0042);
    }
  }
  // Each tasset is a fan of three pointed plates over the hip.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = .333 + i * .033;
      const r = .184 - i * .011;
      function edge(u, i, j) {
        const a = s * .87 + (u - .5) * 1.54, h = abs(2 * u - 1);
        const d = r + j;
        return [d * sin(a), y + i + .029 * h + .011 * abs(sin(a)),
          (d + .005 * cos(u * PI * 6)) * .87 * cos(a) + s * .014];
      }
      surface('plate', 18, 6, (u, k) => edge(u, [0, .004, .032, .056, .033, 0][k],
        [-.006, .002, -.005, -.025, -.026, -.006][k]), false);
      cord('edge', Array.from({ length: 13 }, (_, i) => edge(i / 12, .004, .002)), .0027);
      for (const u of [.12, .88]) stud('edge', ...edge(u, .015, .001), .004);
    }
  }
}

function mantle(f, king) {
  const { surface, cord } = f;
  // Continuous folded back, varying the tension towards both shoulder clasps.
  function fold(u, j, inset) {
    const a = (u - .5) * 2.87;
    const depth = [.254, .239, .212, .199, .185, .157, .078][j];
    const width = [.247, .235, .222, .222, .228, .207, .126][j];
    const wave = (.022 - .0026 * j) * sin(11 * a + j * .33);
    const h = [.059, .092, .29, .48, .652, .753, .798][j];
    const y = h + (j < 2 ? .012 * cos(7 * a) + .038 * abs(a) : 0);
    return [(width + wave) * sin(a), king ? y : .78 - (.78 - y) * .77,
      -(depth + wave + inset) * cos(a) + .019 * abs(a)];
  }
  surface('cloth', 54, 7, (u, j) => fold(1 - u, j, .003), false);
  surface('cloth', 54, 7, (u, j) => fold(u, j, 0), false);
  for (const u of [0, 1]) cord('gold', Array.from({ length: 7 }, (_, j) => fold(u, j, .002)), .003);
  if (king) cord('gold', Array.from({ length: 55 }, (_, i) => fold(i / 54, 0, .002)), .004);
}

function cuirass(f, type) {
  const { shell, stud, cord } = f;
  const king = type === 'k';
  if (type !== 'p') mantle(f, king);
  const channel = ([x, y, z], a) => {
    const flute = .008 * sin(9 * a) ** 4 * abs(cos(a));
    return [x, y, z + .017 * max(0, cos(a)) ** 18 - Math.sign(cos(a)) * flute];
  };
  shell('dark', 20, [[.422, .114, .084], [.54, .102, .075], [.714, .141, .084],
    [.773, .121, .071], [.821, .068, .061]]);
  for (let i = 0; i < 4; i++) {
    const h = .443 + .034 * i, w = [.137, .121, .118, .13][i];
    shell('plate', 32, [[h, w - .006, .088], [h + .005, w, .095], [h + .014, w, .094],
      [h + .059, w - .009, .083]], ([x, y, z], a) => channel([x, y - .018 * abs(cos(a)), z], a));
  }
  shell('dark', 24, [[.465, .129, .105], [.497, .124, .102]]);
  stud('gold', 0, .482, .108, .029, .022, .009, 10, 6);
  stud('dark', 0, .482, .113, .02, .013, .008);
  for (const s of [-1, 1]) {
    for (const a of [.37, .69, 1, 1.33]) stud('gold', s * .129 * sin(a), .481, .104 * cos(a), .004);
  }
  shell('plate', 48, [[.565, .109, .085], [.569, .122, .098], [.6, .13, .103],
    [.684, .159, .127], [.715, .158, .12], [.745, .146, .103], [.787, .121, .074],
    [.798, .076, .065]], ([x, y, z], a, j) => channel([x, y - max(0, 3 - j) * .013 * abs(cos(a)), z], a));
  cord('edge', [[0, .534, .115], [0, .6, .12], [0, .684, .144], [0, .715, .137],
    [0, .745, .12], [0, .787, .091]], .0028);
  for (const s of [-1, 1]) {
    for (let i = 1; i < 7; ++i) {
      const a = i * .185;
      stud('edge', ...channel([s * .125 * sin(a), .584 - .029 * cos(a), .102 * cos(a)], a), .0036);
    }
    // Chased ribs run from the waist to the armpit and die into the gorget.
    for (let i = 1; i <= 2; ++i) {
      const a = i * PI / 9;
      const line = [[.571, .122, .098], [.6, .13, .103], [.684, .159, .127],
        [.715, .158, .12], [.745, .146, .103], [.783, .121, .078]];
      cord('edge', line.map(([y, w, d], j) => [
        ...channel([s * w * sin(a), y - (j < 2 ? (.026 - j * .013) * cos(a) : 0), d * cos(a)], a),
        j === 0 || j === 5 ? .0006 : .0024,
      ]), .002, 5);
    }
    // Three articulated overlapping shoulder lames, and the sweeping upper fan.
    for (let i = 0; i < 3; ++i) {
      const y = .639 + i * .033, w = .07 + i * .007, x = s * (.193 - .005 * i);
      shell('plate', 16, [[y, w - .008, w, 0, x], [y + .005, w, w + .007, 0, x],
        [y + .021, w, w + .006, 0, x], [y + .049, w - .006, w + .001, 0, x]],
      ([x, y, z], a) => [x, y - .012 * cos(3 * a), z]);
      stud('edge', x, y, w + .008, .0045);
      stud('edge', x + s * w, y + .012, 0, .004);
    }
    const x = s * .175;
    const paul = ([x, y, z], a, j) => {
      const flare = (1 - min(1, j / 5)) * (.033 * s * sin(a) + .029 * cos(4 * a));
      const ridge = .006 * sin(a * 6) ** 4 * Math.sin(j * PI / 6);
      return [x - sin(a) * ridge, y - flare + (king ? .014 : 0), z - cos(a) * ridge];
    };
    const rows = [[.735, .098, .107, 0, x], [.738, .109, .118, 0, x], [.745, .11, .119, 0, x],
      [.766, .103, .113, 0, x], [.805, .088, .09, 0, x], [.828, .058, .064, 0, x],
      [.843, .006, .009, 0, x]];
    shell('plate', 48, rows, paul);
    const rim = (a, j) => paul([x + rows[j][1] * sin(a), rows[j][0], rows[j][2] * cos(a)], a, j);
    cord(king ? 'gold' : 'edge', Array.from({ length: 33 }, (_, i) => rim(i * PI / 16, 1)), .0034);
    for (let i = 0; i < 12; ++i) stud('edge', ...rim(i * PI / 6, 2), .0045);
    for (const k of [-1, 0, 1, 2, 3, 4, 5]) {
      const a = k * PI / 6 * s;
      cord('edge', [2, 3, 4, 5].map(j => [...rim(a, j), j === 5 ? .0006 : .0023]), .0023);
    }
    if (type !== 'p') {
      stud('gold', s * .103, .75, .095, .026, .027, .011, 10, 5);
      stud('dark', s * .103, .75, .106, .015, .016, .005);
    }
  }
  if (king) {
    // The mantle is clasped with a draped chain over the breastplate.
    const link = t => [.102 * t, .686 + .064 * t * t, .152 - .048 * t * t];
    cord('gold', Array.from({length: 17}, (_, i) => link(i / 8 - 1)), .0025);
    for (let i = -8; i <= 8; ++i) stud('gold', ...link(i / 8), .005, .005, .004);
    stud('gold', 0, .671, .15, .019, .026, .009, 8, 4);
    stud('dark', 0, .671, .156, .011, .017, .006, 8, 4);
  }
  shell('plate', 28, [[.751, .115, .109], [.759, .128, .114], [.783, .119, .098],
    [.806, .091, .08], [.838, .098, .084], [.842, .09, .08], [.828, .073, .064]],
  ([x, y, z], a, j) => [x, y - (.039 - j * .002) * cos(a), z]);
  shell('edge', 28, [[.836, .099, .085], [.841, .099, .085], [.844, .096, .084]],
    ([x, y, z], a) => [x, y - .031 * cos(a), z]);
}

function helmet(f, type) {
  const { shell, stud, cord } = f;
  // The recessed dark core is visible only between the brow and the beak.
  shell('black', 24, [[.803, .045, .053], [.856, .056, .065], [.887, .066, .099],
    [.91, .074, .101], [.936, .076, .094], [.96, .061, .067]]);
  // The bevor wraps behind the ear pivots into a stepped nape guard.
  shell('plate', 32, [[.807, .058, .058], [.831, .073, .075], [.859, .082, .089],
    [.89, .085, .097], [.937, .084, .107]], ([x, y, z], a, j) =>
    [x, y - (j === 4 ? .068 : .006) * max(0, cos(a)), z]);
  for (let i = 0; i < 3; ++i) {
    const h = .842 + .021 * i, w = .088 + i * .003;
    f.surface('plate', 20, 4, (u, j) => {
      const a = (u * .91 + .545) * PI;
      const d = w + [-.005, .003, .003, -.007][j];
      return [d * sin(a), h + [0, .004, .012, .037][j] + .014 * cos(a), (d + .014) * cos(a)];
    }, false);
  }
  const beak = ([x, y, z], a, j) => {
    const peak = max(0, cos(a)) ** 7;
    return [x, y - .022 * peak + .014 * (1 - cos(a)),
      z + peak * [.01, .014, .024, .038, .039, .031][j]];
  };
  const lower = [[.829, .052, .063], [.837, .069, .075], [.856, .081, .09],
    [.897, .087, .103], [.901, .087, .103], [.903, .084, .099]];
  const visor = (a, j) => beak([lower[j][1] * sin(a), lower[j][0], lower[j][2] * cos(a)], a, j);
  shell('plate', 40, lower, beak);
  const brow = [[.91, .084, .106], [.914, .089, .113], [.919, .09, .113],
    [.943, .084, .097], [.968, .068, .08], [.985, .042, .052], [.992, .002, .002]];
  const crown = ([x, y, z], a, j) => {
    const fall = max(0, 1 - j / 5);
    const flute = .003 * sin(a * 7) ** 4 * sin(j * PI / 6);
    return [x - sin(a) * flute, y - fall * (.019 * max(0, cos(a)) ** 7 - .011 * (1 - cos(a))),
      z + fall * .015 * max(0, cos(a)) ** 7 - cos(a) * flute];
  };
  shell('plate', 56, brow, crown);
  cord('edge', Array.from({ length: 29 }, (_, i) => visor((i - 14) * PI / 28, 4)), .0025);
  cord('edge', Array.from({ length: 29 }, (_, i) => {
    const a = (i - 14) * PI / 28;
    return crown([.089 * sin(a), .914, .113 * cos(a)], a, 1);
  }), .0027);
  cord('edge', Array.from({ length: 5 }, (_, i) => visor(0, i)), .002);
  for (const s of [-1, 1]) {
    for (const j of [2, 3]) {
      for (let i = 0; i < 4; i++) {
        // Ovoid breathing slots lie flush with the compound sweep of the cheek.
        const angle = s * (.158 + i * .17 + (j === 3 ? .04 : 0));
        const a = V(...visor(angle, 2)), b = V(...visor(angle, 3));
        const p = a.lerp(b, j === 3 ? .67 : .28);
        stud('black', p.x, p.y, p.z, .0041, .005, .0057, 7);
      }
    }
    stud('plate', s * .082, .914, .002, .012, .032, .034, 12, 6);
    stud('edge', s * .092, .919, .004, .009, .016, .016, 10, 5);
    stud('gold', s * .099, .919, .004, .006, .009, .009);
  }
  if (type === 'k') {
    const rim = [[.947, .088, .103], [.953, .096, .11], [.96, .095, .107],
      [.971, .094, .105], [.978, .096, .107], [.984, .091, .103]];
    shell('gold', 32, rim);
    shell('black', 32, [[.96, .096, .108], [.971, .095, .106]]);
    // A pierced, double-walled coronet, with high fleurons on the axes.
    shell('gold', 64, [[.978, .094, .105], [.996, .096, .106],
      [.996, .087, .098], [.975, .082, .092]], ([x, y, z], a, j) => {
      const tip = (j === 1 || j === 2) ? max(0, cos(8 * a)) ** 2 : 0;
      const height = (1 + cos(4 * a)) * .021 + .066;
      return [x * (1 + .17 * tip), y + height * tip, z * (1 + .14 * tip)];
    });
    for (let i = 0; i < 8; i++) {
      const a = i * PI / 4;
      stud('gold', .095 * sin(a), .967, .107 * cos(a), .009, .014, .009);
      stud('gold', .106 * sin(a), i % 2 ? 1.061 : 1.103, .115 * cos(a), .008);
    }
  } else {
    // The comb runs over the whole skull, widening toward the nape.
    const ridge = [[.891, .13], [.942, .113], [.982, .081], [1.003, .031],
      [1.007, -.027], [.987, -.073], [.948, -.105], [.909, -.103]];
    f.surface('edge', ridge.length - 1, 3, (u, j) => {
      const [y, z] = ridge[Math.round(u * (ridge.length - 1))];
      return [(1 - j) * .009, y - (j === 1 ? 0 : .018), z * (j === 1 ? 1 : .84)];
    }, false);
    if (type === 'a') {
      shell('gold', 12, [[.978, .023, .023, -.027], [1.015, .017, .016, -.046],
        [1.025, .023, .019, -.052], [1.035, .02, .018, -.057]]);
      for (let i = -2; i <= 2; i++) {
        const d = abs(i);
        const plume = [[0, 1.009, -.039, .008], [i * .009, 1.056, -.046, .016],
          [i * .017, 1.109 - .014 * d, -.082, .026], [i * .02, 1.122 - .019 * d, -.141, .029],
          [i * .023, 1.101 - .021 * d, -.196, .025], [i * .018, 1.054 - .023 * d, -.236, .017],
          [i * .013, 1.01 - .019 * d, -.252, .003]];
        cord('cloth', plume, .012, 8);
        cord('edge', plume.map(([x, y, z, r]) => [x, y + r * .91, z]), .0015);
      }
    }
  }
}

function gauntlet(f, y = 0) {
  f.stud('dark', 0, y, 0, .033, .041, .032, 10, 6);
  for (let i = -1.5; i <= 1.5; ++i) {
    const h = y + i * .02, r = .044 - abs(i) * .002;
    f.shell('plate', 12, [[h - .01, r - .005, r, .002], [h - .006, r, r + .004, .002],
      [h + .005, r, r + .005, .002], [h + .01, r - .005, r, .002]]);
  }
  f.stud('plate', .028, y + .022, .024, .021, .026, .019, 8, 5);
  f.stud('plate', -.011, y + .028, -.035, .027, .013, .014, 8, 4);
  f.stud('plate', 0, y + .035, 0, .036, .013, .037, 8, 4);
  f.stud('plate', 0, y - .035, 0, .036, .013, .037, 8, 4);
}

function sleeves(upper, lower) {
  upper.shell('dark', 12, [[-.03, .043], [.048, .059], [.153, .04], [.192, .039]]);
  upper.shell('plate', 14, [[.047, .057], [.074, .059], [.148, .048], [.157, .051], [.161, .044]]);
  upper.shell('edge', 14, [[.149, .05], [.154, .052], [.157, .051]]);
  lower.stud('dark', 0, 0, 0, .048, .05, .048, 10, 5);
  lower.shell('plate', 16, [[-.056, .003], [-.038, .047], [-.014, .063],
    [.013, .062], [.041, .051], [.052, .043]], ([x, y, z], a, j) =>
    [x, y + (j < 3 ? 0 : .016 * cos(2 * a)), z]);
  lower.shell('plate', 18, [[.025, .042], [.044, .052], [.058, .053], [.113, .04],
    [.13, .038], [.137, .05], [.147, .051], [.169, .04], [.182, .034]],
  ([x, y, z], a) => [x, y, z + .004 * max(0, cos(a)) ** 12]);
  lower.shell('edge', 14, [[.127, .044], [.131, .052], [.137, .052], [.14, .05]]);
  for (let i = 0; i < 6; ++i) lower.stud('edge', .055 * sin(i * PI / 3), .05, .055 * cos(i * PI / 3), .0035);
}

function sword(f, type) {
  const king = type === 'k';
  const end = king ? -.154 : -.079;
  f.shell('dark', 12, [[end, .017], [.056, .017]]);
  for (let i = 0; i < 5; i++) {
    const y = end + .008 * i;
    f.shell('gold', 10, [[y, .016], [y + .002, .018], [y + .004, .016]]);
  }
  f.stud('gold', 0, end, 0, .027, .03, .027, 10, 6);
  const span = king ? .138 : .108;
  for (const s of [-1, 1]) {
    f.cord('gold', [[0, .061, 0, .021], [s * .056, .059, 0, .011],
      [s * span * .8, .071, 0, .009], [s * span, .096, 0, .006]], .01, 8);
    f.stud('gold', s * span, .096, 0, .008);
  }
  f.stud('gold', 0, .068, 0, .035, .031, .024, 10, 5);
  f.stud('dark', 0, .069, .022, .013, .017, .007);
  const tip = reaches[type];
  const profile = [[.071, .029], [.1, king ? .039 : .033], [.135, .031],
    [tip - .115, .021], [tip - .052, .012], [tip, 0]];
  // Separate facets keep the central fuller crisp even with smooth shading.
  const bevel = [[-1, 0], [-.56, .0105], [-.29, .011], [0, .006],
    [.29, .011], [.56, .0105], [1, 0]];
  for (const s of [-1, 1]) {
    for (let i = 0; i < bevel.length - 1; i++) {
      f.surface('blade', 1, profile.length, (u, j) => {
        const [x, z] = bevel[i + u], [y, w] = profile[j];
        return [x * s * w, y, z * s * min(1, w * 50)];
      }, false);
    }
  }
}

function mace(f) {
  const h = reaches.a;
  f.shell('gold', 12, [[-.085, .005], [-.08, .025], [-.057, .022],
    [-.049, .014], [.051, .014], [.059, .024], [.073, .017],
    [.262, .014], [.305, .023], [.316, .03], [.33, .029],
    [.359, .02], [.421, .018], [.432, .025], [h, .001]]);
  f.shell('dark', 12, [[.083, .017], [.252, .015]]);
  for (let i = 0; i < 8; ++i) {
    const a = i * PI / 4;
    const sections = [[.306, .016], [.346, .066], [.403, .083], [.434, .049], [.447, .011]];
    f.surface('blade', 4, sections.length, (u, j) => {
      const [y, d] = sections[j];
      const x = sin(tau * u) * .013, z = (.012 + d + cos(tau * u) * (d - .012)) / 2;
      return [x * cos(a) + z * sin(a), y, z * cos(a) - x * sin(a)];
    });
  }
}

function shield(f) {
  // Convex heater shield, bright rolled rim, boss and a raised chevron.
  const profile = [[-.238, .001], [-.198, .057], [-.134, .102],
    [-.05, .129], [.083, .135], [.147, .127]];
  function point(u, i, h = 0) {
    const [y, w] = profile[i], x = (u * 2 - 1) * w;
    return [x, y + (i === 5 ? .024 * (1 - abs(x) / w) : 0), .102 - 2.45 * x * x + h];
  }
  f.surface('plate', 18, profile.length, (u, i) => point(u, i), false);
  f.surface('dark', 18, profile.length, (u, i) => point(1 - u, i, -.009), false);
  const outline = [...profile.map((_, i) => point(0, i)),
    ...Array.from({ length: 10 }, (_, i) => point((i + 1) / 10, 5)),
    ...profile.map((_, i) => point(1, i)).reverse().slice(1)];
  f.cord('edge', outline, .009);
  for (const s of [-1, 1]) {
    for (const i of [1, 2, 3, 4, 5]) {
      f.stud('edge', ...point(s < 0 ? .075 : .925, i, .002), .005);
    }
    f.cord('gold', [[0, .045, .107, .019], [s * .052, -.004, .101, .015],
      [s * .113, -.078, .069, .004]], .012, 6);
  }
  f.cord('edge', [[0, -.223, .105, .002], [0, .02, .108, .012], [0, .169, .105, .004]], .007);
  f.stud('gold', 0, .042, .109, .043, .043, .018, 12, 6);
  f.stud('plate', 0, .042, .122, .029, .029, .018, 10, 5);
}

export function makeArmor(type, m) {
  const model = new THREE.Group();
  const rig = joint(model, 'harness');
  rig.scale.setScalar(scales[type]);
  if (type === 'k') rig.scale.x *= .9;
  const torso = joint(rig, 'cuirass');
  const head = joint(torso, 'helm');
  head.position.y = collar - waist;
  function build(node, fn, pivot) {
    const f = forge(node, m, pivot);
    fn(f, type);
    f.finish();
  }
  build(rig, harness);
  build(torso, cuirass, waist);
  build(head, helmet, collar);
  for (const s of [-1, 1]) {
    const upper = forge(joint(rig, 'upper' + s), m);
    const lower = forge(joint(rig, 'lower' + s), m);
    sleeves(upper, lower);
    upper.finish();
    lower.finish();
  }
  const weapon = joint(rig, 'weapon');
  build(weapon, f => {
    gauntlet(f);
    if (type === 'k') gauntlet(f, -.081);
    if (type === 'a') mace(f);
    else sword(f, type);
  });
  const tip = joint(weapon, 'impact');
  tip.position.y = reaches[type];
  if (type !== 'k') {
    build(joint(rig, 'offhand'), f => {
      gauntlet(f);
      if (type === 'p') shield(f);
    });
  }
  poseArmor(model, type, 0);
  return model;
}

// Keep each hand locked to the hilt throughout the swing. The elbow pole
// aims out and back, folding naturally when the guard comes close to the body.
function bendArm(rig, torso, s, hand) {
  const shoulder = V(s * .174, .739 - waist, 0).applyQuaternion(torso.quaternion).add(torso.position);
  const line = hand.clone().sub(shoulder);
  const half = line.length() / 2;
  line.normalize();
  const pole = V(s * .92, -1, -.73);
  pole.addScaledVector(line, -line.dot(pole)).normalize();
  const elbow = shoulder.clone().lerp(hand, .5).addScaledVector(pole, Math.sqrt(max(0, arm * arm - half * half)));
  function segment(joint, a, b) {
    const unit = b.clone().sub(a);
    joint.position.copy(a);
    joint.scale.y = unit.length() / arm;
    joint.quaternion.setFromUnitVectors(up, unit.normalize());
  }
  segment(rig.getObjectByName('upper' + s), shoulder, elbow);
  segment(rig.getObjectByName('lower' + s), elbow, hand);
}

// Poses specify hand position, blade elevation, azimuth and axial rotation.
// The greatsword starts point-down. The mace arcs from outside the shoulder.
// The short sword thrusts past the left edge of the raised shield.
const moves = {
  p: [[-.229, .457, .131, .46, .4, .02], [-.257, .632, .025, .95, -.24, .54],
    [0, 0, 0, 1.7, .17, .86], [-.196, .566, .286, 1.78, .12, .62]],
  a: [[-.246, .579, .109, .205, .29, -.52], [-.258, .876, .008, -.49, .32, .05],
    [0, 0, 0, 1.77, .24, .75], [-.126, .566, .312, 2.05, .32, .9]],
  k: [[-.027, .544, .218, PI, 0, 0], [-.154, .796, .221, .42, -.54, .98],
    [0, 0, 0, 2.22, .325, 1.43], [-.008, .588, .29, 2.53, .24, 1.1]],
};

function grip([x, y, z, pitch, yaw, roll], type, contact) {
  if (contact) {
    const w = reaches[type], r = w * sin(pitch);
    x = -r * sin(yaw);
    y = .56 / scales[type] - w * cos(pitch);
    z = .87 / scales[type] - r * cos(yaw);
  }
  return [x, y, z, pitch, yaw, roll];
}

export function poseArmor(model, type, t) {
  const rig = model.getObjectByName('harness');
  const torso = rig.getObjectByName('cuirass');
  const head = torso.getObjectByName('helm');
  const weapon = rig.getObjectByName('weapon');
  const action = moves[type];
  const times = [0, .28, .55, .674, 1];
  const i = t < .28 ? 0 : t < .55 ? 1 : t < .674 ? 2 : 3;
  const j = (i + 1) % 4;
  const phase = THREE.MathUtils.clamp((t - times[i]) / (times[i + 1] - times[i]), 0, 1);
  // Accelerate through the cut. Only the short recoil decelerates after contact.
  const u = i === 1 ? phase * phase : i === 2 ? 1 - (1 - phase) ** 2 :
    THREE.MathUtils.smootherstep(phase, 0, 1);
  const mix = (a, b) => u === 1 ? b : a + (b - a) * u;
  const track = (...values) => mix(values[i], values[j]);
  const wind = track(0, 1, 0, 0), drive = track(0, 0, 1, .73);
  const king = type === 'k';
  const turn = track(type === 'p' ? -.15 : type === 'a' ? .19 : .04, -.46, king ? -.08 : .39, king ? .06 : .29);
  torso.position.set(0, waist - .028 * drive, .034 * drive - .017 * wind);
  torso.rotation.set(.035 + .23 * drive - .105 * wind, turn, .055 * wind - .032 * drive, 'YXZ');
  head.rotation.set(.044 + .08 * wind - .092 * drive, -.69 * turn, -.03 * wind, 'YXZ');
  const first = grip(action[i], type, i === 2);
  const second = grip(action[j], type, j === 2);
  const [x, y, z, pitch, yaw, roll] = first.map((n, k) => mix(n, second[k]));
  // Keep the greatsword's pommel outside the breastplate as it comes up.
  const clearance = king && i < 2 ? .047 * sin(u * PI) : 0;
  weapon.position.set(x, y, z + clearance);
  weapon.quaternion.setFromAxisAngle(up, yaw)
    .multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), pitch))
    .multiply(new THREE.Quaternion().setFromAxisAngle(up, roll));
  bendArm(rig, torso, -1, weapon.position);
  let left;
  if (king) {
    left = V(0, -.081, 0).applyQuaternion(weapon.quaternion).add(weapon.position);
  } else {
    const hand = rig.getObjectByName('offhand');
    if (type === 'p') {
      hand.position.set(.151 + .11 * drive, .612 + .056 * wind - .044 * drive, .183 + .049 * wind - .073 * drive);
      hand.rotation.set(-.08, .33 + .67 * drive, -.1 - .17 * drive);
    } else {
      hand.position.set(.161 + .091 * wind + .069 * drive, .494 + .185 * wind, .073 + .162 * wind - .092 * drive);
      hand.rotation.set(.45 + .22 * wind, .59, -.23 - .36 * drive);
    }
    left = hand.position;
  }
  bendArm(rig, torso, 1, left);
}
