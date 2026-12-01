import { useEffect, useRef } from 'react';
import { clipFor, framePosition, frameSlot, poster, type ClipName, type Species } from './animation';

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
    clip: 'greet' as ClipName,
    signal,
    pending: false,
    from: 0,
    offset: 0,
    direction: 1,
    greetings: 0,
  });

  useEffect(() => {
    const s = clock.current;
    if (s.signal !== signal) {
      s.pending = true;
      s.signal = signal;
    }
  }, [signal]);

  useEffect(() => {
    const el = ref.current;
    if (!el || paused) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer = 0,
      last = performance.now(),
      oldFrame = -1;
    function draw() {
      if (!el || document.hidden) return;
      const now = performance.now();
      const dt = Math.min(now - last, 140);
      last = now;
      const s = clock.current;
      s.time += dt;
      s.reaction += dt;
      let clip = clipFor(id, s.clip);
      if (s.reaction >= clip.ms) {
        if (s.greetings && clip.travel) s.offset = s.from + s.direction * clip.travel[clip.travel.length - 1];
        if (s.pending) {
          s.pending = false;
          s.greetings++;
          s.clip = id === 'bear' && s.greetings % 2 ? 'walk' : 'greet';
          clip = clipFor(id, s.clip);
          s.from = s.offset;
          if (clip.travel) s.direction = s.from > 0.01 ? -1 : 1;
          s.reaction = 0;
        }
      }
      const active = s.reaction < clip.ms;
      const playback = active ? clip : clipFor(id, 'idle');
      const slot = frameSlot(playback, active ? s.reaction : s.time);
      const frame = reduced.matches ? playback.still : playback.frames[slot];
      if (oldFrame !== frame) {
        el.style.backgroundPosition = framePosition(id, frame);
        el.dataset.frame = String(frame);
        oldFrame = frame;
      }
      el.dataset.clip = active ? s.clip : 'idle';
      if (active && clip.travel) s.offset = s.from + s.direction * clip.travel[slot];
      const lift = reduced.matches ? 0 : (playback.lift?.[slot] ?? 0);
      // The hit target can be wider than the art on a phone. Match translation to
      // the actual painted foot displacement and sample it on the same exposure.
      const offset = reduced.matches ? 0 : s.offset;
      const facing = s.direction < 0 && !reduced.matches ? -1 : 1;
      if (moves && el.parentElement) {
        el.parentElement.style.setProperty('--travel', (offset * el.offsetWidth) / 100 + 'px');
        el.parentElement.style.setProperty('--lift', (-lift * el.offsetHeight) / 100 + 'px');
        el.style.transform = 'scaleX(' + facing + ')';
      } else {
        const margin = id === 'hare' ? 17 : id === 'bear' ? 6 : 0;
        el.style.transform = 'translate(' + (offset - margin) + '%, ' + -lift + '%) scaleX(' + facing + ')';
      }
      const msPerFrame = playback.ms / playback.frames.length;
      timer = window.setTimeout(draw, reduced.matches ? 120 : Math.min(active ? 32 : 85, msPerFrame));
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
