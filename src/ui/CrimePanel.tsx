/**
 * The crime page: who you run with, where, what is on offer this month and what it risks, and what could be proved.
 * One plain screen in words (docs/CRIME_REDESIGN.md, owner review: no dashboards, no meters at zero, no nameless
 * places). Somebody with no ties to crime gets two sentences about their streets and nothing else open.
 *
 * Everything shown comes from paths/streetView.ts, which reads the save.
 */
import type { ReactNode } from 'react';
import type { Game } from '../engine/game';
import { formatDate } from '../engine/calendar';
import { ACTION_COOLDOWN_DAYS, type PathActionView } from '../paths/paths';
import { COOLDOWN_REASON, sortMoves } from '../paths/crimeBrief';
import { operationRisk } from '../paths/crime';
import { jobWords, streetView, type StreetView } from '../paths/streetView';
import { usePlayable } from './PathsPanel';
import { Action, Group, PanelHead } from './kit';
import { FraudGroup, SyndicateGroup } from './VenturesPanel';
import { Exile, Stash } from './HiddenMoney';
import { ageRuleReason } from '../engine/ageRules';

const HIDDEN_GROUPS = new Set(['Prison', 'Routine & rehabilitation', 'Licence conditions', 'Yard politics & hustles', 'People & correspondence', 'Legal & escape routes']);
/** Work that belongs to somebody with people under them. */
const RUNNING: readonly { group: string; title: string }[] = [
  { group: 'Crew and contacts', title: 'Your own people' },
  { group: 'Crew and turf', title: 'Other crews and shares' },
  { group: 'Scores and ops', title: 'A bigger job' },
  { group: 'Supply and opsec', title: 'Supply, and not being heard' },
  { group: 'Money', title: 'Somewhere to put the money' },
];
const WAY_OUT_IDS = new Set(['street_way_out', 'street_leave', 'crime_go_straight', 'knife_leave', 'crime_lie_low']);
const isWayOut = (id: string) => WAY_OUT_IDS.has(id) || id.startsWith('crime_end_');

interface Common { game: Game; onAct: (id: string) => void; onPlay: (id: string) => void; playable: Record<string, string | null> }

function Move({ game, action, onAct, onPlay, playable }: Common & { action: PathActionView }) {
  const locked = game.blocked || game.state.ended;
  const reason = locked ? 'Answer the card in front of you first.' : action.available ? undefined : action.reason ?? 'Not now.';
  const words = jobWords(game.sim, action.id, operationRisk(game.sim, action.id));
  const playableNow = Boolean(playable[action.id]) && !reason;
  return (
    <div className={playableNow ? 'path-action' : 'path-action solo'}>
      <Action label={action.label} hint={words || action.hint} reason={reason} onClick={() => onAct(action.id)} />
      {playableNow && (
        <button data-nav type="button" className="play-btn" title="Play it yourself: how well you do decides how it goes." onClick={() => onPlay(action.id)}>
          Play it
        </button>
      )}
    </div>
  );
}

/** Ready moves, then the ones that are shut with their reasons folded away. */
function Moves({ actions, empty, ...common }: Common & { actions: PathActionView[]; empty?: ReactNode }) {
  const { ready, notNow } = sortMoves(actions);
  const shut = notNow.filter((a) => a.reason !== COOLDOWN_REASON);
  return (
    <>
      {ready.map((a) => <Move key={a.id} action={a} {...common} />)}
      {ready.length === 0 && empty}
      {shut.length > 0 && (
        <Group title="Not yet, and why" collapsible className="not-now">
          {shut.map((a) => <Move key={a.id} action={a} {...common} />)}
        </Group>
      )}
    </>
  );
}

