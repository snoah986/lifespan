/**
 * School Life tab (src/engine/schooling.ts): the actions for the current stage of education — Primary / Elementary,
 * Secondary / Middle and High school, Sixth form / College, University / College — plus the record so far.
 * A small budget of actions per term; choices (subjects, track, degree) are free.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { CLUBS, MAJORS, SPORTS, SPORT_LEVELS, SUBJECT_FOCUS, TERM_ACTIONS, TRACKS, stageLabel, type SchoolActionView } from '../engine/schooling';
import { formatMoney } from '../engine/money';
import { Action, Group, Meter, PanelHead, Pill, Pills } from './kit';
import { UniversityApplications } from './Openings';

function word(g: number, words: [string, string, string, string]): string {
  return g >= 75 ? words[0] : g >= 55 ? words[1] : g >= 35 ? words[2] : words[3];
}

function ActionRow({ action, onTake }: { action: SchoolActionView; onTake: (id: string, option?: string) => void }) {
  const [option, setOption] = useState<string>(action.chosen ?? action.options?.[0]?.id ?? '');
  const reason = action.available ? undefined : action.reason ?? 'Not available now.';
  return (
    <div className="school-action">
      <Action label={action.label} hint={action.hint} reason={reason} tag={action.chosen ? 'Chosen' : undefined} onClick={() => onTake(action.id, action.options ? option : undefined)} />
      {action.options && action.available && (
        <select data-nav aria-label={`${action.label}: choose`} value={option} onChange={(e) => setOption(e.target.value)}>
          {action.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export function SchoolPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string | null>(null);
  const s = game.state;
  const sim = game.sim;
  const sc = s.player.schooling;
  const actions = game.schoolActions();
  const region = s.region;
  const take = (id: string, option?: string) => {
    const text = game.takeSchoolAction(id, option);
    if (text) {
      setNote(text);
      onChange();
    }
  };
  const taken = actions.length ? actions.filter((a) => a.reason === 'Already done this term.').length : 0;
  const sports = sc ? Object.entries(sc.sports).filter(([, r]) => r.seasons > 0) : [];
  const left = Math.max(0, TERM_ACTIONS - taken);
  return (
    <div className="school-panel">
      <PanelHead kicker="School life" title={stageLabel(sim)}>
        {actions.length > 0 && (
          <Pills>
            <Pill label="This term" value={`${left} of ${TERM_ACTIONS} left`} tone={left > 0 ? 'good' : 'neutral'} />
            {sc?.focus && <Pill label="Subjects" value={SUBJECT_FOCUS[sc.focus]?.label ?? sc.focus} />}
            {sc?.track && <Pill label="Track" value={TRACKS[sc.track]?.[region] ?? sc.track} />}
          </Pills>
        )}
      </PanelHead>
      {actions.length > 0 ? (
        <p className="meta">{game.blocked ? 'Answer the card in front of you first.' : 'Choosing subjects, a track or a course is free.'}</p>
      ) : (
        <p className="meta">{s.player.education.stage === 'finished' ? 'Your schooldays are behind you; the record stays with you.' : `School starts at five. You are ${game.age}.`}</p>
      )}
      {note && <p className="shift-note">{note}</p>}
      <UniversityApplications game={game} onChange={onChange} />
      {sc && (
        <Group title="Report card">
          <Meter label="Grades" value={sc.grades} word={word(sc.grades, ['top', 'good', 'middling', 'struggling'])} />
          <Meter label="Conduct" value={sc.conduct} tone={sc.conduct < 35 ? 'bad' : 'good'} word={word(sc.conduct, ['exemplary', 'fine', 'on report', 'in trouble'])} />
          <Meter label="Friends" value={sc.social} word={word(sc.social, ['popular', 'well liked', 'a few', 'lonely'])} />
          <ul className="path-facts">
            {sc.major && <li>Course: {MAJORS[sc.major]?.label}{sc.honours ? ` · ${sc.honours}` : ''}</li>}
            {sc.dissertation > 0 && sc.dissertation < 100 && <li>{region === 'us' ? 'Thesis' : 'Dissertation'}: {sc.dissertation}%</li>}
            {sc.internships > 0 && <li>Internships: {sc.internships}</li>}
            {sports.map(([id, r]) => (
              <li key={id}>
                {SPORTS[id]?.[region] ?? id}: {SPORT_LEVELS[r.level]} ({r.seasons} season{r.seasons === 1 ? '' : 's'})
              </li>
            ))}
            {sc.hustleEarned && sc.hustleEarned.units > 0n && <li>Earned on the side: {formatMoney(sc.hustleEarned, { date: s.day })}</li>}
            {(sc.record.detentions > 0 || sc.record.suspensions > 0 || sc.record.expulsions > 0) && (
              <li>
                Record: {sc.record.detentions} detention{sc.record.detentions === 1 ? '' : 's'}, {sc.record.suspensions} suspension{sc.record.suspensions === 1 ? '' : 's'}
                {sc.record.expulsions ? `, expelled ${sc.record.expulsions}×` : ''}
              </li>
            )}
          </ul>
          {Object.keys(sc.clubs).length > 0 && (
            <div className="chips">
              {Object.keys(sc.clubs).map((id) => (
                <span className="chip" key={id}>
                  {CLUBS[id]?.label ?? id}
                </span>
              ))}
            </div>
          )}
        </Group>
      )}
      {actions.length > 0 && (
        <Group title="This term" meta={`${actions.filter((a) => a.available).length} open`}>
          <div className="acts">
            {actions.map((a) => (
              <ActionRow key={`${a.id}-${a.chosen ?? ''}`} action={a} onTake={take} />
            ))}
          </div>
        </Group>
      )}
      {sc && sc.qualifications.length > 0 && (
        <Group title="Qualifications" meta={`${sc.qualifications.length}`} collapsible open>
          <ul className="path-facts">
            {sc.qualifications.map((q) => (
              <li key={q.id}>
                {q.label}
                {q.grade ? ` — ${q.grade}` : ''}
              </li>
            ))}
          </ul>
        </Group>
      )}
    </div>
  );
}
