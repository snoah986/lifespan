/**
 * Work & school pages built around the week: Today (where the hours go, and what to put down), Clubs and the Job
 * market. The rules live in systems/week.ts; this only shows them and calls the Game.
 */
import { byRegion } from '../world/countries';
import { Topics } from './Topics';
import { useState } from 'react';
import type { Game } from '../engine/game';
import { JOB_HOURS, type Commitment } from '../systems/week';
import { declineDoor, offeredDoors, takeDoor } from '../systems/careerDoors';
import { Portrait } from './frame/Portrait';
import { PersonLink } from './frame/Profiles';
import { subjectOf } from './frame/YouPanel';
import type { Intensity } from '../minigames/types';
import { quickGigsFor, takeQuickGig } from '../systems/careerOverview';
import { formatMoney, multiply } from '../engine/money';
import { JobMarket } from './Openings';
import { ActionRow } from './SchoolPanel';
import { Action, Group, PanelHead } from './kit';
import { COMMITMENT_PAGE, openDoors, workMenu } from './frame/workMenu';
import type { PageId } from './frame/sections';

const EFFORT: { id: Intensity; label: string }[] = [
  { id: 'minimal', label: 'Ease off' },
  { id: 'standard', label: 'Steady' },
  { id: 'intense', label: 'All in' },
];

export function WeekBar({ game }: { game: Game }) {
  const week = game.week();
  if (week.total === 0) return null;
  const scale = Math.max(week.total, week.used);
  return (
    <div className={`week-bar${week.over ? ' over' : ''}`} role="img" aria-label={`${week.used} of ${week.total} hours taken`}>
      {week.items.map((c) => (
        <span key={c.id} className={`week-slice kind-${c.kind}`} style={{ width: `${(c.hours / scale) * 100}%` }} title={`${c.label}: ${c.hours} hours`}>
          {c.hours / scale >= 0.12 && <em>{c.label}</em>}
        </span>
      ))}
      {week.free > 0 && (
        <span className="week-slice week-free" style={{ width: `${(week.free / scale) * 100}%` }}>
          {week.free / scale >= 0.12 && <em>Free</em>}
        </span>
      )}
    </div>
  );
}

export function TodayPage({ game, onChange, onPage }: { game: Game; onChange: () => void; onPage: (p: PageId) => void }) {
  const [note, setNote] = useState<string>();
  const [asking, setAsking] = useState<string>();
  const week = game.week();
  const { more } = workMenu(game);
  const job = game.state.player.job;
  const drop = (c: Commitment) => {
    setNote(game.dropCommitment(c.id));
    setAsking(undefined);
    onChange();
  };
  if (game.age < 5) return <div className="week-page"><PanelHead kicker="Today" title="Nothing to be on time for" /><p className="meta">School starts at five.</p></div>;
  return (
    <div className="week-page">
      <PanelHead kicker="Your week" title={week.over ? 'Too much on' : week.free === 0 ? 'Full up' : week.items.length === 0 ? 'Wide open' : `${week.free} hours free`}>
        <p className="meta">
          {week.over
            ? `Your week needs ${week.used} hours and has ${week.total}. Until something goes, you get more tired each month and do everything worse.`
            : `${week.used} of ${week.total} hours are taken. Anything new has to fit in what is left.`}
        </p>
      </PanelHead>
      <WeekBar game={game} />
      {note && <p className="shift-note" role="status">{note}</p>}
      <ul className="week-list">
        {week.items.map((c) => {
          const blocked = game.dropBlocked(c);
          const fixed = blocked === 'This one is not yours to drop.';
          return (
            <li key={c.id}>
              <span className={`week-dot kind-${c.kind}`} aria-hidden />
              <span className="week-name">
                <strong>{c.label}</strong>
                <small>{c.hours} hours a week</small>
              </span>
              {c.kind === 'job' && job && (
                <span className="segmented" role="group" aria-label="Effort at work">
                  {EFFORT.map((e) => (
                    <button key={e.id} data-nav type="button" className={job.intensity === e.id ? 'active' : ''} aria-pressed={job.intensity === e.id} title={`${JOB_HOURS[e.id]} hours a week`} onClick={() => { setNote(game.setIntensity(e.id)); onChange(); }}>
                      {e.label}
                    </button>
                  ))}
                </span>
              )}
              {COMMITMENT_PAGE[c.kind] !== 'today' && <button data-nav type="button" className="week-open" onClick={() => onPage(COMMITMENT_PAGE[c.kind])}>Open</button>}
              {!fixed && (asking === c.id ? (
                <span className="week-confirm">
                  <button data-nav type="button" className="week-drop sure" onClick={() => drop(c)}>Yes, drop it</button>
                  <button data-nav type="button" onClick={() => setAsking(undefined)}>Keep it</button>
                </span>
              ) : (
                <button data-nav type="button" className="week-drop" disabled={Boolean(blocked)} title={blocked} onClick={() => setAsking(c.id)}>Drop</button>
              ))}
            </li>
          );
        })}
      </ul>
      <Topics game={game} ids={['hustle']} onChange={onChange} />
      {more.length > 0 && (
        <Group title="Also open to you">
          <div className="acts">
            {more.map((m) => <Action key={m.id} label={m.label} hint={m.hint} onClick={() => onPage(m.id)} />)}
          </div>
        </Group>
      )}
    </div>
  );
}

