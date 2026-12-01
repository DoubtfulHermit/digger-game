export const sites = {
  pinewood: {
    name: 'Pinewood Pit',
    material: 'sand',
    reward: 'sandcastle',
    colors: ['#b77831', '#edb450', '#ffdb80'],
  },
  canyon: {
    name: 'Pebble Canyon',
    material: 'pebbles',
    reward: 'stone tower',
    colors: ['#88513e', '#c78663', '#efbe94'],
  },
  cove: {
    name: 'Whale Cove',
    material: 'beach sand',
    reward: 'lighthouse',
    colors: ['#b78649', '#eac078', '#ffe3aa'],
  },
  snow: {
    name: 'Snowy Pass',
    material: 'snow',
    reward: 'snowman',
    colors: ['#79a8bd', '#cae2e8', '#fffcf0'],
  },
} as const;

export type SiteId = keyof typeof sites;
export type Phase = 'ready' | 'scooping' | 'holding' | 'tipping' | 'piling' | 'delivery';
export const CAPACITY = 3;
export const DIG_SPOTS = 9;
export const COVE_TRIPS = 2;
export const finds = {
  pinewood: ['Acorn', 'Ladybird', 'Oak leaf'],
  canyon: ['Amethyst', 'Ammonite', 'Dinosaur track'],
  snow: ['Mitten', 'Snowflake', 'Jingle bell'],
  cove: ['Scallop shell', 'Sea star', 'Sea glass'],
} as const;
export function buriedSpot(yard: Yard): number | undefined {
  return yard.finds < 3 && yard.deliveries >= [0, 1, 3][yard.finds]
    ? [0.3, 0.72, 0.48][yard.finds]
    : undefined;
}
export function trips(yards: Record<SiteId, Yard>) {
  return Object.values(yards).reduce((sum, yard) => sum + yard.deliveries, 0);
}
export const RESCUE_SWIM_MS = 4100;
export const duration = { scooping: 1350, tipping: 1450, piling: 1100, delivery: 2600 };
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export interface Yard {
  phase: Phase;
  rescue: 'waiting' | 'free' | null;
  elapsed: number;
  finds: number;
  justFound: boolean;
  load: number;
  deliveries: number;
  spot: number;
  dropSpot: number;
  dents: number[];
}

export function newYard(site?: SiteId): Yard {
  return {
    phase: 'ready',
    rescue: site === 'cove' ? 'waiting' : null,
    elapsed: 0,
    finds: 0,
    justFound: false,
    load: 0,
    deliveries: 0,
    spot: 0.5,
    dropSpot: 0.5,
    dents: Array(DIG_SPOTS).fill(0),
  };
}

export function replayRescue(yard: Yard): Yard {
  return { ...newYard('cove'), finds: yard.finds, deliveries: yard.deliveries };
}

export function nextSpot(yard: Yard) {
  // The big button visits a fresh patch on each scoop. Tapping the pile chooses any spot.
  return buriedSpot(yard) ?? [0.48, 0.24, 0.76][yard.load];
}

export function act(yard: Yard, spot?: number): boolean {
  if (yard.phase === 'ready') {
    yard.spot = clamp(spot ?? nextSpot(yard), 0, 1);
    yard.phase = 'scooping';
  } else if (yard.phase === 'holding') {
    yard.phase = spot === undefined ? 'tipping' : 'piling';
    if (spot !== undefined) yard.dropSpot = clamp(spot, 0, 1);
  } else {
    return false;
  }
  yard.elapsed = 0;
  yard.justFound = false;
  return true;
}