function People({ view }: { view: StreetView }) {
  return (
    <section className="street-part" aria-label="Who you run with">
      <h3>Who you run with</h3>
      {view.crew && <p>{view.crew.name}, {view.crew.ground}. You have been {view.crew.you} since {view.crew.since}.{view.crew.next ? ` ${view.crew.next}` : ''}</p>}
      {view.crew && view.people.length === 0 && <p>There is only you left at the moment. The others are inside, or gone.</p>}
      {view.link && <p>You answer to {view.link}</p>}
      {view.people.length > 0 && (
        <ul className="street-people">
          {view.people.map((p) => (
            <li key={p.id}><strong>{p.name}</strong><span>{p.what}</span><span className="meta">{p.how}</span></li>
          ))}
        </ul>
      )}
      {!view.crew && view.people.length === 0 && !view.link && <p>Nobody. Every risk is yours, and every penny.</p>}
      {view.across.length > 0 && (
        <>
          <h4>Across the road</h4>
          <ul className="street-people">
            {view.across.map((x) => <li key={x.name}><strong>{x.name}</strong><span>{x.ground}</span><span className="meta">{x.how}</span></li>)}
          </ul>
        </>
      )}
    </section>
  );
}

function Streets({ view }: { view: StreetView }) {
  return (
    <section className="street-part" aria-label="Where">
      <h3>Where</h3>
      {view.where.map((line) => <p key={line}>{line}</p>)}
      {view.crews.length > 0 && (
        <>
          <h4>Crews round here</h4>
          <ul className="street-people">
            {view.crews.map((x) => <li key={x.name}><strong>{x.name}</strong><span>{x.ground}</span><span className="meta">{x.how}</span></li>)}
          </ul>
        </>
      )}
      {view.news.length > 0 && (
        <>
          <h4>What people are saying</h4>
          <ul className="street-news">{view.news.map((n) => <li key={n}>{n}</li>)}</ul>
        </>
      )}
    </section>
  );
}

/** Who has hurt whom. Told in words, because it is not a game to anybody in it. */
function Beef({ view, children }: { view: StreetView; children?: ReactNode }) {
  if (!view.beef.length) return null;
  return (
    <section className="street-part" aria-label="Beef">
      <h3>Beef</h3>
      {view.beef.map((b) => (
        <div key={b.name}>
          <h4>{b.name}</h4>
          <p>{b.score}</p>
          {b.said.map((x) => <p key={x} className="meta">{x}</p>)}
        </div>
      ))}
      {children}
    </section>
  );
}

function Lines({ view, children }: { view: StreetView; children?: ReactNode }) {
  if (!view.lines.length && !children) return null;
  return (
    <section className="street-part" aria-label="Out of the city">
      <h3>Out of the city</h3>
      {view.lines.map((x) => <p key={x}>{x}</p>)}
      {children}
    </section>
  );
}