/** The school activities that take a regular slot in the week. */
const CLUB_ACTIONS = new Set(['club', 'society', 'band', 'team', 'sports_day']);

export function ClubsPage({ game, onChange, onPage }: { game: Game; onChange: () => void; onPage: (p: PageId) => void }) {
  const [note, setNote] = useState<string>();
  const mine = game.week().items.filter((c) => c.kind === 'club' || c.kind === 'band' || c.kind === 'team');
  const actions = game.schoolActions().filter((a) => CLUB_ACTIONS.has(a.id));
  const playing = Boolean(game.football().joined);
  const sport = byRegion(game.state.region, { uk: 'Football', us: 'Soccer', de: 'Football' });
  const say = (text: string | undefined) => {
    setNote(text);
    onChange();
  };
  return (
    <div className="week-page">
      <PanelHead kicker="After the bell" title="Clubs, sport and music">
        <p className="meta">Each one takes hours every week. The good ones open doors later.</p>
      </PanelHead>
      <WeekBar game={game} />
      {note && <p className="shift-note" role="status">{note}</p>}
      {mine.length > 0 && (
        <ul className="week-list">
          {mine.map((c) => (
            <li key={c.id}>
              <span className={`week-dot kind-${c.kind}`} aria-hidden />
              <span className="week-name"><strong>{c.label}</strong><small>{c.kind === 'team' ? `${c.hours} hours a week, until term ends` : `${c.hours} hours a week`}</small></span>
              {c.kind !== 'team' && <button data-nav type="button" className="week-drop" disabled={Boolean(game.dropBlocked(c))} title={game.dropBlocked(c)} onClick={() => say(game.dropCommitment(c.id))}>Leave</button>}
            </li>
          ))}
        </ul>
      )}
      {actions.length > 0 && (
        <Group title="Take something up" meta="Uses one of this term’s three activities">
          <div className="acts">
            {actions.map((a) => <ActionRow key={a.id} action={a} onTake={(id, option) => say(game.takeSchoolAction(id, option))} />)}
          </div>
        </Group>
      )}
      {(playing || game.age <= 25) && <Group title={sport}><Action label={playing ? `Go to ${sport}` : `Find a ${sport.toLowerCase()} club`} hint={playing ? 'Your club, matches and training.' : 'Local sides take anyone who turns up.'} onClick={() => onPage('football')} /></Group>}
    </div>
  );
}

/** Job market: names put forward for you, the adverts, a day's cash work, and the bigger changes a life could make. */
export function JobMarketPage({ game, onChange, onPage }: { game: Game; onChange: () => void; onPage: (p: PageId) => void }) {
  const [note, setNote] = useState<string>();
  const doors = openDoors(game);
  const offers = offeredDoors(game.sim);
  const gigs = game.state.player.job || game.state.player.retired ? [] : quickGigsFor(game.sim);
  const busy = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const answer = (text: string) => {
    setNote(text);
    onChange();
  };
  return (
    <div className="week-page">
      <WeekBar game={game} />
      {note && <p className="shift-note" role="status">{note}</p>}
      {offers.map((d) => (
        <section key={d.id} className="door-offer">
          <Portrait who={subjectOf(game.state.npcs[d.openerId]!, game.state.day)} size={56} />
          <div>
            <h3>{d.title}</h3>
            <p className="meta"><PersonLink id={d.openerId}>{d.opener}</PersonLink> put your name forward. {d.daysLeft > 14 ? `Open for about ${Math.round(d.daysLeft / 7)} more weeks.` : 'It closes any day now.'}</p>
            <p>{d.text}</p>
            <div className="acts">
              <Action label="Take it" hint={game.state.player.job ? 'You start straight away, and leave the job you have.' : 'You start straight away. No interview.'} reason={busy ?? d.blocked} onClick={() => answer(takeDoor(game.sim, d.id))} />
              <Action label="Say no, kindly" hint="It may come round again in a few years." reason={busy} onClick={() => answer(declineDoor(game.sim, d.id))} />
            </div>
          </div>
        </section>
      ))}
      <JobMarket game={game} onChange={onChange} />
      {gigs.length > 0 && (
        <Group title="A day’s cash" meta="Once a week">
          <div className="acts">
            {gigs.map((g) => <Action key={g.id} label={g.label} hint={`${g.hint} ${formatMoney(multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), g.pay), { date: game.state.day })}.`} reason={busy} onClick={() => answer(takeQuickGig(game.sim, g.id))} />)}
          </div>
        </Group>
      )}
      {doors.length > 0 && (
        <Group title="Bigger changes">
          <div className="acts">
            {doors.map((d) => <Action key={d.page} label={d.label} hint={d.what} reason={d.noRoom} onClick={() => onPage(d.page)} />)}
          </div>
        </Group>
      )}
    </div>
  );
}
