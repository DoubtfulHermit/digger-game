import excavatorUrl from './assets/excavator.webp';
import truckUrl from './assets/truck.webp';
import pinewood from './assets/pinewood.webp';
import canyon from './assets/canyon.webp';
import snow from './assets/snow.webp';
import cove from './assets/cove.webp';
import { clipFor, drawFrame, frameAt, paintEffect, sheets } from './animation';
import paintSheet from './assets/digger-paints.webp';
import effectSheet from './assets/action-effects.webp';
import { paintCove } from './cove';
import { layout, truckHeightRatio, type Layout } from './layout';
import { paints, type Paint } from './garage';
import { dirty, type Cleaning, type Vehicle } from './mud';
import { coating, paintMud, recordWashSurface, type WashDrawing } from './mudPaint';
import diggerMud from './assets/digger-mud.webp';
import truckMud from './assets/truck-mud.webp';
import bucketMud from './assets/bucket-mud.webp';
import boomMud from './assets/boom-mud.webp';
import stickMud from './assets/stick-mud.webp';
import {
  buriedSpot,
  clamp,
  DIG_SPOTS,
  duration,
  RESCUE_SWIM_MS,
  sites,
  type SiteId,
  type Yard,
} from './game';

export const landscapes = { pinewood, canyon, snow, cove };
export const vehicleUrls = {
  diggerMud,
  truckMud,
  bucketMud,
  boomMud,
  stickMud,
  excavator: excavatorUrl,
  truck: truckUrl,
  robin: sheets.robin,
  paintSheet,
  humpback: sheets.humpback,
  effects: effectSheet,
};
type Ctx = CanvasRenderingContext2D;
type Point = { x: number; y: number };
type Colors = readonly [string, string, string];
export type Vehicles = Record<keyof typeof vehicleUrls, HTMLImageElement>;

const ink = '#373e37',
  cream = '#fff4d7';
const interp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (n: number) => {
  const t = clamp(n, 0, 1);
  return t * t * (3 - 2 * t);
};

export type Aim = { spot: number | 'truck' };

function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, color: string | CanvasGradient) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}
function poly(c: Ctx, coords: number[], fill: string) {
  c.beginPath();
  c.moveTo(coords[0], coords[1]);
  for (let i = 2; i < coords.length; i += 2) c.lineTo(coords[i], coords[i + 1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}
function line(c: Ctx, x: number, y: number, ex: number, ey: number, color: string, width: number) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(ex, ey);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}
function bolt(c: Ctx, x: number, y: number, r: number) {
  ellipse(c, x, y, r, r, '#986519');
  ellipse(c, x, y - 1, r * 0.83, r * 0.83, ink);
  ellipse(c, x - 1, y - 2, r * 0.47, r * 0.47, '#c6b28a');
  line(c, x - r * 0.24, y, x + r * 0.12, y - r * 0.27, '#786c56', 1.5);
}
function shadow(c: Ctx, x: number, y: number, rx: number, ry: number) {
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const grad = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  grad.addColorStop(0, 'rgba(77,54,30,.32)');
  grad.addColorStop(0.7, 'rgba(77,54,30,.17)');
  grad.addColorStop(1, 'rgba(77,54,30,0)');
  ellipse(c, 0, 0, 1, 1, grad);
  c.restore();
}

function depthAt(yard: Yard, u: number) {
  const i = clamp(u, 0, 1) * (DIG_SPOTS - 1),
    a = Math.floor(i);
  return interp(yard.dents[a], yard.dents[Math.min(a + 1, DIG_SPOTS - 1)], i - a);
}
function surface(l: Layout, yard: Yard, x: number, cutting: number, piling = 0) {
  const u = (x - l.pileX) / l.pileW + 0.5;
  const shape = Math.max(0, Math.sin(Math.PI * clamp(u, 0, 1))) ** 0.78;
  const cut = Math.max(0, 1 - Math.abs(yard.spot - u) * 4.7) * cutting;
  const fill = Math.max(0, 1 - Math.abs(yard.dropSpot - u) * 4.7) * piling;
  const dent = clamp(depthAt(yard, u) + cut - fill, -1.6, 1);
  const cleared = yard.rescue === 'free' ? 1 : yard.rescue === 'waiting' ? yard.load / 3 : 0;
  const bankHeight = (l.compact ? 48 : 64) * (1 - 0.69 * cleared);
  return 13 - shape * (bankHeight - 28 * (1 - 0.5 * cleared) * dent) + Math.sin(u * 19) * shape * 3.2;
}
const grain = (i: number) => {
  const value = Math.sin(i * 12.9898 + 5.31) * 43758.5453;
  return value - Math.floor(value);
};
function mound(c: Ctx, l: Layout, yard: Yard, site: SiteId, cutting: number, piling: number) {
  const colors = sites[site].colors,
    start = l.pileX - l.pileW / 2;
  shadow(c, l.pileX + 3, 15, l.pileW * 0.57, 9);
  c.save();
  c.beginPath();
  c.moveTo(start - 6, 15);
  for (let x = start; x <= start + l.pileW + 1; x += 2) c.lineTo(x, surface(l, yard, x, cutting, piling));
  c.quadraticCurveTo(l.pileX + l.pileW * 0.45, 28, l.pileX, 23);
  c.quadraticCurveTo(start, 25, start - 6, 15);
  c.closePath();
  const grad = c.createLinearGradient(0, -50, 0, 25);
  grad.addColorStop(0, colors[2]);
  grad.addColorStop(0.35, colors[1]);
  grad.addColorStop(1, colors[0]);
  c.fillStyle = grad;
  c.fill();
  c.clip();
  // Fixed grain stays on the terrain as the bucket cuts into it.
  for (let i = 1; i < 180; i++) {
    const x = start + grain(i * 3) * l.pileW,
      y = -78 + grain(i * 3 + 1) * 102;
    const r = site === 'canyon' ? 1.6 + (i % 5) * 0.75 : 0.7 + (i % 4) * 0.4;
    ellipse(c, x, y, r * 1.4, r, i % 3 ? colors[1] : colors[i % 2 ? 0 : 2]);
  }
  c.restore();
}

function cone(c: Ctx, x: number, y: number, scale: number) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  shadow(c, 2, 1, 21, 4);
  poly(c, [-17, 0, -14, -5, 13, -5, 17, -1, 15, 2, -15, 2], '#835232');
  poly(c, [-12, -3, -3, -32, 2, -32, 11, -3], '#db622d');
  poly(c, [-7.8, -16, -5.8, -23, 4.8, -23, 7, -16], cream);
  line(c, -2, -29, -8, -7, 'rgba(255,235,153,.5)', 1.4);
  c.restore();
}

