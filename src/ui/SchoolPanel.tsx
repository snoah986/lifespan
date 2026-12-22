/** School: where you go, who teaches you, what the report says, this term's three things and the next exam. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate, yearOfDay } from '../engine/calendar';
import { CLIQUES, MAJORS, SUBJECT_FOCUS, TERM_ACTIONS, TRACKS, type SchoolActionView } from '../engine/schooling';
import { fullName } from '../engine/sim';
import type { Npc } from '../engine/state';
import { nextExam, reportLines, schoolName, schoolYear, teacherLine, yourTeacher } from '../systems/schoolLife';
import { YOUTH_TRACKS, chooseYouthTrack, takeYouthMoment, youthMomentOptions, youthStage, type YouthTrackId } from '../systems/youth';
import { Portrait } from './frame/Portrait';
import { PersonLink } from './frame/Profiles';
import { subjectOf } from './frame/YouPanel';
import { Action, Group } from './kit';
import { UniversityApplications } from './Openings';
import './school.css';

/** Clubs, sport and music are taken up on the Clubs page, and a home is bought on Home. */
const ELSEWHERE = new Set(['club', 'society', 'band', 'team', 'sports_day', 'buy_home']);
/** Decisions about where the road goes, shown only in the year they can be made. */
const NEXT = new Set(['track', 'next_step', 'major']);
/** Settings that stay as they are until changed. */
const MONEY = new Set(['digs', 'buy_vehicle']);