export function advance(yard: Yard, ms: number): boolean {
  const phase = yard.phase;
  if (phase === 'ready' || phase === 'holding') return false;
  yard.elapsed += ms;
  const length = phase === 'delivery' && yard.rescue === 'waiting' ? RESCUE_SWIM_MS : duration[phase];
  if (yard.elapsed < length) return false;
  yard.elapsed = 0;
  if (phase === 'scooping') {
    const hidden = buriedSpot(yard);
    yard.justFound = hidden !== undefined && Math.abs(yard.spot - hidden) <= 0.25;
    if (yard.justFound) yard.finds++;
    const center = yard.spot * (DIG_SPOTS - 1);
    yard.dents = yard.dents.map((depth, i) =>
      Math.min(1, depth + 0.88 * Math.exp(-((i - center) ** 2) / 1.8)),
    );
    yard.phase = 'holding';
  } else if (phase === 'piling') {
    const center = yard.dropSpot * (DIG_SPOTS - 1);
    yard.dents = yard.dents.map((depth, i) =>
      Math.max(-1.6, depth - 0.88 * Math.exp(-((i - center) ** 2) / 1.8)),
    );
    yard.phase = 'ready';
  } else if (phase === 'tipping') {
    yard.load += 1;
    yard.phase = yard.load === CAPACITY ? 'delivery' : 'ready';
  } else {
    if (yard.rescue === 'waiting') yard.rescue = 'free';
    yard.load = 0;
    yard.deliveries += 1;
    yard.dents.fill(0);
    yard.phase = 'ready';
  }
  return true;
}

// Store a settled pose so reopening during an animation never spends a scoop twice.
export function checkpoint(yard: Yard) {
  if (yard.phase === 'delivery') {
    return {
      ...newYard(),
      rescue: yard.rescue ? 'free' : null,
      spot: yard.spot,
      deliveries: yard.deliveries + 1,
      finds: yard.finds,
    };
  }
  return {
    ...yard,
    justFound: false,
    elapsed: 0,
    phase:
      yard.phase === 'tipping' || yard.phase === 'piling'
        ? 'holding'
        : yard.phase === 'scooping'
          ? 'ready'
          : yard.phase,
  };
}

export function restoreYard(value: unknown, site?: SiteId): Yard {
  const fresh = newYard(site);
  if (!value || typeof value !== 'object') return fresh;
  const v = value as Partial<Yard>;
  const inRange = (v: unknown, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  if (
    (v.phase !== 'ready' && v.phase !== 'holding') ||
    !Number.isInteger(v.load) ||
    !inRange(v.load, 0, CAPACITY - 1) ||
    !Number.isSafeInteger(v.deliveries) ||
    !inRange(v.deliveries, 0, Number.MAX_SAFE_INTEGER) ||
    !inRange(v.spot, 0, 1) ||
    !Array.isArray(v.dents) ||
    v.dents.length !== DIG_SPOTS ||
    !v.dents.every((d) => inRange(d, -1.6, 1))
  )
    return fresh;
  return {
    ...fresh,
    rescue: site === 'cove' && v.rescue === 'free' ? 'free' : fresh.rescue,
    phase: v.phase,
    finds: Number.isInteger(v.finds) && inRange(v.finds, 0, 3) ? v.finds : 0,
    load: v.load,
    deliveries: v.deliveries,
    spot: v.spot,
    dents: [...v.dents],
  };
}

export function readSave() {
  let saved: {
    site?: unknown;
    sound?: boolean;
    counting?: boolean;
    yards?: Partial<Record<SiteId, unknown>>;
  } = {};
  try {
    saved = JSON.parse(localStorage.getItem('little-digger-yard-v1') || '{}') || {};
  } catch {
    /* Storage is optional. */
  }
  const site: SiteId =
    typeof saved.site === 'string' && Object.hasOwn(sites, saved.site) ? (saved.site as SiteId) : 'pinewood';
  return {
    site,
    sound: saved.sound !== false,
    counting: saved.counting === true,
    yards: {
      pinewood: restoreYard(saved.yards?.pinewood),
      canyon: restoreYard(saved.yards?.canyon),
      snow: restoreYard(saved.yards?.snow),
      cove: restoreYard(saved.yards?.cove, 'cove'),
    },
  };
}

export function saveGame(site: SiteId, sound: boolean, counting: boolean, yards: Record<SiteId, Yard>) {
  try {
    localStorage.setItem(
      'little-digger-yard-v1',
      JSON.stringify({
        site,
        sound,
        counting,
        yards: Object.fromEntries(Object.entries(yards).map(([id, yard]) => [id, checkpoint(yard)])),
      }),
    );
  } catch {
    /* The full game also works with private or unavailable storage. */
  }
}
