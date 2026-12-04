import { useCallback, useLayoutEffect, useRef } from 'react';
import { ArrowLeft, Check, Droplets, RotateCcw } from 'lucide-react';
import { loadSprites, paintWash, vehicleUrls } from './art';
import type { SiteId, Yard } from './game';
import type { Paint } from './garage';
import {
  cleanPercent,
  dirty,
  vehicles,
  type Cleaning,
  type Vehicle,
  type WashSurfaces,
  type WashTool,
} from './mud';
import { WashLayer, washTools } from './WashLayer';

const names = { digger: 'Digger', truck: 'Truck' };
const pictures = { digger: vehicleUrls.excavator, truck: vehicleUrls.truck };

interface Props {
  vehicle: Vehicle;
  tool: WashTool;
  cycle: number;
  site: SiteId;
  yard: Yard;
  paint: Paint;
  cleaning: Cleaning;
  paused: boolean;
  onVehicle: (vehicle: Vehicle) => void;
  onStroke: (next: Cleaning, changed: boolean) => void;
}

export function WashBay({
  vehicle,
  tool,
  cycle,
  site,
  yard,
  paint,
  cleaning,
  paused,
  onVehicle,
  onStroke,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const surfaces = useRef<WashSurfaces>({});
  const current = useRef(cleaning);
  const muddy = dirty(cleaning.dirt, vehicle);
  const soapy = dirty(cleaning.suds, vehicle);
  const finished = !muddy && !soapy;
  const instruction = finished
    ? 'All clean!'
    : tool === 'hose' && soapy
      ? 'Rinse the bubbles'
      : tool === 'hose'
        ? 'Try the sponge'
        : muddy
          ? 'Swipe the mud'
          : 'Get the hose';
  const draw = useCallback(() => {
    const el = canvas.current,
      c = el?.getContext('2d');
    if (!el || !c) return;
    const { width, height } = el.getBoundingClientRect();
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelW = Math.round(width * dpr),
      pixelH = Math.round(height * dpr);
    if (el.width !== pixelW || el.height !== pixelH) {
      el.width = pixelW;
      el.height = pixelH;
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, width, height);
    const activeSurfaces: WashSurfaces = {};
    paintWash(
      c,
      width,
      height,
      vehicle,
      yard,
      site,
      loadSprites(site),
      paint,
      current.current,
      { surfaces: activeSurfaces, pixelRatio: dpr },
      tool === 'hose',
    );
    surfaces.current = activeSurfaces;
  }, [vehicle, yard, site, paint, tool]);

  useLayoutEffect(() => {
    current.current = cleaning;
    draw();
  }, [cleaning, draw]);

  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const art = loadSprites(site);
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    Object.values(art).forEach((img) => img.addEventListener('load', draw));
    return () => {
      observer.disconnect();
      Object.values(art).forEach((img) => img.removeEventListener('load', draw));
    };
  }, [draw, site]);

  return (
    <section className="wash-bay" aria-label="Vehicle wash">
      <div className="wash-backdrop" aria-hidden="true" />
      <div className="wash-banner">
        <div className="wash-status" data-complete={finished}>
          <div className="wash-status-icon">{finished ? <Check /> : <Droplets />}</div>
          <div>
            <h2>Wash the {vehicle}</h2>
            <p role="status">{instruction}</p>
            <progress aria-label="Wash progress" value={cleanPercent(cleaning, vehicle)} max={100} />
          </div>
        </div>
        <div className="wash-vehicle-picker" role="group" aria-label="Choose a vehicle">
          {vehicles.map((id) => (
            <button
              type="button"
              className="wash-vehicle"
              key={id}
              aria-pressed={vehicle === id}
              onClick={() => onVehicle(id)}
            >
              <img src={pictures[id]} alt="" draggable={false} />
              <span>{names[id]}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="wash-floor">
        <canvas
          aria-label={names[vehicle] + ' on the wash pad'}
          role="img"
          className="wash-display"
          ref={canvas}
        />
        {!paused && (
          <WashLayer
            key={vehicle + tool + cycle}
            cleaning={cleaning}
            tool={tool}
            surfaces={surfaces}
            finished={finished}
            onStroke={onStroke}
          />
        )}
      </div>
    </section>
  );
}

export function WashDeck({
  tool,
  needsRinse,
  onTool,
  onDone,
  onMud,
}: {
  tool: WashTool;
  needsRinse: boolean;
  onTool: (tool: WashTool) => void;
  onDone: () => void;
  onMud: () => void;
}) {
  return (
    <div className="deck-buttons wash-deck">
      <button
        type="button"
        className="toy-button side-button done-washing"
        onClick={onDone}
        aria-label="Done washing"
      >
        <ArrowLeft />
        <span>Done</span>
      </button>
      <button
        type="button"
        className="toy-button side-button wash-tool-choice sponge-button"
        aria-pressed={tool === 'sponge'}
        onClick={() => onTool('sponge')}
      >
        <img src={washTools.sponge} alt="" draggable={false} />
        <span>Sponge</span>
      </button>
      <button
        type="button"
        className="toy-button side-button wash-tool-choice hose-button"
        aria-pressed={tool === 'hose'}
        data-next={needsRinse && tool !== 'hose'}
        onClick={() => onTool('hose')}
      >
        <img src={washTools.hose} alt="" draggable={false} />
        <span>Hose</span>
      </button>
      <button type="button" className="toy-button side-button more-mud" onClick={onMud}>
        <RotateCcw />
        <span>More mud</span>
      </button>
    </div>
  );
}
