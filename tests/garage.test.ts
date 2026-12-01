import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readGarage } from '../src/yard/garage';

test('garage keeps previous whale sightings and unlocks saved paint at the earned milestone', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () =>
          JSON.stringify({
            paint: 'blue',
            seen: ['bear', 'beluga', 'humpback'],
            dirt: { digger: 0, truck: 31 },
          }),
      },
    });
    const garage = readGarage(3);
    assert.deepEqual(garage.seen, ['bear', 'humpback']);
    assert.equal(garage.paint.name, 'Whale blue');
    assert.equal(readGarage(2).paint.id, 'yellow');
    assert.deepEqual(garage.dirt, { digger: 0, truck: 31 });
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