function flag(c: Ctx, x: number, y: number) {
  line(c, x, y + 1, x, y - 25, ink, 2);
  poly(c, [x + 1, y - 25, x + 23, y - 21, x + 1, y - 14], '#df5637');
}
function canyonPebbles(c: Ctx, l: Layout) {
  c.save();
  c.translate(l.viewportWidth * 0.735, l.viewportHeight * 0.953);
  const scale = clamp(Math.min(l.viewportWidth / 720, l.viewportHeight / 460), 0.62, 1.65);
  c.scale(scale, scale);
  shadow(c, -1, 0, 17, 3.2);
  poly(c, [-15, -1, -12, -8, -4, -12, 4, -11, 12, -5, 13, -1, 8, 1, -6, 2], '#996f55');
  poly(c, [-14, -2, -11, -7, -4, -11, 3, -10, 4, -7, -4, -5], '#d3a384');
  poly(c, [-4, -5, 4, -7, 11, -4, 12, -1, -2, 0], '#b98465');
  ellipse(c, -20, 2, 4.4, 2.4, '#af8065');
  ellipse(c, 17, 3, 2.5, 1.3, '#c39370');
  c.restore();
}
function reward(c: Ctx, l: Layout, site: SiteId, deliveries: number, reveal: number) {
  if (!deliveries) return;
  const step = Math.min(3, deliveries);
  c.save();
  c.translate(l.compact ? 60 : 65, l.compact ? -218 : -27);
  c.scale(reveal, reveal);
  shadow(c, 0, 1, 38, 6);
  if (site === 'pinewood') {
    poly(
      c,
      [
        -33, 0, -29, -24, -23, -24, -23, -18, -17, -18, -17, -24, -10, -24, -10, -17, 0, -17, 0, -24, 8, -24,
        8, -17, 16, -17, 16, -24, 26, -24, 31, 0,
      ],
      '#c98c43',
    );
    if (step > 1)
      poly(
        c,
        [
          -18, -14, -14, -45, -9, -45, -9, -39, -3, -39, -3, -45, 3, -45, 3, -39, 8, -39, 8, -45, 14, -45, 17,
          -14,
        ],
        '#eeaf59',
      );
    ellipse(c, -1, 0, 6, 12, '#a66f36');
    if (step === 3) flag(c, 0, -43);
  } else if (site === 'canyon') {
    for (let i = 0; i < step; i++) {
      const w = 36 - i * 7,
        y = -i * 13;
      poly(
        c,
        [-w, y, -w + 4, y - 10, -5, y - 17, w - 5, y - 13, w, y - 3, w - 3, y],
        ['#94684d', '#c18c70', '#e3ad81'][i],
      );
    }
    if (step === 3) flag(c, 0, -40);
  } else if (site === 'cove') {
    poly(c, [-20, 0, -15, -24, 14, -24, 20, 0], '#e9dfbc');
    if (step > 1) poly(c, [-15, -24, -10, -44, 10, -44, 14, -24], '#be6047');
    if (step === 3) {
      poly(c, [-11, -44, -10, -58, 10, -58, 11, -44], '#526a67');
      ellipse(c, 0, -51, 5, 6, '#ffe096');
      poly(c, [-16, -59, 0, -68, 16, -59], '#b95342');
    }
  } else {
    ellipse(c, 0, -12, 22, 17, '#e4f2ee');
    if (step > 1) {
      ellipse(c, 0, -32, 15, 14, '#f1f8f2');
      line(c, -13, -30, -29, -40, '#745647', 3);
      line(c, 13, -30, 28, -42, '#745647', 3);
    }
    if (step === 3) {
      ellipse(c, 0, -50, 13, 12, '#fcfbec');
      ellipse(c, -4, -53, 1.8, 1.8, ink);
      ellipse(c, 4, -53, 1.8, 1.8, ink);
      poly(c, [0, -50, 13, -48, 0, -46], '#e08137');
      line(c, -10, -40, 9, -40, '#d75236', 4);
    }
  }
  c.restore();
}

