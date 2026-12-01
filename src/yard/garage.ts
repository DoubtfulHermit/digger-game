import { restoreMud, type Dirt } from './mud';

export const paints = [
  { id: 'yellow', name: 'Sunshine yellow', trips: 0, color: '#f5bc38', shade: '#c18222', shine: '#ffdc76' },
  { id: 'red', name: 'Cherry red', trips: 1, color: '#de634c', shade: '#963c30', shine: '#ffa688' },
  { id: 'blue', name: 'Whale blue', trips: 3, color: '#538fca', shade: '#345981', shine: '#9cccfa' },
  { id: 'green', name: 'Leaf green', trips: 5, color: '#6eaa69', shade: '#447444', shine: '#abd49a' },
  { id: 'purple', name: 'Berry purple', trips: 8, color: '#9b78c0', shade: '#665084', shine: '#d4b8eb' },
  { id: 'pink', name: 'Petal pink', trips: 12, color: '#e68ba2', shade: '#a45671', shine: '#fbc3cd' },
] as const;
export type Paint = (typeof paints)[number];
export function readGarage(total: number): { paint: Paint; dirt: Dirt; seen: string[] } {
  let data: { paint?: unknown; dirt?: Partial<Record<keyof Dirt, unknown>>; seen?: unknown } = {};
  try {
    data = JSON.parse(localStorage.getItem('little-digger-garage-v1') || '{}') || {};
  } catch {}
  return {
    seen: Array.isArray(data.seen)
      ? [
          ...new Set(
            data.seen
              .filter((v): v is string => typeof v === 'string')
              .map((id) => (id === 'beluga' ? 'humpback' : id)),
          ),
        ]
      : [],
    paint: paints.find((p) => p.id === data.paint && total >= p.trips) || paints[0],
    dirt: {
      digger: restoreMud('digger', data.dirt?.digger),
      truck: restoreMud('truck', data.dirt?.truck),
      bucket: restoreMud(
        'bucket',
        data.dirt?.bucket ?? (typeof data.dirt?.digger === 'number' ? data.dirt.digger : undefined),
      ),
    },
  };
}
export function storeGarage(paint: Paint, dirt: Dirt, seen: string[]) {
  try {
    localStorage.setItem('little-digger-garage-v1', JSON.stringify({ paint: paint.id, dirt, seen }));
  } catch {}
}
