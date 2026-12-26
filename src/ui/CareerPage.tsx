/** The job you have: how it is going, the people there, one thing to do about it this month, and every job before it. */
import { Topics } from './Topics';
import { useState } from 'react';
import type { Game } from '../engine/game';
import { yearOfDay } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import { fullName, weeklyWage } from '../engine/sim';
import { workBoss } from '../systems/career';
import { careerById } from '../data/careers';
import { noticeView, workHistory, workLifecycleAction } from '../systems/workLife';
import { CAREER_MOVES, careerMoveBlocker, careerPowerMove, workStanding, workingLife, workmates, type CareerMove } from '../systems/careerOverview';
import { jobRoutineBlocker, jobRoutineChoices, resolveJobRoutine } from '../systems/jobRoutine';
import { footballIsLiving, footballIsMain, footballJob, footballWage } from '../systems/footballPay';
import { officeWage } from '../systems/finance';
import { mainOffice } from '../systems/week';
import type { PageId } from './frame/sections';
import { Portrait } from './frame/Portrait';
import { PersonLink } from './frame/Profiles';
import { subjectOf } from './frame/YouPanel';
import { BigJob } from './BigJob';
import { Action, Group } from './kit';
import './career.css';

/** Football is the living, or the better paid half of it: the work itself is on the Football page. */
function FootballWork({ game, onPage }: { game: Game; onPage: (page: PageId) => void }) {
  const s = game.state;
  const work = footballJob(s);
  if (!work) return null;
  return (
    <Group title={work.title} meta={work.club}>
      <p className="meta">
        Paid {formatMoney(footballWage(s), { date: s.day })} a week before tax, under contract until {work.until}. There is no office: matches, training and terms are on the Football page.
      </p>
      <Action label="Go to Football" hint="The next match, the table and your contract." onClick={() => onPage('football')} />
    </Group>
  );
}

const feeling = (n: number) => (n >= 50 ? 'On your side.' : n >= 15 ? 'You get on.' : n > -15 ? 'Civil, no more than that.' : n > -45 ? 'Does not trust you.' : 'Would be glad to see you go.');

