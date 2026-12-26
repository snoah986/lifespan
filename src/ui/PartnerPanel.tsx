/** The person you share your life with: their work, what they want, this month's evening, and the conversations that matter. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate, yearOfDay } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import { ageOf } from '../engine/sim';
import { partnerOf, proposeBlocker, proposeTo, ringCost } from '../systems/dating';
import { TOGETHER, askWork, breakUp, childrenOpen, counseling, divorce, doTogether, endAffair, howThingsAre, keepShare, moveIn, partnerView, planFamily, refuseWish, setFinances, setPrenup, startAffair, togetherBlocker, togetherPrice, wishText, yearsTogether, type Answer, type Together } from '../systems/partner';
import { familyPlanningView, resolveBabyName } from '../systems/partner';
import { partnerWage } from '../systems/partnerWork';
import { teenOuting, youngCouple } from '../systems/teenLove';
import { Portrait } from './frame/Portrait';
import { PersonLink, useProfiles } from './frame/Profiles';
import { subjectOf } from './frame/YouPanel';
import { Action, Group } from './kit';
import './household.css';

const WORK = { full: '', part: ', part time', home: 'At home at the moment', retired: 'Retired' } as const;
const cap = (t: string) => t[0]!.toUpperCase() + t.slice(1);

export function PartnerPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const { sim } = game;
  const s = game.state;
  const partner = partnerOf(sim);
  const p = partnerView(sim);
  const { openPerson } = useProfiles();
  const [note, setNote] = useState<string>();
  const [sure, setSure] = useState(false);
  const act = (fn: () => Answer) => () => {
    setNote(fn().text);
    setSure(false);
    onChange();
  };
  if (!partner || !p) return <p className="empty">Nobody, for now.</p>;
  const locked = game.blocked || s.ended ? 'Answer the card first.' : undefined;
  const cash = (m: Parameters<typeof formatMoney>[0]) => formatMoney(m, { date: s.day });
  const young = youngCouple(sim);
  const years = yearsTogether(sim);
  const job = p.work!;
  const married = partner.bond === 'spouse';
  const talks = p.expecting ? undefined : p.plan;

  return (
    <div className="household">
      <header className="household-top">
        <Portrait who={subjectOf(partner, s.day)} size={104} onClick={() => openPerson(partner.id)} />
        <div>
          <h2><PersonLink id={partner.id}>{`${partner.firstName} ${partner.surname}`}</PersonLink></h2>
          {!young && <p>{ageOf(partner, s.day)}. {job.status === 'home' || job.status === 'retired' ? WORK[job.status] : `${cap(job.title)}${WORK[job.status]}, ${cash(partnerWage(sim, partner))} a week`}.</p>}
          <p className="meta">{years < 1 ? `Together since ${formatDate(s.partner?.since ?? partner.metDay, s.region)}.` : `Together ${years === 1 ? 'a year' : `${years} years`}.`}{married ? ' Married.' : p.living === 'together' ? ' You share a home.' : ''}{p.expecting ? ` A baby is due in ${formatDate(p.expecting.due, s.region).split(' ').slice(1).join(' ')}.` : ''}</p>
          <p className="household-how">{young ? 'It is all new, and it is all anybody talks about.' : howThingsAre(sim)}</p>
        </div>
      </header>
      {note && <p className="household-note" role="status">{note}</p>}

      {young ? (
        <div className="acts">
          <Action label="See each other" hint="Chips, a wall, the last bus." reason={locked} onClick={act(() => ({ ok: true, text: teenOuting(sim) }))} />
          <Action label="End it kindly" hint="In person, not by note." reason={locked} onClick={act(() => breakUp(sim))} />
        </div>
      ) : (
        <>
          {(p.wishes?.length ?? 0) > 0 && (
            <Group title={`What ${partner.firstName} wants`}>
              <ul className="household-wishes">
                {p.wishes!.map((w) => (
                  <li key={w.kind}>
                    <p>{wishText(sim, partner, w)} <span className="meta">By {w.by - s.day > 400 ? yearOfDay(w.by) : formatDate(w.by, s.region).split(' ').slice(1).join(' ')}.</span></p>
                    <button data-nav type="button" disabled={Boolean(locked)} onClick={act(() => refuseWish(sim, w.kind))}>Say no</button>
                  </li>
                ))}
              </ul>
            </Group>
          )}

          <NameTheBaby game={game} onSaid={(text) => { setNote(text); onChange(); }} />

          <Group title="This month, together" meta="One evening a month">
            <div className="acts">
              {(Object.keys(TOGETHER) as Together[]).map((k) => {
                const cost = togetherPrice(sim, k);
                return <Action key={k} label={TOGETHER[k].label} hint={`${TOGETHER[k].hint}${cost.units > 0n ? ` About ${cash(cost)}.` : ''}`} reason={locked ?? togetherBlocker(sim, k)} onClick={act(() => doTogether(sim, k))} />;
              })}
            </div>
          </Group>

          <Group title="The big conversations" meta="They can say no">
            <div className="acts">
              {p.living !== 'together' && <Action label="Move in together" hint="One address, one kettle." reason={locked} onClick={act(() => moveIn(sim))} />}
              {!married && <Action label={`Ask ${partner.firstName} to marry you`} hint={`A ring: ${cash(ringCost(sim))}.`} reason={locked ?? proposeBlocker(sim, partner.id)} onClick={act(() => ({ ok: true, text: proposeTo(sim, partner.id) }))} />}
              {job.status !== 'retired' && job.status !== 'full' && <Action label="Ask them to work full time" hint={`${cap(job.title)}, five days.`} reason={locked} onClick={act(() => askWork(sim, 'full'))} />}
              {job.status !== 'retired' && job.status !== 'part' && <Action label="Ask them to work part time" hint="Three days a week, and the wage to match." reason={locked} onClick={act(() => askWork(sim, 'part'))} />}
              {job.status !== 'retired' && job.status !== 'home' && <Action label="Ask them to stay at home" hint="Their wage stops. Somebody is always in." reason={locked} onClick={act(() => askWork(sim, 'home'))} />}
            </div>
            {!p.expecting && childrenOpen(sim) && (
              <div className="household-choice" role="group" aria-label="Children">
                <span>Children</span>
                {([['trying', 'Try for a child'], ['wait', 'Wait'], ['done', 'No more']] as const).map(([id, label]) => (
                  <button key={id} data-nav type="button" className={`seg${talks === id ? ' active' : ''}`} aria-pressed={talks === id} disabled={Boolean(locked)} onClick={act(() => planFamily(sim, id))}>{label}</button>
                ))}
              </div>
            )}
            <div className="household-choice" role="group" aria-label="Money">
              <span>Money</span>
              {([['joint', 'One account'], ['separate', 'Two accounts']] as const).map(([id, label]) => (
                <button key={id} data-nav type="button" className={`seg${p.finances === id ? ' active' : ''}`} aria-pressed={p.finances === id} disabled={Boolean(locked)} onClick={act(() => setFinances(sim, id))}>{label}</button>
              ))}
              {!married && <button data-nav type="button" className={`seg${p.prenup ? ' active' : ''}`} aria-pressed={p.prenup} disabled={Boolean(locked)} onClick={act(() => setPrenup(sim, !p.prenup))}>{p.prenup ? 'Prenup signed' : 'Sign a prenup'}</button>}
            </div>
          </Group>

          <Group title="When it is hard" collapsible open={p.strain > 45}>
            <div className="acts">
              <Action label="See a counsellor" hint="An hour a week for a season. About a week’s wage." reason={locked} onClick={act(() => counseling(sim))} />
              {p.affair ? <Action label={`End it with ${s.npcs[p.affair.npcId]?.firstName ?? 'them'}`} hint="Before somebody else ends it for you." reason={locked} onClick={act(() => endAffair(sim))} /> : <Action label="Have an affair" hint="These things come out, usually from somebody you both know." reason={locked} onClick={act(() => startAffair(sim))} />}
              {sure ? (
                <Action label={p.living === 'together' ? (married ? 'Yes, divorce' : 'Yes, separate') : 'Yes, end it'} hint={p.living === 'together' ? `You keep ${Math.round(keepShare(sim) * 100)}% of the money.` : 'No lawyers. Just the conversation.'} reason={locked} onClick={act(() => (p.living === 'together' ? divorce(sim) : breakUp(sim)))} />
              ) : (
                <Action label={married ? 'Divorce' : p.living === 'together' ? 'Separate' : 'End it'} hint="It cannot be taken back." reason={locked} onClick={() => setSure(true)} />
              )}
            </div>
          </Group>
        </>
      )}
    </div>
  );
}

/** A name for whoever is on the way, or has just come home. */
export function NameTheBaby({ game, onSaid }: { game: Game; onSaid: (text: string) => void }) {
  const [own, setOwn] = useState('');
  const view = familyPlanningView(game.sim);
  const child = view?.adoption?.childId && !view.adoption.selectedName ? view.adoption : undefined;
  if (!view || (!child && !(view.expecting && view.nameOptions.length))) return null;
  if (!child && view.selectedName) return <p className="household-note">The baby will be called {view.selectedName}.</p>;
  const names = child ? child.nameOptions : view.nameOptions;
  const theirs = child ? child.partnerSuggestions : view.partnerSuggestions;
  const pick = (name: string) => { if (name) { setOwn(''); onSaid(resolveBabyName(game.sim, name, child?.childId)); } };
  return (
    <Group title={child ? `A name for ${child.childName}` : 'A name for the baby'}>
      <div className="household-choice" role="group" aria-label="Names">
        {names.map((n) => <button key={n} data-nav type="button" className="seg" disabled={game.blocked} onClick={() => pick(n)}>{n}{theirs.includes(n) && view.partnerName ? ` (${view.partnerName}’s idea)` : ''}</button>)}
      </div>
      <form className="household-choice" onSubmit={(e) => { e.preventDefault(); const n = own.trim(); pick(n.charAt(0).toUpperCase() + n.slice(1)); }}>
        <input data-nav value={own} maxLength={20} placeholder="Or your own idea" aria-label="Your own idea for a name" onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        <button data-nav type="submit" className="seg" disabled={game.blocked || own.trim().length < 2}>That one</button>
      </form>
    </Group>
  );
}
