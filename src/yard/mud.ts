import cells from './assets/mud-cells.json';

export type Vehicle = 'digger' | 'truck';
export type MudPart = keyof typeof cells;
export type MudMask = readonly number[];
export type Dirt = Record<MudPart, MudMask>;
export type Point = { x: number; y: number };
export type Surface = { a: number; b: number; c: number; d: number; e: number; f: number };
export type WashSurfaces = Partial<Record<MudPart, Surface>>;

export const parts: readonly MudPart[] = ['digger', 'truck', 'bucket'];
export const columns = 24;
export const rows = 14;
export const clean: MudMask = Array(rows).fill(0);
export const muddy: Dirt = cells;

// These are the five original saved splashes. A partial old wash maps onto the
// same panels in the larger painted mud layer. Each bit now describes one wipeable cell.
const centers = {
  digger: [
    [0.18, 0.48],
    [0.54, 0.34],
    [0.78, 0.59],
    [0.28, 0.65],
    [0.53, 0.81],
  ],
  truck: [
    [0.15, 0.42],
    [0.43, 0.42],
    [0.75, 0.39],
    [0.57, 0.57],
    [0.84, 0.77],
  ],
  bucket: [
    [0.16, 0.65],
    [0.76, 0.39],
    [0.8, 0.72],
    [0.34, 0.72],
    [0.54, 0.85],
  ],
} as const;
const aspect = { digger: 0.835, truck: 0.47, bucket: 58 / 70 };

function splitPatches(part: MudPart) {
  const regions = centers[part].map(() => Array<number>(rows).fill(0));
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      if (!(cells[part][y] & (1 << x))) continue;
      let nearest = 0,
        distance = Infinity;
      centers[part].forEach(([u, v], i) => {
        const d = ((x + 0.5) / columns - u) ** 2 + (aspect[part] * ((y + 0.5) / rows - v)) ** 2;
        if (d < distance) {
          nearest = i;
          distance = d;
        }
      });
      regions[nearest][y] |= 1 << x;
    }
  }
  return regions;
}
const regions = {
  digger: splitPatches('digger'),
  truck: splitPatches('truck'),
  bucket: splitPatches('bucket'),
};

export function restoreMud(part: MudPart, value: unknown): MudMask {
  if (
    Array.isArray(value) &&
    value.length === rows &&
    value.every((n) => Number.isInteger(n) && n >= 0 && n < 2 ** columns)
  )
    return value.map((n, y) => n & cells[part][y]);
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 31) return cells[part];
  return clean.map((_, y) =>
    regions[part].reduce((mask, region, i) => (value & (1 << i) ? mask | region[y] : mask), 0),
  );
}

export function addMud(part: MudPart, surface: MudMask): MudMask {
  let deposits = 0,
    result = surface;
  for (const i of [4, 0, 3, 2, 1]) {
    const patch = regions[part][i];
    if (patch.every((bits, y) => (result[y] & bits) === bits)) continue;
    result = result.map((bits, y) => bits | patch[y]);
    if (++deposits === 2) break;
  }
  return result;
}

export function dirty(dirt: Dirt, vehicle: Vehicle) {
  return dirt[vehicle].some(Boolean) || (vehicle === 'digger' && dirt.bucket.some(Boolean));
}

function distanceSquared(p: Point, from: Point, to: Point) {
  const dx = to.x - from.x,
    dy = to.y - from.y,
    length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.y - from.y) * dy) / length)) : 0;
  return (p.x - from.x - t * dx) ** 2 + (p.y - from.y - t * dy) ** 2;
}

export function firstMud(dirt: Dirt, surfaces: WashSurfaces): Point | undefined {
  for (const part of parts) {
    const t = surfaces[part];
    if (!t) continue;
    for (let y = 0; y < rows; y++) {
      const row = dirt[part][y];
      if (!row) continue;
      const x = 31 - Math.clz32(row & -row);
      const u = (x + 0.5) / columns,
        v = (y + 0.5) / rows;
      return { x: t.a * u + t.c * v + t.e, y: t.b * u + t.d * v + t.f };
    }
  }
}

// Work in playfield CSS pixels, including bucket rotation. Testing the whole segment
// keeps a quick swipe continuous even when the tablet coalesces pointer events.
export function wipe(dirt: Dirt, surfaces: WashSurfaces, from: Point, to: Point, radius: number): Dirt {
  let result = dirt;
  for (const part of parts) {
    const t = surfaces[part];
    if (!t) continue;
    const mask = dirt[part];
    let next: number[] | undefined;
    for (let y = 0; y < rows; y++) {
      let bits = mask[y];
      while (bits) {
        const bit = bits & -bits;
        bits ^= bit;
        const u = (31 - Math.clz32(bit) + 0.5) / columns,
          v = (y + 0.5) / rows;
        const p = { x: t.a * u + t.c * v + t.e, y: t.b * u + t.d * v + t.f };
        if (distanceSquared(p, from, to) <= radius * radius) {
          next ??= [...mask];
          next[y] &= ~bit;
        }
      }
    }
    if (next) {
      if (result === dirt) result = { ...dirt };
      result[part] = next;
    }
  }
  return result;
}

export function cleanPercent(dirt: Dirt) {
  function count(mask: MudMask) {
    let n = 0;
    for (let bits of mask)
      while (bits) {
        bits &= bits - 1;
        n++;
      }
    return n;
  }
  let remaining = 0,
    total = 0;
  for (const part of parts) {
    const weight = part === 'bucket' ? 0.15 : 1;
    remaining += weight * count(dirt[part]);
    total += weight * count(muddy[part]);
  }
  return remaining ? Math.min(99, Math.round(100 * (1 - remaining / total))) : 100;
}