export function CareerPage({ game, onChange, onPage, onStartShift }: { game: Game; onChange: () => void; onPage: (page: PageId) => void; onStartShift?: () => void }) {
  const [note, setNote] = useState<string>();
  const { sim } = game;
  const s = game.state;
  const seat = mainOffice(s);
  const standing = workStanding(sim);
  const boss = workBoss(sim);
  const mates = workmates(sim);
  const mate = mates[0];
  const life = workingLife(sim);
  const jobs = workHistory(sim);
  const notice = noticeView(sim);
  const locked = game.blocked || s.ended ? 'Answer the card in front of you first.' : undefined;
  const sport = s.sport && s.sport.sportId !== 'football' && s.sport.isMainCareer ? s.sport : undefined;
  if (sport?.career?.stage === 'professional' && sport.contract) return <div className="career-page">
    <section className="career-now"><p className="career-doing">Professional {sport.sportId.replace(/_/g, ' ')} player · {sport.clubs[0]?.name}</p><p>Your sport now pays more than your other work. Your old job is part-time unless you choose to leave it.</p><p className="meta">{formatMoney(sport.contract.weeklyWage, { date: s.day })} a week from sport, before tax.</p><button data-nav type="button" onClick={() => onPage('sport')}>Go to Sport</button></section>
  </div>;
  if (sport?.career?.management && sport.contract) return <div className="career-page">
    <section className="career-now"><p className="career-doing">{sport.career.management.role} · {sport.career.management.clubName}</p><p>Your results, squad and board are on the Sport page.</p><p className="meta">{formatMoney(sport.contract.weeklyWage, { date: s.day })} a week.</p><button data-nav type="button" onClick={() => onPage('sport')}>Go to Sport</button></section>
  </div>;
  const label: Record<CareerMove, string> = {
    overtime: CAREER_MOVES.overtime.label,
    cover: mate ? `Cover for ${mate.firstName}` : CAREER_MOVES.cover.label,
    take_credit: mate ? `Take the credit for ${mate.firstName}’s work` : CAREER_MOVES.take_credit.label,
    raise: CAREER_MOVES.raise.label,
  };
  return (
    <div className="career-page">
      {seat && (
        <Group title={seat.title} meta={seat.ruler ? 'You run the country' : 'Your main job'}>
          <p className="meta">{seat.ruler ? 'The state pays you what you say it does.' : `Paid ${formatMoney(officeWage(sim), { date: s.day })} a week before tax.`} The work is on the Politics page.</p>
          <Action primary label="Go to Politics" hint={seat.ruler ? 'Laws, war, money and the people who want your chair.' : 'Votes, laws, your party and the next election.'} onClick={() => onPage('politics')} />
        </Group>
      )}
      {footballIsMain(s) && <FootballWork game={game} onPage={onPage} />}
      {standing ? (
        <section className="career-now">
          <p className="career-doing">{standing.doing}</p>
          <p>{standing.next}</p>
          <p className="meta">{formatMoney(weeklyWage(sim), { date: s.day })} a week. Your review is every {standing.review}.</p>
          {s.player.job?.careerId === 'lawyer' && <Action primary label={s.law?.active && s.law.cases?.some((c) => c.stage === 'review') ? 'Open your cases' : 'See the cases going'} hint="Real people from around here, and what they are accused of. You defend them or prosecute them." onClick={() => onPage('law')} />}
          {notice ? <p className="meta">Notice is running. Your last day is in {notice.remainingDays} days.</p> : <Action label="Give four weeks’ notice" hint="Keep working and getting paid until your last day." reason={locked} onClick={() => { setNote(workLifecycleAction(sim, 'give_notice')); onChange(); }} />}
        </section>
      ) : (
        !seat && !s.player.retired && game.age >= 15 && !footballIsLiving(s) && <Action label="Look for work" hint="What is going, what it pays, and what they want." onClick={() => onPage('market')} />
      )}

      {note && <p className="result-note" role="status">{note}</p>}

      {standing && <BigJob game={game} {...(locked ? { locked } : {})} say={(text) => { setNote(text); onChange(); }} />}

      {standing && (
        <div className="career-cols">
          <Group title="Your shift" meta="Five choices made for your job">
            <div className="acts">
              {jobRoutineChoices(sim).map((choice) => (
                <Action key={choice.kind} label={choice.label} hint={choice.hint} reason={locked ?? jobRoutineBlocker(sim)} onClick={() => { setNote(resolveJobRoutine(sim, choice.kind)); onChange(); }} />
              ))}
              {onStartShift && <Action primary label="Take charge of a hard shift" hint="Play the work challenge for this job. You can always leave it to the monthly work check instead." reason={locked} onClick={onStartShift} />}
            </div>
          </Group>
          <Group title="Career moves" meta="One a month · pay talk once a year" collapsible>
            <div className="acts">
              {(['overtime', 'cover', 'take_credit', 'raise'] as const).map((id) => (
                <Action key={id} label={label[id]} hint={CAREER_MOVES[id].hint} reason={locked ?? careerMoveBlocker(sim, id)} onClick={() => { setNote(careerPowerMove(sim, id)); onChange(); }} />
              ))}
            </div>
          </Group>
          {(boss || mates.length > 0) && (
            <Group title="Who you work with">
              <ul className="career-people">
                {[...(boss ? [boss] : []), ...mates].slice(0, 6).map((n) => (
                  <li key={n.id}>
                    <Portrait who={subjectOf(n, s.day)} size={44} />
                    <span><PersonLink id={n.id}>{fullName(n)}</PersonLink><span className="meta">{n.occupation ?? (n.id === boss?.id ? 'Your boss' : 'Your colleague')}. {feeling(n.relationship)}</span></span>
                  </li>
                ))}
              </ul>
            </Group>
          )}
        </div>
      )}

      <Topics game={game} ids={['work']} onChange={onChange} />

      {jobs.some((job) => job.endedDay !== undefined) && <Group title="Work record" meta="Old jobs and what they say about you">
        <ul className="career-life">
          {[...jobs].reverse().filter((job) => job.endedDay !== undefined).map((job) => {
            const role = careerById(job.careerId)?.titles[0] ?? job.careerId.replace(/_/g, ' ');
            return <li key={`${job.careerId}-${job.startedDay}`}>
              <span>{role} · {yearOfDay(job.startedDay)}–{yearOfDay(job.endedDay!)} · {job.exitReason?.replace(/_/g, ' ')}</span>
              {job.reference ? <span>{job.reference.text}</span> : <Action label="Ask for a reference" hint="A former boss or the personnel office can tell the next place what you were like." reason={locked} onClick={() => { setNote(workLifecycleAction(sim, 'request_reference', job.startedDay)); onChange(); }} />}
            </li>;
          })}
        </ul>
      </Group>}

      {life.length > 0 && (
        <Group title="Your working life">
          <ol className="career-life">
            {life.map((e, i) => <li key={`${e.day}-${i}`}><span className="meta">{yearOfDay(e.day)}, aged {e.age}</span><span>{e.text}</span></li>)}
          </ol>
        </Group>
      )}
    </div>
  );
}