export function CrimePanel({ game, onChange, onPlay }: { game: Game; onChange: () => void; onPlay: (actionId: string) => void }) {
  const s = game.state;
  const c = s.player.paths.crime;
  const view = streetView(game.sim);
  const actions = game.pathActions().filter((a) => a.path === 'crime' && !HIDDEN_GROUPS.has(a.group ?? ''));
  const playable = usePlayable(game, actions.map((a) => a.id));
  const common: Common = { game, playable, onPlay, onAct: (id) => { if (game.takePathAction(id)) onChange(); } };
  const grown = !ageRuleReason(game.sim, 'crimeOrganised');
  const inside = c.busy === 'prison';

  const wayOut = actions.filter((a) => a.group === 'Another way' || isWayOut(a.id));
  const running = c.active && c.rank >= 2 ? RUNNING.map((r) => ({ ...r, list: actions.filter((a) => a.group === r.group) })).filter((r) => r.list.length) : [];
  const grouped = new Set<string>([...RUNNING.map((r) => r.group), 'Another way', 'Beef', 'A line']);
  const beef = actions.filter((a) => a.group === 'Beef');
  const lines = actions.filter((a) => a.group === 'A line');
  // Taking somebody on is street work too: a beginner sees it once it is possible.
  const early = c.rank < 2 ? actions.filter((a) => a.id === 'crime_recruit' && a.available) : [];
  const offers = [...actions.filter((a) => !grouped.has(a.group ?? '') && !isWayOut(a.id)), ...early];
  const used = c.lastActionDay !== undefined && s.day - c.lastActionDay < ACTION_COOLDOWN_DAYS;
  const involved = view.inLife || inside || Boolean(view.against);

  if (!involved) {
    const start = offers.filter((a) => a.id === 'crime_join' || a.available);
    return (
      <div className="crime-workspace street-screen">
        <PanelHead kicker="Crime" title={s.player.neighbourhood}>
          <p>{view.standing}</p>
        </PanelHead>
        <Streets view={view} />
        {(view.music || wayOut.length > 0) && (
          <section className="street-part" aria-label="Another way">
            <h3>{view.music ? 'The music' : 'Another way'}</h3>
            {view.music && <p>{view.music}</p>}
            <Moves {...common} actions={wayOut} />
          </section>
        )}
        {start.length > 0 && !ageRuleReason(game.sim, 'crime') && (
          <Group title="If you went looking for it" collapsible>
            <Moves {...common} actions={start} />
          </Group>
        )}
        {grown && (
          <Group title="Crimes done at a desk" collapsible>
            <FraudGroup game={game} onChange={onChange} />
            {s.syndicate && <SyndicateGroup game={game} onChange={onChange} />}
          </Group>
        )}
      </div>
    );
  }

  return (
    <div className="crime-workspace street-screen">
      <PanelHead kicker="Crime" title={view.crew ? view.crew.name : s.player.neighbourhood}>
        <p>{view.standing}</p>
      </PanelHead>

      <div className="street-columns">
        <div>
          <section className="street-part" aria-label="On offer">
            <h3>On offer this month</h3>
            {inside ? <p>Nothing. The work goes on without you.</p> : (
              <>
                {used && <p>You have done your month’s work. The next chance is {formatDate(c.lastActionDay! + ACTION_COOLDOWN_DAYS, s.region)}.</p>}
                <Moves {...common} actions={offers} empty={used ? undefined : <p>Nothing worth the risk has come up.</p>} />
              </>
            )}
          </section>
          {!inside && running.length > 0 && (
            <section className="street-part" aria-label="Running things">
              <h3>Running things</h3>
              {running.map((r) => (
                <Group key={r.group} title={r.title} collapsible>
                  <Moves {...common} actions={r.list} />
                </Group>
              ))}
              <Group title="Cash and where it sits" collapsible>
                <Stash game={game} onChange={onChange} />
                <Exile game={game} onChange={onChange} />
              </Group>
            </section>
          )}
          {!inside && grown && (
            <Group title="Crimes done at a desk" collapsible open={Boolean(s.syndicate)}>
              {(s.syndicate || c.rank >= 3) && <SyndicateGroup game={game} onChange={onChange} />}
              <FraudGroup game={game} onChange={onChange} />
            </Group>
          )}
        </div>
        <div>
          {(view.inLife || view.people.length > 0) && <People view={view} />}
          <Beef view={view}>{!inside && beef.length > 0 && <Moves {...common} actions={beef} />}</Beef>
          <Lines view={view}>{!inside && lines.length > 0 ? <Moves {...common} actions={lines} /> : undefined}</Lines>
          <Streets view={view} />
          {view.against && (
            <section className={view.against.hot ? 'street-part street-hot' : 'street-part'} aria-label="What is against you">
              <h3>What is against you</h3>
              <p>{view.against.text}</p>
              {view.carrying && <p>You are carrying a knife. If you are searched, that is a court date on its own.</p>}
              {view.money && <p>{view.money}</p>}
            </section>
          )}
          {!inside && (view.music || wayOut.length > 0) && (
            <section className="street-part" aria-label="Ways out">
              <h3>Ways out</h3>
              {view.music && <p>{view.music}</p>}
              <Moves {...common} actions={wayOut} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
