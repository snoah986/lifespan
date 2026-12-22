/**
 * Meeting someone (Love & family → Dating). At 18 and over: whatever this year offers, a paper column, a site or an
 * app, one profile at a time. At 16 and 17: people your own age you already know. Rules live in systems/dateApp.ts
 * and systems/teenLove.ts.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import { ageOf, playerAge } from '../engine/sim';
import type { Person } from '../engine/state';
import {
  DATE_PLACES, OPENERS, answerProfile, answerRequest, dateBlocker, dateCost, datingClosed, datingServices, deckBlocker, drawDeck, endMatch,
  goOnDate, joinDating, makeOfficial, matchesOf, officialBlocker, sayHello, serviceBlocker, setDatingChoices,
  type DateMatch, type DatePlace, type DateProfile, type DateTone, type DatingService, type Seeking,
} from '../systems/dateApp';
import { askOut, teenBlocker, teenCircle, teenYears } from '../systems/teenLove';
import type { Npc } from '../engine/state';
import { Portrait } from './frame/Portrait';
import { subjectOf } from './frame/YouPanel';
import { Action, Group, LockNote } from './kit';
import './dating.css';

type Act = (fn: () => string) => void;

export function DatingPage({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const act: Act = (fn) => {
    setNote(fn());
    onChange();
  };
  const said = note && <p className="shift-note" role="status">{note}</p>;
  if (playerAge(game.sim) < 18) return <Teen game={game} act={act} said={said} />;
  const shut = datingClosed(game.sim);
  if (shut) return <>{said}<LockNote title="Not looking">{shut}</LockNote></>;
  const app = game.state.dateApp;
  const services = datingServices(game.sim);
  const service = services.find((x) => x.id === app?.service);
  return (
    <div className="date-page">
      {said}
      {app && service ? <Deck game={game} service={service} act={act} /> : <Choose game={game} services={services} act={act} />}
      {matchesOf(game.sim).length > 0 && (
        <section aria-label="People you are talking to">
          <h3 className="date-h">Talking to</h3>
          <div className="date-matches">
            {matchesOf(game.sim).map(({ match, npc }) => <Match key={npc.id} game={game} match={match} npc={npc} act={act} />)}
          </div>
        </section>
      )}
      {app && service && (
        <Group title="Who you are looking for" meta={service.name} collapsible>
          <Choices game={game} act={act} />
          <h4 className="date-h">Somewhere else to look</h4>
          <ServiceList game={game} services={services.filter((x) => x.id !== service.id)} act={act} />
        </Group>
      )}
    </div>
  );
}

function Choose({ game, services, act }: { game: Game; services: DatingService[]; act: Act }) {
  return (
    <section>
      <h3 className="date-h">How people meet this year</h3>
      <ServiceList game={game} services={services} act={act} />
    </section>
  );
}

function ServiceList({ game, services, act }: { game: Game; services: DatingService[]; act: Act }) {
  const seeking = game.state.dateApp?.seeking;
  if (services.length === 0) return <p className="meta">Nothing else this year.</p>;
  return (
    <div className="acts">
      {services.map((x) => (
        <Action key={x.id} label={x.name} hint={x.line} reason={seeking ? serviceBlocker(game.sim, x.id, seeking) : undefined} onClick={() => act(() => joinDating(game.sim, x.id))} />
      ))}
    </div>
  );
}

function Choices({ game, act }: { game: Game; act: Act }) {
  const a = game.state.dateApp!;
  const set = (patch: Parameters<typeof setDatingChoices>[1]) => act(() => { setDatingChoices(game.sim, patch); return ''; });
  return (
    <div className="dating-filters">
      <label>
        Show me
        <select data-nav value={a.seeking} onChange={(e) => set({ seeking: e.target.value as Seeking })}>
          <option value="women">Women</option>
          <option value="men">Men</option>
          <option value="everyone">Everyone</option>
        </select>
      </label>
      <label>
        Age from
        <input data-nav type="number" min={18} max={95} value={a.minAge} onChange={(e) => { const v = Number(e.target.value); if (v >= 18) set({ minAge: v }); }} />
      </label>
      <label>
        to
        <input data-nav type="number" min={18} max={99} value={a.maxAge} onChange={(e) => { const v = Number(e.target.value); if (v >= 18) set({ maxAge: v }); }} />
      </label>
    </div>
  );
}

const asPerson = (p: DateProfile) => ({ ...p, pronouns: undefined }) as unknown as Person;

function Deck({ game, service, act }: { game: Game; service: DatingService; act: Act }) {
  const a = game.state.dateApp!;
  const day = game.state.day;
  const p = a.deck[0];
  const why = deckBlocker(game.sim);
  return (
    <section className={`date-deck date-${service.kind}`} aria-label={service.name}>
      <header>
        <strong>{service.name}</strong>
        {p && <span className="meta">{a.deck.length === 1 ? 'Last one this week' : `${a.deck.length} this week`}</span>}
      </header>
      {!p ? (
        <div className="date-empty">
          <p>{why ?? 'There are people here you have not seen.'}</p>
          {!why && <button data-nav type="button" className="opening-apply" onClick={() => act(() => drawDeck(game.sim))}>{service.kind === 'paper' ? 'Read this week’s notices' : service.kind === 'people' ? 'Ask who is around' : 'See this week’s people'}</button>}
        </div>
      ) : (
        <article className="date-card" key={p.id}>
          {service.kind !== 'paper' && <Portrait who={subjectOf(asPerson(p), day)} size={132} />}
          <div className="date-words">
            {service.kind === 'paper' ? null : (
              <>
                <h3>{p.firstName}, {ageOf(asPerson(p), day)}</h3>
                <p className="meta">{p.work} · {p.area}</p>
              </>
            )}
            <p className="date-line">{p.lines[0]}</p>
            <p className="date-line">{p.lines[1]}</p>
          </div>
          <div className="date-answer">
            <button data-nav type="button" className="link" onClick={() => act(() => answerProfile(game.sim, p.id, false).text)}>{service.kind === 'paper' ? 'Turn the page' : 'Not for me'}</button>
            <button data-nav type="button" className="opening-apply" onClick={() => act(() => answerProfile(game.sim, p.id, true).text)}>{service.kind === 'paper' ? 'Write to them' : 'Yes'}</button>
          </div>
        </article>
      )}
    </section>
  );
}

function feeling(npc: Npc): string {
  const r = npc.relationship;
  return r >= 60 ? 'Very keen' : r >= 45 ? 'Keen' : r >= 25 ? 'Interested' : r >= 10 ? 'Curious' : 'Cooling';
}

function Match({ game, match, npc, act }: { game: Game; match: DateMatch; npc: Npc; act: Act }) {
  const sim = game.sim;
  const why = dateBlocker(sim, npc.id);
  const notYet = officialBlocker(sim, npc.id);
  return (
    <article className="date-match">
      <header>
        <Portrait who={subjectOf(npc, game.state.day)} size={56} />
        <div>
          <strong>{npc.firstName} {npc.surname}, {ageOf(npc, game.state.day)}</strong>
          <p className="meta">{feeling(npc)}{match.dates > 0 ? ` · out together ${match.dates === 1 ? 'once' : match.dates === 2 ? 'twice' : `${match.dates} times`}` : ''}</p>
          <p className="meta">{match.lines.join(' ')}</p>
        </div>
      </header>
      {!match.opened ? (
        <div className="acts">
          {(Object.keys(OPENERS) as DateTone[]).map((t) => <Action key={t} label={OPENERS[t].label} hint={OPENERS[t].hint} onClick={() => act(() => sayHello(sim, npc.id, t))} />)}
        </div>
      ) : match.asking ? (
        <div className="acts">
          <Action label="Say no and report it" hint="You have met once." onClick={() => act(() => answerRequest(sim, npc.id, false))} />
          <Action label="Send the money" hint="Most of a week’s wages." onClick={() => act(() => answerRequest(sim, npc.id, true))} />
        </div>
      ) : (
        <>
          {why ? <p className="date-why">{why}</p> : (
            <div className="acts">
              {(Object.keys(DATE_PLACES) as DatePlace[]).map((place) => {
                const cost = dateCost(sim, place);
                return <Action key={place} label={DATE_PLACES[place].label} hint={cost.units === 0n ? 'Free' : formatMoney(cost, { date: game.state.day })} reason={dateBlocker(sim, npc.id, place)} onClick={() => act(() => goOnDate(sim, npc.id, place))} />;
              })}
            </div>
          )}
          {match.goodDates > 0 && <Action label="Stop seeing other people" hint={`You and ${npc.firstName}, officially.`} reason={notYet} onClick={() => act(() => makeOfficial(sim, npc.id))} />}
        </>
      )}
      <button data-nav type="button" className="link" onClick={() => act(() => endMatch(sim, npc.id))}>End it politely</button>
    </article>
  );
}

function Teen({ game, act, said }: { game: Game; act: Act; said: React.ReactNode }) {
  if (!teenYears(game.sim)) return <LockNote title="Not yet">There is plenty of time.</LockNote>;
  const why = teenBlocker(game.sim);
  const circle = teenCircle(game.sim);
  return (
    <div className="date-page">
      {said}
      <h3 className="date-h">People you know</h3>
      {why ? <p className="date-why">{why}</p> : circle.length === 0 ? <p className="meta">Nobody your age comes to mind. School, clubs and friends are where that changes.</p> : (
        <div className="date-matches">
          {circle.map((n) => (
            <article className="date-match" key={n.id}>
              <header>
                <Portrait who={subjectOf(n, game.state.day)} size={56} />
                <div>
                  <strong>{n.firstName} {n.surname}, {ageOf(n, game.state.day)}</strong>
                  <p className="meta">{n.bond === 'friend' ? 'A friend' : n.context === 'school' ? 'From school' : 'From round here'}</p>
                </div>
              </header>
              <Action label="Ask to the pictures" hint="Worst case, a long walk home." onClick={() => act(() => askOut(game.sim, n.id))} />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
