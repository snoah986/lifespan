/**
 * The law book, and the desk of somebody who rules without a ballot. The same laws are here for both: a member of
 * parliament puts one before a vote, a ruler signs it. What each does lives in systems/statutes.ts.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate, yearOfDay } from '../engine/calendar';
import { currentOffice, decree, martialLaw, politicsState, purgeRivals, resignOffice, tableLaw } from '../paths/politics';
import { claimThrone } from '../systems/royalty';
import { SETTLING_DAYS, faceRiskBlocker, faceTheRisk } from '../systems/politicsParty';
import { decreeBlocker, lawsInForce, moodTags, tableBlocker } from '../systems/lawmaking';
import { STATUTES, STATUTE_GROUPS, statuteOf, statuteOption, type StatuteGroup } from '../systems/statutes';
import { rulerView } from './partyModel';
import { Action, Group, Meter } from './kit';

type Done = (text: string) => void;

export function LawsPanel({ game, lock, onDone }: { game: Game; lock?: string; onDone: Done }) {
  const s = game.state;
  const rule = Boolean(s.politics?.regime);
  const office = currentOffice(s);
  const local = office?.tier === 'local';
  const [group, setGroup] = useState<StatuteGroup>('money');
  const laws = STATUTES.filter((x) => x.group === group && !(rule && x.executive) && (!local || x.local) && (x.from ?? 0) <= yearOfDay(s.day));
  const groups = STATUTE_GROUPS.filter((g) => STATUTES.some((x) => x.group === g.id && (!local || x.local)));
  const shown = groups.some((g) => g.id === group) ? laws : [];
  return (
    <section aria-label="The law book">
      <p className="meta">{rule ? 'Pick a law and sign it. It is in force the same day, and everybody lives under it, you included.' : local ? 'These are the things a council can change. Pick one, win people round, then hold the vote.' : 'Pick a change, win people round, then hold the vote. If you win, everybody lives under it, you included.'}</p>
      <div className="family-subtabs" role="tablist" aria-label="Kinds of law">
        {groups.map((g) => <button key={g.id} data-nav type="button" role="tab" aria-selected={group === g.id} className={`seg${group === g.id ? ' active' : ''}`} onClick={() => setGroup(g.id)}>{g.label}</button>)}
      </div>
      {shown.map((law) => {
        const now = statuteOf(s, law.id);
        const current = statuteOption(law.id, now)!;
        const entry = s.statutes?.[s.country]?.[law.id];
        return (
          <Group key={law.id} title={law.title} meta={entry && now !== 'as_is' ? `${current.label}. Yours, since ${formatDate(entry.since)}` : 'As it was'} tone={now === 'as_is' ? undefined : 'active'} collapsible open={law === shown[0]}>
            <p className="meta">Now: {current.does}</p>
            <div className="acts">
              {law.options.filter((o) => o.id !== now).map((o) => (
                <Action
                  key={o.id}
                  label={o.id === 'as_is' ? 'Put it back how it was' : o.label}
                  hint={o.does}
                  tag={rule ? 'Sign' : 'Put to a vote'}
                  tags={moodTags(s, law.id, o.id)}
                  reason={lock ?? (rule ? decreeBlocker(s, law.id, o.id) : tableBlocker(s, law.id, o.id, local, office?.tier === 'executive'))}
                  onClick={() => {
                    if (rule) return onDone(decree(game.sim, law.id, o.id).text);
                    try {
                      tableLaw(game.sim, law.id, o.id);
                      onDone(`There will be a vote on it: ${law.title.toLowerCase()}. Win some people round first, at the top of this page.`);
                    } catch (error) {
                      onDone(error instanceof Error ? error.message : 'That cannot be put to a vote.');
                    }
                  }}
                />
              ))}
            </div>
          </Group>
        );
      })}
    </section>
  );
}

export function RulePanel({ game, lock, onDone, onLaws }: { game: Game; lock?: string; onDone: Done; onLaws: () => void }) {
  const s = game.state;
  const p = politicsState(s);
  const [sure, setSure] = useState(false);
  const ruler = rulerView(game.sim);
  const laws = lawsInForce(s);
  if (!p.regime) return null;
  return (
    <>
      <Group title="What you have signed" meta={laws.length ? `${laws.length} ${laws.length === 1 ? 'law' : 'laws'} of yours in force` : 'Nothing yet'} tone="active">
        {laws.map(({ law, option, by }) => <p key={law.id}><b>{law.title}: {option.label.toLowerCase()}.</b> {option.does}{by === 'vote' ? ' This one was voted through, and would outlast you.' : ''}</p>)}
        <div className="acts"><Action label="Open the law book" hint={`${STATUTES.filter((x) => !x.executive && (x.from ?? 0) <= yearOfDay(s.day)).length} laws, and nobody to say no.${laws.some((l) => l.by === 'decree') ? ' Everything you sign is torn up if you fall.' : ''}`} primary onClick={onLaws} /></div>
      </Group>
      {ruler && (
        <Group title="What could bring you down" meta={s.day - p.regime.since < SETTLING_DAYS ? 'Nobody is organised enough yet. Give them two years' : 'Checked every year on your birthday'}>
          <Meter label="Risk of being overthrown" value={ruler.risk} tone={ruler.tone} word={ruler.riskWord} />
          <div className="mil-meters">
            {ruler.pressures.map((x) => <Meter key={x.id} label={x.label} value={x.value} tone={x.tone} word={x.word} />)}
          </div>
        </Group>
      )}
      <Group title="Keeping hold of it" meta={`${p.regime.martialLaw ? 'Soldiers on the streets' : 'No soldiers on the streets'}. ${p.standing.rivals === 0 ? 'Nobody near you wants your chair' : p.standing.rivals === 1 ? 'One person near you wants your chair' : `${p.standing.rivals} people near you want your chair`}`}>
        <div className="acts">
          <Action label={p.regime.martialLaw ? 'Take the soldiers off the streets' : 'Put soldiers on the streets'} hint={p.regime.martialLaw ? 'People breathe out. Some of them start shouting again.' : 'It goes quiet. People like you less for it, and so do the soldiers.'} tags={p.regime.martialLaw ? ['+The public', 'More unrest'] : ['Calmer streets', '−The public', '−Army loyalty']} reason={lock} onClick={() => onDone(martialLaw(game.sim, !p.regime?.martialLaw).text)} />
          <Action label="Get rid of rivals" hint="Two of them are gone by the morning." tags={['Fewer rivals', '−The public', 'More unrest']} reason={lock ?? (p.standing.rivals === 0 ? 'There is nobody left to get rid of.' : undefined)} onClick={() => onDone(purgeRivals(game.sim).text)} />
          <Action label="Go out and face the crowd" hint="Settle it today. Keep the chair and it is quiet for a year. Lose, and it is over." tag="All or nothing" reason={lock ?? faceRiskBlocker(game.sim)} onClick={() => onDone(faceTheRisk(game.sim).outcome?.text ?? '')} />
          {s.royalty?.rank !== 'monarch' && <Action label="Crown yourself" hint="Make it a monarchy, and stay ruler. If the army is not behind you, you lose everything the same day." reason={lock} onClick={() => onDone(claimThrone(game.sim).text)} />}
          {(sure
            ? <Action label="Yes, do it" hint="Your decrees are torn up and there is an election. Nobody comes after you for how you ruled." tag="Final" reason={lock} onClick={() => onDone(resignOffice(game.sim))} />
            : <Action label={s.royalty?.rank === 'monarch' ? 'Bring parliament back' : 'Give the country back'} hint={s.royalty?.rank === 'monarch' ? 'You keep the crown and lose the power. People like that sort of king.'.replace('king', s.player.sex === 'female' ? 'queen' : 'king') : 'Step down, call an election and walk away while you can.'} reason={lock} onClick={() => setSure(true)} />)}
        </div>
      </Group>
    </>
  );
}
