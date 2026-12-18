/**
 * The start page: the universe and the words "Start Life". "Continue" appears only when a saved life exists; Settings
 * sits under it (docs/UI_DESIGN.md).
 */
import { useEffect, useState } from 'react';
import { focusFirst, useNav } from '../nav';
import { isElectron, quitGame, saves, toggleFullscreen, type SaveInfo } from '../platform';
import { Universe } from './Universe';
import { useUiSettings, type UiSize } from './uiSettings';

export function StartPage({ onStart, onContinue, onSettings }: { onStart: () => void; onContinue: (id: string) => void; onSettings: () => void }) {
  const [latest, setLatest] = useState<SaveInfo>();
  useEffect(() => {
    void saves.list().then((list) => setLatest([...list].sort((a, b) => b.modified - a.modified)[0]));
    focusFirst();
  }, []);
  useNav({});
  return (
    <main className="start-page">
      <Universe stage="void" />
      <div className="start-centre">
        <button data-nav data-autofocus className="start-life" onClick={onStart}>
          Start Life
        </button>
        {latest && (
          <button data-nav className="start-link" onClick={() => onContinue(latest.id)}>
            Continue
          </button>
        )}
        <button data-nav className="start-link" onClick={onSettings}>
          Settings
        </button>
      </div>
    </main>
  );
}

const SIZES: { id: UiSize; label: string }[] = [
  { id: 'small', label: 'Small' },
  { id: 'medium', label: 'Medium' },
  { id: 'large', label: 'Large' },
];

/** Player-wide settings, reachable from the start page and from inside a life. */
export function AppSettings({ onBack, embedded }: { onBack: () => void; embedded?: boolean }) {
  const [s, set] = useUiSettings();
  const [list, setList] = useState<SaveInfo[]>([]);
  useEffect(() => {
    void saves.list().then((l) => setList([...l].sort((a, b) => b.modified - a.modified)));
    if (!embedded) focusFirst();
  }, [embedded]);
  useNav({ back: onBack }, !embedded);
  const body = (
    <div className="app-settings">
      <h1>Settings</h1>
      <section>
        <h2>Interface size</h2>
        <p className="meta">How large text and controls are. Large reads well from across the room.</p>
        <div className="seg">
          {SIZES.map((o) => (
            <button key={o.id} data-nav aria-pressed={s.size === o.id} className={s.size === o.id ? 'on' : ''} onClick={() => set({ ...s, size: o.id })}>
              {o.label}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h2>Motion</h2>
        <p className="meta">Panels slide, numbers count and decisions play out. Turn it off for a calmer, instant screen.</p>
        <div className="seg">
          <button data-nav aria-pressed={!s.reduceMotion} className={!s.reduceMotion ? 'on' : ''} onClick={() => set({ ...s, reduceMotion: false })}>
            Full motion
          </button>
          <button data-nav aria-pressed={s.reduceMotion} className={s.reduceMotion ? 'on' : ''} onClick={() => set({ ...s, reduceMotion: true })}>
            Reduce motion
          </button>
        </div>
      </section>
      <section>
        <h2>Display</h2>
        <div className="seg">
          <button data-nav onClick={toggleFullscreen}>Toggle full screen</button>
          {isElectron && !embedded && <button data-nav onClick={quitGame}>Quit to desktop</button>}
        </div>
      </section>
      <section>
        <h2>Saved lives</h2>
        <p className="meta">{list.length === 0 ? 'No lives saved yet.' : `${list.length} saved ${list.length === 1 ? 'life' : 'lives'} on this machine.`}</p>
      </section>
      <section className="controls-help">
        <h2>Controls</h2>
        <p className="meta">Arrows or D-pad move · Enter or A chooses · Esc or B goes back · LB / RB or [ ] change section · tap the clock (or RT) for the next event, hold it to run time on.</p>
      </section>
      {!embedded && (
        <button data-nav className="start-link back" onClick={onBack}>
          Back
        </button>
      )}
    </div>
  );
  if (embedded) return body;
  return (
    <main className="start-page settings-page">
      <Universe stage="void" />
      {body}
    </main>
  );
}