function truck(
  c: Ctx,
  l: Pick<Layout, 'truckX' | 'truckW' | 'truckBase'>,
  images: Vehicles,
  load: number,
  travel: number,
  bounce: number,
  colors: Colors,
  cleaning: Cleaning,
  wash?: WashDrawing,
) {
  const body = images.truck;
  const x = l.truckX + travel,
    w = l.truckW,
    h = w * truckHeightRatio,
    top = l.truckBase - h + bounce;
  shadow(c, x + w * 0.51, l.truckBase, w * 0.54, 6);
  for (let i = 0; i < load; i++) {
    const cx = x + w * (0.17 + 0.165 * i),
      rim = top + h * 0.215;
    const spread = w * 0.145,
      peak = w * (0.07 + 0.011 * load);
    c.beginPath();
    c.moveTo(cx - spread, rim + 7);
    c.quadraticCurveTo(cx - spread * 0.68, rim - 1, cx - spread * 0.26, rim - peak * 0.76);
    c.quadraticCurveTo(cx - spread * 0.04, rim - peak * 1.14, cx + spread * 0.23, rim - peak * 0.8);
    c.quadraticCurveTo(cx + spread * 0.61, rim - peak * 0.39, cx + spread, rim + 5);
    c.closePath();
    const shade = c.createLinearGradient(0, rim - peak, 0, rim + 4);
    shade.addColorStop(0, colors[2]);
    shade.addColorStop(0.55, colors[1]);
    shade.addColorStop(1, colors[0]);
    c.fillStyle = shade;
    c.fill();
    c.strokeStyle = colors[0];
    c.lineWidth = 1.1;
    c.stroke();
    for (let j = 0; j < 11; j++) {
      const px = cx + (grain(j * 3) - 0.5) * spread * 0.94,
        py = rim - (0.16 + grain(j * 3 + 1) * 0.46) * peak;
      ellipse(c, px, py, 1.3, 0.85, colors[j % 2 ? 2 : 0]);
    }
  }
  if (body.naturalWidth) {
    const clay = coating(images.truckMud, 'truck', cleaning);
    recordWashSurface(c, 'truck', x, top, w, h, wash);
    type Rect = [x: number, y: number, width: number, height: number];
    function panel(source: Rect, destination: Rect) {
      c.drawImage(body, ...source, ...destination);
      if (clay) c.drawImage(clay, ...source, ...destination);
    }
    // The suspension compresses above the axles when a bucketful hits the bed.
    const seam = 0.6,
      sw = body.naturalWidth,
      sh = body.naturalHeight;
    panel([0, 0, sw, sh * seam], [x, top, w, h * seam - bounce]);
    panel([0, sh * seam, sw, sh * (1 - seam)], [x, l.truckBase - h * (1 - seam), w, h * (1 - seam)]);
    if (travel > 0.1) {
      for (const [u, v] of [
        [0.165, 0.782],
        [0.389, 0.782],
        [0.783, 0.78],
      ]) {
        const radius = w * 0.072,
          diameter = sw * 0.144;
        c.save();
        c.translate(x + w * u, l.truckBase - h + h * v);
        c.beginPath();
        c.arc(0, 0, radius, 0, Math.PI * 2);
        c.clip();
        c.rotate(travel / (w * 0.09));
        panel(
          [sw * u - diameter / 2, sh * v - diameter / 2, diameter, diameter],
          [-radius, -radius, 2 * radius, 2 * radius],
        );
        c.restore();
      }
    }
  }
}

