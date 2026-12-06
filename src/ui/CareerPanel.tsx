/**
 * The Career tab (phase 2 of the workspace split): Overview, Job Market, Armed Forces & Intelligence and
 * Receipts & Reputation. Crime and fame live in their own top-level tabs, so nothing here is an accordion.
 * Copy stays plain; the numbers come from careerOverview.ts and the path engine.
 */
import { useState, type ReactNode } from 'react';
import type { Game } from '../engine/game';
import { yearOfDay } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import { weeklyWage } from '../engine/sim';
import { careerById } from '../data/careers';
import { INTENSITY_RULES } from '../minigames/types';
import { CLEARANCE_LABELS, MAX_RANK, rankTitle } from '../paths/types';
import {
  CAREER_MOVES,
  QUICK_GIGS,
  careerPowerMove,
  careerReceipts,
  careerSpotlight,
  poachMeter,
  promotionMeter,
  takeQuickGig,
  type CareerMove,
} from '../systems/careerOverview';
import { CAREER_TABS, CAREER_PATH_TABS, type CareerTab } from './tabs';
import { CareerDoors } from './CareerDoors';
import { NotableCareerStudio } from './NotableCareerStudio';
import { JobMarket } from './Openings';
import { PathsPanel } from './PathsPanel';
import { Action, Group, Meter, PanelHead, Pill, Pills } from './kit';
import { NOTABLE_CAREER_LIST } from '../notable/careers';
import { notableSummary } from '../notable/engine';
import type { NotableCareerId } from '../notable/types';

const GRADE_LABEL: Record<string, string> = { fail: 'Disaster', poor: 'Poor', fair: 'Fair', good: 'Good', excellent: 'Excellent' };

function perksOf(game: Game): string[] {
  const job = game.state.player.job;
  if (!job) return [];
  const perks = [`${INTENSITY_RULES[job.intensity].sessionsPerMonth} shift${INTENSITY_RULES[job.intensity].sessionsPerMonth === 1 ? '' : 's'} a month`];
  if (job.level >= 1) perks.push('Senior grade: a say in how the work is done');
  if (job.level >= 2) perks.push('Top grade: the difficult work comes to you');
  if ((job.raise ?? 0) > 0) perks.push(`Pay ${Math.round((job.raise ?? 0) * 100)}% above the grade`);
  if (job.mastery >= 12) perks.push('Trusted with the jobs nobody else gets');
  if (job.performance >= 0.7) perks.push('A good word already in the file');
  return perks;
}

function JobHero({ game }: { game: Game }) {
  const s = game.state;
  const job = s.player.job;
  const career = job ? careerById(job.careerId) : undefined;
  if (!job || !career) {
    return (
      <Group title="Current work">
        <p className="meta">
          {s.player.retired
            ? 'Retired. The record is closed and the alarm clock is in a drawer.'
            : game.age < 16
              ? `No job yet. You are ${game.age}; work starts after school, and the Job Market shows what is out there.`
              : 'No current job. The Job Market has what is hiring, and quick gigs pay something this week.'}
        </p>
      </Group>
    );
  }
  const promo = promotionMeter(game.sim);
  const poach = poachMeter(game.sim);
  const pay = weeklyWage(game.sim);
  return (
    <section className="job-hero">
      <header>
        <p className="panel-kicker">You are a</p>
        <h2>{career.titles[job.level]}</h2>
        <p className="meta">{career.advert}</p>
      </header>
      <Pills>
        <Pill label="Pay" value={`${formatMoney(pay, { date: s.day })}/wk`} tone="good" />
        <Pill label="Since" value={yearOfDay(job.startDay)} />
        <Pill label="Grade" value={['Entry', 'Senior', 'Top'][job.level]!} />
        <Pill label="Hours" value={`${INTENSITY_RULES[job.intensity].sessionsPerMonth} shifts`} />
        <Pill label="Stress" value={`${Math.round(s.player.stress)}/100`} tone={s.player.stress >= 65 ? 'bad' : 'neutral'} />
      </Pills>
      <div className="career-meters">
        <div className="career-meter">
          <Meter label="Promotion meter" value={promo.value} tone="good" word={promo.label} />
          <p className="meta">{promo.hint}</p>
        </div>
        <div className="career-meter">
          <Meter label="Poach meter" value={poach.value} tone="accent" word={poach.label} />
          <p className="meta">{poach.hint}</p>
        </div>
      </div>
      <ul className="perk-list">
        {perksOf(game).map((perk) => <li key={perk}>{perk}</li>)}
      </ul>
    </section>
  );
}

