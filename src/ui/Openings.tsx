/**
 * Openings: the Job Market (Career tab) and University Applications (School tab). Both are listings of real
 * openings, each with its requirements checked against the player, the odds, and one button to apply.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate, yearOfDay } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import { MAJORS } from '../engine/schooling';
import { Group, Pill, Pills } from './kit';
import { byRegion } from '../world/countries';

interface Req {
  label: string;
  detail: string;
  met: boolean;
  hard: boolean;
}

function oddsWord(odds: number): string {
  return odds >= 0.75 ? 'Strong' : odds >= 0.5 ? 'Good' : odds >= 0.3 ? 'Fair' : odds > 0 ? 'Long shot' : 'Closed';
}

function oddsTone(odds: number): 'good' | 'warn' | 'bad' | 'neutral' {
  return odds >= 0.5 ? 'good' : odds >= 0.3 ? 'warn' : odds > 0 ? 'bad' : 'neutral';
}

function shiftTime(minute: number): string {
  const hour = Math.floor(minute / 60).toString().padStart(2, '0');
  const mins = (minute % 60).toString().padStart(2, '0');
  return `${hour}:${mins}`;
}

/** Only what stands in the way is worth reading. */
function Requirements({ reqs: all }: { reqs: Req[] }) {
  const reqs = all.filter((r) => !r.met);
  if (!reqs.length) return null;
  return (
    <ul className="req-list">
      {reqs.map((r) => (
        <li key={r.label} className={r.met ? 'req-met' : r.hard ? 'req-fail' : 'req-weak'}>
          <span className="req-mark" aria-hidden>{r.met ? '✓' : r.hard ? '✕' : '!'}</span>
          <span className="req-label">{r.label}</span>
          <span className="req-detail">{r.detail}</span>
        </li>
      ))}
    </ul>
  );
}

function Opening({ title, sub, location, commute, odds, reqs, button, reason, onApply, status }: { title: string; sub?: string; location?: string; commute?: string; odds: number; reqs: Req[]; button: string; reason?: string; onApply?: () => void; status?: { text: string; tone: 'good' | 'bad' | 'neutral' } }) {
  return (
    <li className={`opening${odds === 0 && !status ? ' opening-closed' : ''}`}>
      <div className="opening-head">
        <div className="opening-title">
          <strong>{title}</strong>
          {sub && <span className="meta">{sub}</span>}
        </div>
        {status ? (
          <Pill value={status.text} tone={status.tone} />
        ) : (
          <Pill label="Chances" value={odds > 0 ? oddsWord(odds) : 'Closed'} tone={oddsTone(odds)} />
        )}
      </div>
      {location && <p className="opening-location"><strong>Workplace:</strong> {location}</p>}
      {commute && <p className="opening-commute"><strong>From home:</strong> {commute}</p>}
      <Requirements reqs={reqs} />
      {onApply && (
        <button data-nav type="button" className="opening-apply" disabled={Boolean(reason)} title={reason} onClick={onApply}>
          {reason ?? button}
        </button>
      )}
    </li>
  );
}

