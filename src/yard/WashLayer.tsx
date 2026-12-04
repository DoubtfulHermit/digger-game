import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from 'react';
import {
  firstMud,
  lastPatch,
  washStroke,
  type Cleaning,
  type Point,
  type WashSurfaces,
  type WashTool,
} from './mud';
import sponge from './assets/sponge.webp';
import hose from './assets/hose-nozzle.webp';

export const washTools = { sponge, hose };

interface Props {
  cleaning: Cleaning;
  finished: boolean;
  tool: WashTool;
  surfaces: RefObject<WashSurfaces>;
  onStroke: (next: Cleaning, changed: boolean) => void;
}

type Particle = Point & { age: number; size: number; dx: number; dy: number };

function nozzleAt(at: Point, w: number, h: number) {
  const offsetX = Math.min(56, w * 0.145);
  const side = at.x < w - offsetX - 70 ? 1 : -1;
  const offsetY = Math.min(31, h * 0.13) * (at.y < h - 48 ? 1 : -1);
  return { x: at.x + side * offsetX, y: at.y + offsetY, side, angle: Math.atan2(offsetY, offsetX) };
}

function drawStream(c: CanvasRenderingContext2D, a: Point, b: Point, phase: number) {
  c.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    const spread = i * 6 + Math.sin(phase + i) * 2.5;
    c.beginPath();
    c.moveTo(a.x, a.y + i * 0.8);
    c.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 - 5, b.x - i * 3, b.y + spread);
    c.strokeStyle = i % 2 ? '#f0f9f2d9' : '#6dc9e7c7';
    c.lineWidth = i === 0 ? 3.5 : 1.65;
    c.stroke();
  }
}

