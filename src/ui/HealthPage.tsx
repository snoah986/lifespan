/** How you are, your doctor, someone to talk to, and any habit that has taken hold. The rules: systems/doctor.ts, vices.ts. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate, yearOfDay } from '../engine/calendar';
import { formatMoney, type Money } from '../engine/money';
import { fullName, withArticle } from '../engine/sim';
import { ailmentById, bookBlocker, bookDoctor, doctorWord, offSick, startTalking, stopTalking, takeOffer, talkBlocker, talkCost, talkTopics, talkerWord, topicLabel, treatmentOffers, visitCost, whoPays, yourDoctor } from '../systems/doctor';
import { HABITS, activeInjuries, awayBlocker, clinicCost, computeParanoia, habitsOf, physioBlocker, physioCost, seePhysio, tackleHabit } from '../systems/vices';
import { healthConditionRows } from '../systems/healthConditions';
import { Portrait } from './frame/Portrait';
import { PersonLink } from './frame/Profiles';
import { subjectOf } from './frame/YouPanel';
import { fitnessWord, healthWord, moodWord, paranoiaLine, stressWord } from './frame/healthWords';
import { feltMood } from '../engine/stateWords';
import { Action, Group } from './kit';
import { Topics } from './Topics';
import { youPageAccess } from './lifeGates';
import './health.css';

export function HealthPage({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const { sim } = game;
  const s = game.state;
  const p = s.player;
  const grown = !youPageAccess(game.age).minor;
  const injuries = activeInjuries(sim);
  const ill = healthConditionRows(sim).filter((x) => x.status !== 'recovered');
  const worry = grown ? paranoiaLine(computeParanoia(sim)) : undefined;
  const locked = game.blocked || s.ended ? 'Answer the card in front of you first.' : undefined;
  const price = (m: Money) => (m.units > 0n ? formatMoney(m, { date: s.day }) : 'Free');
  const on = (day: number) => formatDate(day, s.region);
  const act = (text: string) => {
    setNote(text);
    onChange();
  };
  const care = s.care;
  const doctor = yourDoctor(sim);
  const found = care?.found && ailmentById(care.found.id);
  const talker = care?.talk && s.npcs[care.talk.npcId];
  const habits = grown ? habitsOf(sim) : [];
  return (
    <div className="health-page">
      <section className="health-now">
        <p className="health-line">You are {healthWord(p.health)}{p.health < 40 ? '' : `, and ${fitnessWord(p.attributes.fitness)}`}.</p>
        <p>In yourself you are {moodWord(feltMood(p))}, and underneath it {stressWord(p.stress)}.{worry ? ` ${worry}` : ''}</p>
        {offSick(sim) && <p className="meta">Off work until {on(care!.awayUntil!)}.</p>}
        {injuries.map((i) => (
          <div key={i.id} className="health-injury">
            <p>{i.label}. It should mend by {on(i.untilDay)}.</p>
            {grown && <Action label="See a physiotherapist" hint="Mends in about half the time." tag={price(physioCost(sim))} reason={locked ?? physioBlocker(sim)} onClick={() => act(seePhysio(sim, i.id))} />}
          </div>
        ))}
      </section>
      {ill.length > 0 && (
        <Group title="Getting better" meta={ill.some((x) => x.workRestricted) ? 'You are off work' : undefined}>
          {ill.map((x) => (
            <p key={x.id}><strong>{x.name}.</strong> {x.recovery}.{x.workRestricted ? ' No work yet.' : ''}{x.sportRestricted ? ' No sport yet.' : ''}</p>
          ))}
        </Group>
      )}

      {note && <p className="result-note" role="status">{note}</p>}

      <Topics game={game} ids={['mind', 'hold', 'dark', 'loves']} onChange={onChange} />

      {grown && (
        <div className="health-cols">
          <Group title="Your doctor" meta={doctorWord(sim)}>
            {doctor && (
              <div className="health-person">
                <Portrait who={subjectOf(doctor, s.day)} size={52} />
                <span><PersonLink id={doctor.id}>Dr {fullName(doctor)}</PersonLink><span className="meta">Yours since {yearOfDay(doctor.metDay)}</span></span>
              </div>
            )}
            {found ? (
              <div className="health-found">
                <h3>{found.name(yearOfDay(s.day))}</h3>
                <p>“{found.says}”</p>
                {care!.found!.booked !== undefined ? <p className="meta">They have you down for {on(care!.found!.booked)}. {found.treatment(yearOfDay(s.day))}</p> : (
                  <div className="acts">
                    {treatmentOffers(sim).map((o) => <Action key={o.id} label={o.label} hint={o.hint} tag={o.id === 'leave' ? undefined : price(o.cost)} reason={locked ?? o.reason} onClick={() => act(takeOffer(sim, o.id))} />)}
                  </div>
                )}
              </div>
            ) : care?.appointment !== undefined ? (
              <p>You are booked in for {on(care.appointment)}.</p>
            ) : (
              <Action label="Book an appointment" hint={doctor ? 'They will tell you what is wrong, if anything is.' : 'You will be put on somebody’s books.'} tag={price(visitCost(sim))} reason={locked ?? bookBlocker(sim)} onClick={() => act(bookDoctor(sim))} />
            )}
            <p className="meta">{whoPays(sim)}</p>
          </Group>

          <Group title="Someone to talk to" meta={care?.talk ? undefined : 'Once a week for three months'}>
            {talker ? (
              <>
                <div className="health-person">
                  <Portrait who={subjectOf(talker, s.day)} size={52} />
                  <span><PersonLink id={talker.id}>{fullName(talker)}</PersonLink><span className="meta">You talk about: {topicLabel(care!.talk!.topic).toLowerCase()}. {care!.talk!.months === 0 ? 'You have only just started.' : `${care!.talk!.months} of 3 months done.`}</span></span>
                </div>
                <Action label="Stop going" hint="What you have done so far stays done." reason={locked} onClick={() => act(stopTalking(sim))} />
              </>
            ) : (
              <>
                <p className="meta">{care?.referred ? `The doctor has found you ${withArticle(talkerWord(sim))}, at no charge.` : `You can see ${withArticle(talkerWord(sim))} privately for ${price(talkCost(sim))} a month.`} What would you talk about?</p>
                <div className="acts">
                  {talkTopics(sim).map((t) => <Action key={t} label={topicLabel(t)} reason={locked ?? talkBlocker(sim)} onClick={() => act(startTalking(sim, t))} />)}
                </div>
              </>
            )}
          </Group>
        </div>
      )}

      <Topics game={game} ids={['kin']} onChange={onChange} />

      {habits.length > 0 && (
        <Group title="Habits">
          {habits.map(({ id, habit, line }) => (
            <div key={id} className="health-habit">
              <h3>{HABITS[id].label}</h3>
              <p>{line} {habit.effort === 'cut' ? 'You are trying to cut down.' : habit.effort === 'stop' ? 'You are trying to stop.' : ''}{habit.group ? ' You go to the group on Wednesdays.' : ''}</p>
              <div className="acts">
                {habit.effort === undefined && <Action label="Cut down" hint="Slow, and easier to live with." reason={locked} onClick={() => act(tackleHabit(sim, id, 'cut'))} />}
                {habit.effort !== 'stop' && <Action label="Stop" hint="Quicker, harder, and easier to fail." reason={locked} onClick={() => act(tackleHabit(sim, id, 'stop'))} />}
                {!habit.group && <Action label="Go to a group" hint="Other people who know. You slip less often." tag="Free" reason={locked} onClick={() => act(tackleHabit(sim, id, 'group'))} />}
                <Action label="Go away for six weeks" hint="A clinic in the country. You are off work until it is done." tag={price(clinicCost(sim))} reason={locked ?? awayBlocker(sim)} onClick={() => act(tackleHabit(sim, id, 'away'))} />
              </div>
            </div>
          ))}
        </Group>
      )}
    </div>
  );
}
