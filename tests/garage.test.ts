import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readGarage } from '../src/yard/garage';
import { clean, muddy } from '../src/yard/mud';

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
    assert.deepEqual(garage.cleaning.dirt, {
      digger: clean,
      truck: muddy.truck,
      bucket: clean,
      boom: clean,
      stick: clean,
    });
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