type Pose = Point & { angle: number };
function mixPose(a: Pose, b: Pose, t: number): Pose {
  const s = ease(t);
  return { x: interp(a.x, b.x, s), y: interp(a.y, b.y, s), angle: interp(a.angle, b.angle, s) };
}
function poses(l: Layout, yard: Yard) {
  const short = l.compact,
    x = l.pileX + (yard.spot - 0.5) * l.pileW * 0.87;
  const ready: Pose = { x: l.pivot.x + (short ? 112 : 145), y: short ? -102 : -115, angle: -0.07 };
  const full: Pose = { x: l.pivot.x + (short ? 121 : 166), y: short ? -143 : -158, angle: 0.55 };
  const down: Pose = { x: x + 27, y: surface(l, yard, x, 0) - 20, angle: -0.29 };
  const tuck: Pose = { x: x + 10, y: down.y + 3, angle: 0.54 };
  const tip: Pose = {
    x: l.truckX + l.truckW * (0.12 + yard.load * 0.085),
    y: l.truckBase - l.truckW * 0.37 - (short ? 54 : 67),
    angle: 0.55,
  };
  const open = { ...tip, angle: -1.32 };
  const p =
    yard.phase === 'scooping' || yard.phase === 'tipping' || yard.phase === 'piling'
      ? yard.elapsed / duration[yard.phase]
      : 0;
  let pose = ready;
  if (yard.phase === 'holding') pose = full;
  if (yard.phase === 'scooping') {
    pose =
      p < 0.43
        ? mixPose(ready, down, p / 0.43)
        : p < 0.63
          ? mixPose(down, tuck, (p - 0.43) / 0.2)
          : mixPose(tuck, full, (p - 0.63) / 0.37);
  } else if (yard.phase === 'tipping') {
    pose =
      p < 0.43
        ? mixPose(full, tip, p / 0.43)
        : p < 0.62
          ? mixPose(tip, open, (p - 0.43) / 0.19)
          : p < 0.75
            ? open
            : mixPose(open, ready, (p - 0.75) / 0.25);
  }
  if (yard.phase === 'piling') {
    const dest = l.pileX + (yard.dropSpot - 0.5) * l.pileW;
    const overPile = { x: dest - 12, y: surface(l, yard, dest, 0) - 66, angle: 0.5 };
    const pouring = { ...overPile, angle: -1.25 };
    pose =
      p < 0.35
        ? mixPose(full, overPile, p / 0.35)
        : p < 0.62
          ? mixPose(overPile, pouring, (p - 0.35) / 0.27)
          : p < 0.76
            ? pouring
            : mixPose(pouring, ready, (p - 0.76) / 0.24);
  }
  return { pose, p };
}

type ArmCoat = { images: Vehicles; cleaning: Cleaning; wash?: WashDrawing };

function armLink(c: Ctx, a: Point, b: Point, width: number, boom: boolean, paint: Paint, coat?: ArmCoat) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  c.save();
  c.translate(a.x, a.y);
  c.rotate(Math.atan2(b.y - a.y, b.x - a.x));
  // A dogleg, tapered box section and a telescoping ram give the arm its silhouette.
  const bend = boom ? -width * 1.15 : width * 0.24;
  line(c, len * 0.1, 0, len * 0.11, width * 0.76, paint.shade, width * 0.42);
  line(c, len * 0.84, 0, len * 0.88, width * 0.64, '#916e36', width * 0.36);
  line(c, len * 0.11, width * 0.76, len * 0.88, width * 0.64, '#494c43', width * 0.29);
  line(c, len * 0.44, width * 0.71, len * 0.87, width * 0.64, '#dbd8bb', width * 0.17);
  line(c, len * 0.11, width * 0.76, len * 0.46, width * 0.71, paint.shade, width * 0.41);
  const pts = [
    0,
    -width * 0.52,
    len * 0.4,
    bend - width * 0.55,
    len - 1,
    -width * 0.36,
    len + 5,
    0,
    len - 1,
    width * 0.41,
    len * 0.4,
    bend + width * 0.5,
    0,
    width * 0.55,
  ];
  poly(c, pts, paint.shade);
  c.save();
  c.translate(0, -2);
  poly(c, pts, paint.color);
  c.restore();
  line(c, len * 0.05, -width * 0.39, len * 0.4, bend - width * 0.42, paint.shine, 2.3);
  line(c, len * 0.4, bend - width * 0.42, len * 0.94, -width * 0.28, paint.shine, 2.3);
  line(c, len * 0.45, bend + width * 0.31, len * 0.9, width * 0.22, paint.shade, 2);
  c.beginPath();
  c.moveTo(len * 0.08, -width * 0.49);
  c.quadraticCurveTo(len * 0.35, bend - width * 1.14, len * 0.61, bend - width * 0.55);
  c.strokeStyle = ink;
  c.lineWidth = 2.3;
  c.stroke();
  for (let i = 0; i < 13; i++) {
    const u = 0.2 + ((i * 0.173) % 0.65),
      ridge = u < 0.4 ? (bend * u) / 0.4 : (bend * (1 - u)) / 0.6;
    ellipse(c, len * u, ridge + ((i % 3) - 1) * width * 0.19, 1.25, 0.65, paint.shade);
  }
  bolt(c, len * 0.11, width * 0.76, width * 0.16);
  bolt(c, len * 0.88, width * 0.64, width * 0.14);
  if (coat) {
    paintMud(
      c,
      boom ? coat.images.boomMud : coat.images.stickMud,
      boom ? 'boom' : 'stick',
      coat.cleaning,
      0,
      width * (boom ? -1.9 : -0.72),
      len,
      width * (boom ? 2.85 : 1.62),
      coat.wash,
    );
  }
  c.restore();
}

