import { useEffect, useRef } from 'react';
import { BookOpen, Check, Droplets, LockKeyhole, Paintbrush, Truck } from 'lucide-react';
import { loadSprites, paintGarageDigger } from './art';
import { paints, type Paint } from './garage';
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

function PaintPreview({ paint }: { paint: Paint }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current?.getContext('2d');
    if (!c) return;
    const draw = () => {
      c.setTransform(2, 0, 0, 2, 0, 0);
      c.clearRect(0, 0, 400, 250);
      paintGarageDigger(c, paint);
    };
    const sprites = loadSprites(),
      images = [sprites.excavator, sprites.paintSheet];
    images.forEach((img) => img.addEventListener('load', draw));
    draw();
    return () => images.forEach((img) => img.removeEventListener('load', draw));
  }, [paint]);
  return (
    <div className="vehicle-picture">
      <canvas
        ref={canvas}
        width="800"
        height="500"
        role="img"
        aria-label={'Digger with ' + paint.name + ' paint'}
      />
    </div>
  );
}

export type GarageTab = 'paint' | 'finds';
interface GarageProps {
  coveOpen: boolean;
  seen: string[];
  tab: GarageTab;
  onTab: (t: GarageTab) => void;
  paint: Paint;
  total: number;
  yards: Record<SiteId, Yard>;
  onPaint: (p: Paint) => void;
  onSponge: () => void;
  onAnimal: (id: Animal) => void;
}
export function Garage({
  seen,
  coveOpen,
  tab,
  onTab,
  paint,
  total,
  yards,
  onPaint,
  onSponge,
  onAnimal,
}: GarageProps) {
  const next = paints.find((p) => p.trips > total);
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
          <button
            key={key}
            aria-pressed={key === 'wash' ? undefined : tab === key}
            onClick={() => (key === 'wash' ? onSponge() : onTab(key))}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      {tab === 'paint' && (
        <section aria-label="Digger paint">
          <PaintPreview paint={paint} />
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
