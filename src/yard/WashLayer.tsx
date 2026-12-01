import { useEffect, useRef, type PointerEvent, type RefObject } from 'react';
import { firstMud, wipe, type Dirt, type Point, type WashSurfaces } from './mud';
import sponge from './assets/sponge.webp';

interface Props {
  dirt: Dirt;
  surfaces: RefObject<WashSurfaces>;
  onWash: (next: Dirt) => void;
}

type Bubble = Point & { age: number; size: number; drift: number };

export function WashLayer({ dirt, surfaces, onWash }: Props) {
  const button = useRef<HTMLButtonElement>(null),
    foam = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<{ id: number; last: Point } | null>(null);
  const current = useRef(dirt),
    bubbles = useRef<Bubble[]>([]);
  const animation = useRef(0),
    lastFoam = useRef(-1000);
  useEffect(() => {
    current.current = dirt;
  }, [dirt]);

  function drawBubbles(now: number) {
    const canvas = foam.current,
      c = canvas?.getContext('2d');
    if (!canvas || !c) return;
    const rect = canvas.getBoundingClientRect(),
      dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * dpr),
      h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, rect.width, rect.height);
    bubbles.current = bubbles.current.filter((b) => now - b.age < 550);
    for (const b of bubbles.current) {
      const t = Math.max(0, (now - b.age) / 550);
      const x = b.x + b.drift * t,
        y = b.y - 20 * t;
      c.globalAlpha = 1 - t;
      c.beginPath();
      c.arc(x, y, b.size * (1 - 0.3 * t), 0, 2 * Math.PI);
      c.fillStyle = '#d1f6eeee';
      c.fill();
      c.strokeStyle = '#72a9a2';
      c.lineWidth = 1.1;
      c.stroke();
      c.beginPath();
      c.arc(x - b.size * 0.24, y - b.size * 0.28, b.size * 0.24, 0, 2 * Math.PI);
      c.fillStyle = '#fffdf1';
      c.fill();
    }
    c.globalAlpha = 1;
    animation.current = bubbles.current.length ? requestAnimationFrame(drawBubbles) : 0;
  }
  useEffect(() => {
    const el = button.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    let frame = 0;
    const observer = new ResizeObserver(() => {
      const active = stroke.current;
      stroke.current = null;
      if (active && el.hasPointerCapture(active.id)) el.releasePointerCapture(active.id);
      delete el.dataset.scrubbing;
      bubbles.current = [];
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const at = firstMud(current.current, surfaces.current);
        if (at) moveSponge(at);
        else {
          el.style.removeProperty('--sponge-x');
          el.style.removeProperty('--sponge-y');
        }
      });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(animation.current);
    };
  }, [surfaces]);

  function moveSponge(at: Point) {
    const el = button.current;
    el?.style.setProperty('--sponge-x', at.x + 'px');
    el?.style.setProperty('--sponge-y', at.y + 'px');
  }
  function scrub(from: Point, at: Point) {
    const el = button.current;
    if (!el) return;
    moveSponge(at);
    const next = wipe(
      current.current,
      surfaces.current,
      from,
      at,
      Math.max(23, Math.min(37, el.clientWidth * 0.034)),
    );
    if (next === current.current) return;
    current.current = next;
    onWash(next);
    const now = performance.now();
    if (now - lastFoam.current < 35 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    lastFoam.current = now;
    for (let i = 0; i < 4; i++)
      bubbles.current.push({
        x: at.x + (Math.random() - 0.5) * 36,
        y: at.y + (Math.random() - 0.5) * 20,
        age: now,
        size: 2.5 + Math.random() * 5,
        drift: (Math.random() - 0.5) * 22,
      });
    if (!animation.current) animation.current = requestAnimationFrame(drawBubbles);
  }
  function local(e: PointerEvent<HTMLButtonElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function release(e: PointerEvent<HTMLButtonElement>) {
    if (stroke.current?.id !== e.pointerId) return;
    stroke.current = null;
    delete e.currentTarget.dataset.scrubbing;
  }
  return (
    <button
      type="button"
      ref={button}
      className="yard-wash-layer"
      aria-label="Scrub the muddy vehicles"
      aria-describedby="scrub-help"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || stroke.current) return;
        const at = local(e);
        stroke.current = { id: e.pointerId, last: at };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.dataset.scrubbing = 'true';
        scrub(at, at);
      }}
      onPointerMove={(e) => {
        if (!e.isPrimary) return;
        const at = local(e),
          s = stroke.current;
        if (s?.id === e.pointerId) {
          scrub(s.last, at);
          s.last = at;
        } else if (!s && e.pointerType === 'mouse') moveSponge(at);
      }}
      onPointerUp={(e) => {
        const s = stroke.current;
        if (s?.id === e.pointerId) scrub(s.last, local(e));
        release(e);
      }}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onClick={(e) => {
        if (e.detail !== 0) return;
        const at = firstMud(current.current, surfaces.current);
        if (at) scrub(at, at);
      }}
    >
      <span className="visually-hidden" id="scrub-help">
        Swipe across the mud, or press Space or Enter to wipe a patch.
      </span>
      <canvas aria-hidden="true" className="wash-foam" ref={foam} />
      <img src={sponge} className="working-sponge" alt="" draggable={false} />
    </button>
  );
}
