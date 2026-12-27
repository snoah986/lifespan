/**
 * A new life as a descent from space (docs/UI_DESIGN.md): the stars (when), Earth turning (where), the city at night
 * (who), then a lit window on a street where four babies wait. Each step zooms closer.
 */
import { useEffect, useMemo, useState } from 'react';
import { START_ORIGINS, type BabyOption, type OriginPreset, type StartOrigin } from '../../engine/creation';
import { formatDate } from '../../engine/calendar';
import type { Sex } from '../../engine/state';
import type { SocialClass } from '../../data/london';
import type { City } from '../../world/historyTypes';
import { focusFirst, useNav } from '../nav';
import { Universe } from './Universe';
import { babyPortrait, bornLine, householdLine, originGroups, pastEraLabel } from './descentModel';
import { StreetBackdrop } from './StreetBackdrop';
import { Portrait } from './Portrait';
import type { UniverseCity } from './universePaint';
import { PLAYABLE_CITIES, cityName, cityProfile } from '../../world/countries';

type Step = 'when' | 'where' | 'who' | 'meet';
const STEPS: Step[] = ['when', 'where', 'who', 'meet'];
const STEP_LABEL: Record<Step, string> = { when: 'When', where: 'Where', who: 'Who', meet: 'Meet them' };

const PRESETS: { id: OriginPreset; title: string; detail: string }[] = [
  { id: 'standard', title: 'Standard', detail: 'A family and a start like many others.' },
  { id: 'street', title: 'Street', detail: 'A tighter budget and a tougher postcode.' },
  { id: 'affluent', title: 'Affluent', detail: 'More comfort, more doors already open.' },
  { id: 'royal', title: 'Royal', detail: 'A London royal birth and a place in the line.' },
];
const CLASSES: { id: SocialClass | undefined; label: string }[] = [
  { id: undefined, label: 'Any' },
  { id: 'working', label: 'Working' },
  { id: 'middle', label: 'Middle' },
  { id: 'upper', label: 'Upper' },
];
const SEXES: { id: Sex | undefined; label: string }[] = [
  { id: undefined, label: 'Either' },
  { id: 'female', label: 'A girl' },
  { id: 'male', label: 'A boy' },
];

/** Modern years first; past eras sit behind an optional switch. */
const ORIGINS = originGroups(START_ORIGINS);

