import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  addMud,
  clean,
  cleanPercent,
  dirty,
  firstMud,
  muddy,
  parts,
  restoreMud,
  wipe,
  type Dirt,
} from '../src/yard/mud';

const surfaces = {
  digger: { a: 240, b: 0, c: 0, d: 140, e: 20, f: 80 },
  truck: { a: 300, b: 0, c: 0, d: 120, e: 400, f: 90 },
  bucket: { a: 0, b: 70, c: -58, d: 0, e: 340, f: 110 },
};

test('a fast swipe crosses the whole track while the truck and rotated bucket keep their own mud', () => {
  const cross = wipe(muddy, surfaces, { x: 0, y: 190 }, { x: 280, y: 190 }, 12);
  assert.notDeepEqual(cross.digger, muddy.digger);
  assert.equal(cross.truck, muddy.truck);
  assert.equal(cross.bucket, muddy.bucket);
  for (const [y, mask] of cross.digger.entries()) {
    const distance = Math.abs(80 + (y + 0.5) * 10 - 190);
    assert.equal(mask, distance <= 12 ? 0 : muddy.digger[y]);
  }
  assert.equal(wipe(cross, surfaces, { x: 0, y: 190 }, { x: 280, y: 190 }, 12), cross);
  const bucketPoint = firstMud(cross, { bucket: surfaces.bucket })!;
  const scrubbed = wipe(cross, surfaces, bucketPoint, bucketPoint, 7);
  assert.notDeepEqual(scrubbed.bucket, cross.bucket);
  assert.equal(scrubbed.digger, cross.digger);
  assert.equal(scrubbed.truck, cross.truck);
  assert.ok(cleanPercent(scrubbed) > 0 && cleanPercent(scrubbed) < 100);
});

test('an unfinished wash survives a save, and legacy splashes keep their dirty and clean panels', () => {
  for (const part of parts) {
    const partial = restoreMud(part, 3);
    const other = restoreMud(part, 28);
    assert.ok(partial.some(Boolean) && other.some(Boolean));
    assert.deepEqual(
      partial.map((bits, y) => bits & other[y]),
      clean,
    );
    assert.deepEqual(
      partial.map((bits, y) => bits | other[y]),
      muddy[part],
    );
    assert.deepEqual(restoreMud(part, JSON.parse(JSON.stringify(partial))), partial);
    assert.deepEqual(restoreMud(part, [1, 0, -1]), muddy[part]);
  }
});

test('the accessible sponge can finish every surface, and three jobs rebuild each coating', () => {
  let dirt: Dirt = muddy;
  assert.equal(cleanPercent(dirt), 0);
  let strokes = 0;
  for (let point = firstMud(dirt, surfaces); point; point = firstMud(dirt, surfaces)) {
    const next = wipe(dirt, surfaces, point, point, 25);
    assert.notEqual(next, dirt);
    dirt = next;
    assert.ok(++strokes < 150);
  }
  assert.equal(cleanPercent(dirt), 100);
  assert.ok(!dirty(dirt, 'digger') && !dirty(dirt, 'truck'));
  for (const part of parts) {
    const fresh = addMud(part, dirt[part]);
    assert.notDeepEqual(fresh, clean);
    assert.notDeepEqual(fresh, muddy[part]);
    assert.deepEqual(addMud(part, addMud(part, fresh)), muddy[part]);
    assert.equal(addMud(part, muddy[part]), muddy[part]);
  }
});
