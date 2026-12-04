import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  ChevronRight,
  Construction,
  HardHat,
  Map,
  Megaphone,
  Mountain,
  Pause,
  Play,
  Shovel,
  Snowflake,
  Trees,
  Truck,
  Volume2,
  VolumeX,
  Waves,
  Warehouse,
  LockKeyhole,
  Paintbrush,
  PawPrint,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { Playfield } from './Playfield';
import { landscapes } from './art';
import { Garage, Sticker, type GarageTab } from './Garage';
import { paints, readGarage, storeGarage, type Paint } from './garage';
import { dirty, soilVehicle, type Cleaning, type Vehicle, type WashTool } from './mud';
import { WashBay, WashDeck } from './WashBay';
import sponge from './assets/sponge.webp';
import { AnimalSprite } from './AnimalSprite';
import { Wildlife, animals, type Animal } from './Wildlife';
import {
  act,
  CAPACITY,
  COVE_TRIPS,
  buriedSpot,
  finds,
  trips,
  readSave,
  replayRescue,
  saveGame,
  sites,
  type Phase,
  type SiteId,
} from './game';
import { YardAudio } from './sounds';

const siteIcons = { pinewood: Trees, canyon: Mountain, snow: Snowflake, cove: Waves };
type Panel = 'pause' | 'sites' | 'garage' | 'animal' | null;
type Notice =
  | { kind: 'paint'; paint: Paint }
  | { kind: 'cove' }
  | { kind: 'find'; site: SiteId; index: number }
  | { kind: 'animal'; id: Animal };
