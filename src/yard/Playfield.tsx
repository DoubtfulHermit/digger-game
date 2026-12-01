import { useEffect, useRef, type PointerEvent } from 'react';
import { paintYard, loadSprites, type Aim } from './art';
import { hitAt, layout, type Layout } from './layout';
import { advance, type Phase, type SiteId, sites, type Yard } from './game';
import { clipFor } from './animation';
import { whaleTouchOutline } from './whaleTouch';

import type { Paint } from './garage';
import type { Dirt, WashSurfaces } from './mud';
import { WashLayer } from './WashLayer';

interface Props {
  site: SiteId;
  paint: Paint;
  dirt: Dirt;
  washing: boolean;
  onWash: (next: Dirt) => void;
  yard: Yard;
  paused: boolean;
  onStep: (previous: Phase) => void;
  onDig: (spot?: number) => void;
  onHorn: () => void;
  hornSequence: number;
  onWhale: (animal: 'humpback' | 'snail', cue?: 'blow' | 'splash') => void;
}

export function Playfield({
  site,
  paint,
  dirt,
  washing,
  onWash,
  yard,
  paused,
  onStep,
  onDig,
  onHorn,
  hornSequence,
  onWhale,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null),
    geometry = useRef<Layout | undefined>(undefined);
  const currentDirt = useRef(dirt);
  const washSurfaces = useRef<WashSurfaces>({});
  const horn = useRef({ sequence: 0, at: -10000 });
  const sceneTime = useRef(0);
  const whaleAt = useRef(-10000);
  const whaleCalls = useRef(0);
  const whaleTarget = useRef<HTMLButtonElement>(null);
  const snailTarget = useRef<HTMLButtonElement>(null);
  const waterline = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const aim = useRef<Aim | undefined>(undefined);
  const hit = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return geometry.current && hitAt(geometry.current, event.clientX - rect.left, event.clientY - rect.top);
  };
  const cancelDrag = () => {
    drag.current = null;
    aim.current = undefined;
    canvas.current?.dispatchEvent(new Event('yard-action'));
  };

  useEffect(() => {
    currentDirt.current = dirt;
    canvas.current?.dispatchEvent(new Event('yard-action'));
  }, [dirt]);

  useEffect(() => {
    if (hornSequence !== horn.current.sequence)
      horn.current = { sequence: hornSequence, at: sceneTime.current };
  }, [hornSequence]);

  useEffect(() => {
    whaleCalls.current = 0;
    whaleAt.current = -Infinity;
  }, [site, yard.rescue]);

  useEffect(() => {
    const el = canvas.current,
      c = el?.getContext('2d');
    if (!el || !c) return;
    const art = loadSprites(site);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const whaleReactionMs =
      site === 'cove' ? Math.max(clipFor('humpback', 'greet').ms, clipFor('humpback', 'swim').ms) : 0;
    let frame = 0,
      timer = 0,
      last = 0,
      drawn = -100,
      idleTime = 0,
      w = 0,
      h = 0,
      dpr = 1;
    function draw() {
      if (!geometry.current || !c) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      const whale = paintYard(
        c,
        geometry.current,
        yard,
        site,
        art,
        sceneTime.current,
        sceneTime.current - horn.current.at,
        motion.matches,
        paint,
        currentDirt.current,
        washing ? undefined : aim.current,
        sceneTime.current - whaleAt.current,
        whaleCalls.current,
        washing ? { surfaces: washSurfaces.current, pixelRatio: dpr } : undefined,
      );
      if (whale && whaleTarget.current && snailTarget.current && waterline.current) {
        const { left, top, width, height, frame, snailX, snailY } = whale;
        const target = whaleTarget.current;
        const outline = whaleTouchOutline(art.humpback, frame);
        target.hidden = snailTarget.current.hidden = !outline;
        if (!outline) return;
        if (target.dataset.frame !== String(frame)) {
          target.dataset.frame = String(frame);
          target.style.clipPath = outline;
        }
        target.dataset.clip = whale.clip;
        const whaleRect = target.style,
          snailRect = snailTarget.current.style;
        whaleRect.left = left + 'px';
        whaleRect.top = top + 'px';
        whaleRect.width = width + 'px';
        whaleRect.height = height + 'px';
        waterline.current.style.height = whale.waterLine + 3 + 'px';
        const snailSize = Math.min(72, Math.max(48, width * 0.14));
        snailRect.left = Math.max(0, Math.min(w - snailSize, left + width * snailX - snailSize / 2)) + 'px';
        snailRect.top = Math.max(0, Math.min(h - snailSize, top + height * snailY - snailSize / 2)) + 'px';
        snailRect.width = snailRect.height = snailSize + 'px';
      }
    }
    function resize() {
      const rect = el!.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      if (!w || !h) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      el!.width = Math.round(w * dpr);
      el!.height = Math.round(h * dpr);
      geometry.current = layout(w, h, site);
      draw();
    }
    function animate(now: number) {
      if (document.hidden || paused) return;
      const delta = last ? Math.min(now - last, 120) : 0;
      last = now;
      sceneTime.current += delta;
      const previous = yard.phase;
      const changed = !washing && advance(yard, delta);
      if (changed) onStep(previous);
      const resting = washing || yard.phase === 'ready' || yard.phase === 'holding';
      const hornMs = Math.max(motion.matches ? 700 : 2150, whaleReactionMs);
      const responding =
        sceneTime.current - horn.current.at < hornMs || sceneTime.current - whaleAt.current < whaleReactionMs;
      if (now - drawn >= (resting ? 40 : 22) || changed || (motion.matches && resting && !responding)) {
        draw();
        drawn = now;
      }
      idleTime = resting ? idleTime + delta : 0;
      if (!resting || responding || idleTime < (motion.matches ? 0 : 1500))
        frame = requestAnimationFrame(animate);
      else if (!motion.matches)
        timer = window.setTimeout(() => {
          frame = requestAnimationFrame(animate);
        }, 90);
    }
    function wake() {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      last = 0;
      idleTime = 0;
      draw();
      if (!paused && !document.hidden) frame = requestAnimationFrame(animate);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    Object.values(art).forEach((img) => img.addEventListener('load', draw));
    document.addEventListener('visibilitychange', wake);
    motion.addEventListener('change', wake);
    el.addEventListener('yard-action', wake);
    resize();
    wake();
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      observer.disconnect();
      Object.values(art).forEach((img) => img.removeEventListener('load', draw));
      document.removeEventListener('visibilitychange', wake);
      motion.removeEventListener('change', wake);
      el.removeEventListener('yard-action', wake);
    };
  }, [yard, site, paint, washing, paused, onStep]);

  // A button or keyboard action also wakes a resting reduced-motion canvas.
  useEffect(() => {
    canvas.current?.dispatchEvent(new Event('yard-action'));
  }, [yard.phase, hornSequence]);

  return (
    <div
      className="yard-scenery"
      onClickCapture={(e) => {
        if (paused || yard.phase !== 'holding' || !e.detail || !geometry.current) return;
        if (e.target !== whaleTarget.current && e.target !== snailTarget.current) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (hitAt(geometry.current, e.clientX - rect.left, e.clientY - rect.top) === 'truck') {
          e.stopPropagation();
          onDig();
        }
      }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={
          site === 'cove'
            ? yard.rescue === 'free'
              ? 'A humpback and a sea snail swimming in the cove.'
              : 'A humpback and a sea snail on a sandbank beside the digger. Dig a channel to the sea.'
            : 'An excavator, a pile of ' + sites[site].material + ' and a dump truck at ' + sites[site].name
        }
        onPointerDown={(e) => {
          if (paused || !e.isPrimary || e.button !== 0 || drag.current) return;
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId || paused || (yard.phase !== 'ready' && yard.phase !== 'holding'))
            return;
          if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return;
          const started = !d.moved;
          d.moved = true;
          const target = hit(e);
          aim.current = typeof target === 'number' ? { spot: target } : undefined;
          if (started || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            canvas.current?.dispatchEvent(new Event('yard-action'));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const rect = e.currentTarget.getBoundingClientRect();
          cancelDrag();
          if (
            paused ||
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            return;
          const target = hit(e);
          if (target === 'cab' && !d.moved) onHorn();
          else onDig(typeof target === 'number' ? target : undefined);
        }}
        onPointerCancel={(e) => {
          if (drag.current?.id === e.pointerId) cancelDrag();
        }}
        onLostPointerCapture={(e) => {
          if (drag.current?.id === e.pointerId) cancelDrag();
        }}
      />
      {site === 'cove' && !washing && (
        <>
          <div className="whale-waterline" ref={waterline}>
            <button
              ref={whaleTarget}
              className="cove-animal-target whale-target"
              aria-label="Humpback whale"
              title="Humpback whale"
              onClick={() => {
                if (paused) return;
                if (sceneTime.current - whaleAt.current < 380) return;
                whaleAt.current = sceneTime.current;
                whaleCalls.current++;
                canvas.current?.dispatchEvent(new Event('yard-action'));
                onWhale(
                  'humpback',
                  yard.rescue === 'free' && whaleCalls.current % 2 === 0 ? 'splash' : 'blow',
                );
              }}
            />
          </div>
          <button
            ref={snailTarget}
            className="cove-animal-target"
            aria-label="Find the sea snail"
            title="Sea snail"
            onClick={() => {
              if (!paused) onWhale('snail');
            }}
          />
        </>
      )}
      {washing && !paused && <WashLayer dirt={dirt} surfaces={washSurfaces} onWash={onWash} />}
    </div>
  );
}
