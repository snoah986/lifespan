/**
 * Football, on one page: a matchday programme. The next real fixture is the cover; inside are the results, the table,
 * training, and (once a life gets that far) terms, transfers and cuttings. Everything shown is read from the season
 * engine through Game.footballPage(); every button goes through Game.footballAction().
 */
import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Game } from '../engine/game';
import type { FootballActionId } from '../systems/footballActions';
import type { ClubFace, FootballPageView, FootballTab, ManagerView, Option, TableView } from '../systems/footballView';
import type { PageId } from './frame/sections';
import { PersonLink } from './frame/Profiles';
import './football.css';

type Do = (action: FootballActionId, arg?: string) => void;

const colours = (c: ClubFace | undefined): CSSProperties => ({ ['--club' as string]: c?.colours[0] ?? '#7a2a22', ['--club-2' as string]: c?.colours[1] ?? '#efe6d2' });

export function FootballPage({ game, onChange, onPage }: { game: Game; onChange: () => void; onPage: (page: PageId) => void }) {
  const [tab, setTab] = useState<FootballTab>('matches');
  const [note, setNote] = useState<string>();
  const short = game.football();
  const v = game.footballPage();
  const busy = game.blocked || game.state.ended ? 'Answer the card in front of you first.' : undefined;
  const act: Do = (action, arg) => {
    setNote(game.footballAction(action, arg) ?? 'That cannot be done now.');
    onChange();
  };

  if (!v.club) return <NotPlaying short={short} v={v} note={note} busy={busy} act={act} age={game.age} />;
  const open = v.tabs.some((t) => t.id === tab) ? tab : (v.tabs[0]?.id ?? 'matches');
  return (
    <article className="programme" style={colours(v.club)}>
      <Cover v={v} game={game} />
      {v.tabs.length > 1 && (
        <div className="prog-tabs" role="tablist" aria-label="Football">
          {v.tabs.map((t) => (
            <button key={t.id} data-nav type="button" role="tab" aria-selected={open === t.id} className={open === t.id ? 'on' : ''} onClick={() => { setTab(t.id); setNote(undefined); }}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      {note && <p className="prog-note" role="status">{note}</p>}
      <div className="prog-body" role={v.tabs.length > 1 ? 'tabpanel' : undefined}>
        {open === 'matches' && <Matches v={v} short={short} busy={busy} act={act} />}
        {open === 'training' && <Training v={v} short={short} busy={busy} act={act} onPage={onPage} />}
        {open === 'contract' && v.contract && <Contract v={v} />}
        {open === 'transfers' && v.transfers && <Transfers t={v.transfers} busy={busy} act={act} />}
        {open === 'media' && v.media && <Media m={v.media} busy={busy} act={act} />}
        {open === 'squad' && v.manager && <Squad m={v.manager} busy={busy} act={act} />}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

function Cover({ v, game }: { v: FootballPageView; game: Game }) {
  const f = v.next;
  return (
    <header className="prog-cover">
      <p className="prog-issue">
        <span>{v.club!.name}</span>
        <span>{v.manager ? (v.manager.role === 'manager' ? 'You are the manager' : 'You run the under-18s') : v.club!.division}</span>
      </p>
      {f ? (
        <>
          {(f.comp !== v.club!.division || v.manager) && <p className="prog-when">{f.comp}</p>}
          <h1>
            <span className="prog-side" style={colours(f.home)}><i aria-hidden />{f.home.name}</span>
            <span className="prog-v">v</span>
            <span className="prog-side" style={colours(f.away)}><i aria-hidden />{f.away.name}</span>
          </h1>
          <p className="prog-where"><strong>{f.date}</strong>, {f.ground}</p>
          {f.standing && <p className="prog-standing">{f.standing}</p>}
          {f.now && game.currentCard && <p className="prog-standing">It is match day. The card is waiting for your answer.</p>}
        </>
      ) : (
        <>
          <h1><span className="prog-side" style={colours(v.club)}><i aria-hidden />{v.club!.name}</span></h1>
          <p className="prog-where">{v.manager?.between ? v.manager.note : v.manager?.note ?? 'The season is over. The next fixture list comes out in the summer.'}</p>
        </>
      )}
    </header>
  );
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="prog-section">
      <h2>{title}{aside && <small>{aside}</small>}</h2>
      {children}
    </section>
  );
}

function Matches({ v, short, busy, act }: { v: FootballPageView; short: ReturnType<Game['football']>; busy?: string; act: Do }) {
  return (
    <div className="prog-spread">
      <div>
        {v.table && <LeagueTable t={v.table} />}
        {v.manager && !v.table && <Post m={v.manager} busy={busy} act={act} />}
      </div>
      <div>
        <Section title={v.oldResults ? 'How last season ended' : 'Last results'}>
          {v.results.length === 0 ? <p className="prog-quiet">Nothing played yet this season.</p> : (
            <ol className="prog-results">
              {v.results.map((r) => (
                <li key={r.key} className={r.outcome}>
                  <span className="prog-score">{r.score}</span>
                  <span>
                    <strong>{r.home ? 'v' : 'at'} {r.opponent}</strong>
                    <small>{r.outcome[0]!.toUpperCase()}{r.outcome.slice(1)}. {r.comp}, {r.date}</small>
                    {!v.manager && <small>{r.you}</small>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Section>
        {v.manager && v.table && <Post m={v.manager} busy={busy} act={act} />}
        {v.self.length > 0 && (
          <Section title="How you are">
            <dl className="prog-words">
              {v.self.map((w) => <div key={w.label} className={`tone-${w.tone}`}><dt>{w.label}</dt><dd>{w.word}</dd></div>)}
            </dl>
            {short.trialBar && <p className="prog-quiet">{short.trialBar}</p>}
            {short.ladderNote && <p className="prog-quiet">{short.ladderNote}</p>}
          </Section>
        )}
        {!v.manager && (
          <Section title="Your record">
            <p className="prog-quiet">{short.apps} games, {short.goals} goals{short.pay ? `. Pay: ${short.pay}.` : '.'}</p>
            <Seasons v={v} />
          </Section>
        )}
        {v.manager && v.seasons.length > 0 && <Section title="As a player"><Seasons v={v} /></Section>}
      </div>
    </div>
  );
}

function Seasons({ v }: { v: FootballPageView }) {
  if (v.seasons.length === 0) return null;
  return (
    <ol className="prog-seasons" tabIndex={0} aria-label="Season by season">
      {[...v.seasons].reverse().map((s, i) => (
        <li key={`${s.year}-${s.clubId}-${i}`}>
          <span>{s.year}</span>
          <span>
            {s.club}
            <small>{s.league}, {place(s.position)} of {s.of}{s.outcome ? `, ${s.outcome}` : ''}</small>
          </span>
          <span className="num">{s.apps} games<small>{s.goals} goals</small></span>
        </li>
      ))}
    </ol>
  );
}
const place = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

function LeagueTable({ t }: { t: TableView }) {
  const started = t.rows.some((r) => r.played > 0);
  return (
    <Section title={t.name} aside={t.season}>
      <div className="prog-table-wrap">
        <table className="prog-table">
          <thead>
            <tr>
              <th scope="col" aria-label="Position" /><th scope="col">Club</th>
              <th scope="col" title="Played">P</th><th scope="col" title="Won">W</th><th scope="col" title="Drawn">D</th><th scope="col" title="Lost">L</th>
              <th scope="col" title="Goals for" className="wide">F</th><th scope="col" title="Goals against" className="wide">A</th>
              <th scope="col" title={t.spreadLabel === 'GAv' ? 'Goal average' : 'Goal difference'}>{t.spreadLabel}</th><th scope="col" title="Points">Pts</th>
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r) => (
              <tr key={r.clubId} className={`${r.you ? 'you' : ''} ${started ? r.zone ?? '' : ''}`} aria-current={r.you || undefined}>
                <td>{started ? r.position : ''}</td><th scope="row">{r.name}</th>
                <td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td>
                <td className="wide">{r.goalsFor}</td><td className="wide">{r.goalsAgainst}</td><td>{r.spread}</td><td className="pts">{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="prog-quiet">{t.note}</p>
    </Section>
  );
}

function Choices<T extends string>({ label, options, blocked, onPick }: { label: string; options: Option<T>[]; blocked?: string; onPick: (id: T) => void }) {
  return (
    <>
      <div className="prog-choices" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.id} data-nav type="button" className={o.on ? 'on' : ''} aria-pressed={o.on} disabled={Boolean(blocked) && !o.on} onClick={() => !o.on && !blocked && onPick(o.id)}>
            <strong>{o.label}</strong>
            <small>{o.hint}</small>
          </button>
        ))}
      </div>
      {blocked && <p className="prog-quiet">{blocked}</p>}
    </>
  );
}

/** The ways a scout gets to see you. Matches and tournaments happen by themselves, so only the rest are buttons. */
function Scouting({ short, busy, act }: { short: ReturnType<Game['football']>; busy?: string; act: Do }) {
  const routes = short.scoutingRoutes ?? [];
  if (!routes.length) return null;
  const ask = routes.filter((r) => r.id !== 'matches' && r.id !== 'tournaments');
  // The same reason under every button is said once.
  const why = ask.every((r) => r.reason && r.reason === ask[0]!.reason) ? ask[0]!.reason : undefined;
  return (
    <Section title="Getting a trial">
      <p className="prog-quiet">Good league and cup games can bring a scout by themselves. You can also ask.</p>
      <div className="prog-choices" role="group" aria-label="Ask for a trial">
        {ask.map((r) => (
          <button key={r.id} data-nav type="button" disabled={Boolean(busy) || !r.available} onClick={() => act('ask_trial', r.id)}>
            <strong>{r.label}</strong>
            <small>{(!why && r.reason) || r.detail}</small>
          </button>
        ))}
      </div>
      {why && <p className="prog-quiet">{why}</p>}
    </Section>
  );
}

function Training({ v, short, busy, act, onPage }: { v: FootballPageView; short: ReturnType<Game['football']>; busy?: string; act: Do; onPage: (page: PageId) => void }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <div className="prog-spread">
      <div>
        <Section title="What you work on"><Choices label="Training focus" options={v.focuses} blocked={busy} onPick={(id) => act('focus', id)} /></Section>
        <Section title="How hard you go at it"><Choices label="Attitude" options={v.attitudes} blocked={busy} onPick={(id) => act('attitude', id)} /></Section>
        <Section title="Where you play"><Choices label="Position" options={v.positions.options} blocked={busy ?? v.positions.locked} onPick={(id) => act('position', id)} /></Section>
      </div>
      <div>
        <Scouting short={short} busy={busy} act={act} />
        <Section title="Your game">
          <dl className="prog-words">
            {v.skills.map((s) => <div key={s.id}><dt>{s.label}</dt><dd>{s.word}</dd></div>)}
          </dl>
        </Section>
        {short.schoolOpen && (
          <Section title="School matches">
            <p className="prog-quiet">{short.doubleUp ? 'You play for the school as well. Twice the games, and the homework notices.' : 'You play for the club only.'}</p>
            <button data-nav type="button" className="prog-button" disabled={Boolean(busy)} onClick={() => act(short.doubleUp ? 'club_only' : 'double_up')}>
              {short.doubleUp ? 'Drop the school team' : 'Play for the school too'}
            </button>
          </Section>
        )}
        <Section title="Leaving">
          {leaving ? (
            <>
              <p className="prog-quiet">Your playing days end here. The record stays.</p>
              <p className="prog-row">
                <button data-nav type="button" className="prog-button" disabled={Boolean(busy)} onClick={() => { setLeaving(false); act('leave'); onPage('football'); }}>Stop playing</button>
                <button data-nav type="button" className="prog-button" onClick={() => setLeaving(false)}>Stay</button>
              </p>
            </>
          ) : <button data-nav type="button" className="prog-button" disabled={Boolean(busy)} onClick={() => setLeaving(true)}>Stop playing football…</button>}
        </Section>
      </div>
    </div>
  );
}

function Contract({ v }: { v: FootballPageView }) {
  const c = v.contract!;
  return (
    <Section title="Your terms">
      <dl className="prog-terms">{c.lines.map((l) => <div key={l.label}><dt>{l.label}</dt><dd>{l.value}</dd></div>)}</dl>
      {c.note && <p className="prog-quiet">{c.note}</p>}
    </Section>
  );
}

function Transfers({ t, busy, act }: { t: NonNullable<FootballPageView['transfers']>; busy?: string; act: Do }) {
  return (
    <div className="prog-spread">
      <div>
        <Section title="Where things stand">
          <p>{t.story ?? 'No club has come in for you.'} {t.window}</p>
          {t.stance && <p>{t.stance}</p>}
          {t.rule && <p className="prog-quiet">{t.rule}</p>}
        </Section>
        <Section title="What you can do">
          <ul className="prog-asks">
            {t.asks.map((a) => (
              <li key={a.id}>
                <button data-nav type="button" className="prog-button" disabled={Boolean(busy ?? a.blocked)} onClick={() => act(a.id)}>{a.label}</button>
                <small>{busy ?? a.blocked ?? a.hint}</small>
              </li>
            ))}
          </ul>
        </Section>
      </div>
      <div>
        {t.agent && (
          <Section title="Your agent">
            <p><PersonLink id={t.agent.npcId}>{t.agent.name}</PersonLink>. {t.agent.label}.</p>
            <p className="prog-quiet">{t.agent.line} Takes {t.agent.cut}.</p>
          </Section>
        )}
        <Section title="Clubs so far">
          {t.history.length === 0 ? <p className="prog-quiet">You have never moved.</p> : (
            <ol className="prog-seasons" tabIndex={0} aria-label="Moves">
              {t.history.map((h, i) => <li key={i}><span>{h.date}</span><span>{h.to}<small>from {h.from}</small></span><span className="num">{h.feeText}</span></li>)}
            </ol>
          )}
        </Section>
      </div>
    </div>
  );
}

function Media({ m, busy, act }: { m: NonNullable<FootballPageView['media']>; busy?: string; act: Do }) {
  return (
    <div className="prog-spread">
      <div>
        <Section title="Cuttings">
          {m.cuttings.length === 0 ? <p className="prog-quiet">Nobody has written about you yet.</p> : (
            <ol className="prog-cuttings">{m.cuttings.map((c) => <li key={c.key}><p>{c.text}</p><small>{c.date}</small></li>)}</ol>
          )}
        </Section>
      </div>
      <div>
        {m.interview.length > 0 && (
          <Section title="Talk to the paper">
            <Choices label="Interview" options={m.interview.map((i) => ({ ...i, on: false }))} blocked={busy ?? m.blocked} onPick={(id) => act('interview', id)} />
          </Section>
        )}
      </div>
    </div>
  );
}

function Post({ m, busy, act }: { m: ManagerView; busy?: string; act: Do }) {
  const [sure, setSure] = useState(false);
  return (
    <Section title={m.role === 'manager' ? 'The job' : 'Coaching'}>
      {m.board && <p>{m.board}</p>}
      <p>{m.record}</p>
      {m.wage && <p className="prog-quiet">Paid {m.wage}.</p>}
      {m.note && <p className="prog-quiet">{m.note}</p>}
      {m.trophies.length > 0 && <p>Won: {m.trophies.join(', ')}.</p>}
      {!m.between && (sure ? (
        <p className="prog-row">
          <button data-nav type="button" className="prog-button" disabled={Boolean(busy)} onClick={() => { setSure(false); act('resign'); }}>Yes, resign</button>
          <button data-nav type="button" className="prog-button" onClick={() => setSure(false)}>Stay</button>
        </p>
      ) : <button data-nav type="button" className="prog-button" disabled={Boolean(busy)} onClick={() => setSure(true)}>Resign…</button>)}
    </Section>
  );
}

function Squad({ m, busy, act }: { m: ManagerView; busy?: string; act: Do }) {
  return (
    <div className="prog-spread">
      <div>
        <Section title="Squad" aside="Bold: in your best eleven">
          <table className="prog-table prog-squad">
            <thead><tr><th scope="col">Player</th><th scope="col">Age</th><th scope="col">Position</th><th scope="col">For this level</th></tr></thead>
            <tbody>{m.squad.map((p, i) => <tr key={`${p.name}-${i}`} className={p.starts ? 'starts' : ''}><th scope="row">{p.name}</th><td>{p.age}</td><td>{p.pos}</td><td>{p.word}</td></tr>)}</tbody>
          </table>
          {m.short && <p className="prog-quiet">{m.short}</p>}
        </Section>
      </div>
      <div>
        <Section title="Shape"><Choices label="Formation" options={m.formations} blocked={busy} onPick={(id) => act('tactics', id)} /></Section>
        <Section title="Style"><Choices label="Style" options={m.styles} blocked={busy} onPick={(id) => act('tactics', id)} /></Section>
      </div>
    </div>
  );
}

function NotPlaying({ short, v, note, busy, act, age }: { short: ReturnType<Game['football']>; v: FootballPageView; note?: string; busy?: string; act: Do; age: number }) {
  return (
    <article className="programme prog-plain">
      <header className="prog-cover">
        <p className="prog-issue"><span>Football</span></p>
        <h1><span className="prog-side">{short.stopped ? 'Full time' : 'No club yet'}</span></h1>
        <p className="prog-where">
          {short.stopped ? `${short.stopped} ${short.apps} games, ${short.goals} goals.` : age < 5 ? 'Local sides start at five.' : 'There is a local side that takes anybody who turns up with boots.'}
        </p>
        {!short.stopped && (
          <p className="prog-row">
            <button data-nav type="button" className="prog-button prog-main" disabled={Boolean(busy ?? short.canJoin)} onClick={() => act('join')}>Turn up to training</button>
            {(busy ?? short.canJoin) && <small>{busy ?? short.canJoin}</small>}
          </p>
        )}
        {short.stopped && !short.canJoin && (
          <p className="prog-row"><button data-nav type="button" className="prog-button prog-main" disabled={Boolean(busy)} onClick={() => act('join')}>Play again</button></p>
        )}
      </header>
      {note && <p className="prog-note" role="status">{note}</p>}
      {v.seasons.length > 0 && <div className="prog-body"><Section title="Season by season"><Seasons v={v} /></Section></div>}
    </article>
  );
}
