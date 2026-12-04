import { columns, rows, muddy, type Cleaning, type MudMask, type MudPart, type WashSurfaces } from './mud';

export type WashDrawing = { surfaces: WashSurfaces; pixelRatio: number };

type Coating = {
  mud?: MudMask;
  suds?: MudMask;
  paint: CanvasRenderingContext2D;
  masked: CanvasRenderingContext2D;
  stencil: CanvasRenderingContext2D;
  pixels: ImageData;
};
const layers = new WeakMap<HTMLImageElement, Coating>();

function layerContext(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}

// Each atlas has the clay above its matching, silhouette-clipped soap bubbles.
export function coating(image: HTMLImageElement, part: MudPart, { dirt, suds }: Cleaning) {
  if (!image.complete || !image.naturalWidth) return;
  const mud = dirt[part],
    soap = suds[part];
  const hasMud = mud.some(Boolean),
    hasSoap = soap.some(Boolean);
  if (!hasMud && !hasSoap) return;
  const { naturalWidth: width, naturalHeight } = image;
  const height = naturalHeight / 2;
  let layer = layers.get(image);
  if (!layer) {
    const stencil = layerContext(columns, rows);
    layer = {
      paint: layerContext(width, height),
      masked: layerContext(width, height),
      stencil,
      pixels: stencil.createImageData(columns, rows),
    };
    layers.set(image, layer);
  }
  const { paint, masked, stencil, pixels } = layer;
  if (layer.mud === mud && layer.suds === soap) return paint.canvas;

  function stamp(mask: MudMask, sourceY: number) {
    if (mask.every((bits, y) => bits === muddy[part][y])) {
      paint.drawImage(image, 0, sourceY, width, height, 0, 0, width, height);
      return;
    }
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        pixels.data[(y * columns + x) * 4 + 3] = mask[y] & (1 << x) ? 255 : 0;
      }
    }
    stencil.putImageData(pixels, 0, 0);
    masked.clearRect(0, 0, width, height);
    masked.drawImage(image, 0, sourceY, width, height, 0, 0, width, height);
    masked.globalCompositeOperation = 'destination-in';
    masked.drawImage(stencil.canvas, 0, 0, width, height);
    masked.globalCompositeOperation = 'source-over';
    paint.drawImage(masked.canvas, 0, 0);
  }

  paint.clearRect(0, 0, width, height);
  if (hasMud) stamp(mud, 0);
  if (hasSoap) stamp(soap, height);
  layer.mud = mud;
  layer.suds = soap;
  return paint.canvas;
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
  if (!wash) return;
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

export function paintMud(
  c: CanvasRenderingContext2D,
  image: HTMLImageElement,
  part: MudPart,
  cleaning: Cleaning,
  x: number,
  y: number,
  w: number,
  h: number,
  wash?: WashDrawing,
) {
  recordWashSurface(c, part, x, y, w, h, wash);
  const layer = coating(image, part, cleaning);
  if (layer) c.drawImage(layer, x, y, w, h);
}
