/**
 * The Crown: who reigns and how they are, who comes before you, this month's engagement, the papers, and the few
 * decisions a royal life actually has. Children get their own short version. Rules: systems/court.ts, systems/royalty.ts.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import { ageOf, fullName, isAlive } from '../engine/sim';
import { tooSoon, YEAR } from '../engine/pace';
import { politicsState } from '../paths/politics';
import {
  ENGAGEMENT_WAYS, askConsent, doEngagement, kinPerson, monarchHealthWord, monarchName, publicMood, relationWord, renounce, returnToDuties, royalAllowance, royalMatchBlocker, stepBack, successionLine, worksForTheCrown,
} from '../systems/court';
import { ROYAL_DECREES, abdicate, addressNation, disinheritRival, handleRoyalScandal, palaceIntrigue, rivalAhead, royalDecree, royaltyView, suspendParliament } from '../systems/royalty';
import { Action, ButtonRow, Group, LockNote } from './kit';
import { PersonLink } from './frame/Profiles';
import { Portrait } from './frame/Portrait';
import { subjectOf } from './frame/YouPanel';
import './crown.css';

export function CrownPage({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const [sure, setSure] = useState<string>();
  const s = game.state;
  const r = royaltyView(s);
  const court = r?.court;
  if (!r || !court) {
    return <LockNote title="You are not royal">People are born into this family, or marry into it. Anyone else has to take a throne, and that is done from Politics.</LockNote>;
  }

  const locked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const say = (text: string) => { setNote(text); setSure(undefined); onChange(); };
  const act = (fn: () => { text: string }) => say(fn().text);
  /** Decisions that cannot be undone ask twice. */
  const twice = (id: string, label: string, hint: string, go: () => void, reason?: string) => (
    <Action key={id} label={sure === id ? 'Yes, I am sure' : label} hint={sure === id ? 'There is no undoing this.' : hint} reason={locked ?? reason} onClick={() => (sure === id ? go() : setSure(id))} />
  );

  const child = game.age < 18;
  const reigning = court.monarchId === s.player.id;
  const monarch = kinPerson(s, court.monarchId);
  const line = successionLine(s);
  const mine = line.indexOf(s.player.id);
  const shown = mine > 7 ? [...line.slice(0, 6), line[mine]!] : line.slice(0, 8);
  const e = court.diary;
  const pay = royalAllowance(game.sim);
  const partner = Object.values(s.npcs).find((n) => n.bond === 'partner' && isAlive(n));
  const needsAsking = partner && !child && royalMatchBlocker(game.sim, partner.id);
  const p = politicsState(s);
  const war = (s.world?.wars ?? []).some((w) => w.endedDay === undefined);
  const crisis = s.policyModifiers.unrestBp >= 1200 || war || p.standing.scandal >= 40 || r.republicanPressure >= 55;
  const backing = r.loyalistPressure >= 45 && (p.forces.loyalty >= 50 || p.standing.party >= 55);
  const rival = rivalAhead(game.sim);
  const nanny = court.nannyId ? s.npcs[court.nannyId] : undefined;
  const parents = Object.values(s.npcs).filter((n) => (n.relation === 'mother' || n.relation === 'father') && isAlive(n));

  return (
    <div className="crown-page">
      <section className="crown-reign">
        {monarch && <Portrait who={subjectOf(monarch, s.day)} size={96} />}
        <div>
          {reigning ? (
            <>
              <h2>You are {monarchName(s)}</h2>
              <p>{r.regency ? `${r.regency.regent} acts for you until ${formatDate(r.regency.untilDay, s.region)}.` : r.powers === 'ruling' ? 'You rule by decree. Parliament’s doors are locked.' : 'You sign what Parliament sends you. The power is mostly in being asked.'}</p>
            </>
          ) : (
            <>
              <h2>{monarchName(s)} reigns</h2>
              {monarch && <p>{relationWord(s, monarch.id).replace(/^y/, 'Y')}, aged {ageOf(monarch, s.day)}, {monarchHealthWord(monarch, s.day)}.</p>}
              <p>{r.marriedIn ? 'You married into this family. You have a title, and no claim.' : mine >= 0 ? `${mine === 0 ? 'You are next. The throne comes to you when this reign ends, and not before.' : `You are number ${mine + 1} in line.`}` : 'You have no place in the line.'}</p>
            </>
          )}
          {court.coronationDue && <p>The coronation is on {formatDate(court.coronationDue, s.region)}.</p>}
        </div>
      </section>

      {note && <p className="result-note" role="status">{note}</p>}

      {e && worksForTheCrown(s) && (
        <Group title={e.child ? 'The photographers are coming' : 'In the diary this month'} meta={`${e.title}, ${e.place}`} tone="active">
          {e.done ? <p>{e.done}</p> : (
            <div className="acts">
              {ENGAGEMENT_WAYS.filter((w) => w.child === e.child).map((w) => <Action key={w.id} label={w.label} hint={w.hint} reason={locked} onClick={() => act(() => doEngagement(game.sim, w.id))} />)}
            </div>
          )}
        </Group>
      )}

      {r.scandals > 0 && !child && (
        <Group title="A story about you is running" meta={r.scandals > 12 ? 'Front pages' : 'Inside pages'}>
          <ButtonRow>
            <Action label="Deny it" hint="It kills the story, or gives it a second week." reason={locked} onClick={() => act(() => handleRoyalScandal(game.sim, 'deny'))} />
            <Action label="Apologise" hint="Short, no excuses. People think a little less of you and move on." reason={locked} onClick={() => act(() => handleRoyalScandal(game.sim, 'apologise'))} />
            <Action label="Say nothing" hint="It burns out slowly." reason={locked} onClick={() => act(() => handleRoyalScandal(game.sim, 'silence'))} />
          </ButtonRow>
        </Group>
      )}

      <div className="crown-cols">
        {child && (
          <Group title="Your days">
            <ul className="crown-line">
              {[...parents, ...(nanny && isAlive(nanny) && game.age < 13 ? [nanny] : [])].map((n) => (
                <li key={n.id}><span /><Portrait who={subjectOf(n, s.day)} size={44} /><span><PersonLink id={n.id}>{fullName(n)}</PersonLink><span className="meta">{n.id === nanny?.id ? 'Your nanny. Does the parts of the day that are not photographed.' : `${relationWord(s, n.id).replace(/^y/, 'Y')}. ${n.occupation === 'working royal' ? 'Away on engagements a good deal.' : ''}`}</span></span></li>
              ))}
            </ul>
            <p className="meta">You go to school like anybody else, with a policeman at the back. Engagements and decisions of your own start at 18.</p>
          </Group>
        )}
        <Group title={reigning ? 'Who comes after you' : 'The line to the throne'}>
          {shown.length === 0 ? <p>There is nobody after you.</p> : (
            <ol className="crown-line">
              {shown.map((id) => {
                const who = kinPerson(s, id)!;
                const you = id === s.player.id;
                return (
                  <li key={id} className={you ? 'is-you' : undefined}>
                    <span className="meta">{line.indexOf(id) + 1}</span>
                    <Portrait who={subjectOf(who, s.day)} size={40} />
                    <span>{you ? <strong>You</strong> : <PersonLink id={id}>{fullName(who)}</PersonLink>}<span className="meta">{you ? '' : `${relationWord(s, id)}, `}{ageOf(who, s.day)}</span></span>
                  </li>
                );
              })}
            </ol>
          )}
        </Group>
        <Group title="What the papers say">
          <p>{publicMood(r, s)}</p>
          {court.papers.length > 0 && <ul className="crown-papers">{court.papers.map((x, i) => <li key={`${x.day}-${i}`}>{x.text} <span className="meta">{formatDate(x.day, s.region)}</span></li>)}</ul>}
        </Group>
      </div>

      {!child && partner && needsAsking && (
        <Group title={`Marrying ${partner.firstName}`}>
          {court.consent?.npcId === partner.id && !court.consent.given && <p>{monarchName(s)} said no.</p>}
          <Action label={`Ask ${monarchName(s)}`} hint={`You are in line, so the monarch has to agree. How the two of you get on matters.`} reason={locked ?? (tooSoon(game.sim, `royal_consent_${partner.id}`, YEAR) ? 'You have had an answer. Ask again next year.' : undefined)} onClick={() => say(askConsent(game.sim, partner.id))} />
        </Group>
      )}

      {!child && reigning && (
        <Group title="Being the monarch">
          <div className="acts">
            <Action label="Give the yearly speech" hint="Ten minutes to the whole country. It goes better when they believe in you." reason={locked ?? tooSoon(game.sim, 'royal_address', YEAR)} onClick={() => act(() => addressNation(game.sim))} />
            {r.powers === 'ruling' ? (
              <>
                {ROYAL_DECREES.map((d) => <Action key={d.id} label={d.label} hint={d.hint} reason={locked ?? tooSoon(game.sim, 'royal_decree')} onClick={() => act(() => royalDecree(game.sim, d.id))} />)}
                {twice('strike', 'Strike the next in line', 'They lose their place. They will not forget it.', () => act(() => disinheritRival(game.sim)), line.length ? undefined : 'There is nobody after you.')}
              </>
            ) : twice('suspend', 'Suspend Parliament', 'Rule by decree. If it leaks first, it is the end of your good name.', () => act(() => suspendParliament(game.sim)), !crisis ? 'Only a crisis makes this thinkable: unrest, a war or a great scandal.' : !backing ? 'You would need the court behind you, and the army or a party.' : undefined)}
            {twice('abdicate', 'Abdicate', 'Whoever is next takes the throne today.', () => act(() => abdicate(game.sim)))}
          </div>
        </Group>
      )}

      {!child && !reigning && worksForTheCrown(s) && (
        <Group title="Behind the scenes" collapsible>
          <div className="acts">
            <Action label="Brief a friendly editor" hint="A good story now, a favour owed later. It can turn round and bite." reason={locked ?? tooSoon(game.sim, 'royal_intrigue_press')} onClick={() => act(() => palaceIntrigue(game.sim, 'press'))} />
            <Action label="Have lunch with a minister" hint="Friends in government. The papers notice friends in government." reason={locked ?? tooSoon(game.sim, 'royal_intrigue_minister')} onClick={() => act(() => palaceIntrigue(game.sim, 'minister'))} />
            {rival && s.npcs[rival] && twice('rival', `Push ${s.npcs[rival]!.firstName} out of the line`, `Leak something true about ${relationWord(s, rival)}. It rarely works, and they will know it was you.`, () => act(() => palaceIntrigue(game.sim, 'sibling')), tooSoon(game.sim, 'royal_intrigue_sibling', YEAR))}
          </div>
        </Group>
      )}

      {!child && !reigning && (
        <Group title="Your place in it" meta={pay ? `${formatMoney(pay, { date: s.day })} a year, after staff and travel` : 'No allowance'}>
          <div className="acts">
            {court.steppedBack === undefined && r.abdicatedDay === undefined
              ? twice('back', 'Step back from duties', 'No engagements and no allowance. You keep your place in the line and can take a job.', () => say(stepBack(game.sim)))
              : r.abdicatedDay === undefined && <Action label="Ask to come back" hint="The monarch decides." reason={locked ?? tooSoon(game.sim, 'royal_return', YEAR)} onClick={() => say(returnToDuties(game.sim))} />}
            {mine >= 0 && twice('renounce', 'Give up your place in the line', 'You will never be monarch. Your children keep their places.', () => say(renounce(game.sim)))}
          </div>
        </Group>
      )}
    </div>
  );
}