function excavatorArm(
  c: Ctx,
  l: Pick<Layout, 'pivot' | 'boom' | 'stick' | 'compact'>,
  pose: Pose,
  filled: boolean,
  colors: Colors,
  paint: Paint,
  coat?: ArmCoat,
) {
  const a = l.pivot,
    dx = pose.x - a.x,
    dy = pose.y - a.y;
  const reach = clamp(Math.hypot(dx, dy), Math.abs(l.boom - l.stick) + 0.01, l.boom + l.stick - 0.01);
  const angle = Math.atan2(dy, dx);
  const shoulder =
    angle -
    Math.acos(clamp((l.boom * l.boom + reach * reach - l.stick * l.stick) / (2 * l.boom * reach), -1, 1));
  const elbow = { x: a.x + Math.cos(shoulder) * l.boom, y: a.y + Math.sin(shoulder) * l.boom };
  const wrist = { x: a.x + Math.cos(angle) * reach, y: a.y + Math.sin(angle) * reach };
  armLink(c, a, elbow, l.compact ? 19 : 23, true, paint, coat);
  armLink(c, elbow, wrist, l.compact ? 15 : 18, false, paint, coat);
  bolt(c, elbow.x, elbow.y, l.compact ? 10 : 12);
  bolt(c, a.x, a.y, l.compact ? 10 : 12);
  c.save();
  c.translate(wrist.x, wrist.y);
  c.rotate(pose.angle);
  const size = l.compact ? 0.83 : 1;
  c.scale(size, size);
  if (filled) {
    c.beginPath();
    c.moveTo(-44, 28);
    c.quadraticCurveTo(-31, -3, -19, 4);
    c.quadraticCurveTo(-8, -5, 2, 11);
    c.lineTo(-2, 33);
    c.closePath();
    c.fillStyle = colors[1];
    c.fill();
    ellipse(c, -20, 8, 2, 1.3, colors[2]);
    ellipse(c, -29, 12, 2.4, 1.4, colors[0]);
  }
  c.beginPath();
  c.moveTo(-46, 24);
  c.quadraticCurveTo(-19, 35, -11, 6);
  c.lineTo(-7, -6);
  c.quadraticCurveTo(4, -11, 11, -1);
  c.quadraticCurveTo(25, 34, 4, 43);
  c.quadraticCurveTo(-26, 52, -46, 24);
  c.closePath();
  c.fillStyle = '#384447';
  c.fill();
  c.strokeStyle = '#293335';
  c.lineWidth = 2.6;
  c.stroke();
  c.beginPath();
  c.moveTo(-42, 26);
  c.quadraticCurveTo(-8, 45, -4, 8);
  c.strokeStyle = '#9b9d88';
  c.lineWidth = 3.4;
  c.stroke();
  poly(c, [-42, 25, -49, 19, -46, 29, -36, 35], '#515958');
  line(c, 9, 13, 6, 30, '#667470', 2.5);
  if (coat) paintMud(c, coat.images.bucketMud, 'bucket', coat.cleaning, -50, -9, 70, 58, coat.wash);
  bolt(c, 0, 0, 5.9);
  c.restore();
  return wrist;
}

function arrow(c: Ctx, x: number, y: number, bob: number) {
  c.save();
  c.translate(x, y + bob);
  ellipse(c, 0, 2, 15, 15, 'rgba(63,57,38,.22)');
  ellipse(c, 0, 0, 15, 15, '#fff6d8');
  ellipse(c, 0, 0, 11.5, 11.5, '#ffcf53');
  line(c, 0, -5, 0, 5, ink, 2.8);
  line(c, -5, 1, 0, 6, ink, 2.8);
  line(c, 5, 1, 0, 6, ink, 2.8);
  c.restore();
}

