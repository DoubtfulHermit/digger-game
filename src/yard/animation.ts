import frames from './assets/motion-frames.json';
import humpback from './assets/humpback-motion.webp';
import bear from './assets/bear-motion.webp';
import fox from './assets/fox-motion.webp';
import hare from './assets/hare-motion.webp';
import tortoise from './assets/tortoise-motion.webp';
import robin from './assets/robin-motion.webp';
import snail from './assets/snail-motion.webp';

export const sheets = { humpback, bear, fox, hare, tortoise, robin, snail };
export type Species = keyof typeof sheets;
export type ClipName = 'idle' | 'greet' | 'walk' | 'swim';
interface Clip {
  ms: number;
  frames: number[];
  still: number;
  travel?: number[];
  lift?: number[];
}
interface Sheet {
  width: number;
  height: number;
  columns: number;
  rows: number;
  clips: Partial<Record<ClipName, Clip>> & { idle: Clip };
}
export const whaleAnchors = frames.humpback.anchors;
export const motion: Record<Species, Sheet> = frames;

export function clipFor(id: Species, name: ClipName) {
  return motion[id].clips[name] ?? motion[id].clips.idle;
}
export function frameSlot(clip: Clip, time: number) {
  return Math.floor(((Math.max(0, time) % clip.ms) / clip.ms) * clip.frames.length);
}

export function frameAt(clip: Clip, time: number) {
  return clip.frames[frameSlot(clip, time)];
}
export function framePosition(id: Species, index: number) {
  const { columns, rows } = motion[id];
  return (
    ((index % columns) / (columns - 1)) * 100 + '% ' + (Math.floor(index / columns) / (rows - 1)) * 100 + '%'
  );
}
export function poster(id: Species) {
  const { columns, rows, width, height } = motion[id];
  return {
    aspectRatio: width / height,
    backgroundImage: 'url("' + sheets[id] + '")',
    backgroundSize: columns * 100 + '% ' + rows * 100 + '%',
    backgroundPosition: framePosition(id, 0),
    backgroundRepeat: 'no-repeat',
  };
}
export function drawFrame(
  c: CanvasRenderingContext2D,
  img: HTMLImageElement,
  id: Species,
  frame: number,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (!img.complete || !img.naturalWidth) return;
  const s = motion[id];
  c.drawImage(
    img,
    (frame % s.columns) * s.width,
    Math.floor(frame / s.columns) * s.height,
    s.width,
    s.height,
    x,
    y,
    w,
    h,
  );
}

export function paintEffect(
  c: CanvasRenderingContext2D,
  sheet: HTMLImageElement,
  kind: 'spout' | 'splash' | 'sand',
  progress: number,
  x: number,
  bottom: number,
  w: number,
) {
  if (progress <= 0 || progress >= 1 || !sheet.complete || !sheet.naturalWidth) return;
  const sw = sheet.naturalWidth / 4,
    sh = sheet.naturalHeight / 3;
  const column = Math.min(3, Math.floor(progress * 4));
  const row = { spout: 0, splash: 1, sand: 2 }[kind];
  const grow = 0.65 + 0.35 * Math.sin((Math.min(1, progress * 1.8) * Math.PI) / 2);
  const width = w * grow,
    height = (width * sh) / sw;
  c.save();
  c.globalAlpha *= Math.min(1, progress * 11, (1 - progress) * 5);
  c.drawImage(sheet, column * sw, row * sh, sw, sh, x - width / 2, bottom - height, width, height);
  c.restore();
}
