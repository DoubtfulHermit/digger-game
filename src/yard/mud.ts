import { masks as cells, previous } from './assets/mud-cells.json';

export const vehicles = ['digger', 'truck'] as const;
export type Vehicle = (typeof vehicles)[number];
export type WashTool = 'sponge' | 'hose';
export type MudPart = keyof typeof cells;
export type MudMask = readonly number[];
export type Dirt = Record<MudPart, MudMask>;
export type Cleaning = { dirt: Dirt; suds: Dirt };
export type Point = { x: number; y: number };
export type Surface = { a: number; b: number; c: number; d: number; e: number; f: number };
export type WashSurfaces = Partial<Record<MudPart, Surface>>;

const vehicleParts = { digger: ['digger', 'boom', 'stick', 'bucket'], truck: ['truck'] } as const;
export const parts: readonly MudPart[] = [...vehicleParts.digger, ...vehicleParts.truck];
export const columns = 30;
export const rows = 20;
export const clean: MudMask = Array(rows).fill(0);
export const muddy: Dirt = cells;
const dry: Dirt = { digger: clean, truck: clean, bucket: clean, boom: clean, stick: clean };

// The original five splash positions also determine where a new load throws mud.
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
  boom: [
    [0.08, 0.57],
    [0.25, 0.42],
    [0.46, 0.34],
    [0.66, 0.47],
    [0.87, 0.59],
  ],
  stick: [
    [0.12, 0.57],
    [0.3, 0.52],
    [0.49, 0.61],
    [0.69, 0.55],
    [0.89, 0.53],
  ],
} as const;
const aspect = { digger: 0.835, truck: 0.47, bucket: 58 / 70, boom: 0.31, stick: 0.34 };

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
  boom: splitPatches('boom'),
  stick: splitPatches('stick'),
};

function validMask(value: unknown, height: number, width: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === height &&
    value.every((n) => Number.isInteger(n) && n >= 0 && n < 2 ** width)
  );
}

export function restoreMud(part: MudPart, value: unknown): MudMask {
  if (validMask(value, rows, columns)) return value.map((n, y) => n & cells[part][y]);
  const old = part === 'boom' || part === 'stick' ? undefined : previous[part];
  if (old && validMask(value, 14, 24)) {
    if (value.every((bits, y) => bits === old[y])) return cells[part];
    return cells[part].map((mask, y) => {
      const oldRow = value[Math.floor(((y + 0.5) * 14) / rows)];
      let restored = 0;
      for (let x = 0; x < columns; x++) {
        const oldBit = 1 << Math.floor(((x + 0.5) * 24) / columns);
        if (oldRow & oldBit) restored |= 1 << x;
      }
      return mask & restored;
    });
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 31) return cells[part];
  return clean.map((_, y) =>
    regions[part].reduce((mask, region, i) => (value & (1 << i) ? mask | region[y] : mask), 0),
  );
}

function addMud(part: MudPart, surface: MudMask): MudMask {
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
  return vehicleParts[vehicle].some((part) => dirt[part].some(Boolean));
}

export function restoreCleaning(
  dirt?: Partial<Record<MudPart, unknown>>,
  suds?: Partial<Record<MudPart, unknown>>,
): Cleaning {
  const restored = { dirt: { ...dry }, suds: { ...dry } };
  const legacyDigger = typeof dirt?.digger === 'number' ? dirt.digger : undefined;
  for (const part of parts) {
    let value = dirt?.[part];
    if (part === 'bucket') value ??= legacyDigger;
    if ((part === 'boom' || part === 'stick') && value === undefined && dirt) {
      // Older saves have no record for the arm. Fresh paint and fully muddy saves
      // inherit that state. Partly washed vehicles keep their cleaned areas.
      const oldDigger = dirt.digger;
      value =
        legacyDigger ??
        (Array.isArray(oldDigger) &&
        oldDigger.length === previous.digger.length &&
        oldDigger.every((bits, y) => bits === previous.digger[y])
          ? 31
          : 0);
    }
    const mud = restoreMud(part, value);
    restored.dirt[part] = mud;
    const foam = suds?.[part];
    if (validMask(foam, rows, columns))
      restored.suds[part] = foam.map((n, y) => n & cells[part][y] & ~mud[y]);
  }
  return restored;
}

export function soilVehicle(current: Cleaning, vehicle: Vehicle, full = false): Cleaning {
  const dirt = { ...current.dirt },
    suds = { ...current.suds };
  let changed = false;
  for (const part of vehicleParts[vehicle]) {
    const next = full ? muddy[part] : addMud(part, dirt[part]);
    if (next === dirt[part]) continue;
    dirt[part] = next;
    suds[part] = full ? clean : suds[part].map((bits, y) => bits & ~next[y]);
    changed = true;
  }
  return changed ? { dirt, suds } : current;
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
  const radiusSquared = radius * radius;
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
        if (distanceSquared(p, from, to) <= radiusSquared) {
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

export function washStroke(
  current: Cleaning,
  tool: WashTool,
  surfaces: WashSurfaces,
  from: Point,
  to: Point,
  radius: number,
): Cleaning {
  if (tool === 'hose') {
    const suds = wipe(current.suds, surfaces, from, to, radius);
    return suds === current.suds ? current : { dirt: current.dirt, suds };
  }
  const dirt = wipe(current.dirt, surfaces, from, to, radius);
  if (dirt === current.dirt) return current;
  const suds = { ...current.suds };
  for (const part of parts) {
    if (dirt[part] === current.dirt[part]) continue;
    suds[part] = current.dirt[part].map((bits, y) => suds[part][y] | (bits & ~dirt[part][y]));
  }
  return { dirt, suds };
}

function count(mask: MudMask) {
  let n = 0;
  for (let bits of mask)
    while (bits) {
      bits &= bits - 1;
      n++;
    }
  return n;
}

export function lastPatch(dirt: Dirt, surfaces: WashSurfaces) {
  const left = parts.reduce((total, part) => total + (surfaces[part] ? count(dirt[part]) : 0), 0);
  return left > 0 && left <= 15 ? firstMud(dirt, surfaces) : undefined;
}

export function cleanPercent({ dirt, suds }: Cleaning, vehicle: Vehicle) {
  let remaining = 0,
    total = 0;
  const weights = { digger: 1, truck: 1, boom: 0.24, stick: 0.22, bucket: 0.27 };
  for (const part of vehicleParts[vehicle]) {
    const weight = weights[part];
    remaining += weight * (count(dirt[part]) + 0.34 * count(suds[part]));
    total += weight * count(muddy[part]);
  }
  return remaining ? Math.min(99, Math.round(100 * (1 - remaining / total))) : 100;
}
