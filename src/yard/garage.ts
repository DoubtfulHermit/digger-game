export const paints = [
  { id: 'yellow', name: 'Sunshine yellow', trips: 0, color: '#f5bc38', shade: '#c18222', shine: '#ffdc76' },
  { id: 'red', name: 'Cherry red', trips: 1, color: '#de634c', shade: '#963c30', shine: '#ffa688' },
  { id: 'blue', name: 'Whale blue', trips: 3, color: '#538fca', shade: '#345981', shine: '#9cccfa' },
  { id: 'green', name: 'Leaf green', trips: 5, color: '#6eaa69', shade: '#447444', shine: '#abd49a' },
  { id: 'purple', name: 'Berry purple', trips: 8, color: '#9b78c0', shade: '#665084', shine: '#d4b8eb' },
  { id: 'pink', name: 'Petal pink', trips: 12, color: '#e68ba2', shade: '#a45671', shine: '#fbc3cd' },
] as const;
export type Paint = (typeof paints)[number];
export type Vehicle = 'digger' | 'truck';
export type Dirt = Record<Vehicle, number>;
export const allMud = 31;
export const spots = {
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
} as const;

export function nextMud(mask: number) {
  return (mask | (mask + 1)) & allMud;
}
export function readGarage(total: number): { paint: Paint; dirt: Dirt; seen: string[] } {
  let data: { paint?: unknown; dirt?: Partial<Dirt>; seen?: unknown } = {};
  try {
    data = JSON.parse(localStorage.getItem('little-digger-garage-v1') || '{}') || {};
  } catch {}
  const mud = (id: Vehicle) => {
    const n = data.dirt?.[id];
    return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= allMud
      ? n
      : id === 'digger'
        ? 5
        : 3;
  };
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
    dirt: { digger: mud('digger'), truck: mud('truck') },
  };
}
export function storeGarage(paint: Paint, dirt: Dirt, seen: string[]) {
  try {
    localStorage.setItem('little-digger-garage-v1', JSON.stringify({ paint: paint.id, dirt, seen }));
  } catch {}
}

export function paintMud(
  c: CanvasRenderingContext2D,
  id: Vehicle,
  mask: number,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  for (let i = 0; i < spots[id].length; i++) {
    if (!(mask & (1 << i))) continue;
    const [u, v] = spots[id][i],
      cx = x + u * w,
      cy = y + v * h,
      radius = w * (id === 'truck' ? 0.038 : 0.05);
    c.save();
    c.translate(cx, cy);
    c.rotate(i * 2.35 - 0.4);
    c.beginPath();
    for (let j = 0; j < 18; j++) {
      const a = (j * Math.PI) / 9,
        r = radius * (0.75 + 0.2 * Math.sin(a * 3 + 1) + 0.14 * Math.sin(a * 5 + i));
      const px = Math.cos(a) * r,
        py = Math.sin(a) * r * 0.77;
      if (j === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.fillStyle = '#775334db';
    c.fill();
    c.beginPath();
    c.ellipse(radius * 0.82, -radius * 0.65, radius * 0.23, radius * 0.17, 0, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(-radius * 0.36, -radius * 0.17, radius * 0.33, radius * 0.1, 0, 0, Math.PI * 2);
    c.fillStyle = '#bc9168';
    c.fill();
    c.restore();
  }
}