/** Career tab: the job market. */
export function JobMarket({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const [showAll, setShowAll] = useState(false);
  if (game.age < 15 || game.state.player.retired) return null;
  const market = game.jobMarket();
  // Football and the law have their own pages and their own ways in.
  const vacancies = market.vacancies.filter((v) => v.career.id !== 'athlete' && v.career.id !== 'lawyer');
  const s = game.state;
  const open = vacancies.filter((v) => v.eligible);
  const shown = showAll ? vacancies : open.length ? open : vacancies.slice(0, 4);
  const gate = market.closedReason ?? (game.blocked ? 'Answer the card first' : market.waitDays > 0 ? `Next application in ${market.waitDays} day${market.waitDays === 1 ? '' : 's'}` : undefined);
  const apply = (careerId: string, level: 0 | 1 | 2, workplace: string) => {
    const text = game.applyForJob(careerId, level, workplace);
    if (text) {
      setNote(text);
      onChange();
    }
  };
  return (
    <Group title={yearOfDay(s.day) >= 1995 ? 'Job market' : 'Situations vacant'} meta={`${open.length} within reach`} collapsible open>
      <p className="meta">
        {market.closedReason ?? 'One application a month. Years in a trade open its better jobs.'}
      </p>
      {note && <p className="shift-note">{note}</p>}
      <ul className="openings">
        {shown.map((v) => (
          <Opening
            key={v.listingId}
            title={v.title}
            sub={`${formatMoney(v.pay, { date: s.day })} a week${v.localToHome ? ' · near home' : ''} · ${v.career.advert}`}
            location={`${v.workplace} · about ${v.distanceKm.toFixed(1)} km away · shift starts ${shiftTime(v.shiftStartMinute)}`}
            commute={v.commuteOptions.filter((o) => !o.reason).map((o) => `${o.label} ${o.minutes} min${o.fare.units > 0n ? ` · ${formatMoney(o.fare, { date: s.day })} each way` : ''}`).join(' · ')}
            odds={v.odds}
            reqs={v.requirements}
            button="Apply"
            reason={v.current ? 'Your current job' : v.odds === 0 ? 'Requirements not met' : gate}
            onApply={() => apply(v.career.id, v.level, v.workplace)}
          />
        ))}
      </ul>
      {vacancies.length > shown.length || showAll ? (
        <button data-nav type="button" className="link" onClick={() => setShowAll((x) => !x)}>
          {showAll ? 'Only the posts within reach' : `Every vacancy (${vacancies.length})`}
        </button>
      ) : null}
    </Group>
  );
}

/** School tab: university / college applications, from results to matriculation. */
export function UniversityApplications({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const view = game.universityApplications();
  if (!view) return null;
  const s = game.state;
  const region = s.region;
  const apply = (id: string) => {
    const text = game.applyToUniversity(id);
    if (text) {
      setNote(text);
      onChange();
    }
  };
  const close = () => {
    if (game.closeUniversityApplications()) {
      setNote('No more applications. The offers will be put to you once every decision is in.');
      onChange();
    }
  };
  const blocked = game.blocked ? 'Answer the card first' : undefined;
  const status = (id: string) => {
    const e = view.courses.find((c) => c.id === id)?.application;
    if (!e) return undefined;
    if (!e.outcome) return { text: `Decision by ${formatDate(e.decisionDay, s.region)}`, tone: 'neutral' as const };
    return e.outcome === 'offer' ? { text: `Offer · ${e.funding?.label ?? ''}`, tone: 'good' as const } : { text: 'Rejected', tone: 'bad' as const };
  };
  return (
    <Group title={byRegion(region, { us: 'College applications', uk: `University applications (${view.scheme})`, de: `University applications (${view.scheme})` })} meta={`${view.used} of ${view.max} sent`} tone="active">
      <Pills>
        <Pill label="Closes" value={formatDate(view.deadline, s.region)} tone={view.open ? 'good' : 'neutral'} />
        <Pill label="Offers" value={view.offers.length} tone={view.offers.length ? 'good' : 'neutral'} />
      </Pills>
      <p className="meta">
        {view.canAnswer
          ? 'Every decision is in: the offers card will ask which place to take.'
          : `Pick up to ${view.max} courses. Your course is fixed when you accept an offer. Funding shown is what an offer would come with.`}
      </p>
      {note && <p className="shift-note">{note}</p>}
      <ul className="openings">
        {view.courses.map((c) => (
          <Opening
            key={c.id}
            title={MAJORS[c.id]?.label ?? c.label}
            sub={c.funding}
            odds={c.odds}
            reqs={c.requirements}
            button="Apply"
            reason={c.application ? undefined : blocked ?? c.reason ?? (c.odds === 0 ? 'Requirements not met' : undefined)}
            onApply={c.application ? undefined : () => apply(c.id)}
            status={status(c.id)}
          />
        ))}
      </ul>
      {view.open && view.used > 0 && (
        <button data-nav type="button" className="link" onClick={close}>
          That's all my choices
        </button>
      )}
    </Group>
  );
}
