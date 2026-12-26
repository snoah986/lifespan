/**
 * Profiles and drill-downs (docs/UI_DESIGN.md): any name opens that person's file; any stat opens its history. One
 * drawer on the right, opened from anywhere through context, stacking so you can follow a thread person to person.
 */
import { talkAbout } from '../../systems/ordinary/talk';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Game } from '../../engine/game';
import { formatDate } from '../../engine/calendar';
import { focusFirst, useNav } from '../nav';
import { Portrait } from './Portrait';
import { subjectOf } from './YouPanel';
import { personDossier, statDrill, type StatKey } from './dossier';
import { sinceLabel } from './feedModel';

type Open = { kind: 'person'; id: string } | { kind: 'stat'; key: StatKey; value: number; text?: string };

interface ProfilesApi {
  openPerson: (id: string) => void;
  openStat: (key: StatKey, value: number, text?: string) => void;
}

const Ctx = createContext<ProfilesApi | undefined>(undefined);

/** Open a profile or drill-down from anywhere inside the play frame; outside it the calls do nothing. */
export function useProfiles(): ProfilesApi {
  return useContext(Ctx) ?? { openPerson: () => undefined, openStat: () => undefined };
}

export function ProfilesProvider({ game, children, onOpenChange }: { game: Game; children: ReactNode; onOpenChange?: (open: boolean) => void }) {
  const [stack, setStack] = useState<Open[]>([]);
  const push = (o: Open) => setStack((st) => [...st.filter((x) => JSON.stringify(x) !== JSON.stringify(o)), o].slice(-6));
  const api: ProfilesApi = {
    openPerson: (id) => push({ kind: 'person', id }),
    openStat: (key, value, text) => push({ kind: 'stat', key, value, text }),
  };
  const top = stack[stack.length - 1];
  useEffect(() => onOpenChange?.(Boolean(top)), [Boolean(top)]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Ctx.Provider value={api}>
      {children}
      {top && (
        <Drawer
          key={JSON.stringify(top)}
          depth={stack.length}
          onBack={() => setStack((st) => st.slice(0, -1))}
          onClose={() => setStack([])}
        >
          {top.kind === 'person' ? <PersonFile game={game} id={top.id} /> : <StatFile game={game} stat={top} />}
        </Drawer>
      )}
    </Ctx.Provider>
  );
}

function Drawer({ children, depth, onBack, onClose }: { children: ReactNode; depth: number; onBack: () => void; onClose: () => void }) {
  useNav({ back: onBack });
  useEffect(() => focusFirst('.drawer [data-nav]'), []);
  return (
    <div className="drawer-layer" role="presentation" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <button data-nav className="drawer-back" onClick={onBack}>
            {depth > 1 ? '← Back' : 'Close'}
          </button>
          {depth > 1 && (
            <button data-nav className="drawer-back" onClick={onClose}>
              Close all
            </button>
          )}
        </header>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  );
}

/** A name you can click. */
export function PersonLink({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  const { openPerson } = useProfiles();
  return (
    <button type="button" data-nav className={`person-link ${className ?? ''}`} onClick={() => openPerson(id)}>
      {children}
    </button>
  );
}

function PersonFile({ game, id }: { game: Game; id: string }) {
  const s = game.state;
  const d = personDossier(s, id);
  const { openPerson } = useProfiles();
  const talk = talkAbout(game.sim, id);
  const n = s.npcs[id];
  if (!d || !n) return <p className="empty">No file on this person.</p>;
  return (
    <div className="file file-person sec-people">
      <div className="file-id">
        <Portrait who={subjectOf(n, s.day)} size={112} ring="var(--sec-people)" />
        <div>
          <p className="eyebrow">{d.relation}</p>
          <h2>{d.name}</h2>
          <p className="meta">{d.line}</p>
        </div>
      </div>
      <dl className="file-facts">
        {d.facts.map((f) => (
          <div key={f.label} className={`tone-${f.tone ?? 'neutral'}`} title={f.exact}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
      {d.loves.length > 0 && (
        <section>
          <h3>What makes them happy</h3>
          {d.loves.map((x) => <p key={x}>{x}</p>)}
        </section>
      )}
      {d.impressions.length > 0 && (
        <section>
          <h3>Your impression</h3>
          <dl className="file-facts file-facts-tight">
            {d.impressions.map((f) => (
              <div key={f.label} className={`tone-${f.tone ?? 'neutral'}`} title={f.exact}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {d.kin.length > 0 && (
        <section>
          <h3>Family</h3>
          <div className="file-kin">
            {d.kin.map((k) => {
              const o = s.npcs[k]!;
              return <Portrait key={k} who={subjectOf(o, s.day)} size={52} onClick={() => openPerson(k)} />;
            })}
          </div>
        </section>
      )}
      {talk.length > 0 && (
        <section>
          <h3>Talk</h3>
          {talk.map((line) => <p key={line}>{line}</p>)}
        </section>
      )}
      <section>
        <h3>Between you</h3>
        {d.history.length === 0 ? (
          <p className="meta">Nothing on file yet.</p>
        ) : (
          <ol className="file-history">
            {d.history.slice(0, 40).map((m, i) => (
              <li key={`${m.day}-${i}`} className={`tone-${m.tone}`}>
                <span className="meta">
                  Age {m.age} · {formatDate(m.day, s.region)} · {sinceLabel(m.day, s.day)}
                </span>
                <strong>{m.title}</strong>
                <p>{m.text}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function StatFile({ game, stat }: { game: Game; stat: { key: StatKey; value: number; text?: string } }) {
  const d = statDrill(game.state, stat.key, stat.value, stat.text);
  return (
    <div className="file file-stat sec-you">
      <p className="eyebrow">{d.label}</p>
      <h2>{d.now}</h2>
      <p className="meta">{d.exact}</p>
      <p className="file-trend">{d.trend}</p>
      {d.series.length >= 2 && <Sparkline points={d.series} />}
      {d.bands.length > 0 && (
        <section>
          <h3>What the words mean</h3>
          <ol className="file-bands">
            {[...d.bands].reverse().map((b) => (
              <li key={b.word} className={`tone-${b.tone}${b.current ? ' current' : ''}`}>
                <span>{b.word}</span>
                <span className="meta">from {b.from}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/** One line, one point per birthday, labelled at the ends. */
export function Sparkline({ points, height = 120 }: { points: { age: number; value: number }[]; height?: number }) {
  const w = 520;
  const min = Math.min(...points.map((p) => p.value));
  const max = Math.max(...points.map((p) => p.value));
  const span = max - min || 1;
  const x = (i: number) => (i / (points.length - 1)) * (w - 20) + 10;
  const y = (v: number) => height - 14 - ((v - min) / span) * (height - 28);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  return (
    <svg className="sparkline" viewBox={`0 0 ${w} ${height}`} role="img" aria-label={`From age ${points[0]!.age} to ${points[points.length - 1]!.age}`}>
      <path d={`${d} L${x(points.length - 1)},${height - 4} L${x(0)},${height - 4} Z`} className="sparkline-fill" />
      <path d={d} className="sparkline-line" />
      <text x={10} y={height} className="sparkline-label">
        {points[0]!.age}
      </text>
      <text x={w - 10} y={height} textAnchor="end" className="sparkline-label">
        {points[points.length - 1]!.age}
      </text>
    </svg>
  );
}
