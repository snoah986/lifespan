/**
 * Top-level screens: title → new life (roll babies) → play → Chronicle.
 * The simulation runs here in the renderer; React only reads state and calls Game methods.
 */
import { useEffect, useMemo, useState } from 'react';
import { MAX_BIRTH_YEAR, MIN_BIRTH_YEAR, rollBabies, type BabyOption } from '../engine/creation';
import { Game } from '../engine/game';
import { formatDate } from '../engine/calendar';
import type { Sex } from '../engine/state';
import type { SocialClass } from '../data/london';
import type { City } from '../world/historyTypes';
import { gameContent } from './content';
import { focusFirst, useNav } from './nav';
import { isElectron, quitGame, saveIdFor, saves, toggleFullscreen, type SaveInfo } from './platform';
import { Play } from './Play';
import { ChronicleView } from './ChronicleView';
import { continueAsHeir } from '../engine/heir';

type Screen = { name: 'title' } | { name: 'create' } | { name: 'play'; game: Game } | { name: 'chronicle'; game: Game };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'title' });
  const { content, error } = useMemo(() => {
    try {
      return { content: gameContent(), error: undefined };
    } catch (e) {
      return { content: undefined, error: e instanceof Error ? e.message : String(e) };
    }
  }, []);

  if (error || !content) {
    return (
      <main className="fatal">
        <h1>Content failed to load</h1>
        <pre>{error}</pre>
      </main>
    );
  }

  switch (screen.name) {
    case 'title':
      return (
        <Title
          onNew={() => setScreen({ name: 'create' })}
          onContinue={async (id) => {
            const game = Game.load(await saves.read(id), content);
            setScreen(game.state.ended ? { name: 'chronicle', game } : { name: 'play', game });
          }}
        />
      );
    case 'create':
      return (
        <Create
          onBack={() => setScreen({ name: 'title' })}
          roll={(seed, year, sex, cls, city) => rollBabies(seed, { year, sex, socialClass: cls, city }, content)}
          onPick={(baby) => {
            const game = Game.start(baby.state, content);
            void saves.write(saveIdFor(baby.seed), game.save());
            setScreen({ name: 'play', game });
          }}
        />
      );
    case 'play':
      return <Play game={screen.game} onDeath={() => setScreen({ name: 'chronicle', game: screen.game })} onQuit={() => setScreen({ name: 'title' })} />;
    case 'chronicle':
      return <ChronicleView state={screen.game.state} onDone={() => setScreen({ name: 'title' })} onContinueAsHeir={(id) => {
        const next = Game.start(continueAsHeir(screen.game.state, id), content);
        void saves.write(saveIdFor(next.state.seed), next.save());
        setScreen({ name: 'play', game: next });
      }} />;
  }
}

function Title({ onNew, onContinue }: { onNew: () => void; onContinue: (id: string) => void }) {
  const [list, setList] = useState<SaveInfo[]>([]);
  useEffect(() => {
    void saves.list().then(setList);
    focusFirst();
  }, []);
  useNav({});
  return (
    <main className="title-screen">
      <h1 className="logo">LIFESPAN</h1>
      <p className="tagline">London and New York, 1945 onwards. One life at a time.</p>
      <nav className="title-menu">
        <button data-nav data-autofocus className="primary" onClick={onNew}>
          New life
        </button>
        {list.slice(0, 5).map((s) => (
          <button data-nav key={s.id} onClick={() => onContinue(s.id)}>
            Continue — {s.id.replace(/_/g, ' ')}
          </button>
        ))}
        <button data-nav onClick={toggleFullscreen}>
          Toggle full screen
        </button>
        {isElectron && (
          <button data-nav onClick={quitGame}>
            Quit
          </button>
        )}
      </nav>
      <p className="hint">Arrows or D-pad to move · Enter or A to choose · Esc or B to go back</p>
    </main>
  );
}

const CLASSES: (SocialClass | undefined)[] = [undefined, 'working', 'middle', 'upper'];
const SEXES: (Sex | undefined)[] = [undefined, 'female', 'male'];
const CITIES: City[] = ['london', 'new_york'];
const label = (v: string | undefined) => (v ? v[0]!.toUpperCase() + v.slice(1) : 'Any');
const cityLabel = (v: City) => (v === 'london' ? 'London' : 'New York');

function Create({
  onBack,
  roll,
  onPick,
}: {
  onBack: () => void;
  roll: (seed: string, year: number, sex: Sex | undefined, cls: SocialClass | undefined, city: City) => BabyOption[];
  onPick: (b: BabyOption) => void;
}) {
  const [year, setYear] = useState(1960);
  const [sex, setSex] = useState<Sex>();
  const [cls, setCls] = useState<SocialClass>();
  const [city, setCity] = useState<City>('london');
  const [rollNo, setRollNo] = useState(0);
  // A fresh seed per visit; the clock is only used to vary the seed, never for gameplay.
  const [base] = useState(() => `life-${Date.now().toString(36)}`);
  const babies = useMemo(() => roll(`${base}-${year}-${rollNo}-${city}`, year, sex, cls, city), [base, year, sex, cls, city, rollNo, roll]);
  useNav({ back: onBack });
  useEffect(() => focusFirst(), []);
  const cycle = <T,>(list: T[], v: T) => list[(list.indexOf(v) + 1) % list.length]!;

  return (
    <main className="create-screen">
      <div className="create-inner">
        <header className="create-head">
          <div>
            <h1>A new life</h1>
            <p className="meta">Pick a family to be born into. Change the year, city or circumstances and roll again.</p>
          </div>
        </header>
        <div className="create-controls">
          <label className="year">
            <span className="control-label">Born in</span>
            <strong>{year}</strong>
            <input
              data-nav
              data-autofocus
              type="range"
              min={MIN_BIRTH_YEAR}
              max={MAX_BIRTH_YEAR}
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              aria-label="Birth year"
            />
          </label>
          <div className="control-group">
            <button data-nav onClick={() => setCity((c) => CITIES[(CITIES.indexOf(c) + 1) % CITIES.length]!)}>
              <span className="control-label">City</span>
              {cityLabel(city)}
            </button>
            <button data-nav onClick={() => setSex(cycle(SEXES, sex))}>
              <span className="control-label">Sex</span>
              {label(sex)}
            </button>
            <button data-nav onClick={() => setCls(cycle(CLASSES, cls))}>
              <span className="control-label">Family</span>
              {label(cls)}
            </button>
          </div>
          <div className="control-group">
            <button data-nav className="primary" onClick={() => setRollNo((n) => n + 1)}>
              Roll again
            </button>
            <button data-nav onClick={onBack}>
              Back
            </button>
          </div>
        </div>
        <section className="babies">
          {babies.map((b) => (
            <button data-nav key={b.seed} className="baby" onClick={() => onPick(b)}>
              <h2>{b.name}</h2>
              <p className="meta">Born {formatDate(b.birthDay, b.state.region)}</p>
              <div className="baby-tags">
                <span>{cityLabel(b.state.city)}</span>
                <span>{b.neighbourhood}</span>
                <span>{b.socialClass} class</span>
              </div>
              <ul>
                {b.family.map((f) => (
                  <li key={`${f.relation}-${f.name}`}>
                    <span className="rel">{f.relation}</span>
                    <span>
                      {f.name}, {f.age}
                      {f.occupation ? <em> — {f.occupation}</em> : null}
                    </span>
                  </li>
                ))}
              </ul>
              <span className="pick">Live this life →</span>
            </button>
          ))}
        </section>
      </div>
    </main>
  );
}