function PowerPlays({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const job = game.state.player.job;
  const locked = game.blocked || game.state.ended;
  const play = (id: CareerMove) => {
    if (locked || !job) return;
    setNote(careerPowerMove(game.sim, id));
    onChange();
  };
  return (
    <Group title="On-the-job power plays" meta="Once each, whenever you like" collapsible open>
      <p className="meta">Small moves that change how the job sees you. They cost stress, favours or a little goodwill.</p>
      {note && <p className="shift-note">{note}</p>}
      <div className="power-plays">
        {(Object.keys(CAREER_MOVES) as CareerMove[]).map((id) => (
          <Action
            key={id}
            label={CAREER_MOVES[id].label}
            hint={CAREER_MOVES[id].hint}
            reason={!job ? 'No job to play politics in.' : locked ? 'Answer the card in front of you first.' : undefined}
            onClick={() => play(id)}
          />
        ))}
      </div>
    </Group>
  );
}

function Spotlight({ game }: { game: Game }) {
  const spotlight = careerSpotlight(game.sim);
  if (!spotlight) {
    return (
      <Group title="Side path in the spotlight" collapsible>
        <p className="meta">Nothing on the side. Join the forces, or the service, and this slot keeps an eye on it.</p>
      </Group>
    );
  }
  const facts: ReactNode[] = [];
  if (spotlight.id === 'military') facts.push(`${spotlight.deployments} tour${spotlight.deployments === 1 ? '' : 's'} overseas`);
  if (spotlight.id === 'intelligence') {
    facts.push(`${spotlight.missions} mission${spotlight.missions === 1 ? '' : 's'} run`);
    if (spotlight.clearance !== undefined) facts.push(`Clearance: ${CLEARANCE_LABELS[spotlight.clearance ?? 0]}`);
    if (spotlight.cover && spotlight.cover !== 'none') facts.push(`Cover: ${spotlight.cover === 'deep' ? 'deep cover' : 'a civilian identity'}`);
  }
  if (spotlight.decorations.length) facts.push(`Medals: ${spotlight.decorations.join(', ')}`);
  return (
    <Group title="Side path in the spotlight" meta={spotlight.name} collapsible open>
      <p className="path-rank">{spotlight.title}</p>
      <Meter label="Towards promotion" value={spotlight.standing} tone="good" />
      <Meter label={spotlight.heatLabel} value={spotlight.heat} tone="bad" />
      <ul className="path-facts">{facts.map((fact) => <li key={String(fact)}>{fact}</li>)}</ul>
    </Group>
  );
}

function SessionHistory({ game }: { game: Game }) {
  const recent = (game.state.sessions ?? []).slice(-8).reverse();
  if (recent.length === 0) return null;
  return (
    <Group title="Recent sessions" meta={`${recent.length} shown`} collapsible>
      <ol className="career-entries">
        {recent.map((r, i) => (
          <li key={`${r.day}-${i}`}>
            <span className="meta">{yearOfDay(r.day)} · {r.played ? 'played' : 'left to chance'}</span>
            <strong>{r.label}</strong>
            <p>{r.completed ? GRADE_LABEL[r.grade] : 'Walked away'}</p>
          </li>
        ))}
      </ol>
    </Group>
  );
}

function Receipts({ game }: { game: Game }) {
  const receipts = careerReceipts(game.sim);
  return (
    <div className="career-receipts">
      <Group title="Reputation" meta={receipts.reputationWord} collapsible open>
        <Meter label="Work reputation" value={receipts.reputation} tone={receipts.reputation >= 50 ? 'good' : 'bad'} word={receipts.reputationWord} />
        <p className="meta">{receipts.interviewNote}</p>
        {receipts.flags.length > 0 && (
          <ul className="path-facts">
            {receipts.flags.map((flag) => <li key={flag} className="flag">Background flag: {flag.replace(/_/g, ' ')}</li>)}
          </ul>
        )}
      </Group>
      <Group title="Role timeline" meta={receipts.timeline.length ? `${receipts.timeline.length} entries` : 'Nothing yet'} collapsible open>
        {receipts.timeline.length ? (
          <ol className="career-entries">
            {receipts.timeline.map((entry, i) => (
              <li key={`${entry.day}-${i}`}>
                <span className="meta">{yearOfDay(entry.day)} · age {entry.age}</span>
                <strong>{entry.title}</strong>
                <p>{entry.text}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="meta">Your first job puts the first line here: role, employer and the day you started.</p>
        )}
      </Group>
      <Group title="Turning points" meta={receipts.turningPoints.length ? `${receipts.turningPoints.length} on the record` : 'None yet'} collapsible open>
        {receipts.turningPoints.length ? (
          <ol className="career-entries">
            {receipts.turningPoints.map((entry, i) => (
              <li key={`${entry.day}-${i}`}>
                <span className="meta">{yearOfDay(entry.day)} · age {entry.age}</span>
                <strong>{entry.title}</strong>
                <p>{entry.text}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="meta">Power moves, raises and exits show up here. They are what an interview asks about.</p>
        )}
      </Group>
    </div>
  );
}

function NotableBoard({ game, onPursue }: { game: Game; onPursue?: (id: NotableCareerId) => void }) {
  return (
    <Group title="Notable careers" meta="Nine tracks, nine entry scenes" collapsible open>
      <p className="meta">Stat-linked entry: scouts, selection boards, chambers, VCs and the table come to you. Ordinary 9-to-5 work stays in the Job Market.</p>
      <div className="notable-pursue-grid">
        {NOTABLE_CAREER_LIST.map((def) => {
          const summary = notableSummary(game.sim, def.id);
          const blocked = game.notableEntryBlocked(def.id);
          return (
            <Action
              key={def.id}
              label={def.label}
              hint={`${def.entry.kicker} · ${def.blurb}`}
              reason={blocked}
              tag={summary.active ? `Rung ${Math.min(5, summary.track!.tier + 1)}` : `Age ${def.minAge}+`}
              onClick={() => onPursue?.(def.id)}
            />
          );
        })}
      </div>
    </Group>
  );
}

function Market({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const hasJob = Boolean(game.state.player.job);
  const gig = (id: (typeof QUICK_GIGS)[number]['id']) => {
    setNote(takeQuickGig(game.sim, id));
    onChange();
  };
  return (
    <div className="career-market">
      <JobMarket game={game} onChange={onChange} />
      <Group title="Quick gigs" meta={hasJob ? 'You already have a job' : 'Cash this week'} collapsible open={!hasJob}>
        <p className="meta">Short work for people between jobs. It pays now and costs energy; it is not a career.</p>
        {note && <p className="shift-note">{note}</p>}
        {QUICK_GIGS.map((g) => (
          <Action
            key={g.id}
            label={g.label}
            hint={`${g.hint} About ${(g.pay * 100).toFixed(0)}% of a week's average pay.`}
            reason={hasJob ? 'Leave your job before taking odd work.' : game.blocked ? 'Answer the card first.' : undefined}
            onClick={() => gig(g.id)}
          />
        ))}
      </Group>
      <CareerDoors game={game} />
      <SessionHistory game={game} />
    </div>
  );
}

function Forces({ game, onChange, onPlay }: { game: Game; onChange: () => void; onPlay: (id: string) => void }) {
  const paths = game.state.player.paths;
  const military = paths.military;
  const intelligence = paths.intelligence;
  const touched = military.joinedDay !== undefined || military.peakRank > 0 || intelligence.joinedDay !== undefined || intelligence.peakRank > 0;
  return (
    <div className="career-forces">
      <Group title="Service record" meta={touched ? 'On file' : 'Nothing on file'} collapsible open>
        {touched ? (
          <ul className="path-facts">
            {military.joinedDay !== undefined && (
              <li>
                Army: joined {yearOfDay(military.joinedDay)} · {military.deployments ?? 0} tour{(military.deployments ?? 0) === 1 ? '' : 's'} ·
                {' '}{military.injuries ? `${military.injuries} injury${military.injuries === 1 ? '' : 'ies'}` : 'no injuries'}
                {military.decorations?.length ? ` · ${military.decorations.join(', ')}` : ''}
              </li>
            )}
            {intelligence.joinedDay !== undefined && (
              <li>
                Intelligence: joined {yearOfDay(intelligence.joinedDay)} · clearance {CLEARANCE_LABELS[intelligence.clearance ?? 0]} ·
                {' '}{intelligence.missions ?? 0} mission{(intelligence.missions ?? 0) === 1 ? '' : 's'}
                {intelligence.burned ? ' · burned' : ''}
              </li>
            )}
            {military.active && military.rank < MAX_RANK && (
              <li>Next rank: {rankTitle('military', { ...military, rank: military.rank + 1 }, game.state.region)} — earned by standing and time in rank.</li>
            )}
            {intelligence.active && intelligence.rank < MAX_RANK && (
              <li>Next rank: {rankTitle('intelligence', { ...intelligence, rank: intelligence.rank + 1 }, game.state.region)} — earned by standing and time in rank.</li>
            )}
          </ul>
        ) : (
          <p className="meta">
            No service record. Joining up is a real career: rank, tours, medals and a pension, and the skills carry into
            civilian work, security or the service.
          </p>
        )}
        <p className="meta">Promotion is earned by standing and time in rank; deployments and assignments take you off the civilian grid until you are back.</p>
      </Group>
      <Group title="After the service" collapsible open={military.veteran || intelligence.burned || (!military.active && !intelligence.active && touched)}>
        <ul className="path-facts">
          <li>Veterans move into security, close protection, logistics and the trades; twelve years or a medical discharge brings a pension.</li>
          <li>Intelligence officers leave into corporate security, investigations and the press — with a cover story and a clearance that expires.</li>
          <li>A military or service record makes some civilian employers keener and others careful. The interview reads the file either way.</li>
        </ul>
      </Group>
      <PathsPanel game={game} onChange={onChange} onPlay={onPlay} paths={CAREER_PATH_TABS.forces} heading="Armed forces and intelligence" />
    </div>
  );
}

export function CareerPanel({ game, onChange, onPlay, onJump, onNotableEntry }: { game: Game; onChange: () => void; onPlay: (actionId: string) => void; onJump: (tab: import('../engine/earlyLife').DrawerTab | 'football' | 'custody' | 'later') => void; onNotableEntry?: (id: NotableCareerId) => void }) {
  const [tab, setTab] = useState<CareerTab>('overview');
  return (
    <div className="career-workspace">
      <PanelHead kicker="Career" title="Work, service and the record">
        <div className="sub-tabs" role="tablist" aria-label="Career sections">
          {CAREER_TABS.map((entry) => (
            <button
              key={entry.id}
              data-nav
              role="tab"
              type="button"
              aria-selected={tab === entry.id}
              className={tab === entry.id ? 'sub-tab active' : 'sub-tab'}
              title={entry.hint}
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </PanelHead>
      <div className="sub-tab-body" role="tabpanel" aria-label={CAREER_TABS.find((entry) => entry.id === tab)?.label}>
        {tab === 'overview' && (
          <>
            <NotableBoard game={game} onPursue={onNotableEntry} />
            <JobHero game={game} />
            <Spotlight game={game} />
            <PowerPlays game={game} onChange={onChange} />
          </>
        )}
        {tab === 'notable' && <NotableCareerStudio game={game} onChange={onChange} onJump={onJump} />}
        {tab === 'market' && <Market game={game} onChange={onChange} />}
        {tab === 'forces' && <Forces game={game} onChange={onChange} onPlay={onPlay} />}
        {tab === 'receipts' && <Receipts game={game} />}
      </div>
    </div>
  );
}