export function paintYard(
  c: Ctx,
  l: Layout,
  yard: Yard,
  site: SiteId,
  images: Vehicles,
  time: number,
  hornAge: number,
  reduced: boolean,
  paint: Paint,
  cleaning: Cleaning,
  aim?: Aim,
  whaleAge = Infinity,
  whaleCalls = 0,
) {
  c.save();
  if (site === 'canyon') canyonPebbles(c, l);
  const whale =
    site === 'cove'
      ? paintCove(
          c,
          l.viewportWidth,
          l.viewportHeight,
          l.compact,
          { x: l.left + l.pileX * l.scale, y: l.base + 8 * l.scale },
          yard,
          images.humpback,
          images.effects,
          time,
          Math.min(hornAge, whaleAge),
          hornAge < whaleAge ? 1 : whaleCalls,
          reduced,
        )
      : undefined;
  c.translate(l.left, l.base);
  c.scale(l.scale, l.scale);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const colors = sites[site].colors,
    { pose, p } = poses(l, yard);
  const departure =
    yard.phase === 'delivery'
      ? yard.elapsed / (yard.rescue === 'waiting' ? RESCUE_SWIM_MS : duration.delivery)
      : 0;
  const outside = l.width + l.left / l.scale - l.truckX + l.truckW;
  const travel = reduced
    ? 0
    : departure < 0.47
      ? ease(departure / 0.47) * outside
      : (1 - ease((departure - 0.58) / 0.42)) * outside;
  const returning = departure > 0.5;
  const adding = yard.phase === 'tipping' && p > 0.67;
  const load = returning ? 0 : yard.load + Number(adding);
  const celebrating = departure > 0.43 && yard.deliveries < 3;
  const completed = yard.deliveries + Number(celebrating);
  const reveal = celebrating ? 0.84 + 0.16 * ease((departure - 0.43) / 0.14) : 1;
  if (yard.rescue !== 'waiting') reward(c, l, site, completed, reveal);
  if (celebrating && !reduced && yard.rescue !== 'waiting') {
    const originX = l.compact ? 60 : 65,
      originY = (l.compact ? -218 : -27) - (completed * 12 + 15);
    const pulse = Math.sin(Math.PI * clamp((departure - 0.43) / 0.54, 0, 1));
    c.save();
    c.globalAlpha = pulse;
    for (let i = 0; i < 5; i++) {
      const angle = -Math.PI * (0.13 + i * 0.185);
      const dx = Math.cos(angle),
        dy = Math.sin(angle),
        r = 28 + 9 * pulse;
      line(c, originX + dx * r, originY + dy * r, originX + dx * (r + 7), originY + dy * (r + 7), cream, 3.4);
    }
    c.restore();
  }
  cone(c, l.compact ? 10 : 53, -8, l.compact ? 0.61 : 0.88);
  cone(c, l.compact ? 425 : 952, -8, l.compact ? 0.71 : 0.9);
  const impact = yard.phase === 'tipping' && p > 0.62 ? (p - 0.62) / 0.38 : 0;
  truck(
    c,
    l,
    images,
    load,
    travel,
    reduced
      ? 0
      : Math.sin(departure * 75) * Math.sin(departure * Math.PI) * 2.1 +
          Math.sin(impact * Math.PI * 3) * Math.exp(-impact * 3) * 8,
    colors,
    cleaning,
  );
  const cutting = yard.phase === 'scooping' ? ease((p - 0.4) / 0.24) : 0;
  const piling = yard.phase === 'piling' ? ease((p - 0.53) / 0.23) : 0;
  mound(c, l, yard, site, cutting, piling);
  shadow(c, l.bodyX + l.bodyW * 0.52, -1, l.bodyW * 0.55, 9);
  if (!reduced && site !== 'snow') {
    const cutX = l.pileX + (yard.spot - 0.5) * l.pileW;
    if (yard.phase === 'scooping')
      paintEffect(
        c,
        images.effects,
        'sand',
        (p - 0.42) / 0.38,
        cutX,
        surface(l, yard, cutX, cutting) + 4,
        l.pileW * 0.49,
      );
    if (impact)
      paintEffect(
        c,
        images.effects,
        'sand',
        impact,
        l.truckX + l.truckW * (0.15 + yard.load * 0.1),
        l.truckBase - l.truckW * 0.36,
        l.truckW * 0.26,
      );
    if (departure > 0 && departure < 0.44)
      paintEffect(
        c,
        images.effects,
        'sand',
        departure / 0.44,
        l.truckX + travel + 9,
        l.truckBase + 4,
        l.truckW * 0.36,
      );
  }
  const rock =
    !reduced && yard.phase === 'scooping' ? Math.sin(p * Math.PI * 4) * Math.sin(p * Math.PI) * 2.1 : 0;
  const jiggle =
    rock + (hornAge < 420 && !reduced ? Math.sin(hornAge * 0.04) * (1 - hornAge / 420) * 1.8 : 0);
  coatedDigger(c, images, paint, cleaning, l.bodyX, jiggle, l.bodyW);
  const filled =
    yard.phase === 'holding' ||
    (yard.phase === 'scooping' && p > 0.53) ||
    ((yard.phase === 'tipping' || yard.phase === 'piling') && p < 0.58);
  const wrist = excavatorArm(c, l, pose, filled, colors, paint, { images, cleaning });
  if ((yard.phase === 'tipping' || yard.phase === 'piling') && p > 0.5 && p < 0.75) {
    const land =
      yard.phase === 'piling'
        ? surface(l, yard, l.pileX + (yard.dropSpot - 0.5) * l.pileW, 0, piling)
        : l.truckBase - l.truckW * 0.36;
    for (let i = 0; i < 18; i++) {
      const t = clamp((p - 0.51) * 5.5 - (i % 6) * 0.065, 0, 1);
      const x = wrist.x + 18 + ((i % 5) - 2) * (1 + 4 * t),
        y = wrist.y + 23 + t * t * (land - wrist.y - 22);
      ellipse(c, x, y, 2 + (i % 3), 2 + (i % 2), colors[i % 3]);
    }
  }
  const flight = !reduced && hornAge < 2100 ? hornAge / 2100 : 0;
  const arc = Math.sin(flight * Math.PI);
  const birdSize = 34 + arc * 16;
  const birdClip = flight > 0.018 && flight < 0.97 ? 'greet' : 'idle';
  const birdFrame = reduced
    ? clipFor('robin', hornAge < 700 ? 'greet' : 'idle').still
    : frameAt(clipFor('robin', birdClip), birdClip === 'greet' ? hornAge : time);
  const birdX = l.bodyX + l.bodyW * 0.35 + arc * 76;
  c.save();
  c.translate(birdX, -l.bodyW * 0.75 + jiggle - arc * 66 + Math.sin(flight * 8 * Math.PI) * arc * 3);
  if (flight > 0.54 && flight < 0.95) c.scale(-1, 1);
  drawFrame(c, images.robin, 'robin', birdFrame, -birdSize / 2, -birdSize, birdSize, birdSize);
  c.restore();
  if (hornAge < 620) {
    c.save();
    c.globalAlpha = 1 - hornAge / 620;
    const hx = l.bodyX + l.bodyW * 0.65,
      hy = -l.bodyW * 0.81;
    for (let i = 0; i < 3; i++) line(c, hx + i * 4, hy - i * 4, hx + 8 + i * 6, hy - 3 - i * 7, '#fff7ca', 3);
    c.restore();
  }
  if (aim && typeof aim.spot === 'number') {
    const x = l.pileX + (aim.spot - 0.5) * l.pileW,
      y = surface(l, yard, x, 0);
    c.setLineDash([4, 5]);
    c.strokeStyle = cream;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(wrist.x, wrist.y + 26);
    c.quadraticCurveTo(x, y - 48, x, y - 3);
    c.stroke();
    c.setLineDash([]);
    arrow(c, x, y - 12, 0);
  } else if (yard.phase === 'ready' || yard.phase === 'holding') {
    const isFull = yard.phase === 'holding';
    const hidden = buriedSpot(yard),
      spotX = l.pileX + ((hidden ?? 0.5) - 0.5) * l.pileW;
    if (!isFull && hidden !== undefined) {
      const y = surface(l, yard, spotX, 0) - 4;
      poly(
        c,
        [
          spotX,
          y - 13,
          spotX + 3,
          y - 3,
          spotX + 13,
          y,
          spotX + 3,
          y + 3,
          spotX,
          y + 12,
          spotX - 3,
          y + 3,
          spotX - 12,
          y,
          spotX - 3,
          y - 3,
        ],
        cream,
      );
    }
    arrow(
      c,
      isFull ? l.truckX + l.truckW * 0.38 : spotX,
      isFull ? l.truckBase - l.truckW * 0.38 - 25 : surface(l, yard, spotX, 0) - 29,
      reduced ? 0 : Math.sin(time / 460) * 2.5,
    );
  }
  c.restore();
  return whale;
}

