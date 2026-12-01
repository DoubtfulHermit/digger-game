import { clamp, type SiteId } from './game';

export function layout(w: number, h: number, site?: SiteId) {
  const compact = w / h < 1.23;
  const cove = site === 'cove';
  const width = compact ? 435 : 1000;
  // Leave the upper shore for the whale and the lower clearing for the land animals.
  const stageHeight = cove ? (compact ? 665 : 495) : compact ? 480 : 421;
  const scale = Math.min(w / width, h / stageHeight);
  const bodyX = compact ? 10 : 110,
    bodyW = compact ? 205 : 245;
  const truckX = compact ? 211 : 647,
    truckW = compact ? 210 : 283;
  const truckBase = cove ? (compact ? -67 : 0) : compact ? -172 : -16;
  const pileX = compact ? 335 : 519,
    pileW = compact ? 149 : 199;
  return {
    viewportWidth: w,
    viewportHeight: h,
    scale,
    left: (w - width * scale) / 2,
    base: h * (cove ? 0.91 : 0.755),
    width,
    compact,
    bodyX,
    bodyW,
    truckX,
    truckW,
    truckBase,
    pileX,
    pileW,
    pivot: { x: bodyX + bodyW * 0.857, y: -bodyW * 0.4 },
    boom: compact ? 149 : 208,
    stick: compact ? 131 : 169,
  };
}
export type Layout = ReturnType<typeof layout>;

export const truckHeightRatio = 0.47;

export function hitAt(scene: Layout, x: number, y: number): 'cab' | 'truck' | number | undefined {
  const px = (x - scene.left) / scene.scale,
    py = (y - scene.base) / scene.scale;
  const u = (px - scene.truckX) / scene.truckW;
  const v = 1 + (py - scene.truckBase) / (scene.truckW * truckHeightRatio);
  // The truck is behind the pile on a narrow field. Its bed and cab still take a load.
  if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
    const bed = u <= 0.68 && v >= 0.16 && v <= 0.76;
    const cab = u >= 0.66 && u <= 0.87 && v <= 0.76;
    const chassis = v >= 0.33 && v <= 0.76;
    const wheel =
      v > 0.7 &&
      [0.165, 0.385, 0.783].some((axle) => ((u - axle) / 0.098) ** 2 + ((v - 0.78) / 0.23) ** 2 <= 1);
    if (bed || cab || chassis || wheel) return 'truck';
  }
  if (px > scene.bodyX - 10 && px < scene.bodyX + scene.bodyW * 0.77 && py > -scene.bodyW * 0.86 && py < 5)
    return 'cab';
  if (
    px >= scene.pileX - scene.pileW * 0.68 &&
    px <= scene.pileX + scene.pileW * 0.68 &&
    py > -112 &&
    py < 88
  ) {
    return clamp((px - scene.pileX) / scene.pileW + 0.5, 0, 1);
  }
  return undefined;
}
