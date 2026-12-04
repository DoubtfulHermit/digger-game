import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { previous } from '../src/yard/assets/mud-cells.json';
import {
  clean,
  cleanPercent,
  dirty,
  firstMud,
  muddy,
  parts,
  restoreCleaning,
  restoreMud,
  soilVehicle,
  washStroke,
  wipe,
  type Cleaning,
  type WashTool,
} from '../src/yard/mud';

const surfaces = {
  digger: { a: 300, b: 0, c: 0, d: 200, e: 20, f: 80 },
  truck: { a: 300, b: 0, c: 0, d: 120, e: 500, f: 90 },
  bucket: { a: 0, b: 70, c: -58, d: 0, e: 435, f: 145 },
  boom: { a: 112, b: -30, c: 10, d: 29, e: 330, f: 45 },
  stick: { a: 26, b: 44, c: -18, d: 20, e: 443, f: 60 },
};

test('a fast swipe crosses the whole track while the truck and rotated bucket keep their own mud', () => {
  const cross = wipe(muddy, surfaces, { x: 0, y: 240 }, { x: 325, y: 240 }, 12);
  assert.notDeepEqual(cross.digger, muddy.digger);
  assert.equal(cross.truck, muddy.truck);
  assert.equal(cross.bucket, muddy.bucket);
  for (const [y, mask] of cross.digger.entries()) {
    const distance = Math.abs(80 + (y + 0.5) * 10 - 240);
    assert.equal(mask, distance <= 12 ? 0 : muddy.digger[y]);
  }
  assert.equal(wipe(cross, surfaces, { x: 0, y: 240 }, { x: 325, y: 240 }, 12), cross);
  const bucketPoint = firstMud(cross, { bucket: surfaces.bucket })!;
  const scrubbed = wipe(cross, surfaces, bucketPoint, bucketPoint, 7);
  assert.notDeepEqual(scrubbed.bucket, cross.bucket);
  assert.equal(scrubbed.digger, cross.digger);
  assert.equal(scrubbed.truck, cross.truck);
});

test('older washes expand onto the larger coating while preserving cleared patches', () => {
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
  const cleanDigger = previous.digger.map(() => 0);
  const before = restoreCleaning({ ...previous, digger: cleanDigger, bucket: cleanDigger });
  assert.equal(dirty(before.dirt, 'digger'), false);
  assert.deepEqual(before.dirt.truck, muddy.truck);
  const full = restoreCleaning(previous);
  assert.deepEqual(full.dirt, muddy);
  const upperDigger = previous.digger.map((bits, y) => (y < 7 ? bits : 0));
  const half = restoreCleaning({ ...previous, digger: upperDigger });
  assert.ok(half.dirt.digger.slice(0, 10).some(Boolean));
  assert.deepEqual(half.dirt.digger.slice(10), Array(10).fill(0));
  assert.deepEqual(half.dirt.boom, clean);
  assert.deepEqual(half.dirt.stick, clean);
});

test('sponge turns the exact wiped area into suds, and only the hose rinses it away', () => {
  const start = restoreCleaning();
  const spray = (world: Cleaning, tool: WashTool, at: { x: number; y: number }) =>
    washStroke(world, tool, surfaces, at, at, 21);
  const point = firstMud(start.dirt, { stick: surfaces.stick })!;
  assert.equal(spray(start, 'hose', point), start);
  const soaped = spray(start, 'sponge', point);
  assert.ok(soaped.suds.stick.some(Boolean));
  assert.deepEqual(
    soaped.suds.stick.map((bits, y) => bits | soaped.dirt.stick[y]),
    start.dirt.stick,
  );
  assert.deepEqual(
    soaped.suds.stick.map((bits, y) => bits & soaped.dirt.stick[y]),
    clean,
  );
  assert.deepEqual(restoreCleaning(JSON.parse(JSON.stringify(soaped.dirt)), soaped.suds), soaped);
  assert.equal(spray(soaped, 'sponge', point), soaped);
  const rinsed = spray(soaped, 'hose', point);
  assert.deepEqual(rinsed.suds.stick, clean);
  assert.equal(rinsed.dirt, soaped.dirt);
  assert.ok(cleanPercent(rinsed, 'digger') > cleanPercent(start, 'digger'));
});

test('keyboard can finish both stages, and replay leaves the other vehicle alone', () => {
  let world = restoreCleaning();
  assert.equal(cleanPercent(world, 'digger'), 0);
  for (const [tool, layer] of [
    ['sponge', 'dirt'],
    ['hose', 'suds'],
  ] as const) {
    let strokes = 0;
    for (let point = firstMud(world[layer], surfaces); point; point = firstMud(world[layer], surfaces)) {
      const next = washStroke(world, tool, surfaces, point, point, 25);
      assert.notEqual(next, world);
      world = next;
      assert.ok(++strokes < 150);
    }
    assert.ok(!dirty(world[layer], 'digger') && !dirty(world[layer], 'truck'));
    assert.equal(cleanPercent(world, 'digger'), tool === 'sponge' ? 66 : 100);
  }
  const truck = soilVehicle(world, 'truck', true);
  assert.equal(cleanPercent(truck, 'digger'), 100);
  assert.equal(cleanPercent(truck, 'truck'), 0);
  let jobs = soilVehicle(truck, 'digger');
  assert.ok(dirty(jobs.dirt, 'digger'));
  assert.ok(cleanPercent(jobs, 'digger') > 0);
  jobs = soilVehicle(soilVehicle(jobs, 'digger'), 'digger');
  assert.deepEqual(jobs.dirt, muddy);
  assert.equal(soilVehicle(jobs, 'digger'), jobs);
});
