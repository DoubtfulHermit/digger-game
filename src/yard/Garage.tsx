import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { BookOpen, Check, Droplets, LockKeyhole, Paintbrush, Shovel, Sparkles, Truck } from 'lucide-react';
import { bayBoxes, garageVehicle, loadSprites } from './art';
import { paints, spots, type Dirt, type Paint, type Vehicle } from './garage';
import { finds, sites, type SiteId, type Yard } from './game';
import { animals, type Animal } from './Wildlife';
import { poster } from './animation';
import stickerSheet from './assets/finds.webp';

const rows: SiteId[] = ['pinewood', 'canyon', 'snow', 'cove'];
export function Sticker({ site, index }: { site: SiteId; index: number }) {
  return (
    <i
      className="find-sticker"
      aria-hidden="true"
      style={{
        backgroundImage: 'url(' + stickerSheet + ')',
        backgroundPosition: index * 50 + '% ' + (rows.indexOf(site) * 100) / 3 + '%',
      }}
    />
  );
}

type Location = { x: number; y: number };
function segmentDistance(p: Location, a: Location, b: Location) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function VehiclePicture({
  vehicle,
  paint,
  mask,
  onScrub,
}: {
  vehicle: Vehicle;
  paint: Paint;
  mask: number;
  onScrub?: (bits: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    drag = useRef<{ id: number; last: Location } | null>(null);
  const [splash, setSplash] = useState<{ x: number; y: number; n: number } | null>(null);
  const lastSplash = useRef(0);
  useEffect(() => {
    const c = canvas.current?.getContext('2d');
    if (!c) return;
    const draw = () => {
      c.setTransform(2, 0, 0, 2, 0, 0);
      c.clearRect(0, 0, 400, 250);
      garageVehicle(c, vehicle, paint, mask);
    };
    const sprites = loadSprites(),
      images = vehicle === 'digger' ? [sprites.excavator, sprites.paintSheet] : [sprites.truck];
    images.forEach((img) => img.addEventListener('load', draw));
    draw();
    return () => images.forEach((img) => img.removeEventListener('load', draw));
  }, [vehicle, paint, mask]);
  useEffect(() => {
    drag.current = null;
    setSplash(null);
  }, [vehicle]);
  const scrub = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!onScrub || !d || d.id !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect(),
      at = { x: ((e.clientX - r.left) * 400) / r.width, y: ((e.clientY - r.top) * 250) / r.height };
    const box = bayBoxes[vehicle],
      reach = Math.max(22, (27 * 400) / r.width);
    let bits = 0;
    spots[vehicle].forEach(([u, v], i) => {
      if (
        mask & (1 << i) &&
        segmentDistance({ x: box.x + u * box.w, y: box.y + v * box.h }, d.last, at) < reach
      )
        bits |= 1 << i;
    });
    d.last = at;
    const now = performance.now();
    if (bits || now - lastSplash.current > 90) {
      setSplash({ x: at.x / 4, y: at.y / 2.5, n: now });
      lastSplash.current = now;
    }
    if (bits) onScrub(bits);
  };
  return (
    <div className={'vehicle-picture' + (onScrub ? ' washable' : '')}>
      <canvas
        ref={canvas}
        width="800"
        height="500"
        role={onScrub ? 'button' : 'img'}
        tabIndex={onScrub ? 0 : undefined}
        aria-label={onScrub ? 'Scrub the ' + vehicle : 'Digger with ' + paint.name + ' paint'}
        onKeyDown={(e) => {
          if (onScrub && (e.key === ' ' || e.key === 'Enter')) {
            e.preventDefault();
            onScrub(mask & -mask);
          }
        }}
        onPointerDown={(e) => {
          if (!onScrub || !e.isPrimary || e.button !== 0) return;
          const r = e.currentTarget.getBoundingClientRect();
          drag.current = {
            id: e.pointerId,
            last: { x: ((e.clientX - r.left) * 400) / r.width, y: ((e.clientY - r.top) * 250) / r.height },
          };
          e.currentTarget.setPointerCapture(e.pointerId);
          scrub(e);
        }}
        onPointerMove={scrub}
        onPointerUp={(e) => {
          scrub(e);
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      />
      {onScrub && splash && (
        <span
          key={splash.n}
          className="wash-splash"
          style={{ left: splash.x + '%', top: splash.y + '%' }}
          aria-hidden="true"
        >
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  );
}

export type GarageTab = 'paint' | 'wash' | 'finds';
interface GarageProps {
  coveOpen: boolean;
  seen: string[];
  tab: GarageTab;
  onTab: (t: GarageTab) => void;
  paint: Paint;
  total: number;
  dirt: Dirt;
  yards: Record<SiteId, Yard>;
  onPaint: (p: Paint) => void;
  onWash: (id: Vehicle, bits: number) => void;
  onMud: (id: Vehicle) => void;
  onAnimal: (id: Animal) => void;
}
export function Garage({
  seen,
  coveOpen,
  tab,
  onTab,
  paint,
  total,
  dirt,
  yards,
  onPaint,
  onWash,
  onMud,
  onAnimal,
}: GarageProps) {
  const [vehicle, setVehicle] = useState<Vehicle>('digger'),
    next = paints.find((p) => p.trips > total);
  const found = Object.values(yards).reduce((n, y) => n + y.finds, 0);
  const pages = [
    { key: 'paint', label: 'Paint', icon: Paintbrush },
    { key: 'wash', label: 'Wash', icon: Droplets },
    { key: 'finds', label: 'Finds', icon: BookOpen },
  ] as const;
  return (
    <div className="garage">
      <div className="garage-tabs">
        {pages.map(({ key, label, icon: Icon }) => (
          <button key={key} aria-pressed={tab === key} onClick={() => onTab(key)}>
            <Icon />
            {label}
          </button>
        ))}
      </div>
      {tab === 'paint' && (
        <section aria-label="Digger paint">
          <VehiclePicture vehicle="digger" paint={paint} mask={0} />
          <h3>{paint.name}</h3>
          <div className="swatch-grid">
            {paints.map((p) => {
              const locked = p.trips > total;
              return (
                <button
                  key={p.id}
                  disabled={locked}
                  aria-pressed={paint.id === p.id}
                  title={p.name + (locked ? ' at ' + p.trips + ' trucks' : '')}
                  aria-label={p.name + (locked ? ' locked' : '')}
                  onClick={() => onPaint(p)}
                >
                  <span className="swatch" style={{ background: p.color }}>
                    {locked ? <LockKeyhole /> : p.id === paint.id ? <Check /> : null}
                  </span>
                  <small>
                    {locked ? (
                      <>
                        <Truck />
                        {p.trips}
                      </>
                    ) : (
                      p.name.split(' ').pop()
                    )}
                  </small>
                </button>
              );
            })}
          </div>
          <p className="garage-note">
            {next
              ? next.trips -
                total +
                ' more ' +
                (next.trips - total === 1 ? 'truck' : 'trucks') +
                ' for ' +
                next.name.toLowerCase() +
                '.'
              : 'Every paint color is yours.'}
          </p>
        </section>
      )}
      {tab === 'wash' && (
        <section aria-label="Wash bay">
          <div className="vehicle-picker">
            {(['digger', 'truck'] as const).map((id) => (
              <button key={id} aria-pressed={vehicle === id} onClick={() => setVehicle(id)}>
                {id === 'truck' ? <Truck /> : <Shovel />}
                {id === 'truck' ? 'Truck' : 'Digger'}
              </button>
            ))}
          </div>
          <VehiclePicture
            vehicle={vehicle}
            paint={paint}
            mask={dirt[vehicle]}
            onScrub={(bits) => onWash(vehicle, bits)}
          />
          <div className="wash-status" role="status">
            {dirt[vehicle] ? (
              <>
                <Droplets /> Tap or swipe the mud
              </>
            ) : (
              <>
                <Sparkles /> All clean!
              </>
            )}
          </div>
          {dirt[vehicle] === 0 && (
            <button className="mud-again" onClick={() => onMud(vehicle)}>
              Get muddy again
            </button>
          )}
        </section>
      )}
      {tab === 'finds' && (
        <section aria-label="My finds">
          <h3>Animals spotted</h3>
          <div className="animal-book">
            {(Object.keys(animals) as Animal[]).map((id) => {
              const a = animals[id],
                found = seen.includes(id);
              return (
                <button
                  key={id}
                  className={found ? 'found' : 'undiscovered'}
                  aria-label={found ? 'Look closer at ' + a.name : 'Unseen animal'}
                  disabled={!found}
                  onClick={() => onAnimal(id)}
                >
                  <i style={poster(id)} />
                  <small>{found ? a.name : '?'}</small>
                </button>
              );
            })}
          </div>
          <p className="garage-note">{found} of 12 finds · Dig where the pile sparkles.</p>
          <div className="find-book">
            {rows.map((id) => (
              <div key={id}>
                <h3>
                  {sites[id].name}
                  {id === 'cove' && !coveOpen && <LockKeyhole size={13} />}
                </h3>
                <div className="find-row">
                  {finds[id].map((name, i) => (
                    <div
                      key={name}
                      className={i < yards[id].finds ? 'found' : 'undiscovered'}
                      aria-label={i < yards[id].finds ? name : 'Hidden find'}
                    >
                      <Sticker site={id} index={i} />
                      <small>{i < yards[id].finds ? name : '?'}</small>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