const siteIds = Object.keys(sites) as SiteId[];

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      className="yard-dialog"
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            onClose();
        }
      }}
    >
      <div className="dialog-heading">
        <h2 id="dialog-title">{title}</h2>
        <button className="round-button" onClick={onClose} aria-label="Close">
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function PlayYard() {
  const [entry] = useState(() => new URLSearchParams(location.search).get('play'));
  const practice = entry === 'whale-rescue';
  const [initial] = useState(() => {
    const saved = readSave();
    if (practice) {
      saved.site = 'cove';
      saved.yards.cove = replayRescue(saved.yards.cove);
    }
    return saved;
  });
  const yards = useRef(initial.yards);
  const total = trips(yards.current);
  const [garage] = useState(() => readGarage(total));
  const [paint, setPaint] = useState(garage.paint),
    [cleaning, setCleaning] = useState(garage.cleaning),
    [seen, setSeen] = useState(garage.seen);
  const [washVehicle, setWashVehicle] = useState<Vehicle | null>(entry === 'wash' ? 'digger' : null);
  const [washTool, setWashTool] = useState<WashTool>(() =>
    entry === 'wash' && !dirty(garage.cleaning.dirt, 'digger') && dirty(garage.cleaning.suds, 'digger')
      ? 'hose'
      : 'sponge',
  );
  const [washCycle, setWashCycle] = useState(0);
  const lastVehicle = useRef<Vehicle>('digger');
  const lastWashSound = useRef(-Infinity);
  const [garageTab, setGarageTab] = useState<GarageTab>('paint');
  const [study, setStudy] = useState<Animal>('snail');
  const [studySignal, setStudySignal] = useState(0);
  const [returnToBook, setReturnToBook] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [site, setSite] = useState<SiteId>(
    initial.site === 'cove' && !practice && total < COVE_TRIPS ? 'pinewood' : initial.site,
  );
  useEffect(() => {
    if (!practice) storeGarage(paint, cleaning, seen);
  }, [paint, cleaning, seen, practice]);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6500);
    return () => window.clearTimeout(t);
  }, [notice]);
  const [sound, setSound] = useState(initial.sound);
  const [counting, setCounting] = useState(initial.counting);
  const [panel, setPanel] = useState<Panel>(null);
  const [hidden, setHidden] = useState(document.hidden);
  const [hornSequence, setHornSequence] = useState(0);
  const [, refresh] = useState(0);
  const [audio] = useState(() => new YardAudio());
  const yard = yards.current[site],
    phase = yard.phase;
  const paused = !!panel || hidden;
  const material = sites[site].material;
  const rescuing = yard.rescue === 'waiting';
  const canRepeat = yard.rescue === 'free' && phase === 'ready' && yard.load === 0;
  const hint = {
    ready: rescuing
      ? ['Dig beside the whale', 'The water is coming!', 'One more scoop!'][yard.load]
      : canRepeat
        ? 'The whale is back at sea!'
        : buriedSpot(yard) === undefined
          ? 'Tap the ' + material
          : 'Dig at the sparkle',
    scooping: 'Scooping ' + material,
    holding: 'Tap the truck',
    tipping: rescuing ? 'Clearing the channel' : 'Into the truck!',
    piling: 'Building a hill!',
    delivery: rescuing
      ? 'Swim, whale, swim!'
      : yard.deliveries < 3
        ? 'Building a ' + sites[site].reward
        : 'Off we go!',
  }[phase];
  const onStep = useCallback(
    (previous: Phase) => {
      const current = yards.current[site];
      if (previous === 'scooping') {
        setCleaning((current) => soilVehicle(current, 'digger'));
        if (current.justFound) {
          setNotice({ kind: 'find', site, index: current.finds - 1 });
          if (sound) audio.play('arrive');
        }
      }
      if (previous === 'delivery') {
        const count = trips(yards.current),
          unlocked = paints.find((p) => p.trips === count);
        if (!practice && count === COVE_TRIPS) setNotice({ kind: 'cove' });
        else if (unlocked) setNotice({ kind: 'paint', paint: unlocked });
      }
      if (previous === 'tipping') setCleaning((current) => soilVehicle(current, 'truck'));
      if (sound && previous === 'tipping') {
        if (current.phase === 'delivery') audio.play('away');
        if (counting) audio.count(current.load);
      }
      refresh((n) => n + 1);
    },
    [site, audio, sound, counting, practice],
  );

  useEffect(() => {
    if (!practice) saveGame(site, sound, counting, yards.current);
  }, [site, sound, counting, phase, yard.load, yard.deliveries, yard.finds, yard.rescue, practice]);
  useEffect(() => {
    const visibility = () => {
      setHidden(document.hidden);
      if (document.hidden) audio.quiet();
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      audio.close();
    };
  }, [audio]);

  const doAction = (spot?: number) => {
    if (paused || washVehicle || !act(yard, spot)) return;
    if (sound) {
      audio.unlock();
      audio.play(yard.phase === 'scooping' ? 'scoop' : 'tip');
    }
    refresh((n) => n + 1);
  };
  const honk = () => {
    if (paused) return;
    if (sound) {
      audio.unlock();
      audio.play('horn');
    }
    setHornSequence((n) => n + 1);
  };
  const open = (next: Panel) => {
    audio.quiet();
    setPanel(next);
  };
  const toggleSound = () => {
    if (sound) audio.quiet();
    else {
      audio.unlock();
      audio.play('arrive');
    }
    setSound(!sound);
  };
  const ready = phase === 'ready',
    full = phase === 'holding';
  const tipping = full || phase === 'tipping' || phase === 'piling',
    busy = !ready && !full;
  const actionText = {
    ready: 'Scoop!',
    scooping: 'Scooping…',
    holding: 'Tip in!',
    tipping: 'Tipping…',
    piling: 'Tipping…',
    delivery: rescuing ? 'Back to sea!' : 'Off we go!',
  }[phase];
  const SiteIcon = siteIcons[site];
  const ActionIcon = phase === 'piling' ? ArrowDownToLine : tipping || phase === 'delivery' ? Truck : Shovel;
  const choose = (next: SiteId) => {
    if (next === 'cove' && !practice && total < COVE_TRIPS) return;
    setNotice(null);
    setWashVehicle(null);
    setSite(next);
    setPanel(null);
    if (sound) {
      audio.unlock();
      audio.play('arrive');
    }
  };

  const openGarage = (tab: GarageTab) => {
    setGarageTab(tab);
    setNotice(null);
    open('garage');
  };
  const paintDigger = (color: Paint) => {
    if (color.trips <= total) {
      setPaint(color);
      if (sound) {
        audio.unlock();
        audio.play('arrive');
      }
    }
  };
  const selectWashVehicle = (vehicle: Vehicle) => {
    if (vehicle === washVehicle) return;
    lastVehicle.current = vehicle;
    setWashVehicle(vehicle);
    setWashTool(!dirty(cleaning.dirt, vehicle) && dirty(cleaning.suds, vehicle) ? 'hose' : 'sponge');
  };
  const equipSponge = () => {
    setNotice(null);
    const last = lastVehicle.current;
    const other = last === 'digger' ? 'truck' : 'digger';
    const needsWash = (id: Vehicle) => dirty(cleaning.dirt, id) || dirty(cleaning.suds, id);
    selectWashVehicle(needsWash(last) || !needsWash(other) ? last : other);
    open(null);
  };
  const moreMud = () => {
    if (!washVehicle) return;
    setCleaning((current) => soilVehicle(current, washVehicle, true));
    setWashTool('sponge');
    setWashCycle((cycle) => cycle + 1);
    if (sound) {
      audio.unlock();
      audio.play('mud');
    }
  };
  const wash = (next: Cleaning, changed: boolean) => {
    if (changed) setCleaning(next);
    if (!sound || !washVehicle) return;
    const finished = changed && !dirty(next.dirt, washVehicle) && !dirty(next.suds, washVehicle);
    const now = performance.now();
    if (finished || now - lastWashSound.current > 195) {
      lastWashSound.current = now;
      audio.unlock();
      audio.play(finished ? 'clean' : washTool === 'hose' ? 'rinse' : 'wash');
    }
  };
  const meet = (id: Animal, cue?: 'blow' | 'splash') => {
    if (sound && cue) {
      audio.unlock();
      audio.play(cue);
    }
    setSeen((old) => (old.includes(id) ? old : [...old, id]));
    if (id === 'snail') lookCloser(id, false);
    else setNotice({ kind: 'animal', id });
  };
  const lookCloser = (id: Animal, fromBook: boolean) => {
    setStudy(id);
    setReturnToBook(fromBook);
    setNotice(null);
    open('animal');
  };
  const restartRescue = () => {
    yards.current.cove = replayRescue(yards.current.cove);
    setNotice(null);
    setPanel(null);
    setWashVehicle(null);
    refresh((n) => n + 1);
  };
  const activateNotice = () => {
    if (notice?.kind === 'cove') choose('cove');
    else if (notice?.kind === 'paint') {
      paintDigger(notice.paint);
      setNotice(null);
    } else if (notice?.kind === 'animal') lookCloser(notice.id, false);
    else if (notice?.kind === 'find') openGarage('finds');
  };
  return (
    <main className="play-yard">
      <header className="yard-header">
        <div className="wordmark">
          <span className="brand-mark">
            <HardHat aria-hidden="true" />
          </span>
          <h1>Little Digger</h1>
        </div>
        <div className="utilities">
          <button
            className="utility-button garage-open"
            aria-label="My garage"
            onClick={() => openGarage('paint')}
          >
            <Warehouse />
            <span>Garage</span>
          </button>
          <button
            className="utility-button"
            aria-label={sound ? 'Mute sound' : 'Turn sound on'}
            aria-pressed={sound}
            onClick={toggleSound}
          >
            {sound ? <Volume2 /> : <VolumeX />}
            <span>{sound ? 'Sound on' : 'Sound off'}</span>
          </button>
          <button className="utility-button" aria-label="Pause game" onClick={() => open('pause')}>
            <Pause />
            <span>Pause</span>
          </button>
        </div>
      </header>

      <section className="yard-cabinet" aria-label="Excavator play yard">
        <div className={'yard-window site-' + site}>
          <div className="yard-world" inert={!!washVehicle}>
            <Playfield
              site={site}
              paint={paint}
              cleaning={cleaning}
              yard={yard}
              paused={paused || !!washVehicle}
              onStep={onStep}
              onDig={doAction}
              onHorn={honk}
              hornSequence={hornSequence}
              onWhale={meet}
            />
            <Wildlife site={site} horn={hornSequence} paused={paused || !!washVehicle} onMeet={meet} />
            <div className="yard-hud">
              <div className="site-plaque">
                <span className="site-stamp">
                  <SiteIcon />
                </span>
                <div>
                  <h2>{sites[site].name}</h2>
                  <p>{hint}</p>
                </div>
              </div>
              {canRepeat ? (
                <button className="load-card rescue-again" onClick={restartRescue}>
                  <RotateCcw /> Rescue again
                </button>
              ) : (
                <div
                  className={'load-card' + (rescuing ? ' channel-meter' : '')}
                  role="meter"
                  aria-label={rescuing ? 'Channel cleared' : 'Truck load'}
                  aria-valuemin={0}
                  aria-valuemax={CAPACITY}
                  aria-valuenow={yard.load}
                >
                  {rescuing ? <Waves /> : <Truck />}
                  <div>
                    <span className="load-label">{rescuing ? 'Clear the sand' : 'Truck load'}</span>
                    <span className="load-slots">
                      {[0, 1, 2].map((n) => (
                        <i key={n} className={n < yard.load ? 'loaded' : ''} />
                      ))}
                    </span>
                  </div>
                </div>
              )}
              {notice && (
                <button
                  className="yard-notice"
                  onClick={activateNotice}
                  aria-label={
                    notice.kind === 'animal' ? 'Look closer at ' + animals[notice.id].name : undefined
                  }
                >
                  {notice.kind === 'find' ? (
                    <>
                      <Sticker site={notice.site} index={notice.index} />
                      <span>Found {finds[notice.site][notice.index].toLowerCase()}!</span>
                    </>
                  ) : notice.kind === 'paint' ? (
                    <>
                      <Paintbrush style={{ color: notice.paint.shade }} />
                      <span>Try {notice.paint.name.toLowerCase()}!</span>
                    </>
                  ) : notice.kind === 'cove' ? (
                    <>
                      <Waves />
                      <span>Visit Whale Cove!</span>
                    </>
                  ) : (
                    <>
                      <PawPrint />
                      <span>{animals[notice.id].name}</span>
                    </>
                  )}
                  <ChevronRight size={16} />
                </button>
              )}
            </div>
            <span className="visually-hidden" role="status">
              {hint + '. ' + yard.load + ' of ' + CAPACITY + ' scoops in the truck.'}
            </span>
          </div>
          {washVehicle && (
            <WashBay
              vehicle={washVehicle}
              cycle={washCycle}
              tool={washTool}
              site={site}
              yard={yard}
              paint={paint}
              cleaning={cleaning}
              paused={paused}
              onVehicle={selectWashVehicle}
              onStroke={wash}
            />
          )}
        </div>

        <div className="control-deck">
          <i className="deck-screw left" aria-hidden="true" />
          <i className="deck-screw right" aria-hidden="true" />
          {washVehicle ? (
            <WashDeck
              tool={washTool}
              needsRinse={!dirty(cleaning.dirt, washVehicle) && dirty(cleaning.suds, washVehicle)}
              onTool={setWashTool}
              onDone={() => setWashVehicle(null)}
              onMud={moreMud}
            />
          ) : (
            <div className="deck-buttons">
              <button
                className="toy-button side-button horn-button"
                onClick={honk}
                aria-label="Beep the horn"
              >
                <Megaphone />
                <span>Horn</span>
              </button>
              <button
                className={'toy-button action-button' + (tipping ? ' tip-button' : '')}
                onClick={() => doAction()}
                aria-disabled={busy}
                aria-label={actionText}
              >
                <ActionIcon />
                <span>{actionText}</span>
              </button>
              <button type="button" className="toy-button side-button sponge-button" onClick={equipSponge}>
                <img src={sponge} alt="" draggable={false} />
                <span>Sponge</span>
              </button>
              <button className="toy-button side-button sites-button" onClick={() => open('sites')}>
                <Map />
                <span>Job sites</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {panel === 'sites' && (
        <Dialog title="Choose a job site" onClose={() => open(null)}>
          <div className="site-choices">
            {siteIds.map((id) => {
              const Icon = siteIcons[id];
              const locked = id === 'cove' && !practice && total < COVE_TRIPS;
              return (
                <button
                  key={id}
                  disabled={locked}
                  className={'site-choice' + (id === site ? ' selected' : '')}
                  aria-pressed={id === site}
                  onClick={() => choose(id)}
                >
                  <span
                    className="site-thumbnail"
                    style={{ backgroundImage: 'url("' + landscapes[id] + '")' }}
                  />
                  <span className="choice-label">
                    <Icon />
                    <span>
                      <strong>{sites[id].name}</strong>
                      {locked && <small>Opens after two trucks</small>}
                      {id === 'cove' && !locked && <small>Help the whale</small>}
                    </span>
                  </span>
                  {locked ? <LockKeyhole /> : id === site ? <Check /> : <ChevronRight />}
                </button>
              );
            })}
          </div>
        </Dialog>
      )}

      {panel === 'garage' && (
        <Dialog title="My garage" onClose={() => open(null)}>
          <Garage
            seen={seen}
            coveOpen={practice || total >= COVE_TRIPS}
            total={total}
            paint={paint}
            yards={yards.current}
            tab={garageTab}
            onTab={setGarageTab}
            onPaint={paintDigger}
            onSponge={equipSponge}
            onAnimal={(id) => lookCloser(id, true)}
          />
        </Dialog>
      )}
      {panel === 'animal' && (
        <Dialog title={animals[study].name} onClose={() => open(returnToBook ? 'garage' : null)}>
          <div className={'animal-study study-' + study}>
            <button
              type="button"
              className="study-art"
              aria-label={'Say hello to ' + animals[study].name}
              onClick={() => setStudySignal((n) => n + 1)}
            >
              <AnimalSprite key={study} id={study} signal={studySignal} />
            </button>
            <p>{animals[study].action}</p>
            {study === 'humpback' && (
              <button
                className="modal-play"
                onClick={() => {
                  setSeen((old) => (old.includes('snail') ? old : [...old, 'snail']));
                  setStudy('snail');
                }}
              >
                <Search /> Find the snail
              </button>
            )}
          </div>
        </Dialog>
      )}
      {panel === 'pause' && (
        <Dialog title="Taking a break" onClose={() => open(null)}>
          <button className="modal-play" onClick={() => open(null)}>
            <Play fill="currentColor" /> Keep playing
          </button>
          <p className="play-hint">
            {washVehicle
              ? 'Wipe the mud with the sponge, then wash the bubbles away with the hose.'
              : site === 'cove'
                ? 'Dig the sand beside the whale and tip it into the truck. Three scoops let the sea into the channel. Look closely at the whale’s tail for a tiny passenger.'
                : 'Tap or drag across the pile to choose where to scoop. Tip a full bucket onto the pile to build a hill, or into the truck to send it on its way.'}
          </p>
          <div className="settings-list">
            {site === 'cove' && yard.rescue === 'free' && (
              <button onClick={restartRescue}>
                <span>
                  <RotateCcw /> Rescue again
                </span>
                <ChevronRight />
              </button>
            )}
            {practice && (
              <a href="./">
                <span>
                  <Map /> Full play yard
                </span>
                <ArrowRight />
              </a>
            )}
            <button onClick={toggleSound}>
              <span>{sound ? <Volume2 /> : <VolumeX />} Sound</span>
              <span className={'switch' + (sound ? ' on' : '')} aria-hidden="true" />
              <span className="visually-hidden">{sound ? 'on' : 'off'}</span>
            </button>
            {'speechSynthesis' in window && (
              <button
                aria-pressed={counting}
                onClick={() => {
                  if (counting) audio.quiet();
                  setCounting(!counting);
                }}
              >
                <span>
                  <span className="count-icon" aria-hidden="true">
                    123
                  </span>{' '}
                  Count scoops aloud
                </span>
                <span className={'switch' + (counting ? ' on' : '')} aria-hidden="true" />
              </button>
            )}
            <button onClick={() => setPanel('sites')}>
              <span>
                <Map /> Job sites
              </span>
              <ChevronRight />
            </button>
            <a href="#cab">
              <span>
                <Construction /> Original 3D cab
              </span>
              <ArrowRight />
            </a>
          </div>
        </Dialog>
      )}
    </main>
  );
}
