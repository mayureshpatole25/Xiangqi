import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, MeshStandardMaterial, Vector3 } from 'three';
import { makeArmor, poseArmor } from '../public/armor.js';
import { makeBeast, poseBeast } from '../public/beasts.js';

const materials = Object.fromEntries(['plate', 'edge', 'dark', 'gold', 'cloth', 'black', 'blade']
  .map(name => [name, new MeshStandardMaterial()]));
const pieces = { p: 'soldier', a: 'advisor', k: 'king', h: 'horse', e: 'elephant', c: 'cannon', r: 'chariot' };

function transforms(model) {
  model.updateMatrixWorld(true);
  const values = [];
  model.traverse(node => values.push(...node.matrixWorld.elements));
  return values;
}

function samePose(actual, expected) {
  return actual.length === expected.length && actual.every((n, i) => Math.abs(n - expected[i]) < 1e-8);
}

for (const [type, name] of Object.entries(pieces)) {
  test(name + ' capture reaches its target and rewinds in both directions', () => {
    const armored = 'pak'.includes(type);
    const build = armored ? makeArmor : makeBeast;
    const pose = armored ? poseArmor : poseBeast;
    const template = build(type, materials);
    const initial = transforms(template);
    const cannon = type === 'c';
    const marker = cannon ? 'muzzle' : armored ? 'impact' : 'contact';
    const strikeTime = cannon ? .35 : .55;

    for (const facing of [1, -1]) {
      const figure = template.clone();
      figure.rotation.y = facing === 1 ? 0 : Math.PI;
      figure.position.set(2, .113, -3);
      const idle = transforms(figure);
      const target = new Vector3(0, cannon ? .66 : .56, facing * (cannon ? .42 : .87)).add(figure.position);
      // Seek non-sequentially to exercise capture replay and the cannon's recoil.
      for (const t of [.28, strikeTime, .425, .675, 1, .83, strikeTime, 0]) {
        pose(figure, type, t);
        const current = transforms(figure);
        const bounds = new Box3().setFromObject(figure);
        assert.ok(!bounds.isEmpty() && [...bounds.min, ...bounds.max].every(Number.isFinite), 'bounds at ' + t);
        assert.ok(current.every(Number.isFinite), 'joint transforms at ' + t);
        if (t === strikeTime) {
          const point = figure.getObjectByName(marker).getWorldPosition(new Vector3());
          assert.ok(point.distanceTo(target) < 1e-6, marker + ' at ' + t);
        }
        if (t === .425) assert.ok(!samePose(current, idle), 'attack animates');
        if (t === 0 || t === 1) assert.ok(samePose(current, idle), 'restored idle at ' + t);
      }
      assert.ok(samePose(transforms(template), initial), 'posing a clone leaves the template intact');
    }
  });
}
