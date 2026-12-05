/** The post-death Chronicle, laid out like an encyclopaedia article. The only screen that shows hidden traits. */
import { useEffect, useMemo } from 'react';
import { formatDate, yearOfDay } from '../engine/calendar';
import { buildChronicle } from '../engine/chronicle';
import type { GameState } from '../engine/state';
import { ageOf } from '../engine/sim';
import { focusFirst, useNav } from './nav';
import { LegacyRecap } from './Analytics';

export function ChronicleView({ state, onDone, onContinueAsHeir }: { state: GameState; onDone: () => void; onContinueAsHeir?: (id: string) => void }) {
  const c = useMemo(() => buildChronicle(state), [state]);
  useNav({ back: onDone });
  useEffect(() => focusFirst(), []);
  const adultChildren = Object.values(state.npcs).filter((npc) => npc.relation === 'child' && npc.deathDay === undefined && ageOf(npc, state.day) >= 18);
  const groomed = state.memoir?.heirId;
  const heirs = adultChildren.sort((a, b) => Number(b.id === groomed) - Number(a.id === groomed) || b.relationship - a.relationship);
  return (
    <main className="chronicle">
      <article>
        <header>
          <p className="kicker">The Chronicle</p>
          <h1>
            {c.name} <span className="years">({c.lifespan})</span>
          </h1>
          <p className="obituary">{c.obituary}</p>
        </header>
        <table className="infobox">
          <tbody>
            {c.infobox.map((r) => (
              <tr key={r.label}>
                <th>{r.label}</th>
                <td>{r.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <LegacyRecap state={state} />
        {c.sections.map((s) => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            {s.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </section>
        ))}
        <section>
          <h2>Legacy map</h2>
          {c.legacyMap.length ? (
            <ul className="legacy-map">
              {c.legacyMap.map((member) => (
                <li key={`${member.generation}-${member.name}`} style={{ marginInlineStart: `${Math.max(0, member.generation) * 1.5}rem` }}>
                  <strong>{member.name}</strong> · {member.relation}, generation {member.generation}
                  {member.inherited ? ` · inherited ${member.inherited}` : ''}
                </li>
              ))}
            </ul>
          ) : <p>No family records survived.</p>}
        </section>
        {c.causality.length > 0 && (
          <section>
            <h2>What came back</h2>
            <ul className="causality">
              {c.causality.map((l, i) => (
                <li key={i}>
                  <strong>
                    {yearOfDay(l.day)}: {l.title}
                  </strong>
                  <span>
                    ← {l.causes.map((x) => `${x.interaction.replace(/_/g, ' ')} (${x.npc}, when you were ${x.age})`).join('; ')}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {c.memoryCards.length > 0 && (
          <section>
            <h2>Memories</h2>
            <div className="memory-cards">
              {c.memoryCards.map((m) => (
                <figure key={m.id}>
                  <figcaption>
                    {m.title} · {formatDate(m.day, state.region)}
                  </figcaption>
                  <p>{m.text}</p>
                </figure>
              ))}
            </div>
          </section>
        )}
        <section>
          <h2>Who they really were</h2>
          <p className="meta">Traits nobody, including {c.name.split(' ')[0]}, could see.</p>
          <ul className="traits">
            {c.hiddenTraits.map((t) => (
              <li key={t.id}>
                <span>{t.label}</span>
                <div className="track">
                  <div className="fill" style={{ width: `${(t.value / 20) * 100}%` }} />
                </div>
                <strong>{t.value}</strong>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2>Chronicle Score: {c.score.total.toLocaleString('en-GB')}</h2>
          <ul className="score">
            {c.score.breakdown.map((b) => (
              <li key={b.label}>
                <span>{b.label}</span>
                <strong>{b.points}</strong>
              </li>
            ))}
          </ul>
        </section>
        {heirs.length > 0 && onContinueAsHeir && (
          <section>
            <h2>Keep the family story going</h2>
            <p>{groomed && heirs.some((heir) => heir.id === groomed) ? 'Your groomed heir is first in line. Choose any adult child to continue.' : 'Choose an adult child to continue with their inheritance, family and the people they know.'}</p>
            {heirs.map((heir) => (
              <button data-nav className="primary" key={heir.id} onClick={() => onContinueAsHeir(heir.id)}>
                Continue as {heir.firstName} {heir.surname}{heir.id === groomed ? ' · groomed heir' : ''}
              </button>
            ))}
          </section>
        )}
        <button data-nav className="primary" onClick={onDone}>
          Back to the title screen
        </button>
      </article>
    </main>
  );
}