export function ActionRow({ action, onTake }: { action: SchoolActionView; onTake: (id: string, option?: string) => void }) {
  const [option, setOption] = useState<string>(action.chosen ?? action.options?.find((o) => !o.reason)?.id ?? action.options?.[0]?.id ?? '');
  const picked = action.options?.find((o) => o.id === option);
  const reason = action.available ? picked?.reason : action.reason ?? 'Not available now.';
  return (
    <div className="school-action">
      <Action label={action.label} hint={action.hint} reason={reason} tags={picked?.tags ?? action.tags} tag={action.chosen ? 'Chosen' : undefined} onClick={() => onTake(action.id, action.options ? option : undefined)} />
      {action.options && action.available && (
        <div className="school-options seg" role="group" aria-label={`${action.label}: choose`}>
          {action.options.map((o) => (
            <button
              key={o.id}
              data-nav
              type="button"
              aria-pressed={option === o.id}
              className={option === o.id ? 'on' : ''}
              disabled={Boolean(o.reason)}
              title={o.reason ?? undefined}
              onClick={() => setOption(o.id)}
            >
              {o.label}
              {o.reason ? ' (closed)' : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const feeling = (n: Npc) => (n.relationship >= 60 ? 'Close.' : n.relationship >= 20 ? 'You get on.' : n.relationship >= -10 ? 'You say hello.' : 'You do not speak.');

function Person({ npc, day, line }: { npc: Npc; day: number; line: string }) {
  return (
    <li>
      <Portrait who={subjectOf(npc, day)} size={46} />
      <span><PersonLink id={npc.id}>{fullName(npc)}</PersonLink><span className="meta">{line}</span></span>
    </li>
  );
}

export function SchoolPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const { sim } = game;
  const s = game.state;
  const sc = s.player.schooling;
  const name = schoolName(sim);
  const actions = game.schoolActions().filter((a) => !ELSEWHERE.has(a.id));
  const say = (text: string | undefined) => {
    if (!text) return;
    setNote(text);
    onChange();
  };
  const take = (id: string, option?: string) => say(game.takeSchoolAction(id, option));
  const rows = (list: SchoolActionView[]) => <div className="acts">{list.map((a) => <ActionRow key={`${a.id}-${a.chosen ?? ''}`} action={a} onTake={take} />)}</div>;
  const alive = (id: string | undefined) => (id && s.npcs[id]?.deathDay === undefined ? s.npcs[id] : undefined);
  const rival = alive(sc?.rivalId);
  const friends = [...new Set([...(sc?.classmateIds ?? []), ...Object.values(s.npcs).filter((n) => n.context === 'school' && n.bond === 'friend').map((n) => n.id)])]
    .map(alive).filter((n): n is Npc => Boolean(n) && n !== rival).sort((a, b) => b.relationship - a.relationship).slice(0, 6);
  const people = (friends.length > 0 || rival) && (
    <Group title={name ? 'Who you sit with' : 'Who was there'}>
      <ul className="school-people">
        {friends.map((n) => <Person key={n.id} npc={n} day={s.day} line={name ? feeling(n) : `${n.occupation ? `${n.occupation[0]!.toUpperCase()}${n.occupation.slice(1)} now. ` : ''}${feeling(n)}`} />)}
        {rival && <Person npc={rival} day={s.day} line={name ? 'Has it in for you.' : 'Had it in for you. You have not forgotten.'} />}
      </ul>
    </Group>
  );
  const passed = sc && sc.qualifications.length > 0 && (
    <Group title="What you have passed">
      <ul className="school-passed">{sc.qualifications.map((q) => <li key={q.id}><span className="meta">{yearOfDay(q.day)}</span><span>{q.label}{q.grade ? `, ${q.grade}` : ''}</span></li>)}
        {(sc.adultCredentials ?? []).map((q) => <li key={`${q.id}-${q.day}`}><span className="meta">{yearOfDay(q.day)}</span><span>{q.label}</span></li>)}</ul>
    </Group>
  );

  if (!name) {
    const adult = actions.filter((a) => a.stage === 'adult');
    if (game.age < 6 && s.player.education.stage === 'none') return <p className="school-line">School starts at five.</p>;
    return (
      <div className="school-page">
        {note && <p className="result-note" role="status">{note}</p>}
        <UniversityApplications game={game} onChange={onChange} />
        {adult.length > 0 && <Group title="Learn something now" meta={sc?.adultCourse ? `${sc.adultCourse.label}: ${sc.adultCourse.progress} of ${sc.adultCourse.required} sessions done` : undefined}>{rows(adult)}</Group>}
        {passed}
        {people}
        {sc && !passed && <p className="meta">You left without an exam to your name.</p>}
      </div>
    );
  }

  const teacher = yourTeacher(sim);
  const exam = nextExam(sim);
  const left = Math.max(0, TERM_ACTIONS - actions.filter((a) => a.reason === 'Already done this term.').length);
  const next = actions.filter((a) => NEXT.has(a.id) && a.available);
  const money = actions.filter((a) => MONEY.has(a.id) && (a.available || a.chosen));
  const term = actions.filter((a) => !NEXT.has(a.id) && !MONEY.has(a.id));
  const doing = [sc?.focus && SUBJECT_FOCUS[sc.focus]?.label, sc?.track && TRACKS[sc.track]?.[s.region], sc?.major && MAJORS[sc.major]?.label].filter(Boolean);
  return (
    <div className="school-page">
      <section>
        <p className="school-line">{name}. {schoolYear(sim)}.</p>
        {exam && <p>{`${exam.what} ${exam.what.endsWith('s') && !exam.what.startsWith('The') ? 'are' : 'is'} in ${formatDate(exam.when, s.region).replace(/^\d+ |\d+, /g, '')}.`}</p>}
        {(doing.length > 0 || sc?.clique) && <p className="meta">{[doing.length ? `You are doing ${doing.join(' and ').toLowerCase()}.` : '', sc?.clique ? `You go around with the ${CLIQUES[sc.clique].label.toLowerCase()}.` : ''].join(' ')}</p>}
      </section>
      {note && <p className="result-note" role="status">{note}</p>}
      <UniversityApplications game={game} onChange={onChange} />
      <div className="school-cols">
        {sc && (
          <Group title="Your report">
            <div className="school-report">{reportLines(sc).map((l) => <p key={l}>{l}</p>)}</div>
            {teacher && <ul className="school-people"><Person npc={teacher} day={s.day} line={`Your ${teacher.occupation}. ${teacherLine(teacher)}`} /></ul>}
          </Group>
        )}
        {people}
      </div>
      {next.length > 0 && <Group title="What next?" meta="This one is yours to choose">{rows(next)}</Group>}
      <YouthTrack game={game} say={say} />
      <Group title="This term" meta={left > 0 ? `${left} thing${left === 1 ? '' : 's'} left to do` : 'That is your term full'}>
        {game.blocked ? <p className="meta">Answer the card in front of you first.</p> : rows(term)}
      </Group>
      {money.length > 0 && <Group title="Getting about">{rows(money)}</Group>}
      {passed}
    </div>
  );
}

/** One direction, and two moments that decide how it goes. Shown only while there is something to decide. */
function YouthTrack({ game, say }: { game: Game; say: (text: string) => void }) {
  const stage = youthStage(game.sim);
  if (stage === 'done') return null;
  if (stage === 'pick')
    return (
      <Group title="What are you for?" meta="Choose once">
        <div className="acts">{(Object.keys(YOUTH_TRACKS) as YouthTrackId[]).map((id) => <Action key={id} label={YOUTH_TRACKS[id].label} hint={YOUTH_TRACKS[id].hint} onClick={() => say(chooseYouthTrack(game.sim, id))} />)}</div>
      </Group>
    );
  return (
    <Group title={stage === 'moment1' ? 'How much do you want it?' : 'The last year'}>
      <div className="acts">{youthMomentOptions(game.sim).map((o) => <Action key={o.id} label={o.label} hint={o.hint} onClick={() => say(takeYouthMoment(game.sim, o.id))} />)}</div>
    </Group>
  );
}