export function Descent({
  onBack,
  roll,
  onPick,
}: {
  onBack: () => void;
  roll: (seed: string, year: number, sex: Sex | undefined, cls: SocialClass | undefined, city: City, background: OriginPreset) => BabyOption[];
  onPick: (b: BabyOption) => void;
}) {
  const [step, setStep] = useState<Step>('when');
  const [origin, setOrigin] = useState<StartOrigin>(START_ORIGINS[START_ORIGINS.length - 1]!);
  const [city, setCity] = useState<City>('london');
  const [background, setBackground] = useState<OriginPreset>('standard');
  const [cls, setCls] = useState<SocialClass>();
  const [sex, setSex] = useState<Sex>();
  const [rollNo, setRollNo] = useState(0);
  const [hover, setHover] = useState<StartOrigin>();
  const [pastOpen, setPastOpen] = useState(false);
  const [cityPos, setCityPos] = useState<Partial<Record<UniverseCity, { x: number; y: number }>>>({});
  // A fresh seed per visit; the clock only varies the seed, never a gameplay roll.
  const [base] = useState(() => `life-${Date.now().toString(36)}`);
  const babies = useMemo(
    () => (step === 'meet' ? roll(`${base}-${origin.year}-${rollNo}-${city}-${background}`, origin.year, sex, cls, city, background) : []),
    [step, base, origin.year, sex, cls, city, background, rollNo, roll],
  );

  const index = STEPS.indexOf(step);
  const back = () => (index === 0 ? onBack() : setStep(STEPS[index - 1]!));
  useNav({ back });
  useEffect(() => focusFirst(), [step]);

  const shownOrigin = hover ?? origin;
  const { modern, past } = ORIGINS;
  return (
    <main className={`descent descent-${step}`}>
      {step === 'meet' && babies[0] ? (
        <StreetBackdrop
          className="descent-street"
          seed={babies[0].seed}
          day={babies[0].birthDay}
          socialClass={babies[0].state.player.socialClass}
          neighbourhood={babies[0].state.player.neighbourhood}
          happiness={70}
          health={80}
          city={city}
        />
      ) : (
        <Universe stage={step === 'when' ? 'stars' : step === 'where' ? 'earth' : 'city'} city={city as UniverseCity} year={origin.year} onCityPositions={step === 'where' ? setCityPos : undefined} />
      )}

      <header className="descent-head">
        <ol className="descent-steps" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} className={i === index ? 'now' : i < index ? 'done' : ''}>
              {STEP_LABEL[s]}
            </li>
          ))}
        </ol>
        <button data-nav className="descent-back" onClick={back}>
          {index === 0 ? 'Back' : `Back to ${STEP_LABEL[STEPS[index - 1]!].toLowerCase()}`}
        </button>
      </header>

      <section className="descent-stage" key={step}>
        {step === 'when' && (
          <>
            <h1 className="descent-title">When are you born?</h1>
            <p className="descent-sub">Every life starts at birth. Pick the year you are born.</p>
            <div className="era-choices">
              <div className="era-modern" role="group" aria-label="Born 2000 or later">
                {modern.map((o) => (
                  <button
                    key={o.id}
                    data-nav
                    data-autofocus={o.id === origin.id ? true : undefined}
                    aria-pressed={o.id === origin.id}
                    className={`era-pick ${o.id === origin.id ? 'chosen' : ''}`}
                    onMouseEnter={() => setHover(o)}
                    onMouseLeave={() => setHover(undefined)}
                    onFocus={() => setHover(o)}
                    onClick={() => {
                      setOrigin(o);
                      setStep('where');
                    }}
                  >
                    <span className="era-pick-year">{o.label}</span>
                    <span className="era-pick-born">{bornLine(o)}</span>
                    <small>{o.tagline}</small>
                  </button>
                ))}
              </div>
              {past.length > 0 && (
                <>
                  <button
                    type="button"
                    data-nav
                    className="era-past-toggle"
                    aria-expanded={pastOpen}
                    onClick={() => setPastOpen((open) => !open)}
                  >
                    {pastOpen ? 'Hide past eras' : pastEraLabel(past)}
                  </button>
                  {pastOpen && (
                    <div className="era-modern era-past" role="group" aria-label="Past eras">
                      {past.map((o) => (
                        <button
                          key={o.id}
                          data-nav
                          aria-pressed={o.id === origin.id}
                          className={`era-pick era-past-pick ${o.id === origin.id ? 'chosen' : ''}`}
                          onMouseEnter={() => setHover(o)}
                          onMouseLeave={() => setHover(undefined)}
                          onFocus={() => setHover(o)}
                          onClick={() => {
                            setOrigin(o);
                            setStep('where');
                          }}
                        >
                          <span className="era-pick-year">{o.label}</span>
                          <span className="era-pick-born">{bornLine(o)}</span>
                          <small>{o.tagline}</small>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
            <aside className="era-detail" aria-live="polite">
              <p className="eyebrow">{shownOrigin.label}</p>
              <h2>{shownOrigin.tagline}</h2>
              <p>{shownOrigin.blurb}</p>
              <p className="era-tags">{shownOrigin.tags.join(' · ')}</p>
            </aside>
          </>
        )}

        {step === 'where' && (
          <>
            <h1 className="descent-title">Where?</h1>
            {(['london', 'new_york'] as City[]).map((c) => {
              const p = cityPos[c as UniverseCity];
              return p ? (
                <span key={c} className={`city-pin ${city === c ? 'chosen' : ''}`} style={{ left: p.x, top: p.y }} aria-hidden>
                  {cityName(c)}
                </span>
              ) : null;
            })}
            <div className="city-choices">
              {PLAYABLE_CITIES.map((c) => (
                <button
                  key={c}
                  data-nav
                  data-autofocus={c === city ? true : undefined}
                  disabled={background === 'royal' && c !== 'london'}
                  className={city === c ? 'chosen' : ''}
                  onFocus={() => setCity(c)}
                  onMouseEnter={() => setCity(c)}
                  onClick={() => {
                    setCity(c);
                    setStep('who');
                  }}
                >
                  <strong>{cityName(c)}</strong>
                  <small>{cityProfile(c).tagline}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 'who' && (
          <>
            <h1 className="descent-title">Who are you born to?</h1>
            <p className="descent-sub">{cityName(city)}, {origin.year}. The lights are on in a million windows.</p>
            <div className="who-grid">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  data-nav
                  data-autofocus={p.id === background ? true : undefined}
                  aria-pressed={background === p.id}
                  className={`who-card ${background === p.id ? 'chosen' : ''}`}
                  onClick={() => {
                    setBackground(p.id);
                    if (p.id === 'royal') setCity('london');
                  }}
                >
                  <strong>{p.title}</strong>
                  <small>{p.detail}</small>
                </button>
              ))}
            </div>
            <div className="who-row">
              <span className="who-label">Family</span>
              {CLASSES.map((c) => (
                <button key={c.label} data-nav aria-pressed={cls === c.id} className={cls === c.id ? 'chosen' : ''} onClick={() => setCls(c.id)}>
                  {c.label}
                </button>
              ))}
            </div>
            <div className="who-row">
              <span className="who-label">Child</span>
              {SEXES.map((s) => (
                <button key={s.label} data-nav aria-pressed={sex === s.id} className={sex === s.id ? 'chosen' : ''} onClick={() => setSex(s.id)}>
                  {s.label}
                </button>
              ))}
            </div>
            <button data-nav className="descent-go" onClick={() => setStep('meet')}>
              Find them
            </button>
          </>
        )}

        {step === 'meet' && (
          <>
            <h1 className="descent-title">Four lives, one window each.</h1>
            <div className="babies-row">
              {babies.map((b, i) => (
                <button key={b.seed} data-nav data-autofocus={i === 0 ? true : undefined} className="baby-card" onClick={() => onPick(b)}>
                  <Portrait size={84} who={babyPortrait(b)} />
                  <h2>{b.name}</h2>
                  <p className="meta">
                    Born {formatDate(b.birthDay, b.state.region)} · {b.neighbourhood}
                  </p>
                  <p className="meta">{householdLine(b)}</p>
                  <ul>
                    {b.family.map((f) => (
                      <li key={`${f.relation}-${f.name}`}>
                        <span>{f.relation}</span> {f.name}, {f.age}
                        {f.occupation ? <em> · {f.occupation}</em> : null}
                      </li>
                    ))}
                  </ul>
                  <span className="baby-go">Live this life</span>
                </button>
              ))}
            </div>
            <button data-nav className="descent-reroll" onClick={() => setRollNo((n) => n + 1)}>
              Look in four other windows
            </button>
          </>
        )}
      </section>
    </main>
  );
}
