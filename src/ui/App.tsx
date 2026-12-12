/**
 * Top-level screens: title → new life (roll babies) → play → Chronicle.
 * The simulation runs here in the renderer; React only reads state and calls Game methods.
 */
import { useEffect, useMemo, useState } from 'react';
import { START_ORIGINS, rollBabies, type BabyOption, type OriginPreset, type StartOrigin } from '../engine/creation';
import { Game } from '../engine/game';
import { formatDate } from '../engine/calendar';
import { formatMoney } from '../engine/money';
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
          roll={(seed, year, sex, cls, city, background) => rollBabies(seed, { year, sex, socialClass: cls, city, background }, content)}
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
      <p className="tagline">London and New York, 2020 onwards. One life at a time.</p>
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
const PRESETS: OriginPreset[] = ['standard', 'street', 'affluent', 'royal'];
const label = (v: string | undefined) => (v ? v[0]!.toUpperCase() + v.slice(1) : 'Any');
const cityLabel = (v: City) => (v === 'london' ? 'London' : 'New York');
const PRESET_COPY: Record<OriginPreset, { title: string; detail: string }> = {
  standard: { title: 'Standard', detail: 'A family and a start like many others.' },
  street: { title: 'Street', detail: 'A tighter budget and a tougher postcode.' },
  affluent: { title: 'Affluent', detail: 'More comfort, more doors already open.' },
  royal: { title: 'Royal', detail: 'A London royal birth and a place in the line.' },
};

export function Create({
  onBack,
  roll,
  onPick,
}: {
  onBack: () => void;
  roll: (seed: string, year: number, sex: Sex | undefined, cls: SocialClass | undefined, city: City, background: OriginPreset) => BabyOption[];
  onPick: (b: BabyOption) => void;
}) {
  const [origin, setOrigin] = useState<StartOrigin>(START_ORIGINS[START_ORIGINS.length - 1]!);
  const year = origin.year;
  const [sex, setSex] = useState<Sex>();
  const [cls, setCls] = useState<SocialClass>();
  const [city, setCity] = useState<City>('london');
  const [background, setBackground] = useState<OriginPreset>('standard');
  const [rollNo, setRollNo] = useState(0);
  // A fresh seed per visit; the clock is only used to vary the seed, never for gameplay.
  const [base] = useState(() => `life-${Date.now().toString(36)}`);
  const babies = useMemo(() => roll(`${base}-${year}-${rollNo}-${city}-${background}`, year, sex, cls, city, background), [base, year, sex, cls, city, background, rollNo, roll]);
  useNav({ back: onBack });
  useEffect(() => focusFirst(), []);
  const cycle = <T,>(list: T[], v: T) => list[(list.indexOf(v) + 1) % list.length]!;
  const selectPreset = (next: OriginPreset) => {
    setBackground(next);
    if (next === 'royal') setCity('london');
  };
  const randomize = () => {
    const next = rollNo + 1;
    const preset = PRESETS[next % PRESETS.length]!;
    setBackground(preset);
    setOrigin(START_ORIGINS[next % START_ORIGINS.length]!);
    setCity(preset === 'royal' ? 'london' : CITIES[next % CITIES.length]!);
    setSex(SEXES[next % SEXES.length]);
    setCls(CLASSES[next % CLASSES.length]);
    setRollNo(next);
  };
  const preview = babies[0];

  return (
    <main className="create-screen">
      <div className="create-inner">
        <header className="create-head">
          <div>
            <p className="eyebrow">Origin Configurator</p>
            <h1>A new life</h1>
            <p className="meta">Choose an origin, then the family to be born into. Two starts only: the modern world, now.</p>
          </div>
          <button data-nav onClick={onBack}>Back to title</button>
        </header>
        <section className="origin-config" aria-label="Origin">
          <div className="origin-grid" role="radiogroup" aria-label="Origin year">
            {START_ORIGINS.map((o) => (
              <button
                key={o.id}
                data-nav
                data-autofocus={o.id === origin.id ? true : undefined}
                role="radio"
                aria-checked={o.id === origin.id}
                className={`origin-card${o.id === origin.id ? ' origin-selected' : ''}`}
                onClick={() => setOrigin(o)}
              >
                <span className="origin-year">{o.label}</span>
                <strong>{o.tagline}</strong>
                <span className="origin-blurb">{o.blurb}</span>
                <span className="origin-tags">
                  {o.tags.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </span>
              </button>
            ))}
          </div>
        </section>
        <div className="create-controls">
          <section className="origin-city" aria-label="Starting city">
            <span className="control-label">City</span>
            {CITIES.map((option) => <button data-nav key={option} aria-pressed={city === option} disabled={background === 'royal' && option !== 'london'} className={city === option ? 'selected' : ''} onClick={() => setCity(option)}>{cityLabel(option)}</button>)}
          </section>
          <div className="origin-presets" role="group" aria-label="Background preset">
            <span className="control-label">Background</span>
            <div className="origin-preset-list">
              {PRESETS.map((option) => <button data-nav key={option} aria-pressed={background === option} className={background === option ? 'selected' : ''} onClick={() => selectPreset(option)}><strong>{PRESET_COPY[option].title}</strong><small>{PRESET_COPY[option].detail}</small></button>)}
            </div>
          </div>
          <div className="control-group origin-extras">
            <button data-nav onClick={() => setSex(cycle(SEXES, sex))}>
              <span className="control-label">Sex</span>
              {label(sex)}
            </button>
            <button data-nav onClick={() => { setCls(cycle(CLASSES, cls)); setBackground('standard'); }}>
              <span className="control-label">Family</span>
              {label(cls)}
            </button>
          </div>
          <div className="control-group origin-actions">
            <button data-nav className="primary" onClick={() => setRollNo((n) => n + 1)}>
              Roll new lives
            </button>
            <button data-nav onClick={randomize}>
              Quick randomize
            </button>
          </div>
        </div>
        {preview && <section className="origin-preview" aria-label="Starting stat preview">
          <div><span>Snapshot</span><strong>{year} · {cityLabel(city)} · {PRESET_COPY[background].title}</strong></div>
          <div><span>Family</span><strong>{preview.socialClass}</strong></div>
          <div><span>Health</span><strong>{preview.state.player.health}%</strong></div>
          <div><span>Happiness</span><strong>{preview.state.player.happiness}%</strong></div>
          <div><span>Starting cash</span><strong>{formatDate(preview.birthDay, preview.state.region)} · {formatMoney(preview.state.player.money, { date: preview.birthDay })}</strong></div>
        </section>}
        <section className="babies">
          {babies.map((b) => (
            <button data-nav key={b.seed} className="baby" onClick={() => onPick(b)}>
              <h2>{b.name}</h2>
              <p className="meta">Born {formatDate(b.birthDay, b.state.region)} · {origin.label} origin</p>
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