export function WashLayer({ cleaning, finished, tool, surfaces, onStroke }: Props) {
  const button = useRef<HTMLButtonElement>(null);
  const sprayCanvas = useRef<HTMLCanvasElement>(null);
  const spot = useRef<HTMLSpanElement>(null);
  const stroke = useRef<{ id: number; last: Point } | null>(null);
  const current = useRef(cleaning);
  const particles = useRef<Particle[]>([]);
  const animation = useRef(0);
  const lastBurst = useRef(-1000);
  const reduced = useRef(false);
  const worked = useRef(false);
  const hoseActive = tool === 'hose';
  const layer = () => (hoseActive ? current.current.suds : current.current.dirt);

  useLayoutEffect(() => {
    current.current = cleaning;
    showLastPatch();
  }, [cleaning]);

  useLayoutEffect(() => {
    const el = button.current;
    if (!finished || !worked.current || !el) return;
    el.style.setProperty('--clean-x', el.style.getPropertyValue('--wash-x'));
    el.style.setProperty('--clean-y', el.style.getPropertyValue('--wash-y'));
    el.dataset.cleaned = 'true';
  }, [finished]);

  function showLastPatch() {
    const marker = spot.current;
    if (!marker) return;
    const patch = lastPatch(layer(), surfaces.current);
    marker.hidden = !patch;
    if (patch) {
      marker.style.left = patch.x + 'px';
      marker.style.top = patch.y + 'px';
    }
  }

  function drawEffect(now: number) {
    animation.current = 0;
    const canvas = sprayCanvas.current,
      c = canvas?.getContext('2d');
    if (!canvas || !c) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelW = Math.round(w * dpr),
      pixelH = Math.round(h * dpr);
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const at = stroke.current?.last;
    if (hoseActive && at) drawStream(c, nozzleAt(at, w, h), at, reduced.current ? 0 : now / 38);
    const life = hoseActive ? 355 : 520;
    particles.current = particles.current.filter((p) => now - p.age < life);
    for (const p of particles.current) {
      const t = Math.max(0, (now - p.age) / life);
      const x = p.x + p.dx * t;
      const y = p.y + p.dy * t + (hoseActive ? 40 * t * t : 0);
      c.globalAlpha = 1 - t;
      c.beginPath();
      c.ellipse(x, y, p.size * (1 - 0.3 * t), p.size * (hoseActive ? 0.72 : 1), 0, 0, 2 * Math.PI);
      c.fillStyle = hoseActive ? '#a1deec' : '#d9f9ee';
      c.fill();
      c.strokeStyle = hoseActive ? '#eafcff' : '#78ad9d';
      c.lineWidth = 1.1;
      c.stroke();
      c.beginPath();
      c.arc(x - p.size * 0.24, y - p.size * 0.27, p.size * 0.23, 0, 2 * Math.PI);
      c.fillStyle = '#fffdf1';
      c.fill();
    }
    c.globalAlpha = 1;
    if (!reduced.current && (particles.current.length || (hoseActive && at))) queueEffect();
  }

  function queueEffect() {
    if (!animation.current) animation.current = requestAnimationFrame(drawEffect);
  }

  function moveTool(at: Point) {
    const el = button.current;
    if (!el) return;
    const n = hoseActive ? nozzleAt(at, el.clientWidth, el.clientHeight) : undefined;
    el.style.setProperty('--wash-x', at.x + 'px');
    el.style.setProperty('--wash-y', at.y + 'px');
    el.style.setProperty('--tool-x', (n?.x ?? at.x) + 'px');
    el.style.setProperty('--tool-y', (n?.y ?? at.y) + 'px');
    if (n) {
      el.style.setProperty('--nozzle-side', String(n.side));
      el.style.setProperty('--nozzle-angle', n.angle + 'rad');
    }
  }

  useLayoutEffect(() => {
    const el = button.current;
    if (!el) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => {
      reduced.current = motion.matches;
      if (motion.matches) particles.current = [];
      queueEffect();
    };
    syncMotion();
    motion.addEventListener('change', syncMotion);
    // Keep the scrub from starting a browser gesture that can swallow the next tool tap.
    const keepSwipe = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    el.addEventListener('touchstart', keepSwipe, { passive: false });
    el.focus({ preventScroll: true });
    let frame = 0;
    let width = el.clientWidth,
      height = el.clientHeight;
    const observer = new ResizeObserver(() => {
      const resized = width !== el.clientWidth || height !== el.clientHeight;
      width = el.clientWidth;
      height = el.clientHeight;
      const active = stroke.current;
      if (resized) {
        stroke.current = null;
        if (active && el.hasPointerCapture(active.id)) el.releasePointerCapture(active.id);
        delete el.dataset.scrubbing;
        particles.current = [];
        queueEffect();
      }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!stroke.current)
          moveTool(firstMud(layer(), surfaces.current) ?? { x: width * 0.66, y: height * 0.74 });
        showLastPatch();
      });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', syncMotion);
      el.removeEventListener('touchstart', keepSwipe);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(animation.current);
      animation.current = 0;
    };
  }, [surfaces, tool]);

  function sweep(from: Point, at: Point) {
    const el = button.current;
    if (!el) return;
    moveTool(at);
    const radius = Math.max(27, Math.min(52, el.clientWidth * 0.048)) * (hoseActive ? 1.42 : 1);
    const next = washStroke(current.current, tool, surfaces.current, from, at, radius);
    const changed = next !== current.current;
    if (changed) worked.current = true;
    current.current = next;
    if (changed || hoseActive) onStroke(next, changed);
    const now = performance.now();
    if (!reduced.current && (changed || hoseActive) && now - lastBurst.current >= 33) {
      lastBurst.current = now;
      for (let i = 0; i < (hoseActive ? 7 : 5); i++) {
        particles.current.push({
          x: at.x + (Math.random() - 0.5) * 35,
          y: at.y + (Math.random() - 0.5) * 20,
          age: now,
          size: (hoseActive ? 1.3 : 2.6) + Math.random() * 5,
          dx: (Math.random() - 0.5) * (hoseActive ? 79 : 30),
          dy: -(hoseActive ? 46 : 24) * (0.36 + Math.random()),
        });
      }
    }
    if (hoseActive || particles.current.length) queueEffect();
  }

  function local(e: PointerEvent<HTMLButtonElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(r.width, e.clientX - r.left)),
      y: Math.max(0, Math.min(r.height, e.clientY - r.top)),
    };
  }

  function release(e: PointerEvent<HTMLButtonElement>) {
    if (stroke.current?.id !== e.pointerId) return;
    stroke.current = null;
    delete e.currentTarget.dataset.scrubbing;
    if (hoseActive) queueEffect();
  }

  return (
    <button
      type="button"
      ref={button}
      className="yard-wash-layer"
      data-tool={tool}
      aria-label={hoseActive ? 'Rinse the vehicle' : 'Scrub the muddy vehicle'}
      aria-describedby="scrub-help"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || stroke.current) return;
        const at = local(e);
        stroke.current = { id: e.pointerId, last: at };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.dataset.scrubbing = 'true';
        sweep(at, at);
      }}
      onPointerMove={(e) => {
        if (!e.isPrimary) return;
        const at = local(e),
          active = stroke.current;
        if (active?.id === e.pointerId) {
          const previous = active.last;
          active.last = at;
          sweep(previous, at);
        } else if (!active && e.pointerType === 'mouse') moveTool(at);
      }}
      onPointerUp={(e) => {
        const active = stroke.current;
        if (active?.id === e.pointerId) sweep(active.last, local(e));
        release(e);
      }}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onClick={(e) => {
        if (e.detail !== 0) return;
        const at = firstMud(layer(), surfaces.current);
        if (at) sweep(at, at);
      }}
    >
      <span className="visually-hidden" id="scrub-help">
        Swipe or tap the vehicle. Press Space or Enter to clean a patch with the keyboard.
      </span>
      <canvas aria-hidden="true" className="wash-spray" ref={sprayCanvas} />
      <span className="wash-spot" aria-hidden="true" ref={spot} hidden />
      <span className="wash-glint" aria-hidden="true" />
      <img src={washTools[tool]} className="working-tool" alt="" draggable={false} />
    </button>
  );
}
