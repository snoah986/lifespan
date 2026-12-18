/**
 * The you-panel beside the feed: your face, where and when you are, and how you are, in words first with the exact
 * number on hover (docs/UI_DESIGN.md). Only visible attributes appear (AGENTS.md invariant 6).
 */
import type { Game } from '../../engine/game';
import type { Person } from '../../engine/state';
import type { Day } from '../../engine/calendar';
import { yearOfDay } from '../../engine/calendar';
import { formatMoney } from '../../engine/money';
import { estateValue } from '../../engine/annals';
import { ageOf, fullName, isAlive, weeklyWage } from '../../engine/sim';
import { careerById } from '../../data/careers';
import { stageWord } from '../kit';
import { nextMilestone } from '../Stage';
import { Portrait, type PortraitSubject } from './Portrait';
import { statWord, type Scale } from './words';

export function subjectOf(p: Person, day: Day): PortraitSubject {
  return { id: p.id, firstName: p.firstName, surname: p.surname, sex: p.sex, age: ageOf(p, day), year: yearOfDay(p.deathDay ?? day), familyKey: p.surname, dead: !isAlive(p) };
}

/** A word for a stat, with its number one hover away. */
export function StatWordView({ scale, value, label, showLabel = true }: { scale: Scale; value: number; label: string; showLabel?: boolean }) {
  const w = statWord(scale, value, label);
  return (
    <span className={`stat-word tone-${w.tone}`} title={w.exact} tabIndex={0}>
      {showLabel && <span className="sw-label">{label}</span>}
      <span className="sw-word">{w.word}</span>
      <span className="sw-bar" aria-hidden>
        <span style={{ width: `${Math.round(w.fill)}%` }} />
      </span>
    </span>
  );
}

export function YouPanel({ game, onProfile }: { game: Game; onProfile: () => void }) {
  const s = game.state;
  const p = s.player;
  const job = p.job;
  const career = job && careerById(job.careerId);
  const milestone = nextMilestone(game);
  return (
    <aside className="you-panel">
      <div className="you-id">
        <Portrait who={subjectOf(p, s.day)} size={96} onClick={onProfile} ring="var(--sec-you)" />
        <div>
          <h2>{fullName(p)}</h2>
          <p className="meta">
            {stageWord(game.age)}, {game.age} · {p.neighbourhood}
          </p>
          <p className="meta">{job && career ? `${career.titles[job.level]}` : p.retired ? 'Retired' : p.education.stage !== 'finished' && p.education.stage !== 'none' ? 'At school' : game.age < 5 ? 'Too young for anything but this' : 'Not working'}</p>
        </div>
      </div>
      <dl className="you-money">
        <div>
          <dt>In hand</dt>
          <dd>{formatMoney(p.money, { date: s.day })}</dd>
        </div>
        <div>
          <dt>Worth</dt>
          <dd>{formatMoney(estateValue(s), { date: s.day })}</dd>
        </div>
        {job && (
          <div>
            <dt>A week</dt>
            <dd>{formatMoney(weeklyWage(game.sim), { date: s.day })}</dd>
          </div>
        )}
      </dl>
      <div className="you-stats">
        <StatWordView scale="health" value={p.health} label="Health" />
        <StatWordView scale="happiness" value={p.happiness} label="Mood" />
        <StatWordView scale="stress" value={p.stress} label="Stress" />
        <StatWordView scale="attribute" value={p.attributes.intelligence} label="Smarts" />
        <StatWordView scale="attribute" value={p.attributes.appearance} label="Looks" />
      </div>
      {milestone && (
        <div className="you-next" title={`${milestone.text} at ${milestone.age}`}>
          <span className="eyebrow">Next</span>
          <p>
            {milestone.text} at {milestone.age}
            <em> · {milestone.monthsAway <= 1 ? 'any day now' : milestone.monthsAway < 24 ? `in ${milestone.monthsAway} months` : `in ${Math.round(milestone.monthsAway / 12)} years`}</em>
          </p>
          <span className="you-next-track">
            <span style={{ width: `${Math.max(2, Math.min(100, milestone.progress))}%` }} />
          </span>
        </div>
      )}
    </aside>
  );
}
