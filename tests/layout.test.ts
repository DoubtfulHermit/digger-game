import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { act, newYard } from '../src/yard/game';
import { hitAt, layout, truckHeightRatio } from '../src/yard/layout';

test('touching the truck unloads a full bucket on either side of a tablet rotation', () => {
  for (const [width, height] of [
    [970, 545],
    [1126, 597],
    [714, 801],
    [296, 385],
  ]) {
    const scene = layout(width, height, 'cove');
    const touch = (x: number, y: number) =>
      hitAt(scene, scene.left + x * scene.scale, scene.base + y * scene.scale);
    const truckHeight = scene.truckW * truckHeightRatio;
    for (const [u, v] of [
      [0.38, 0.39],
      [0.74, 0.32],
      [0.165, 0.8],
    ]) {
      const target = touch(scene.truckX + u * scene.truckW, scene.truckBase - (1 - v) * truckHeight);
      assert.equal(target, 'truck');
      const yard = newYard('cove');
      yard.phase = 'holding';
      act(yard, typeof target === 'number' ? target : undefined);
      assert.equal(yard.phase, 'tipping');
    }
    assert.equal(touch(scene.pileX, -16), 0.5);
    assert.equal(touch(scene.bodyX + scene.bodyW * 0.45, -32), 'cab');
  }
});
