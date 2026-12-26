/**
 * The you-panel beside the feed: your face, where and when you are, and how you are, in words first with the exact
 * number on hover (docs/UI_DESIGN.md). Only visible attributes appear (AGENTS.md invariant 6).
 */
import { jobTitle } from '../../data/bigJobs';
import { looksOf } from '../../systems/ordinary/look';
import { footballIsMain, footballJob, footballWage } from '../../systems/footballPay';
import type { Game } from '../../engine/game';
import type { Person } from '../../engine/state';
import type { Day } from '../../engine/calendar';
import { yearOfDay } from '../../engine/calendar';
import { add, formatMoney, wholeMajor, type Money } from '../../engine/money';
import { estateValue } from '../../engine/worth';
import { ageOf, fullName, isAlive, weeklyWage } from '../../engine/sim';
import { careerById } from '../../data/careers';
import { feltMood } from '../../engine/stateWords';
import { officeWage } from '../../systems/finance';
import { mainOffice, occupationLine } from '../../systems/week';
import { stageWord } from '../kit';
import { nextMilestone } from '../Stage';
import { Portrait, type PortraitSubject } from './Portrait';
import { statWord, type Scale } from './words';
import { useProfiles } from './Profiles';
import type { StatKey } from './dossier';
import { youPageAccess } from '../lifeGates';

export function subjectOf(p: Person, day: Day, looks?: PortraitSubject['looks']): PortraitSubject {
  return { id: p.id, firstName: p.firstName, surname: p.surname, sex: p.sex, age: ageOf(p, day), year: yearOfDay(p.deathDay ?? day), familyKey: p.surname, dead: !isAlive(p), ...(looks ? { looks } : {}) };
}

/** A word for a stat, with its number one hover away. */
export function StatWordView({ scale, value, label, showLabel = true, drill }: { scale: Scale; value: number; label: string; showLabel?: boolean; drill?: StatKey }) {
  const w = statWord(scale, value, label);
  const { openStat } = useProfiles();
  const body = (
    <>
      {showLabel && <span className="sw-label">{label}</span>}
      <span className="sw-word">{w.word}</span>
      <span className="sw-bar" aria-hidden>
        <span style={{ width: `${Math.round(w.fill)}%` }} />
      </span>
    </>
  );
  return drill ? (
    <button type="button" data-nav className={`stat-word stat-drill tone-${w.tone}`} title={`${w.exact} · open the history`} onClick={() => openStat(drill, value)}>
      {body}
    </button>
  ) : (
    <span className={`stat-word tone-${w.tone}`} title={w.exact} tabIndex={0}>
      {body}
    </span>
  );
}

/** A money figure that opens its history. */
function MoneyDrill({ label, text, drill, value, negative }: { label: string; text: string; drill?: StatKey; value: number; negative?: boolean }) {
  const { openStat } = useProfiles();
  return drill ? (
    <button type="button" data-nav className={`money-drill${negative ? ' tone-bad' : ''}`} onClick={() => openStat(drill, value, text)} title="Open the history">
      <dt>{label}</dt>
      <dd>{text}</dd>
    </button>
  ) : (
    <div className={negative ? 'tone-bad' : ''}>
      <dt>{label}</dt>
      <dd>{text}</dd>
    </div>
  );
}

const whole = (m: Money) => Number(wholeMajor(m));

export function YouPanel({ game, onProfile }: { game: Game; onProfile: () => void }) {
  const s = game.state;
  const p = s.player;
  const job = p.job;
  const career = job && careerById(job.careerId);
  const worth = estateValue(game.sim);
  const week = add(add(weeklyWage(game.sim), footballWage(s)), officeWage(game.sim));
  const seat = mainOffice(s);
  const milestone = nextMilestone(game);
  const access = youPageAccess(game.age);
  return (
    <aside className="you-panel">
      <div className="you-id">
        <Portrait who={subjectOf(p, s.day, looksOf(s))} size={96} onClick={onProfile} ring="var(--sec-you)" />
        <div>
          <h2>{fullName(p)}</h2>
          <p className="meta">
            {stageWord(game.age)}, {game.age} · {p.neighbourhood}
          </p>
          <p className="meta">{seat ? seat.title : footballIsMain(s) ? `${footballJob(s)?.title}, ${footballJob(s)?.club}` : job && career ? `${jobTitle(s)}` : p.retired ? 'Retired' : p.education.stage !== 'finished' && p.education.stage !== 'none' ? 'At school' : game.age < 5 ? 'Too young for anything but this' : occupationLine(game.sim) ?? 'Not working'}</p>
        </div>
      </div>
      {access.showMoney && (
        <dl className="you-money">
          <MoneyDrill label="In hand" text={formatMoney(p.money, { date: s.day })} drill="money" value={whole(p.money)} negative={p.money.units < 0n} />
          <MoneyDrill label="Worth" text={formatMoney(worth, { date: s.day })} drill="estate" value={whole(worth)} negative={worth.units < 0n} />
          {week.units !== 0n && <MoneyDrill label="A week" text={formatMoney(week, { date: s.day })} value={0} negative={week.units < 0n} />}
        </dl>
      )}
      <div className="you-stats">
        <StatWordView scale="health" value={p.health} label="Health" drill="health" />
        <StatWordView scale="happiness" value={feltMood(p)} label="Mood" drill="happiness" />
        <StatWordView scale="stress" value={p.stress} label="Stress" drill="stress" />
        {access.showAttributes && (
          <>
            <StatWordView scale="attribute" value={p.attributes.intelligence} label="Smarts" />
            <StatWordView scale="attribute" value={p.attributes.appearance} label="Looks" />
          </>
        )}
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