function drawBody(c: Ctx, images: Vehicles, paint: Paint, x: number, y: number, w: number, h: number) {
  const sprite = images.paintSheet,
    column = paints.findIndex((p) => p.id === paint.id) - 1;
  if (column >= 0 && sprite.complete && sprite.naturalWidth) {
    const sw = sprite.naturalWidth / (paints.length - 1);
    c.drawImage(sprite, column * sw, 0, sw, sprite.naturalHeight, x, y, w, h);
  } else if (images.excavator.complete && images.excavator.naturalWidth)
    c.drawImage(images.excavator, x, y, w, h);
}

function coatedDigger(
  c: Ctx,
  images: Vehicles,
  paint: Paint,
  cleaning: Cleaning,
  x: number,
  base: number,
  w: number,
  wash?: WashDrawing,
) {
  const h = w * 0.835;
  drawBody(c, images, paint, x, base - h, w, h);
  paintMud(c, images.diggerMud, 'digger', cleaning, x, base - h, w, h, wash);
}

function washPad(c: Ctx, w: number, h: number, base: number, span: number, wet: boolean) {
  const left = (w - span) / 2;
  const far = base - Math.min(38, h * 0.1);
  const near = Math.min(h - 5, base + Math.min(61, h * 0.14));
  const inset = span * 0.09;
  const tone = c.createLinearGradient(0, far, 0, near);
  tone.addColorStop(0, '#9cb2a2eb');
  tone.addColorStop(1, '#c7d7bbf0');
  c.save();
  c.beginPath();
  c.moveTo(left + inset + 10, far);
  c.lineTo(left + span - inset - 10, far);
  c.quadraticCurveTo(left + span - inset, far, left + span - inset + 6, far + 7);
  c.lineTo(left + span, near - 10);
  c.quadraticCurveTo(left + span + 5, near, left + span - 10, near);
  c.lineTo(left + 10, near);
  c.quadraticCurveTo(left - 5, near, left, near - 10);
  c.lineTo(left + inset - 6, far + 7);
  c.quadraticCurveTo(left + inset, far, left + inset + 10, far);
  c.closePath();
  c.fillStyle = tone;
  c.fill();
  c.strokeStyle = '#5c7767a8';
  c.lineWidth = Math.max(1.7, h * 0.007);
  c.stroke();
  c.clip();
  for (let i = 0; i < 145; i++) {
    const x = left + span * grain(i + 122),
      y = far + (near - far) * grain(i + 367);
    ellipse(c, x, y, 0.5 + grain(i) * 1.75, 0.34 + grain(i + 77) * 0.9, i % 4 ? '#eef2cf67' : '#54706336');
  }
  if (wet) {
    for (let i = 0; i < 3; i++) {
      const x = left + span * (0.25 + 0.24 * i),
        y = base + (near - base) * (0.46 + 0.12 * (i % 2));
      const radius = span * (0.075 + 0.032 * (i % 2));
      ellipse(c, x, y, radius, Math.min(8, h * 0.023), '#78b9b8a6');
      line(c, x - radius * 0.61, y, x + radius * 0.24, y, '#eaf3d9aa', 1.4);
    }
  }
  const drain = left + span * 0.81,
    foot = near - Math.min(9, (near - base) / 3);
  line(c, drain - span * 0.048, foot, drain + span * 0.048, foot, '#718b7bd9', Math.max(5, h * 0.017));
  for (let i = -3; i <= 3; i++) {
    const x = drain + i * span * 0.012;
    line(c, x - 1, foot - 1.5, x + 1, foot + 1.5, '#465f56', 1.4);
  }
  c.restore();
}

