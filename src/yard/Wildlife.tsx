import { useState } from 'react';
import type { SiteId } from './game';
import { AnimalSprite } from './AnimalSprite';
import type { Species } from './animation';

export const animals = {
  bear: {
    name: 'Brown bear',
    action: 'The bear plants each paw as he walks. Watch him lift his nose to sniff.',
  },
  humpback: {
    name: 'Humpback whale',
    action: 'The whale takes a breath and lifts his flipper. Can you spot the tiny passenger on his tail?',
  },
  snail: {
    name: 'Sea snail',
    action: 'Tap her shell. The little snail tucks in, then peeks out with her feelers.',
  },
  fox: { name: 'Red fox', action: 'The fox lifts its tail and turns its ears toward the sound.' },
  tortoise: { name: 'Desert tortoise', action: 'The tortoise stretches its neck and steps forward.' },
  hare: {
    name: 'Mountain hare',
    action: 'The hare crouches, pushes off with its long back feet and lands on its front paws.',
  },
} satisfies Partial<Record<Species, { name: string; action: string }>>;
export type Animal = keyof typeof animals;
type LandAnimal = Exclude<Animal, 'humpback' | 'snail'>;

function Visitor({
  id,
  horn,
  paused,
  onMeet,
}: {
  id: LandAnimal;
  horn: number;
  paused: boolean;
  onMeet: (id: Animal) => void;
}) {
  const [touches, setTouches] = useState(0);
  return (
    <button
      className={'wild-visitor animal-' + id}
      disabled={paused}
      aria-label={animals[id].name}
      title={animals[id].name}
      onClick={() => {
        if (!paused) {
          setTouches((n) => n + 1);
          onMeet(id);
        }
      }}
    >
      <AnimalSprite id={id} signal={touches + horn} paused={paused} moves />
    </button>
  );
}

const visitors: Record<SiteId, LandAnimal[]> = {
  pinewood: ['bear', 'fox'],
  canyon: ['tortoise'],
  snow: ['hare'],
  cove: [],
};
export function Wildlife({
  site,
  horn,
  paused,
  onMeet,
}: {
  site: SiteId;
  horn: number;
  paused: boolean;
  onMeet: (id: Animal) => void;
}) {
  return (
    <div className="wildlife">
      {visitors[site].map((id) => (
        <Visitor key={id} id={id} horn={horn} paused={paused} onMeet={onMeet} />
      ))}
    </div>
  );
}
