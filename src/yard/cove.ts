import { clipFor, drawFrame, frameAt, motion, paintEffect, whaleAnchors } from './animation';
import { CAPACITY, clamp, duration, RESCUE_SWIM_MS, type Yard } from './game';

type Context = CanvasRenderingContext2D;
type Point = { x: number; y: number };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function smooth(n: number) {
  const t = clamp(n, 0, 1);
  return t * t * (3 - 2 * t);
}

function channel(c: Context, w: number, h: number, pile: Point, compact: boolean, opened: number) {
  const start = { x: w * (compact ? 0.63 : 0.7), y: h * 0.525 };
  const bend = w * (compact ? 0.28 : 0.11);
  const unit = Math.min(w, h);
  const endX = Math.min(pile.x, w - unit * 0.35);
  const sample = (t: number) => ({
    x: mix(start.x, endX, t) - Math.sin(t * Math.PI) * bend + Math.sin(t * Math.PI * 2) * unit * 0.025,
    y: mix(start.y, pile.y, t),
  });
  const point = (t: number, side: number, width: number) => {
    const p = sample(t);
    const halfWidth = unit * (0.069 + t * 0.207);
    const ripple = 1 + 0.073 * Math.sin(t * 40 + side) + 0.04 * Math.sin(t * 77 + side);
    return { x: p.x + side * halfWidth * width * ripple, y: p.y };
  };
  function ribbon(end: number, width: number, color: string | CanvasGradient) {
    c.beginPath();
    for (let i = 0; i <= 45; i++) {
      const p = point((i / 45) * end, -1, width);
      if (i === 0) c.moveTo(p.x, p.y);
      else c.lineTo(p.x, p.y);
    }
    const tip = sample(end);
    c.quadraticCurveTo(tip.x, tip.y + unit * 0.023 * width, point(end, 1, width).x, tip.y);
    for (let i = 44; i >= 0; i--) {
      const p = point((i / 45) * end, 1, width);
      c.lineTo(p.x, p.y);
    }
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  function shore(color: string) {
    const gradient = c.createLinearGradient(0, start.y, 0, mix(start.y, pile.y, 0.12));
    gradient.addColorStop(0, color + '00');
    gradient.addColorStop(1, color);
    return gradient;
  }
  ribbon(1, 1.13, shore('#ffe4a8'));
  ribbon(1, 1, shore('#ccab77'));
  // Shallow pools on the other side of the sandbars join the tide one scoop at a time.
  ribbon(1, 0.86, shore('#89c3b9'));
  const fill = mix(0.8 / CAPACITY, 1, opened);
  const water = c.createLinearGradient(0, start.y, 0, pile.y);
  water.addColorStop(0, '#4baaa700');
  water.addColorStop(0.09, '#4baaa7');
  water.addColorStop(0.55, '#67bcad');
  water.addColorStop(1, '#9ccab2');
  ribbon(fill, 0.87, water);
  c.lineCap = 'round';
  for (let i = 0; i < 29; i++) {
    const t = 0.02 + i / 30;
    if (t >= fill && i % 2 === 0) continue;
    const p = point(t, Math.sin(i * 5), 0.68);
    c.beginPath();
    c.moveTo(p.x - 0.006 * unit, p.y);
    c.quadraticCurveTo(p.x, p.y + unit * 0.002, p.x + (0.01 + (i % 3) * 0.002) * unit, p.y - unit * 0.002);
    c.strokeStyle = t >= fill ? '#d5e0c8' : i % 3 ? '#c8e3cc' : '#f6efdb';
    c.lineWidth = Math.max(1, unit * 0.003);
    c.stroke();
  }
  for (let i = 0; i < CAPACITY; i++) {
    const t = (i + 0.8) / CAPACITY;
    const remaining = 1 - clamp(opened * CAPACITY - i, 0, 1);
    if (!remaining) continue;
    const leftBank = point(t, -1, 1).x;
    const rightBank = point(t, 1, 1).x;
    const p = { x: (leftBank + rightBank) / 2, y: sample(t).y };
    const rx = (rightBank - leftBank) / 2,
      ry = unit * (0.011 + 0.009 * t) * remaining;
    c.beginPath();
    c.moveTo(p.x - rx, p.y);
    c.bezierCurveTo(p.x - rx * 0.65, p.y - ry * 1.8, p.x + rx * 0.52, p.y - ry * 1.65, p.x + rx, p.y);
    c.bezierCurveTo(p.x + rx * 0.46, p.y + ry * 0.58, p.x - rx * 0.53, p.y + ry, p.x - rx, p.y);
    const sand = c.createLinearGradient(0, p.y - ry, 0, p.y + ry);
    sand.addColorStop(0, '#f4cd88');
    sand.addColorStop(0.55, '#eac07f');
    sand.addColorStop(1, '#bb8c52');
    c.fillStyle = sand;
    c.fill();
  }
}

export function paintCove(
  c: Context,
  w: number,
  h: number,
  compact: boolean,
  pile: Point,
  yard: Yard,
  sprite: HTMLImageElement,
  effects: HTMLImageElement,
  time: number,
  responseAge: number,
  responseCount: number,
  reduced: boolean,
) {
  const tip = yard.phase === 'tipping' ? smooth((yard.elapsed / duration.tipping - 0.52) / 0.43) : 0;
  const released = yard.rescue === 'free';
  const leaving = !released && yard.phase === 'delivery';
  const story = leaving ? clamp(yard.elapsed / RESCUE_SWIM_MS, 0, 1) : 0;
  const swim = released
    ? 1
    : reduced
      ? Number(story >= 0.75)
      : 0.58 * smooth((story - 0.08) / 0.46) + 0.42 * smooth((story - 0.53) / 0.37);
  const opened = released ? 1 : (yard.load + tip) / CAPACITY;
  channel(c, w, h, pile, compact, opened);

  const width = Math.min(w * (compact ? 0.8 : 0.46), h * (compact ? 0.9 : 1.12)) * (1 - 0.2 * swim);
  const height = (width * motion.humpback.height) / motion.humpback.width;
  const center = w * mix(compact ? 0.46 : 0.73, compact ? 0.61 : 0.76, swim);
  const bob = reduced
    ? 0
    : leaving
      ? Math.sin(story * Math.PI * 5) * Math.sin(story * Math.PI) * height * 0.048
      : released
        ? Math.sin(time / 870) * height * 0.018
        : 0;
  const baseline = h * mix(compact ? 0.6 : 0.615, compact ? 0.47 : 0.49, swim) + bob;
  const left = center - width / 2,
    top = baseline - height;
  const wave = released && responseCount > 0 && responseCount % 2 === 0;
  const response = wave ? 'swim' : 'greet';
  const reaction = responseAge < clipFor('humpback', response).ms;
  const dive = leaving && story > 0.1 && story < 0.84;
  const clip = dive ? 'swim' : reaction ? response : 'idle';
  const elapsed = dive ? (story - 0.1) * RESCUE_SWIM_MS : reaction ? responseAge : time;
  const playback = clipFor('humpback', clip);
  const frame = reduced ? playback.still : frameAt(playback, elapsed);
  const [snailX, snailY, blowX, blowY] = whaleAnchors[frame];
  const waterLine = baseline - height * (0.011 + 0.32 * swim);
  c.save();
  if (swim > 0) {
    c.save();
    c.beginPath();
    c.rect(left, top, width, waterLine - top);
    c.clip();
  }
  drawFrame(c, sprite, 'humpback', frame, left, top, width, height);
  if (swim > 0) {
    c.restore();
    // A broken waterline hides the submerged flank while the tail still clears the surface.
    c.lineCap = 'round';
    for (let j = 0; j < 5; j++) {
      const px = left + width * (0.065 + j * 0.19),
        py = waterLine + Math.sin(j * 3 + time / 490) * height * 0.008;
      c.beginPath();
      c.moveTo(px, py);
      c.quadraticCurveTo(px + width * 0.043, py + height * 0.023, px + width * 0.14, py);
      c.lineWidth = Math.max(1.2, width * 0.006);
      c.strokeStyle = j % 2 ? '#c1e0cf' : '#f5efdb';
      c.stroke();
    }
  }
  if (!reduced) {
    const blow = leaving ? (story - 0.76) / 0.23 : !wave ? (responseAge - 490) / 980 : -1;
    const blowhole = top + height * blowY + 3;
    const sprayAspect = effects.naturalHeight ? (effects.naturalWidth * 3) / (effects.naturalHeight * 4) : 1;
    // Keep the entire spray above the blowhole and inside a short landscape viewport.
    const sprayWidth = Math.min(width * 0.34, Math.max(0, blowhole - 4) * sprayAspect);
    paintEffect(c, effects, 'spout', blow, left + width * blowX, blowhole, sprayWidth);
    const splash = leaving
      ? Math.max(story < 0.52 ? (story - 0.18) / 0.32 : (story - 0.54) / 0.34, 0)
      : released && wave
        ? (responseAge - 295) / 820
        : -1;
    paintEffect(c, effects, 'splash', splash, left + width * 0.19, waterLine + height * 0.055, width * 0.43);
  }
  if (swim === 0) {
    // The lower edge of the stranded whale sits in wet sand until the channel fills.
    const cover = 1 - opened;
    const x = left + width * 0.03,
      y = baseline - height * (0.023 + cover * 0.055);
    const edge = (u: number) =>
      y +
      (Math.sin(u * 18) * 0.011 + Math.sin(u * 44) * 0.005 - Math.sin(u * Math.PI) * 0.035) * height * cover;
    c.beginPath();
    c.moveTo(x, y);
    for (let i = 0; i <= 36; i++) {
      const u = i / 36;
      c.lineTo(x + u * width * 0.94, edge(u));
    }
    c.quadraticCurveTo(
      left + width * 0.74,
      baseline + height * 0.015,
      left + width * 0.5,
      baseline + height * 0.006,
    );
    c.quadraticCurveTo(left + width * 0.17, baseline, x, y);
    const bank = c.createLinearGradient(0, y - height * 0.04, 0, baseline);
    bank.addColorStop(0, '#f6d79e');
    bank.addColorStop(0.57, '#dfb778');
    bank.addColorStop(1, '#d0a66900');
    c.fillStyle = bank;
    c.globalAlpha = cover;
    c.fill();
    c.fillStyle = '#b88e57';
    for (let j = 0; j < 42; j++) {
      const u = ((j * 17) % 43) / 43;
      const cy = edge(u) + (0.007 + (j % 5) * 0.005) * height;
      c.fillRect(x + u * width * 0.94, cy, width * 0.0035, width * 0.002);
    }
  }
  c.restore();
  return {
    left,
    top,
    width,
    height,
    frame,
    snailX,
    snailY,
    clip,
    waterLine: swim > 0 ? waterLine : baseline,
  };
}
