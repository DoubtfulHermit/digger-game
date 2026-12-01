import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  act,
  advance,
  CAPACITY,
  RESCUE_SWIM_MS,
  checkpoint,
  duration,
  newYard,
  replayRescue,
  restoreYard,
  buriedSpot,
  trips,
} from '../src/yard/game';

test('a rush of taps gives one scoop and one tipped load', () => {
  const yard = newYard();
  assert.ok(act(yard, 0.25));
  for (let i = 0; i < 10; i++) assert.equal(act(yard), false);
  assert.equal(advance(yard, duration.scooping - 1), false);
  assert.equal(advance(yard, 1), true);
  assert.equal(yard.phase, 'holding');
  assert.ok(yard.dents[2] > yard.dents[7]);
  assert.ok(act(yard));
  assert.equal(act(yard), false);
  advance(yard, duration.tipping);
  assert.equal(yard.load, 1);
  assert.equal(yard.phase, 'ready');
});

test('sand can be moved between two spots without sending a load to the truck', () => {
  const yard = newYard();
  act(yard, 0.2);
  advance(yard, duration.scooping);
  act(yard, 0.9);
  advance(yard, duration.piling);
  assert.equal(yard.load, 0);
  assert.ok(yard.dents[2] > 0);
  assert.ok(yard.dents[7] < 0);
  assert.deepEqual(restoreYard(checkpoint(yard)).dents, yard.dents);
});

test('every third tip sends the truck away, returns it empty and grows the site project', () => {
  const yard = newYard();
  for (let trip = 0; trip < 4; trip++) {
    for (let i = 0; i < CAPACITY; i++) {
      act(yard);
      advance(yard, duration.scooping);
      act(yard);
      advance(yard, duration.tipping);
      assert.equal(yard.load, i + 1);
    }
    assert.equal(yard.phase, 'delivery');
    assert.equal(act(yard), false);
    assert.equal(restoreYard(checkpoint(yard)).deliveries, trip + 1);
    advance(yard, duration.delivery);
    assert.equal(yard.load, 0);
    assert.equal(yard.phase, 'ready');
    assert.equal(yard.deliveries, trip + 1);
    assert.ok(yard.dents.every((d) => d === 0));
  }
});

test('reopening at any point in a scoop or tip restores a playable, consistent bucket', () => {
  const yard = newYard();
  act(yard);
  assert.equal(restoreYard(checkpoint(yard)).phase, 'ready');
  advance(yard, duration.scooping);
  act(yard);
  const resumed = restoreYard(checkpoint(yard));
  assert.equal(resumed.phase, 'holding');
  assert.equal(resumed.load, 0);
  assert.ok(act(resumed, 0.5));
  assert.equal(restoreYard(checkpoint(resumed)).phase, 'holding');
  assert.deepEqual(restoreYard({ phase: 'holding', load: 99 }), newYard());
});

test('each tipped bucket clears a third of the channel and the whale swims free once', () => {
  const cove = newYard('cove');
  assert.equal(cove.rescue, 'waiting');
  act(cove);
  advance(cove, duration.scooping);
  act(cove, 0.8);
  advance(cove, duration.piling);
  assert.equal(cove.load, 0);
  assert.equal(cove.rescue, 'waiting');
  for (let i = 1; i <= CAPACITY; i++) {
    act(cove);
    advance(cove, duration.scooping);
    act(cove);
    advance(cove, duration.tipping);
    assert.equal(cove.load, i);
    if (i < CAPACITY) {
      const resumed = restoreYard(checkpoint(cove), 'cove');
      assert.equal(resumed.load, i);
      assert.equal(resumed.rescue, 'waiting');
    }
  }
  assert.equal(cove.phase, 'delivery');
  const reopened = restoreYard(checkpoint(cove), 'cove');
  assert.equal(reopened.rescue, 'free');
  assert.equal(reopened.load, 0);
  assert.equal(reopened.deliveries, 1);
  advance(cove, RESCUE_SWIM_MS);
  assert.deepEqual(restoreYard(checkpoint(cove), 'cove'), reopened);
  assert.equal(advance(cove, duration.delivery), false);
  assert.equal(cove.deliveries, 1);
});

test('older Cove saves start a rescue with their previous load and earned finds', () => {
  const { rescue, ...legacy } = checkpoint(newYard());
  const cove = restoreYard({ ...legacy, finds: 2, deliveries: 3, load: 1 }, 'cove');
  assert.equal(cove.rescue, 'waiting');
  assert.equal(cove.load, 1);
  assert.equal(cove.finds, 2);
  assert.equal(cove.deliveries, 3);
  assert.equal(buriedSpot(cove), 0.48);
  const next = replayRescue({ ...cove, rescue: 'free' });
  assert.equal(next.load, 0);
  assert.equal(next.finds, 2);
  assert.equal(next.deliveries, 3);
  assert.equal(next.rescue, 'waiting');
  assert.equal(trips({ cove: next, pinewood: newYard(), canyon: newYard(), snow: newYard() }), 3);
});
