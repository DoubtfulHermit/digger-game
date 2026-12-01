import { useEffect, useRef } from 'react';
import { clipFor, frameAt, framePosition, poster, type ClipName, type Species } from './animation';

export function AnimalSprite({
  id,
  signal = 0,
  paused = false,
  moves = false,
}: {
  id: Species;
  signal?: number;
  paused?: boolean;
  moves?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const clock = useRef({
    time: 0,
    reaction: Infinity,
    signal,
    clip: 'greet' as ClipName,
    from: 0,
    to: 0,
    offset: 0,
    direction: 1,
    reacted: 0,
  });

  useEffect(() => {
    const s = clock.current;
    if (s.signal === signal) return;
    s.signal = signal;
    if (s.reaction < 380) return;
    s.reaction = 0;
    s.reacted++;
    s.clip = id === 'bear' && s.reacted % 2 ? 'walk' : 'greet';
    s.from = s.offset;
    const stride =
      id === 'bear' && s.clip === 'walk'
        ? 43
        : id === 'hare'
          ? 28
          : id === 'fox'
            ? 17
            : id === 'tortoise'
              ? 13
              : 0;
    if (stride) {
      s.to = s.from > stride / 2 ? 0 : stride;
      s.direction = s.to > s.from ? 1 : -1;
    } else s.to = s.from;
  }, [signal, id]);

  useEffect(() => {
    const el = ref.current;
    if (!el || paused) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer = 0,
      last = performance.now(),
      oldFrame = -1;
    function draw() {
      if (!el || document.hidden) return;
      const now = performance.now(),
        dt = Math.min(now - last, 140),
        s = clock.current;
      last = now;
      s.time += dt;
      s.reaction += dt;
      const clip = clipFor(id, s.clip);
      const active = s.reaction < clip.ms;
      const progress = Math.min(1, s.reaction / clip.ms);
      const index = reduced.matches
        ? active
          ? clip.frames[Math.floor(clip.frames.length * 0.48)]
          : 0
        : active
          ? frameAt(clip, s.reaction)
          : frameAt(clipFor(id, 'idle'), s.time);
      if (oldFrame !== index) {
        el.style.backgroundPosition = framePosition(id, index);
        el.dataset.frame = String(index);
        oldFrame = index;
      }
      el.dataset.clip = active ? s.clip : 'idle';
      if (moves && el.parentElement) {
        const stride = id === 'hare' ? Math.min(1, Math.max(0, (progress - 0.22) / 0.57)) : progress;
        s.offset = s.from + (s.to - s.from) * stride;
        const lift = id === 'hare' && active ? 4 * stride * (1 - stride) * 30 : 0;
        el.parentElement.style.setProperty('--travel', reduced.matches ? '0%' : s.offset + '%');
        el.parentElement.style.setProperty('--lift', reduced.matches ? '0%' : -lift + '%');
        el.style.transform = s.direction < 0 && !reduced.matches ? 'scaleX(-1)' : '';
      }
      timer = window.setTimeout(draw, active && !reduced.matches ? 45 : reduced.matches ? 180 : 90);
    }
    function wake() {
      window.clearTimeout(timer);
      last = performance.now();
      if (!document.hidden) draw();
    }
    wake();
    document.addEventListener('visibilitychange', wake);
    reduced.addEventListener('change', wake);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      reduced.removeEventListener('change', wake);
    };
  }, [id, paused, moves, signal]);

  return <span aria-hidden="true" className="animal-frame" ref={ref} style={poster(id)} />;
}
