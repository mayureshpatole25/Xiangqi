import * as THREE from 'three';
import { RoomEnvironment } from './RoomEnvironment.js';
import { sound } from './sound.js';
import { makeFigure } from './figures.js';
import { createTable, makeStone, shadeMap, tray } from './surfaces.js';

const radians = THREE.MathUtils.degToRad;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const top = radians(86);
const transferTime = 740;
const radiusOf = piece => piece.chinese ? .41 : { r: .36, k: .38, h: .31, e: .28, a: .332, p: .281, c: .32 }[piece.type];
const visualX = i => i % 9 - 4;
const visualZ = i => Math.floor(i / 9) - 4.5;

function lightStudio(scene, renderer) {
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, .10).texture;
  scene.environmentIntensity = .22;
  room.dispose();
  pmrem.dispose();

  const sun = new THREE.DirectionalLight(0xfff8ee, 2.2);
  sun.position.set(8.2, 7.3, 2.1);
  const softBox = new THREE.DirectionalLight(0xfff9f3, .76);
  softBox.position.set(-2.7, 3.2, 7.2);
  const rim = new THREE.DirectionalLight(0xfff9ed, .52);
  rim.position.set(-6, 1.5, -4.2);
  scene.add(sun, softBox, rim);
}

export function createScene(board, cells, labels, { preview = false } = {}) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(Math.max(1.5, window.devicePixelRatio), 2));
  canvas.setAttribute('aria-hidden', 'true');
  board.prepend(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1, 1, 90);
  // The case shadow extends well beyond the game's normal frame. Give it
  // transparent space without moving the pieces or their pointer targets.
  const overscan = preview ? 1.6 : 1;
  const wideCamera = preview ? new THREE.PerspectiveCamera() : null;
  if (preview) canvas.style.setProperty('--extent', overscan * 100 + '%');
  lightStudio(scene, renderer);
  const table = createTable(scene);
  const models = new Map();
  let studio, battle;
  const baseKey = (piece, chinese) => piece.side + piece.type + (chinese ? 'stone' : battle ? 'battle' : 'figure');
  const active = new Map();
  const shadow = shadeMap(false);
  const shadowGeo = new THREE.PlaneGeometry(2.36, 2.36).rotateX(-Math.PI / 2);
  const base = new THREE.Group();
  const sides = new THREE.Group();
  const markers = new THREE.Group();
  const captured = [];
  scene.add(base, sides, markers);
  const lightPatch = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  function light(opacity) {
    const mat = table.mark.clone();
    mat.color = table.mark.color;
    mat.opacity = opacity;
    return mat;
  }
  const highlight = { check: light(.34), previous: light(.095) };
  const cameraPoint = new THREE.Vector3();
  const projected = cells.map(() => new THREE.Vector3());
  const step = new Float32Array(cells.length);
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const slots = [[], []];
  let extension = 0;
  let drawerMotion;
  const { lerp, clamp, smoothstep } = THREE.MathUtils;
  let elevation, azimuth = 0;
  let tall = false;
  let overhead = false;
  let zoom = 1;
  const focus = new THREE.Vector2();
  let current;
  let cameraMotion;
  let motion;
  let drag;
  let keyboardPoint = null;
  let lifted;
  let frame = 0;
  let w, h, bottomLimit;

  function orient(item) {
    if (item.chinese && !item.stone) return;
    if (item.battle) {
      const side = item.near ? 1 : -1;
      const yaw = { e: .51, h: .61, c: .25, r: .2 }[item.type] || .08;
      item.model.rotation.y = (item.near ? Math.PI : 0) - side * yaw;
      return;
    }
    const angle = { h: 64, c: 30, e: 15 }[item.type];
    item.model.rotation.y = angle ? azimuth + radians(item.near ? -angle : angle) : radians(-14);
  }

  function modelFor(piece, chinese) {
    const { side, type } = piece;
    const key = baseKey(piece, chinese);
    if (!models.has(key)) {
      const model = chinese ? makeStone(type, side, table.pieces[side]) : battle ? battle.make(type, side)
        : makeFigure(type, table.pieces[side], table.dark);
      model.userData.height = new THREE.Box3().setFromObject(model).max.y;
      models.set(key, model);
    }
    return models.get(key).clone();
  }

  function newPiece(piece, chinese, reversed) {
    const { side, type } = piece;
    const key = baseKey(piece, chinese);
    const group = new THREE.Group();
    const model = modelFor(piece, chinese);
    group.add(model);
    base.add(group);
    const contact = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({
      map: shadow, transparent: true, depthWrite: false, opacity: .46,
    }));
    scene.add(contact);
    const item = { group, model, contact, key, type, side, chinese, battle: !!battle, near: (side === 'white') !== reversed };
    orient(item);
    return item;
  }

  function place(item, x, z, lift = 0) {
    item.group.position.set(x, .008 + lift, z);
    item.contact.position.set(x, .006, z);
    item.contact.scale.setScalar((item.chinese ? 1.31 : 1) + lift * .48);
    item.contact.material.opacity = .64 / (1 + lift * 5);
  }

  function focusPiece(index) {
    keyboardPoint = index;
    draw();
  }

  function applyLift() {
    // Focus uses screen order, while selection is stored in game coordinates.
    const selected = current?.selected;
    const origin = selected == null ? null : current.reversed ? 89 - selected : selected;
    const item = active.get(keyboardPoint) ?? active.get(origin);
    for (const patch of markers.children) {
      patch.visible = patch.userData.index !== keyboardPoint;
    }
    if (lifted && lifted !== item && lifted !== motion?.item && lifted !== drag?.item && lifted.group.parent === base) {
      const { x, z } = lifted.group.position;
      place(lifted, x, z);
    }
    lifted = item && item !== motion?.item && item !== drag?.item ? item : null;
    if (lifted) {
      const { x, z } = lifted.group.position;
      place(lifted, x, z, .14);
    }
  }

  function remove(item) {
    item.group.removeFromParent();
    scene.remove(item.contact);
    item.contact.material.dispose();
  }

  // Fill from the centre out. Both trays move together, so opening them
  // never displaces the centre of play or changes a piece's size.
  function layoutSides() {
    table.openTrays(extension, tall);
    const { width, depth } = table.size;
    const edge = (tall ? depth : width) / 2;
    for (const army of [0, 1]) {
      const sign = army === 0 ? -1 : 1;
      for (let i = 0; i < 16; i++) {
        const along = sign * (i % 2 ? -1 : 1) * (Math.floor(i % 8 / 2) + .5);
        const out = sign * (edge + extension - tray.inset - Math.floor(i / 8) * tray.pitch);
        const target = slots[army][i] ??= new THREE.Vector3();
        target.set(tall ? along : out, tray.bed + .006, tall ? out : along);
      }
    }
  }

  function setDrawerWidth(count, instant) {
    const to = count === 0 ? 0 : tray.first + (count > 8 ? tray.pitch : 0);
    if (!instant && to === (drawerMotion?.to ?? extension)) return;
    if (!instant && !reduced.matches && w && h && to !== extension) {
      const start = motion?.victim ? motion.start + motion.pickup : performance.now();
      drawerMotion = { from: extension, to, start };
    } else {
      drawerMotion = null;
      extension = to;
      if (w && h) frameBoard();
    }
  }

  function slot(item) {
    return slots[Number(item.near)][item.ordinal];
  }

  function park(item) {
    const target = slot(item);
    if (!target) return;
    item.group.position.copy(target);
    item.group.rotation.set(0, 0, 0);
    item.contact.position.copy(target);
    item.contact.scale.setScalar(item.chinese ? 1.38 : 1.14);
    item.contact.material.opacity = .56;
  }

  function syncCaptures(next, victim, flip) {
    const { state, chinese, reversed } = next;
    const list = state.captured ?? [];
    const counts = { white: 0, black: 0 };
    while (captured.length > list.length || (flip && captured.length)) remove(captured.pop());
    list.forEach((piece, i) => {
      const key = baseKey(piece, chinese);
      if (captured[i]?.key !== key) {
        if (captured[i]) remove(captured[i]);
        const item = i === list.length - 1 && victim ? victim : newPiece(piece, chinese, reversed);
        sides.add(item.group);
        captured[i] = item;
      }
      const item = captured[i];
      item.ordinal = counts[piece.side]++;
      if (item !== motion?.victim) park(item);
    });
    const restore = !motion?.victim && list.length > (current?.state.captured?.length ?? 0);
    setDrawerWidth(Math.max(counts.white, counts.black), flip || restore);
  }

  // Use the geometry along a path to choose the lowest clear route.
  // An open path stays on the board. A passing piece only rises high
  // enough to clear a screen, with the same gentle entry and exit.
  function clearance(x, z, dx, dz, moving) {
    const length = Math.hypot(dx, dz);
    let height = 0;
    let first = 1, last = 0;
    if (length > .1) for (const [index, piece] of active) {
      if (piece === moving) continue;
      const u = visualX(index) - x, v = visualZ(index) - z;
      const along = (u * dx + v * dz) / length;
      if (along <= 0 || along >= length || Math.abs(u * dz - v * dx) > .54 * length) continue;
      const size = piece.chinese ? .28 : piece.model.userData.height;
      height = Math.max(height, size + .045);
      first = Math.min(first, Math.max(.035, (along - .48) / length));
      last = Math.max(last, Math.min(.96, (along + .48) / length));
    }
    return { height, first, last };
  }

  function progress(t) {
    // Accelerate once and brake gradually, with no overshoot at either end.
    return smoothstep(t, 0, 1) + .88 * t * t * (1 - t) * (1 - t);
  }

  // Work back from the point where the bases meet. This keeps the
  // handoff near the target on both short steps and long cannon shots.
  function pickupTime(distance, gap, travel) {
    if (distance <= gap) return 0;
    let lo = 0, hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (distance * (1 - progress(mid)) > gap) lo = mid;
      else hi = mid;
    }
    return Math.max(0, hi * travel - 125);
  }

  // Traditional pieces stay legible on the Battle board. The two pieces in
  // a capture reveal their figures as the camera closes in, then return to discs.
  function revealFigure(piece) {
    piece.stone = piece.model;
    piece.model = modelFor(piece, false);
    piece.group.add(piece.model);
    orient(piece);
  }

  function restoreStone(piece) {
    piece.model.removeFromParent();
    piece.model = piece.stone;
    piece.model.scale.setScalar(1);
    piece.stone = null;
  }

  function glide(item, to, victim, fast = false, computer = false, silent = false) {
    const { x, y, z } = item.group.position;
    const dx = visualX(to) - x;
    const dz = visualZ(to) - z;
    const distance = Math.hypot(dx, dz);
    if (reduced.matches || (distance < .01 && !victim)) {
      place(item, visualX(to), visualZ(to));
      if (!silent) sound(victim ? 'hit' : 'place', item.side);
      return;
    }
    const path = clearance(x, z, dx, dz, item);
    if (battle) path.height = 0;
    if (fast) victim = null;
    const travel = fast ? 195 : distance < .48 ? 95 : (computer ? 505 : 201) + Math.min(345, 112 * Math.sqrt(distance))
      + (path.height > 0 ? 90 : 0) + (victim ? 105 : 0);
    const pickup = victim ? pickupTime(distance, radiusOf(item) + radiusOf(victim), travel) : travel;
    const duration = victim ? Math.max(travel, pickup + transferTime) : travel;
    let done;
    const settled = new Promise(resolve => { done = resolve; });
    motion = { item, to, x, z, dx, dz, initialLift: y - .008, path, start: performance.now(), travel, duration,
      victim, pickup, silent, settled, done };
    if (victim) place(victim, visualX(to), visualZ(to));
    if (battle && victim) {
      // Use the actual origin even if the gesture ended on the victim.
      const origin = item.group.userData.index;
      if (item.chinese) {
        revealFigure(item);
        revealFigure(victim);
      }
      motion.duel = battle.duel(item, victim, visualX(origin), visualZ(origin), visualX(to), visualZ(to));
      motion.start = performance.now();
      motion.duration = motion.duel.duration;
      motion.pickup = motion.duel.impact;
      board.classList.add('attacking');
      if (item.type !== 'c') sound('slide', item.side, motion.duel.slideDuration);
      return;
    }
    if (!silent && !fast && distance > .25) sound('slide', item.side, victim ? Math.max(180, pickup) : travel);
  }

  function settle() {
    if (!motion) return;
    const { item, to, victim, done } = motion;
    if (motion.duel) {
      motion.duel.finish();
      if (item.stone) {
        restoreStone(item);
        restoreStone(victim);
      }
      board.classList.remove('attacking');
      orient(item);
      orient(victim);
    }
    place(item, visualX(to), visualZ(to));
    if (victim) {
      // If another action interrupts a capture, finish opening the tray
      // before parking the piece so it cannot pass through the case.
      if (drawerMotion) {
        extension = drawerMotion.to;
        drawerMotion = null;
        frameBoard();
        positionTargets();
      }
      park(victim);
    }
    motion = null;
    done();
  }

  function carryToTray(victim, to, ms) {
    const target = slot(victim);
    const x = visualX(to), z = visualZ(to);
    // Overlap lift, travel and descent so the piece traces one low arc.
    const lift = smoothstep(ms, 0, 180);
    const move = THREE.MathUtils.smootherstep(ms, 40, transferTime - 60);
    const lower = smoothstep(ms, transferTime - 205, transferTime);
    if (motion.carry === undefined) {
      // On the first capture the tray is still opening during pickup.
      // Check the route to the final slot, including the remaining travel.
      const remaining = ((drawerMotion?.to ?? extension) - extension) * (victim.near ? 1 : -1);
      const route = clearance(x, z, target.x - x + (tall ? 0 : remaining), target.z - z + (tall ? remaining : 0), null);
      // Clear the arriving piece before crossing the board.
      const { item, path, dx, dz } = motion;
      const screen = Math.hypot(dx, dz) * (1 - path.last) < radiusOf(item) + radiusOf(victim);
      motion.carry = Math.max(item.model.userData.height + (screen ? path.height : 0) + .09, route.height, .52);
    }
    const sx = lerp(x, target.x, move), sz = lerp(z, target.z, move);
    const height = lerp(.008 + motion.carry * lift, target.y, lower);
    victim.group.position.set(sx, height, sz);
    victim.contact.position.set(sx, lower > 0 ? target.y : .006, sz);
    victim.contact.material.opacity = .64 * (1 - lift) + .56 * lower;
    victim.contact.scale.setScalar(lerp(victim.chinese ? 1.31 : 1, victim.chinese ? 1.38 : 1.14, move));
  }

  function animateMove(time) {
    const { item, to, x, z, dx, dz, start, travel, duration, victim, path } = motion;
    const elapsed = time - start;
    if (motion.duel) {
      // Even when the GPU warms up slowly, render the contact pose once.
      const tick = elapsed >= motion.pickup && !motion.contactShown ? motion.pickup : elapsed;
      if (tick === motion.pickup) motion.contactShown = true;
      if (item.stone) {
        const amount = smoothstep(Math.min(tick, duration - tick), 0, 300);
        for (const piece of [item, victim]) {
          piece.stone.scale.setScalar(Math.max(.001, 1 - amount));
          piece.model.scale.setScalar(Math.max(.001, amount));
        }
      }
      motion.duel.tick(tick, place, camera, active, captured);
      if (elapsed >= duration) settle();
      return;
    }
    const t = clamp(elapsed / travel, 0, 1);
    const blend = progress(t);
    const rise = smoothstep(t, 0, Math.min(.42, Math.sqrt(path.first / 3)));
    const lower = smoothstep(t, 1 - Math.min(.44, Math.sqrt((1 - path.last) / 3)), 1);
    const ms = elapsed - motion.pickup;
    const clearanceY = path.height * rise * (1 - lower);
    place(item, x + dx * blend, z + dz * blend, Math.max(motion.initialLift * (1 - blend), clearanceY));
    if (!motion.struck && ms >= 0) {
      if (!motion.silent) sound(victim ? 'hit' : 'place', item.side);
      motion.struck = true;
    }
    if (victim && ms > 0) carryToTray(victim, to, ms);
    if (elapsed >= duration) {
      if (victim) sound('rest', victim.side);
      settle();
    }
  }

  function mark(index, kind) {
    const patch = new THREE.Mesh(lightPatch, highlight[kind]);
    patch.userData.index = index;
    const size = kind === 'previous' ? .72 : 1.01;
    patch.scale.set(size, 1, size);
    patch.position.set(visualX(index), .011, visualZ(index));
    markers.add(patch);
  }

  function update(next) {
    const { state, chinese, reversed, selected, theme, mode } = next;
    const visual = i => reversed ? 89 - i : i;
    const changeSet = !!battle !== !!next.kit;
    const flip = changeSet || current?.reversed !== reversed || current?.chinese !== chinese || current?.mode !== mode;
    const forward = !flip && state.last && current.state.ply + 1 === state.ply;
    const backward = !flip && current.state.last && current.state.ply - 1 === state.ply;
    const changed = flip || current?.state.ply !== state.ply;
    if (changed) {
      settle();
      drag = null;
    }
    if (changeSet) {
      if (next.kit) studio ??= next.kit.createBattle(scene, renderer);
      battle = next.kit ? studio : null;
      studio.activate(!!battle);
    }
    table.finish(battle ? 'battle' : theme);
    if (changeSet || current?.coordinates !== next.coordinates || current?.theme !== theme) {
      table.fitRim(next.coordinates);
      if (w && h) frameBoard();
    }
    markers.clear();
    let victim;
    if (forward || backward) {
      const from = visual(forward ? state.last.from : current.state.last.to);
      const to = visual(forward ? state.last.to : current.state.last.from);
      const item = active.get(from);
      victim = forward ? active.get(to) : null;
      active.delete(to);
      if (item) {
        active.delete(from);
        active.set(to, item);
        glide(item, to, victim, next.fast || backward, (mode === 'computer' || mode === 'tutor') && state.turn === 'white');
      }
    }
    syncCaptures(next, victim, flip);
    state.board.forEach((piece, point) => {
      const i = visual(point);
      let item = active.get(i);
      if (item && (flip || !piece || item.key !== baseKey(piece, chinese))) {
        remove(item);
        active.delete(i);
        item = null;
      }
      if (piece && !item) {
        item = newPiece(piece, chinese, reversed);
        active.set(i, item);
      }
      if (item) {
        item.group.userData.index = i;
        if (item !== motion?.item && item !== drag?.item) place(item, visualX(i), visualZ(i));
      }
      if (state.check && piece?.type === 'k' && piece.side === state.turn) mark(i, 'check');
      else if (selected === null && point === state.last?.from) mark(i, 'previous');
    });
    current = next;
    if (w && h) positionTargets();
    draw();
  }

  // Fit the case to the available space as its silhouette changes during orbit.
  function frameBoard() {
    const { width, depth } = table.size;
    const distance = tall ? 50 : 37;
    const radius = distance * Math.cos(elevation);
    camera.position.set(Math.sin(azimuth) * radius, Math.sin(elevation) * distance, Math.cos(azimuth) * radius);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    camera.aspect = w / h;
    camera.fov = 30;
    camera.updateProjectionMatrix();
    const bounds = new THREE.Box2();
    for (const x of [-width / 2, width / 2]) for (const z of [-depth / 2, depth / 2]) {
      for (const y of [-1.36, 0]) {
        cameraPoint.set(x, y, z).project(camera);
        bounds.expandByPoint(cameraPoint);
      }
    }
    for (const x of [-4, 0, 4]) for (const z of [-4.5, 4.5]) {
      cameraPoint.set(x, 1.48, z).project(camera);
      bounds.expandByPoint(cameraPoint);
    }
    const size = bounds.getSize(new THREE.Vector2());
    const center = bounds.getCenter(new THREE.Vector2());
    let scale = Math.min((tall ? 1.89 : 1.84) / size.x, 1.62 / size.y);

    // Use the existing margins first. If an open drawer needs more room,
    // interpolate to its final framing in step with the slide.
    for (const travel of [tray.first, tray.first + tray.pitch]) {
      const from = travel === tray.first ? 0 : tray.first;
      if (extension <= from) break;
      const edge = (tall ? depth : width) / 2 + travel;
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        const along = end * tray.span / 2;
        for (const [inset, y, span] of [[0, -.9, along], [0, -.32, along], [tray.inset, 1, along], [-.39, -.37, end * 2.59]]) {
          const out = side * (edge - inset);
          cameraPoint.set(tall ? span : out, y, tall ? out : span).project(camera);
          bounds.expandByPoint(cameraPoint);
        }
      }
      bounds.getSize(size);
      const fit = Math.min(scale, 1.88 / size.x, (.88 + bottomLimit) / size.y);
      const t = Math.min(1, (extension - from) / (travel - from));
      scale = lerp(scale, fit, t);
      center.x = lerp(center.x, clamp(center.x, bounds.max.x - .94 / fit, bounds.min.x + .94 / fit), t);
      center.y = lerp(center.y, clamp(center.y, bounds.max.y - .88 / fit, bounds.min.y + bottomLimit / fit), t);
    }
    const projection = camera.projectionMatrix;
    projection.elements[0] *= scale;
    projection.elements[5] *= scale;
    projection.elements[8] = center.x * scale;
    projection.elements[9] = center.y * scale;
    layoutSides();
    for (const item of active.values()) orient(item);
    for (const item of captured) {
      orient(item);
      if (item !== motion?.victim) park(item);
    }
    projection.elements[0] *= zoom;
    projection.elements[5] *= zoom;
    projection.elements[8] = projection.elements[8] * zoom - focus.x;
    projection.elements[9] = projection.elements[9] * zoom - focus.y;
    camera.projectionMatrixInverse.copy(projection).invert();
  }

  function positionTargets() {
    // Project the rim at board height, independent of piece height. Keep
    // the labels upright while the player turns or zooms the table.
    if (current?.coordinates) {
      const { width, depth } = table.size;
      const side = azimuth > .18 ? 1 : -1;
      labels.forEach((label, i) => {
        const x = i < 9 ? i - 4 : side * (width / 2 - .29);
        const z = i < 9 ? depth / 2 - .3 : i - 9 - 4.5;
        const p = cameraPoint.set(x, 0, z).project(camera);
        label.style.setProperty('--x', ((1 + p.x) * 50) + '%');
        label.style.setProperty('--y', ((1 - p.y) * 50) + '%');
      });
    }
    cells.forEach((cell, i) => {
      const y = active.has(i) ? (current?.chinese ? .2 : .43) : 0;
      const p = projected[i].set(visualX(i), y, visualZ(i)).project(camera);
      const depth = -cameraPoint.set(visualX(i), y, visualZ(i)).applyMatrix4(camera.matrixWorldInverse).z;
      const scale = camera.projectionMatrix.elements[5] * h / (2 * depth);
      step[i] = scale;
      cell.style.left = ((1 + p.x) * 50) + '%';
      cell.style.top = ((1 - p.y) * 50) + '%';
      cell.style.width = (scale * .93) + 'px';
      cell.style.height = (scale * .93 * Math.sin(elevation)) + 'px';
    });
  }

  function draw() {
    if (canvas.hidden || !w || !h) return;
    const time = performance.now();
    const sliding = drawerMotion && time >= drawerMotion.start;
    const reframing = sliding || cameraMotion;
    if (sliding) {
      const { from, to, start } = drawerMotion;
      const blend = THREE.MathUtils.smootherstep(time - start, 0, 475);
      extension = lerp(from, to, blend);
      if (blend === 1) drawerMotion = null;
    }
    if (cameraMotion) {
      const t = Math.min(1, (time - cameraMotion.start) / 420);
      const blend = t * t * (3 - 2 * t);
      elevation = THREE.MathUtils.lerp(cameraMotion.elevation, overhead ? top : normalAngle(), blend);
      azimuth = THREE.MathUtils.lerp(cameraMotion.azimuth, homeAzimuth(), blend);
      if (t === 1) cameraMotion = null;
    }
    if (reframing) {
      frameBoard();
      positionTargets();
    }
    if (motion) animateMove(time);
    applyLift();
    if (motion?.duel) {
      const shot = motion.duel.camera;
      battle.lens(scene, shot, shot.userData.distance, shot.userData.push);
    } else if (wideCamera) {
      wideCamera.copy(camera, false);
      const projection = wideCamera.projectionMatrix;
      for (const i of [0, 5, 8, 9]) projection.elements[i] /= overscan;
      wideCamera.projectionMatrixInverse.copy(projection).invert();
      renderer.render(scene, wideCamera);
    } else renderer.render(scene, camera);
    if (!frame && (cameraMotion || drawerMotion || motion)) frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  }

  const homeAzimuth = () => tall || overhead ? 0 : radians(-42);
  const normalAngle = () => radians(tall ? 61 : 38);
  function resize() {
    w = board.clientWidth;
    h = board.clientHeight;
    const portrait = w < h || (current?.mode === 'tutor' && matchMedia('(orientation: portrait)').matches);
    // Leave the lower drawer clear of the controls, including the phone's safe area.
    const controlsY = preview ? h : document.getElementById('settings-button').getBoundingClientRect().top;
    bottomLimit = portrait ? Math.min(.88, 2 * (controlsY - 6) / h - 1) : .88;
    if (elevation === undefined || portrait !== tall) {
      tall = portrait;
      zoom = 1;
      focus.set(0, 0);
      azimuth = homeAzimuth();
      elevation = overhead ? top : normalAngle();
      cameraMotion = null;
    }
    renderer.setSize(w * overscan, h * overscan, false);
    frameBoard();
    positionTargets();
    draw();
  }
  const observer = new ResizeObserver(resize);

  function show() {
    canvas.hidden = false;
    observer.observe(board);
  }

  function hide() {
    observer.disconnect();
    cancelAnimationFrame(frame);
    frame = 0;
    settle();
    drag = cameraMotion = drawerMotion = keyboardPoint = lifted = null;
    // On return, rebuild from the live position without replaying a move.
    current = null;
    canvas.hidden = true;
    for (const cell of cells) cell.removeAttribute('style');
  }

  function view() {
    zoom = 1;
    focus.set(0, 0);
    overhead = !overhead;
    if (reduced.matches) {
      elevation = overhead ? top : normalAngle();
      azimuth = homeAzimuth();
      frameBoard();
      positionTargets();
    } else cameraMotion = { start: performance.now(), elevation, azimuth };
    draw();
    return overhead;
  }

  function orbit(dx, dy) {
    cameraMotion = null;
    overhead = false;
    azimuth = THREE.MathUtils.clamp(azimuth - dx / w * 2.5, -1.1, 1.1);
    elevation = THREE.MathUtils.clamp(elevation + dy / h * 1.8, radians(22), top);
    frameBoard();
    positionTargets();
    draw();
  }

  function zoomBy(factor, x, y) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const bounds = board.getBoundingClientRect();
    const old = zoom;
    zoom = clamp(zoom * factor, .64, 2.15);
    const limit = Math.max(0, zoom - 1);
    // Keep the point beneath the cursor or pinch centre in place.
    const ratio = Math.max(1, zoom) / Math.max(1, old);
    focus.x = clamp(focus.x * ratio + (1 - ratio) * (2 * (x - bounds.left) / w - 1), -limit, limit);
    focus.y = clamp(focus.y * ratio + (1 - ratio) * (1 - 2 * (y - bounds.top) / h), -limit, limit);
    frameBoard();
    positionTargets();
    draw();
  }

  if (!preview) board.addEventListener('wheel', event => {
    if (canvas.hidden) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? h : 1;
    zoomBy(Math.exp(-clamp(event.deltaY * unit, -160, 160) * (event.ctrlKey ? .009 : .00155)), event.clientX, event.clientY);
  }, { passive: false });

  function aim(x, y) {
    const bounds = board.getBoundingClientRect();
    pointer.set((x - bounds.left) / w * 2 - 1, 1 - (y - bounds.top) / h * 2);
    ray.setFromCamera(pointer, camera);
  }

  function hit(x, y) {
    aim(x, y);
    // A tall piece can obscure the point just behind its crown. Give that
    // point priority when it is a move, including with visible hints disabled.
    let closest = -1;
    let best = .39 * .39;
    for (let i = 0; i < cells.length; i++) {
      if (!active.has(i) && current.selected === null) continue;
      const dx = (pointer.x - projected[i].x) * w / 2;
      const dy = (pointer.y - projected[i].y) * h / (2 * Math.sin(elevation));
      const score = (dx * dx + dy * dy) / (step[i] * step[i]);
      if (score < best) {
        best = score;
        closest = i;
      }
    }
    if (closest >= 0) return closest;
    for (const collision of ray.intersectObjects(base.children, true)) {
      let object = collision.object;
      while (object.parent !== base) object = object.parent;
      if (object !== drag?.item.group) return object.userData.index;
    }
    const contact = ray.ray.intersectPlane(floor, cameraPoint);
    if (!contact || Math.abs(contact.x) >= 4.5 || Math.abs(contact.z) >= 5) return -1;
    return Math.round(contact.x + 4) + Math.round(contact.z + 4.5) * 9;
  }
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function startDrag(index, x, y) {
    const item = active.get(index);
    if (!item) return;
    settle();
    aim(x, y);
    const origin = ray.ray.intersectPlane(floor, new THREE.Vector3());
    if (origin) drag = { index, item, origin };
  }

  function moveDrag(x, y) {
    if (!drag) return;
    aim(x, y);
    const point = ray.ray.intersectPlane(floor, cameraPoint);
    if (!point) return;
    const { item, index, origin } = drag;
    const nextX = THREE.MathUtils.clamp(visualX(index) + point.x - origin.x, -4.12, 4.12);
    const nextZ = THREE.MathUtils.clamp(visualZ(index) + point.z - origin.z, -4.62, 4.62);
    place(item, nextX, nextZ);
    draw();
  }

  function cancelDrag() {
    if (!drag) return;
    glide(drag.item, drag.index, null, true, false, true);
    drag = null;
    draw();
  }

  canvas.addEventListener('webglcontextrestored', () => {
    draw();
  });
  // Photograph the same models under the same lights for the piece guide.
  // Reuse the board's WebGL context and restore it before the next paint.
  function illustrate(entries) {
    if (!current || !entries.length) return;
    const studio = new THREE.Scene();
    studio.environment = scene.environment;
    studio.environmentIntensity = scene.environmentIntensity;
    for (const light of scene.children.filter(node => node.isLight)) studio.add(light.clone());
    const camera = new THREE.OrthographicCamera(-.86, .86, .86, -.86, .1, 20);
    camera.position.set(0, 2.77, 6);
    camera.lookAt(0, .75, 0);
    const size = Math.round(76 * renderer.getPixelRatio());
    const side = battle || current.theme === 'wood' ? 'white' : 'black';
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, 76, 76);
    renderer.setScissor(0, 0, 76, 76);
    try {
      for (const [type, target] of entries) {
        const figure = models.get(baseKey({side, type}, false))?.clone();
        if (!figure) continue;
        figure.rotation.y = radians({ h: 66, c: 26, e: 14, k: 26, r: 28 }[type] ?? 0);
        if (type === 'h') figure.position.x = -.045;
        studio.add(figure);
        renderer.render(studio, camera);
        const picture = document.createElement('canvas');
        picture.width = picture.height = size;
        picture.setAttribute('aria-hidden', 'true');
        picture.getContext('2d').drawImage(canvas, 0, canvas.height - size, size, size, 0, 0, size, size);
        target.replaceWith(picture);
        studio.remove(figure);
      }
    } finally {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      draw();
    }
  }

  const whenSettled = () => motion?.settled ?? Promise.resolve();
  return { attacking: () => !!motion?.duel, show, hide, update, focusPiece, view, orbit, hit, startDrag, moveDrag, cancelDrag, zoomBy, whenSettled, illustrate };
}
