/**
 * School Life tab (src/engine/schooling.ts): the actions for the current stage of education — Primary / Elementary,
 * Secondary / Middle and High school, Sixth form / College, University / College — plus the record so far.
 * Four small sub-tabs keep the term actions, the school life and money moves, the way out, and the post-graduation
 * Living Legacy (old crew, alumni links) from turning into one long scroll.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { yearOfDay } from '../engine/calendar';
import { CLUBS, CLIQUES, LIVING, MAJORS, MUSIC_LEVELS, SPORTS, SPORT_LEVELS, SUBJECT_FOCUS, TERM_ACTIONS, TRACKS, stageLabel, scoutingBars, type SchoolActionView } from '../engine/schooling';
import { formatMoney } from '../engine/money';
import { Action, Group, Meter, PanelHead, Pill, Pills } from './kit';
import { UniversityApplications } from './Openings';
import { YOUTH_TRACKS, chooseYouthTrack, takeYouthMoment, youthMomentOptions, youthStage, youthSummary, type YouthTrackId } from '../systems/youth';
import { byRegion } from '../world/countries';

type SchoolTab = 'hub' | 'life' | 'next' | 'legacy';

const MONEY_ACTIONS = new Set(['digs', 'buy_vehicle', 'buy_home']);
/** Clubs, sport and music are taken up on the Clubs page. */
const CLUB_ACTIONS = new Set(['club', 'society', 'band', 'team', 'sports_day']);
const NEXT_ACTIONS = new Set(['track', 'next_step', 'drop_out']);

function word(g: number, words: [string, string, string, string]): string {
  return g >= 75 ? words[0] : g >= 55 ? words[1] : g >= 35 ? words[2] : words[3];
}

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

