/** What this world remembers: every law, war, firm, unsolved case, ruler and life in it, and the decade it is having. */
import { useState } from 'react';
import { yearOfDay } from '../engine/calendar';
import type { GameState } from '../engine/state';
import { cityName } from '../world/countries';
import { causeLine, decadeById } from '../world/future';
import { factsOf, lifeKey, type FactKind, type WorldFact } from '../world/record';
import './worldRecord.css';

const KINDS: readonly { id: FactKind; label: string; now: string }[] = [
  { id: 'law', label: 'Laws', now: 'in force' }, { id: 'war', label: 'Wars', now: 'still going on' }, { id: 'leader', label: 'Who was in charge', now: 'in office' },
  { id: 'business', label: 'Firms', now: 'still trading' }, { id: 'case', label: 'Unsolved cases', now: 'never solved' }, { id: 'area', label: 'Areas', now: 'still true' },
  { id: 'history', label: 'What went differently', now: '' }, { id: 'future', label: 'Decades', now: 'now' }, { id: 'life', label: 'Lives', now: '' },
];
const when = (f: WorldFact): string => (f.endedDay && yearOfDay(f.endedDay) !== yearOfDay(f.day) ? `${yearOfDay(f.day)} to ${yearOfDay(f.endedDay)}` : String(yearOfDay(f.day)));

export function WorldRecord({ state }: { state: GameState }) {
  const facts = factsOf(state).filter((f) => f.day <= state.day);
  const kinds = KINDS.filter((k) => facts.some((f) => f.kind === k.id));
  const [kind, setKind] = useState<FactKind | 'all'>('all');
  const lives = state.universe?.lives ?? [];
  const mine = lifeKey(state.player);
  const by = (f: WorldFact) => (f.lifeId === mine ? 'in your time' : `in the time of ${lives.find((l) => l.id === f.lifeId)?.name ?? 'somebody before you'}`);
  const shown = facts.filter((f) => kind === 'all' || f.kind === kind).sort((a, b) => b.day - a.day);
  const decade = state.universe?.future?.decade;
  const def = decade && decadeById(decade.id);
  return (
    <section className="world-record" aria-label="What this world remembers">
      {def && decade && (
        <div className={`world-decade decade-${def.id}`}>
          <p className="kicker">The {decade.from}s</p>
          <h3>{def.name}</h3>
          <p>{factsOf(state).find((f) => f.ref === `future:${decade.from}`)?.text ?? causeLine(decade)}</p>
        </div>
      )}
      {facts.length === 0 ? <p className="meta">Nothing yet. Laws you pass, firms you start, wars, cases nobody solves and areas that change are written down here for good, and every later life in this world has to live with them.</p> : (
        <>
          <div className="family-subtabs" role="tablist" aria-label="What to show">
            <button data-nav type="button" role="tab" aria-selected={kind === 'all'} className={`seg${kind === 'all' ? ' active' : ''}`} onClick={() => setKind('all')}>Everything</button>
            {kinds.map((k) => <button key={k.id} data-nav type="button" role="tab" aria-selected={kind === k.id} className={`seg${kind === k.id ? ' active' : ''}`} onClick={() => setKind(k.id)}>{k.label}</button>)}
          </div>
          <ol className="world-facts">
            {shown.slice(0, 120).map((f) => {
              const def = KINDS.find((k) => k.id === f.kind)!;
              return (
                <li key={f.ref} className={f.open ? 'open' : ''}>
                  <span className="world-when">{when(f)}</span>
                  <div>
                    <strong>{f.title}</strong>
                    {f.open && def.now && <span className="world-now">{def.now}</span>}
                    <p>{f.text}</p>
                    <span className="meta">{f.city ? `${f.area ? `${f.area}, ` : ''}${cityName(f.city)} · ` : ''}{by(f)}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
