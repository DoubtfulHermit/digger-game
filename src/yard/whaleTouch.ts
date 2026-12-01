import { motion, whaleAnchors } from './animation';

const outlines = new WeakMap<HTMLImageElement, string[]>();

// Trace the artwork once on a small copy of the atlas. The HTML button then follows
// the same snout, back and flipper that the canvas paints in each animation frame.
export function whaleTouchOutline(image: HTMLImageElement, frame: number): string | undefined {
  if (!image.complete || !image.naturalWidth) return;
  const cached = outlines.get(image);
  if (cached) return cached[frame];

  const width = 48,
    height = 27,
    band = 2;
  const { columns, rows } = motion.humpback;
  const atlas = document.createElement('canvas');
  atlas.width = width * columns;
  atlas.height = height * rows;
  const ctx = atlas.getContext('2d')!;
  ctx.drawImage(image, 0, 0, atlas.width, atlas.height);
  const pixels = ctx.getImageData(0, 0, atlas.width, atlas.height).data;
  const paths = whaleAnchors.map((_, index) => {
    const ox = (index % columns) * width,
      oy = Math.floor(index / columns) * height;
    const top: number[] = [],
      bottom: number[] = [];
    for (let x = 0; x < width; x += band) {
      let first = height,
        last = -1;
      for (let y = 0; y < height; y++) {
        const alpha = ((oy + y) * atlas.width + ox + x) * 4 + 3;
        if (Math.max(pixels[alpha], pixels[alpha + 4]) > 18) {
          first = Math.min(first, y);
          last = y;
        }
      }
      top.push(first);
      bottom.push(last);
    }
    const upper: string[] = [],
      lower: string[] = [];
    for (let i = 0; i <= top.length; i++) {
      const first = Math.min(top[i - 1] ?? height, top[i] ?? height);
      const last = Math.max(bottom[i - 1] ?? -1, bottom[i] ?? -1);
      if (last < 0) continue;
      const edgePad = (bottom[i - 1] ?? -1) < 0 ? -1 : (bottom[i] ?? -1) < 0 ? 1 : 0;
      const x = Math.round(((i * band + edgePad) / width) * 100);
      upper.push(x + '% ' + Math.floor(((first - 1) / height) * 100) + '%');
      lower.push(x + '% ' + Math.ceil(((last + 2) / height) * 100) + '%');
    }
    return 'polygon(' + upper.concat(lower.reverse()).join(',') + ')';
  });
  outlines.set(image, paths);
  return paths[frame];
}