export function paintWash(
  c: Ctx,
  w: number,
  h: number,
  vehicle: Vehicle,
  yard: Yard,
  site: SiteId,
  images: Vehicles,
  paint: Paint,
  cleaning: Cleaning,
  wash: WashDrawing,
  rinsing: boolean,
) {
  const isDigger = vehicle === 'digger';
  const narrow = w / h < 1.25;
  const width = isDigger ? (narrow ? 345 : 478) : 283;
  const height = isDigger ? 215 : 151;
  const scale = Math.min((w * (narrow ? 0.9 : 0.88)) / width, (h * 0.87) / height);
  const base = (h + (height - 13) * scale) / 2;
  const span = Math.min(w * 0.96, Math.max(w * 0.6, (width + 36) * scale));
  washPad(c, w, h, base, span, rinsing || dirty(cleaning.suds, vehicle));

  c.save();
  c.translate((w - width * scale) / 2, base);
  c.scale(scale, scale);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const colors = sites[site].colors;
  if (isDigger) {
    const x = 5,
      bodyW = 245;
    shadow(c, x + bodyW * 0.52, -1, bodyW * 0.55, 9);
    coatedDigger(c, images, paint, cleaning, x, 0, bodyW, wash);
    const arm = {
      compact: false,
      pivot: { x: x + bodyW * 0.857, y: -bodyW * 0.4 },
      boom: narrow ? 114 : 150,
      stick: narrow ? 101 : 130,
    };
    const pose = { x: narrow ? 297 : 458, y: narrow ? -52 : -77, angle: narrow ? -0.07 : 0.25 };
    excavatorArm(c, arm, pose, yard.phase === 'holding', colors, paint, { images, cleaning, wash });
  } else {
    truck(c, { truckX: 0, truckW: width, truckBase: 0 }, images, yard.load, 0, 0, colors, cleaning, wash);
  }
  c.restore();
}

let sprites: Vehicles | undefined;
export function loadSprites(site?: SiteId): Vehicles {
  if (!sprites) {
    const load = (url: string) => {
      const image = new Image();
      image.src = url;
      return image;
    };
    sprites = {
      diggerMud: load(diggerMud),
      truckMud: load(truckMud),
      bucketMud: load(bucketMud),
      boomMud: load(boomMud),
      stickMud: load(stickMud),
      excavator: load(vehicleUrls.excavator),
      truck: load(vehicleUrls.truck),
      robin: load(vehicleUrls.robin),
      paintSheet: load(vehicleUrls.paintSheet),
      humpback: new Image(),
      effects: load(vehicleUrls.effects),
    };
  }
  if (site === 'cove' && !sprites.humpback.src) sprites.humpback.src = vehicleUrls.humpback;
  return sprites;
}
export function paintGarageDigger(c: Ctx, paint: Paint) {
  const img = loadSprites();
  const x = 25,
    y = 82,
    w = 184,
    h = 154;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  shadow(c, 120, 235, 100, 8);
  if (!img.excavator.naturalWidth) return;
  drawBody(c, img, paint, x, y, w, h);
  const l = {
    ...layout(1000, 510),
    compact: true,
    pivot: { x: x + w * 0.857, y: y + h * 0.52 },
    boom: 132,
    stick: 113,
  };
  excavatorArm(c, l, { x: 333, y: 133, angle: -0.05 }, false, sites.pinewood.colors, paint);
}
