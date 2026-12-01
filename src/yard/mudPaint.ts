import { columns, rows, muddy, type MudMask, type MudPart, type WashSurfaces } from './mud';

export type WashDrawing = { surfaces: WashSurfaces; pixelRatio: number };

const layers = new WeakMap<
  HTMLImageElement,
  {
    mask?: MudMask;
    paint: HTMLCanvasElement;
    stencil: HTMLCanvasElement;
  }
>();

export function coating(image: HTMLImageElement, part: MudPart, mask: MudMask) {
  if (!image.complete || !image.naturalWidth || !mask.some(Boolean)) return;
  if (mask.every((bits, y) => bits === muddy[part][y])) return image;
  let layer = layers.get(image);
  if (!layer) {
    const paint = document.createElement('canvas'),
      stencil = document.createElement('canvas');
    paint.width = image.naturalWidth;
    paint.height = image.naturalHeight;
    stencil.width = columns;
    stencil.height = rows;
    layer = { paint, stencil };
    layers.set(image, layer);
  }
  if (layer.mask === mask) return layer.paint;
  const grid = layer.stencil.getContext('2d')!,
    stamp = grid.createImageData(columns, rows);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < columns; x++) stamp.data[(y * columns + x) * 4 + 3] = mask[y] & (1 << x) ? 255 : 0;
  grid.putImageData(stamp, 0, 0);
  const c = layer.paint.getContext('2d')!,
    { width, height } = layer.paint;
  c.clearRect(0, 0, width, height);
  c.drawImage(image, 0, 0);
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(layer.stencil, 0, 0, width, height);
  c.globalCompositeOperation = 'source-over';
  layer.mask = mask;
  return layer.paint;
}

export function recordWashSurface(
  c: CanvasRenderingContext2D,
  part: MudPart,
  x: number,
  y: number,
  w: number,
  h: number,
  wash?: WashDrawing,
) {
  if (wash) {
    const t = c.getTransform(),
      d = wash.pixelRatio;
    wash.surfaces[part] = {
      a: (t.a * w) / d,
      b: (t.b * w) / d,
      c: (t.c * h) / d,
      d: (t.d * h) / d,
      e: (t.a * x + t.c * y + t.e) / d,
      f: (t.b * x + t.d * y + t.f) / d,
    };
  }
}

export function paintMud(
  c: CanvasRenderingContext2D,
  image: HTMLImageElement,
  part: MudPart,
  mask: MudMask,
  x: number,
  y: number,
  w: number,
  h: number,
  wash?: WashDrawing,
) {
  recordWashSurface(c, part, x, y, w, h, wash);
  const layer = coating(image, part, mask);
  if (layer) c.drawImage(layer, x, y, w, h);
}