export function SchoolPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string | null>(null);
  const s = game.state;
  const sim = game.sim;
  const sc = s.player.schooling;
  const actions = game.schoolActions();
  const region = s.region;
  const finished = s.player.education.stage === 'finished';
  const [tab, setTab] = useState<SchoolTab>(finished ? 'legacy' : 'hub');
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
  const scouting = scoutingBars(sim);
  const classmates = (sc?.classmateIds ?? []).map((id) => s.npcs[id]).filter((person) => person && person.deathDay === undefined);
  const rival = sc?.rivalId ? s.npcs[sc.rivalId] : undefined;
  const ownTab = (id: SchoolTab) => tab === id;
  const tabs: [SchoolTab, string][] = finished || sc?.legacy ? [['hub', 'Study Hub'], ['life', 'Life & Money'], ['next', 'Next Step'], ['legacy', 'Living Legacy']] : [['hub', 'Study Hub'], ['life', 'Life & Money'], ['next', 'Next Step']];
  const hubActions = actions.filter((a) => !MONEY_ACTIONS.has(a.id) && !NEXT_ACTIONS.has(a.id) && !CLUB_ACTIONS.has(a.id));
  const moneyActions = actions.filter((a) => MONEY_ACTIONS.has(a.id));
  const nextActions = actions.filter((a) => NEXT_ACTIONS.has(a.id));
  const scoutLine = (level: number, max: number, kind: 'sport' | 'music'): string =>
    level >= (kind === 'sport' ? 4 : 3) ? (kind === 'sport' ? 'A scout is watching. Pro sport is on the table at 16.' : 'A label is listening. Music is on the table at 16.') : `${Math.max(0, (kind === 'sport' ? 4 : 3) - level)} more level${(kind === 'sport' ? 4 : 3) - level === 1 ? '' : 's'} to be noticed (${max} to top out).`;

  return (
    <div className="school-panel">
      <PanelHead kicker="School life" title={finished && actions.some((a) => a.stage === 'adult') ? 'Learning for life' : stageLabel(sim)}>
        {actions.length > 0 && (
          <Pills>
            <Pill label="This term" value={`${left} of ${TERM_ACTIONS} left`} tone={left > 0 ? 'good' : 'neutral'} />
            {sc?.focus && <Pill label="Subjects" value={SUBJECT_FOCUS[sc.focus]?.label ?? sc.focus} />}
            {sc?.track && <Pill label="Track" value={TRACKS[sc.track]?.[region] ?? sc.track} />}
          </Pills>
        )}
      </PanelHead>
      <div className="business-tabs school-tabs" role="tablist" aria-label="School sections">
        {tabs.map(([id, label]) => (
          <button key={id} data-nav type="button" role="tab" aria-selected={ownTab(id)} className={ownTab(id) ? 'active' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {note && <p className="shift-note" role="status" aria-live="polite">{note}</p>}

      {tab === 'hub' && (
        <section className="business-view">
          <p className="meta">{actions.length > 0 ? (game.blocked ? 'Answer the card in front of you first.' : 'Three things a term, plus free choices such as subjects, effort and your crowd.') : finished ? 'Your schooldays are behind you; the record stays with you.' : `School starts at five. You are ${game.age}.`}</p>
          <YouthTrack game={game} onChange={onChange} />
          <UniversityApplications game={game} onChange={onChange} />
          {sc && (
            <Group title="Report card">
              <Meter label="Grades" value={sc.grades} word={word(sc.grades, ['top', 'good', 'middling', 'struggling'])} />
              <Meter label="Coursework" value={sc.coursework ?? 0} word={word(sc.coursework ?? 0, ['banked', 'solid', 'patchy', 'thin'])} />
              <Meter label="Conduct" value={sc.conduct} tone={sc.conduct < 35 ? 'bad' : 'good'} word={word(sc.conduct, ['exemplary', 'fine', 'on report', 'in trouble'])} />
              <Meter label="Friends" value={sc.social} word={word(sc.social, ['popular', 'well liked', 'a few', 'lonely'])} />
              <ul className="path-facts">
                {sc.effort && <li>Study effort: {sc.effort === 'cramming' ? 'cramming, all hours' : sc.effort === 'coasting' ? 'coasting' : 'steady'}</li>}
                {sc.clique && <li>Crowd: {CLIQUES[sc.clique].label}</li>}
                {sc.major && <li>Course: {MAJORS[sc.major]?.label}{sc.honours ? ` · ${sc.honours}` : ''}</li>}
                {sc.dissertation > 0 && sc.dissertation < 100 && <li>{byRegion(region, { us: 'Thesis', uk: 'Dissertation', de: 'Final thesis' })}: {sc.dissertation}%</li>}
                {sc.internships > 0 && <li>Internships: {sc.internships}</li>}
                {sports.map(([id, r]) => (
                  <li key={id}>
                    {SPORTS[id]?.[region] ?? id}: {SPORT_LEVELS[r.level]} ({r.seasons} season{r.seasons === 1 ? '' : 's'})
                  </li>
                ))}
                {sc.music && <li>Music: {MUSIC_LEVELS[sc.music.level]} ({sc.music.terms} term{sc.music.terms === 1 ? '' : 's'})</li>}
                {sc.hustleEarned && sc.hustleEarned.units > 0n && <li>Earned on the side: {formatMoney(sc.hustleEarned, { date: s.day })}</li>}
                {(sc.record.detentions > 0 || sc.record.suspensions > 0 || sc.record.expulsions > 0) && (
                  <li>
                    Record: {sc.record.detentions} detention{sc.record.detentions === 1 ? '' : 's'}, {sc.record.suspensions} suspension{sc.record.suspensions === 1 ? '' : 's'}
                    {sc.record.expulsions ? `, expelled ${sc.record.expulsions}×` : ''}
                    {sc.cheated ? `, caught cheating ${sc.cheated}×` : ''}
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
          {hubActions.length > 0 && (
            <Group title="This term" meta={`${hubActions.filter((a) => a.available).length} open`}>
              <div className="acts">
                {hubActions.map((a) => (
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
        </section>
      )}

      {tab === 'life' && (
        <section className="business-view">
          <Group title="Clubs, sport and music" meta="Scouting bars">
            <p className="meta">Talent gets noticed, and being noticed is how sport or music becomes a job. Training and rehearsal cost time and energy that study would have used.</p>
            {scouting.sports.length === 0 && !scouting.music && <p className="meta">No sport or band yet. Pick one from Clubs.</p>}
            {scouting.sports.map((sport) => (
              <div className="scout-row" key={sport.id}>
                <Meter label={sport.label} value={(sport.level / sport.max) * 100} word={SPORT_LEVELS[sport.level]} />
                <p className="meta">{scoutLine(sport.level, sport.max, 'sport')}</p>
              </div>
            ))}
            {scouting.music && (
              <div className="scout-row">
                <Meter label="Music" value={(scouting.music.level / scouting.music.max) * 100} word={MUSIC_LEVELS[scouting.music.level]} tone="accent" />
                <p className="meta">{scoutLine(scouting.music.level, scouting.music.max, 'music')}</p>
              </div>
            )}
          </Group>
          <Group title="Your people" meta={sc?.clique ? CLIQUES[sc.clique].label : 'Not decided'}>
            <p className="meta">Named classmates and rivals carry into adulthood: they turn up in jobs, in the paper, and at the door.</p>
            <ul className="path-facts">
              {classmates.length === 0 && <li>No close classmates yet. Pick a crowd in the Study Hub.</li>}
              {classmates.map((person) => (
                <li key={person!.id}>
                  {person!.firstName} {person!.surname} · {person!.bond === 'friend' ? 'friend' : person!.bond ?? 'classmate'} · {person!.relationship >= 60 ? 'close' : person!.relationship >= 20 ? 'friendly' : 'drifting'}
                </li>
              ))}
              {rival && <li>{rival.firstName} {rival.surname} · rival since school</li>}
            </ul>
          </Group>
          <Group title="Money and digs" meta={sc?.living ? LIVING[sc.living].label : 'Family home'}>
            <p className="meta">Deposits and vehicles come out of your own cash. Rent, mortgages and vehicle upkeep are charged every week by the finance system.</p>
            <ul className="path-facts">
              <li>Cash: {formatMoney(s.player.money, { date: s.day })}</li>
              {sc?.living && <li>Living: {LIVING[sc.living].label} — {LIVING[sc.living].hint}</li>}
              {sc?.vehicle && <li>Vehicle: {sc.vehicle === 'car' ? 'a second-hand car' : 'a scooter'} · upkeep charged weekly</li>}
              {s.player.assets && <li>Housing: {s.player.assets.housing.tenure === 'owned' ? 'owned outright' : s.player.assets.housing.tenure === 'mortgaged' ? `mortgaged, ${s.player.assets.housing.yearsLeft} years left` : 'renting'}</li>}
            </ul>
          </Group>
          {moneyActions.length > 0 && (
            <Group title="Money moves" meta={`${moneyActions.filter((a) => a.available).length} open`}>
              <div className="acts">
                {moneyActions.map((a) => (
                  <ActionRow key={`${a.id}-${a.chosen ?? ''}`} action={a} onTake={take} />
                ))}
              </div>
            </Group>
          )}
          {sc && (
            <Group title="Discipline" meta={word(sc.conduct, ['exemplary', 'fine', 'on report', 'in trouble'])}>
              <Meter label="Conduct" value={sc.conduct} tone={sc.conduct < 35 ? 'bad' : 'good'} />
              <p className="meta">Rules bend further each time: a warning, then detention, then suspension, then a letter that follows you. Expulsion ends the stage you are in.</p>
            </Group>
          )}
        </section>
      )}

      {tab === 'next' && (
        <section className="business-view">
          <Group title="The way out" meta={finished ? 'Chosen' : 'At 16 and 18'}>
            <p className="meta">At 16 (or 18 after A-levels) you choose: university, a trade or apprenticeship, a gap year, straight to work, or the scouting route in sport or music. Each has a price and a payoff.</p>
            <ul className="path-facts">
              <li><strong>University</strong> · three years, fees and living costs, better starting pay in most careers.</li>
              <li><strong>Trade / apprenticeship</strong> · earn while you learn, qualified sooner, strong in construction and engineering.</li>
              <li><strong>Gap year</strong> · a year out: happiness and stories, a year behind on earnings.</li>
              <li><strong>Straight to work</strong> · money now, and experience that counts towards promotion.</li>
              <li><strong>Pro sports</strong> · needs academy level in a sport; starts the sport lane on the fame path.</li>
              <li><strong>Music</strong> · needs a band at gig level or a music club; starts the music lane.</li>
            </ul>
          </Group>
          {nextActions.length > 0 ? (
            <Group title="Your move" meta={`${nextActions.filter((a) => a.available).length} open`}>
              <div className="acts">
                {nextActions.map((a) => (
                  <ActionRow key={`${a.id}-${a.chosen ?? ''}`} action={a} onTake={take} />
                ))}
              </div>
            </Group>
          ) : (
            <p className="meta">The choices here belong to school and college. As an adult, careers and the fame path take over.</p>
          )}
          {sc?.nextStep && <p className="meta">Chosen route: {sc.nextStep.replace('_', ' ')}.</p>}
        </section>
      )}

      {tab === 'legacy' && (
        <section className="business-view">
          <Group title="Living Legacy" meta={sc?.honours ?? (sc?.droppedOut ? 'Left early' : 'School record')}>
            <p className="meta">What the school years left behind: a qualification, a crowd, a reputation, and the people who were there.</p>
            <ul className="path-facts">
              {(sc?.legacy ?? ['No record written yet. Finish a stage of education and it appears here.']).map((line) => (
                <li key={line}>{line}</li>
              ))}
              {sc?.droppedOut && <li>Left without finishing.</li>}
              {s.player.education.level >= 3 && <li>Degree-level qualification on the record.</li>}
            </ul>
            {s.player.education.stage === 'finished' && sc && (
              <div className="chips">
                {sc.qualifications.map((q) => (
                  <span className="chip" key={q.id}>{q.label}{q.grade ? ` · ${q.grade}` : ''}</span>
                ))}
              </div>
            )}
          </Group>
          <Group title="Alumni and old crew" meta={`${classmates.length + (rival ? 1 : 0)} names`}>
            {classmates.length === 0 && !rival ? (
              <p className="meta">No old crew to speak of. A small school, a short memory.</p>
            ) : (
              <ul className="path-facts">
                {classmates.map((person) => (
                  <li key={person!.id}>
                    {person!.firstName} {person!.surname} · {person!.occupation ?? 'old classmate'} · {person!.relationship >= 60 ? 'still close' : person!.relationship >= 20 ? 'still in touch' : 'lost touch'}
                  </li>
                ))}
                {rival && <li>{rival.firstName} {rival.surname} · the old rival · {rival.relationship >= 0 ? 'civil now' : 'still not over it'}</li>}
              </ul>
            )}
            <p className="meta">Old crew links stay live: they can vouch for you, hire you, or sell a story about you.</p>
          </Group>
          {finished && actions.some((a) => a.stage === 'adult') && (
            <Group title="Adult learning" meta="A fresh start can begin at any age">
              <p className="meta">Build a new skill around work and family. Pay the course fee when you enrol, then return for study sessions.</p>
              {sc?.adultCourse && <p className="shift-note">In progress: {sc.adultCourse.label} · {sc.adultCourse.progress}/{sc.adultCourse.required} sessions.</p>}
              {sc?.adultCredentials?.map((course) => <p className="meta" key={course.id}>Completed: {course.label} · {yearOfDay(course.day)}</p>)}
              <div className="acts">{actions.filter((a) => a.stage === 'adult').map((a) => <ActionRow key={a.id} action={a} onTake={take} />)}</div>
            </Group>
          )}
          <div className="btn-row">
            <button data-nav type="button" onClick={() => setTab('hub')}>Go back to the Study Hub</button>
            <button data-nav type="button" onClick={() => setTab('life')}>Old crew and life</button>
          </div>
        </section>
      )}
    </div>
  );
}

/** One track pick and two defining moments; the rest of school stays as quick or as deep as the player wants. */
function YouthTrack({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const stage = youthStage(game.sim);
  const track = game.state.player.schooling?.youthTrack;
  if (stage === 'done' && !track) return null;
  const act = (text: string) => {
    setNote(text);
    onChange();
  };
  return (
    <Group title="Youth track" meta={youthSummary(game.sim)} collapsible open={stage !== 'done'}>
      {note && <p className="shift-note">{note}</p>}
      {stage === 'pick' && (
        <>
          <p className="meta">Pick a direction. It is one choice and two moments, not four years of clicking.</p>
          <div className="property-buy">
            {(Object.keys(YOUTH_TRACKS) as YouthTrackId[]).map((id) => {
              const def = YOUTH_TRACKS[id];
              return (
                <div className="property-card" key={id}>
                  <strong>{def.label}</strong>
                  <p className="meta">{def.hint}</p>
                  <button data-nav type="button" className="opening-apply" onClick={() => act(chooseYouthTrack(game.sim, id))}>
                    Choose
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
      {(stage === 'moment1' || stage === 'moment2') && (
        <>
          <p className="meta">{stage === 'moment1' ? 'A moment that decides what school was for.' : 'The last decision before adulthood.'}</p>
          {youthMomentOptions(game.sim).map((option) => (
            <Action key={option.id} label={option.label} hint={option.hint} onClick={() => act(takeYouthMoment(game.sim, option.id))} />
          ))}
        </>
      )}
      {stage === 'done' && <p className="meta">{track ? `${YOUTH_TRACKS[track].launch} The track is set; adult life takes over from here.` : 'The youth window has closed.'}</p>}
    </Group>
  );
}
