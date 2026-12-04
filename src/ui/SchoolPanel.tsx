/**
 * School Life tab (src/engine/schooling.ts): the actions for the current stage of education — Primary / Elementary,
 * Secondary / Middle and High school, Sixth form / College, University / College — plus the record so far.
 * A small budget of actions per term; choices (subjects, track, degree) are free.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { CLUBS, MAJORS, SPORTS, SPORT_LEVELS, SUBJECT_FOCUS, TERM_ACTIONS, TRACKS, stageLabel, type SchoolActionView } from '../engine/schooling';
import { formatMoney } from '../engine/money';

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className="bar">
      <span>{label}</span>
      <div className="track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
        <div className="fill good" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

function word(g: number, words: [string, string, string, string]): string {
  return g >= 75 ? words[0] : g >= 55 ? words[1] : g >= 35 ? words[2] : words[3];
}

function ActionRow({ action, onTake }: { action: SchoolActionView; onTake: (id: string, option?: string) => void }) {
  const [option, setOption] = useState<string>(action.chosen ?? action.options?.[0]?.id ?? '');
  return (
    <div className="path-action school-action">
      {action.options && (
        <select data-nav aria-label={action.label} value={option} disabled={!action.available} onChange={(e) => setOption(e.target.value)}>
          {action.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      <button data-nav disabled={!action.available} title={action.reason ?? action.hint} onClick={() => onTake(action.id, action.options ? option : undefined)}>
        <strong>{action.label}</strong>
        <span className="hint">{action.available ? action.hint : action.reason}</span>
      </button>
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
  return (
    <div className="school-panel">
      <h3>{stageLabel(sim)}</h3>
      {actions.length > 0 ? (
        <p className="meta">
          {game.blocked ? 'Answer the card in front of you first.' : `Up to ${TERM_ACTIONS} things each term (${Math.max(0, TERM_ACTIONS - taken)} left). Choosing subjects, a track or a course is free.`}
        </p>
      ) : (
        <p className="meta">{s.player.education.stage === 'finished' ? 'Your schooldays are behind you; the record stays with you.' : 'School starts at five.'}</p>
      )}
      {note && <p className="shift-note">{note}</p>}
      {sc && (
        <>
          <Meter label={`Grades: ${word(sc.grades, ['top of the class', 'good', 'middling', 'struggling'])}`} value={sc.grades} />
          <Meter label={`Conduct: ${word(sc.conduct, ['exemplary', 'fine', 'on report', 'in trouble'])}`} value={sc.conduct} />
          <Meter label={`Friends: ${word(sc.social, ['popular', 'well liked', 'a few', 'lonely'])}`} value={sc.social} />
          <ul className="path-facts">
            {sc.focus && <li>Subjects: {SUBJECT_FOCUS[sc.focus]?.label}</li>}
            {sc.track && <li>Track: {TRACKS[sc.track]?.[region]}</li>}
            {sc.major && <li>Course: {MAJORS[sc.major]?.label}{sc.honours ? ` · ${sc.honours}` : ''}</li>}
            {sc.dissertation > 0 && sc.dissertation < 100 && <li>{region === 'us' ? 'Thesis' : 'Dissertation'}: {sc.dissertation}%</li>}
            {sc.internships > 0 && <li>Internships: {sc.internships}</li>}
            {sports.map(([id, r]) => (
              <li key={id}>
                {SPORTS[id]?.[region] ?? id}: {SPORT_LEVELS[r.level]} ({r.seasons} season{r.seasons === 1 ? '' : 's'})
              </li>
            ))}
            {Object.keys(sc.clubs).length > 0 && <li>Clubs: {Object.keys(sc.clubs).map((id) => CLUBS[id]?.label ?? id).join(', ')}</li>}
            {sc.hustleEarned && sc.hustleEarned.units > 0n && <li>Earned on the side: {formatMoney(sc.hustleEarned, { date: s.day })}</li>}
            {(sc.record.detentions > 0 || sc.record.suspensions > 0 || sc.record.expulsions > 0) && (
              <li>
                Record: {sc.record.detentions} detention{sc.record.detentions === 1 ? '' : 's'}, {sc.record.suspensions} suspension{sc.record.suspensions === 1 ? '' : 's'}
                {sc.record.expulsions ? `, expelled ${sc.record.expulsions}×` : ''}
              </li>
            )}
          </ul>
          {sc.qualifications.length > 0 && (
            <section>
              <h3>Qualifications</h3>
              <ul className="path-facts">
                {sc.qualifications.map((q) => (
                  <li key={q.id}>
                    {q.label}
                    {q.grade ? ` — ${q.grade}` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {actions.length > 0 && (
        <div className="path-actions">
          {actions.map((a) => (
            <ActionRow key={`${a.id}-${a.chosen ?? ''}`} action={a} onTake={take} />
          ))}
        </div>
      )}
    </div>
  );
}
