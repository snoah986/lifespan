/**
 * The law: how to get in, the training, the files on the desk with their hearing dates, briefs going, and the bench.
 * Every rule is in systems/law.ts and systems/lawBench.ts; the page only asks and shows.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import type { BridgeSpec } from '../engine/bridges';
import type { CourtCase } from '../contracts/incidents';
import type { GameState, LegalCase } from '../engine/state';
import { formatDate, yearOfDay } from '../engine/calendar';
import { formatMoney, multiply, neg } from '../engine/money';
import { tooSoon, YEAR } from '../engine/pace';
import { fullName } from '../engine/sim';
import {
  answerComplaint, briefsOnOffer, caseLimit, clearLawCase, feeFor, hearing, hearingDue, incidentOf, lawBlocker, lawLadder, lawPay, lawRankName, lawRoutes, lawTerms, lawView,
  prepLeft, prepOptions, prepare, promoteLawyer, routeOf, sentenceText, standingWords, startLawCareer, studyBlocker, studyLaw, takeBlocker, takeCase, weeksMoney,
} from '../systems/law';
import { benchLimitWeeks, benchOffers, ruleCase } from '../systems/lawBench';
import { STEP_WORK, stepOf, stepTitle, type LawStep } from '../systems/lawLadder';
import { appealList, decideAppeal, envelopeFor, lawPowers, POWER_GROUPS, takeEnvelope, usePower } from '../systems/lawPowers';
import { byRegion } from '../world/countries';
import { Action, ButtonRow, Group, LockNote } from './kit';
import { PersonLink } from './frame/Profiles';
import { Portrait } from './frame/Portrait';
import { subjectOf } from './frame/YouPanel';
import './law.css';

export function courtName(s: GameState, court: CourtCase['court']): string {
  const names = byRegion<Partial<Record<CourtCase['court'], string>>>(s.region, {
    uk: { magistrates: 'the magistrates’ court', crown: yearOfDay(s.day) < 1972 ? 'the assizes' : 'the Crown Court', high: 'the High Court' },
    us: { magistrates: 'the criminal court', crown: 'the state supreme court', high: 'the federal court' },
    de: { magistrates: 'the Amtsgericht', crown: 'the Landgericht', high: 'the Kammergericht' },
  });
  return names[court] ?? { military: 'a court martial', international: 'the international court', appeal: 'the appeal court', supreme: 'the supreme court', magistrates: 'the lower court', crown: 'the court', high: 'the high court' }[court];
}
const cap = (text: string) => text.replace(/^./, (ch) => ch.toUpperCase());

export function LawPage({ game, onChange, onBridge }: { game: Game; onChange: () => void; onBridge: (spec: BridgeSpec) => void }) {
  const [note, setNote] = useState<string>();
  const [sure, setSure] = useState<string>();
  const { sim } = game;
  const s = game.state;
  const law = lawView(s);
  const locked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const act = (fn: () => { text: string }) => { setNote(fn().text); setSure(undefined); onChange(); };
  const actFlow = (fn: () => { outcome?: { text: string } }) => act(() => ({ text: fn().outcome?.text ?? '' }));
  const said = note && <p className="result-note" role="status">{note}</p>;

  if (!law) {
    if (s.law?.disbarred || s.player.flags.includes('disbarred')) return <div className="law-page">{said}<LockNote title="You were struck off">Nobody who has been struck off gets a second go at it.</LockNote></div>;
    return (
      <div className="law-page">
        {said}
        <Group title="Ways in">
          <div className="acts">
            {lawRoutes(s).map((r) => (
              <Action key={r.id} label={s.player.job?.careerId === 'lawyer' ? 'Go to your desk' : r.label} hint={s.player.job?.careerId === 'lawyer' ? `The cases waiting for you. ${lawTerms(sim, r.id)}` : `${r.what} ${lawTerms(sim, r.id)}`} reason={locked ?? lawBlocker(sim, r.id)} onClick={() => act(() => startLawCareer(sim, r.id))} />
            )).slice(0, s.player.job?.careerId === 'lawyer' ? 1 : undefined)}
          </div>
        </Group>
      </div>
    );
  }

  const training = law.training;
  const studying = (training?.lectures ?? 0) > s.day;
  const pay = lawPay(sim);
  const files = law.cases ?? [];
  const open = files.filter((c) => c.stage === 'review');
  const offers = briefsOnOffer(sim);
  const full = takeBlocker(sim);
  const ways = lawLadder(sim);
  const step = stepOf(law);
  const powers = lawPowers(sim);
  const judge = law.rank >= 3;
  const suspended = (law.suspendedUntil ?? 0) > s.day;
  const complainant = law.complaint ? s.npcs[law.complaint.byId] : undefined;

  return (
    <div className="law-page">
      <section className="law-door">
        <h2>{lawRankName(s, law.rank)}</h2>
        <p>{judge ? 'You sit alone, slightly higher than everybody else.' : studying && law.route !== 'attorney' ? `Conversion lectures. ${law.firm} has kept you a desk.` : law.rank === 0 && law.route === 'attorney' ? 'Lectures, moot court, and a loan officer who knows your first name.' : `${law.firm}.`}{law.rank > 0 && !judge ? ` ${nameWord(law.reputation)}` : ''}</p>
        <p className="meta">
          {law.own ? `Your own firm.${law.own.last ? ` Last month it ${law.own.last.units < 0n ? `lost ${formatMoney(neg(law.own.last), { date: s.day })}` : `made you ${formatMoney(law.own.last, { date: s.day })}`}.` : ''}` : pay ? `${formatMoney(pay, { date: s.day })} a month${law.route === 'barrister' && law.rank > 0 && !judge ? ', before fees' : ''}.` : law.employed && !suspended ? 'Your firm pays your wage. Each case is paid on top.' : suspended ? `Suspended until ${formatDate(law.suspendedUntil!, s.region)}.` : 'No pay yet.'}
          {law.wins + law.losses > 0 ? ` ${law.wins} won, ${law.losses} lost.` : ''}
        </p>
        <p>{STEP_WORK[step]}</p>
      </section>
      {said}

      {law.complaint && (
        <Group title="Somebody has complained about you" meta={`Tribunal on ${formatDate(law.complaint.hearingDay, s.region)}`} tone="active">
          <p>{complainant ? <PersonLink id={complainant.id}>{fullName(complainant)}</PersonLink> : 'A colleague'} has reported you over {law.complaint.about}.</p>
          <ButtonRow>
            <Action label="Own up" hint="A fine, and six months without work. You keep your name on the door." reason={locked} onClick={() => act(() => answerComplaint(sim, 'admit'))} />
            <Action label={sure === 'fight' ? 'Yes, fight it' : 'Fight it'} hint={sure === 'fight' ? 'If they do not believe you, your career ends that day.' : 'Say it never happened. That works if it never happened.'} reason={locked} onClick={() => (sure === 'fight' ? act(() => answerComplaint(sim, 'fight')) : setSure('fight'))} />
          </ButtonRow>
        </Group>
      )}

      {training && (
        <Group title={`Before ${routeOf(s).exam}`} meta={formatDate(training.until, s.region)}>
          <p>{training.fails ? `You have failed it ${training.fails === 1 ? 'once' : `${training.fails} times`}. ` : ''}{['You have not opened the books.', 'You have made a start on the books.', 'You are about half ready.', 'You are nearly ready.', 'You are as ready as you will ever be.'][training.study]}</p>
          <Action label="Study this month" hint="Evenings and weekends." reason={locked ?? studyBlocker(sim)} onClick={() => act(() => studyLaw(sim))} />
        </Group>
      )}

      {files.map((c) => (
        <CaseFile key={c.id} game={game} c={c} locked={locked} act={act} onBridge={onBridge} onClear={() => { clearLawCase(sim, c.id); onChange(); }} />
      ))}

      {!judge && !studying && !(law.rank === 0 && law.route === 'attorney') && (
        <Group title="Cases going" meta={open.length ? `${open.length} of ${caseLimit(law)} on your desk` : undefined}>
          {offers.length === 0 && <p>{law.note ?? 'Nothing has come in this month.'} {law.note && 'No case worth the name.'}</p>}
          {offers.map((c) => (
            <section key={c.id} className="law-offer">
              <h4>{cap(c.charges[0] ?? 'A case')}</h4>
              <p>{incidentOf(s, c)?.summary}</p>
              <p className="meta">In {courtName(s, c.court)}. {law.rank === 0 ? 'You would do the reading and stand up for the easy part. ' : ''}Worth {formatMoney(feeFor(sim, c), { date: s.day })}.</p>
              <ButtonRow>
                <Action label="Defend" reason={locked ?? full} onClick={() => act(() => takeCase(sim, c.id, 'defence'))} />
                <Action label="Prosecute" reason={locked ?? full} onClick={() => act(() => takeCase(sim, c.id, 'prosecution'))} />
              </ButtonRow>
            </section>
          ))}
        </Group>
      )}

      {judge && <Bench game={game} locked={locked} actFlow={actFlow} />}

      {POWER_GROUPS.map((g) => {
        const here = powers.filter((p) => p.group === g.id);
        return here.length > 0 && (
          <Group key={g.id} title={g.title}>
            <div className="acts">{here.map((p) => <Action key={p.id} label={p.label} hint={p.hint} reason={locked ?? p.reason} onClick={() => act(() => usePower(sim, p.id))} />)}</div>
          </Group>
        );
      })}

      <Ladder s={s} step={step} />
      {ways.length > 0 && (
        <div className="acts">
          {ways.map((w) => <Action key={w.step} label={`Apply to be ${/^[aeiou]/i.test(w.next) ? 'an' : 'a'} ${w.next}`} hint={STEP_WORK[w.step]} reason={locked ?? (w.ready ? tooSoon(sim, 'law_promotion', YEAR) : w.needs)} onClick={() => act(() => promoteLawyer(sim, w.step))} />)}
        </div>
      )}
    </div>
  );
}

/** The whole climb on one line, with where you are on it. */
function Ladder({ s, step }: { s: GameState; step: LawStep }) {
  const route = routeOf(s).id;
  return (
    <Group title="The climb" meta={`Step ${step + 1} of 10`}>
      <ol className="law-ladder">
        {Array.from({ length: 10 }, (_, i) => i as LawStep).map((i) => <li key={i} className={i === step ? 'here' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}><strong>{stepTitle(s, route, i)}</strong><span>{STEP_WORK[i]}</span></li>)}
      </ol>
    </Group>
  );
}

const nameWord = (reputation: number) =>
  reputation >= 75 ? 'People ask for you by name.' : reputation >= 58 ? 'You are well thought of.' : reputation >= 40 ? 'Nobody has a bad word to say, or any word.' : 'Clients look for somebody else first.';

function CaseFile({ game, c, locked, act, onBridge, onClear }: { game: Game; c: LegalCase; locked?: string; act: (fn: () => { text: string }) => void; onBridge: (spec: BridgeSpec) => void; onClear: () => void }) {
  const { sim } = game;
  const s = game.state;
  const accused = c.clientNpcId ? s.npcs[c.clientNpcId] : undefined;
  const opponent = c.opponentId ? s.npcs[c.opponentId] : undefined;
  const court = s.courtCases?.find((x) => x.id === c.courtCaseId);
  const incident = court && incidentOf(s, court);
  const read = c.prep.includes('papers');
  const due = hearingDue(s, c);
  const where = court ? courtName(s, court.court) : 'court';
  if (c.stage === 'closed') {
    return (
      <Group title={c.title} meta={c.result === 'won' ? 'Won' : c.result === 'lost' ? 'Lost' : 'Agreed'}>
        <p>{c.outcome}</p>
        <Action label="File it away" onClick={onClear} />
      </Group>
    );
  }
  return (
    <Group title={c.title} meta={due ? 'The hearing is now' : `${cap(where)}, ${formatDate(c.hearingDay, s.region)}`} tone="active">
      <div className="law-file">
        {accused && <Portrait who={subjectOf(accused, s.day)} size={72} />}
        <div>
          <p>{incident?.summary}</p>
          <p className="meta">
            You {c.side === 'defence' ? 'act for' : 'are prosecuting'} {accused ? <PersonLink id={accused.id}>{fullName(accused)}</PersonLink> : c.client}.
            {opponent && <> Against you: <PersonLink id={opponent.id}>{fullName(opponent)}</PersonLink>.</>} Worth {formatMoney(c.fee, { date: s.day })}.
          </p>
          <p><strong>{standingWords(c)}</strong></p>
          {read && <ul className="law-papers">{c.evidence.map((e) => <li key={e.id}>{e.label}</li>)}</ul>}
          {c.notes.slice(1).map((n, i) => <p key={i} className="law-note">{n}</p>)}
        </div>
      </div>
      {due ? (
        <div className="acts">
          <Action primary label="Stand up and argue it" hint="Play the hearing yourself." reason={locked ?? game.bridgeUnavailable({ kind: 'brief', caseId: c.id })} onClick={() => onBridge({ kind: 'brief', caseId: c.id })} />
          <Action label="Argue it, and hear the result" hint="No playing. The work you put in decides it." reason={locked} onClick={() => act(() => hearing(sim, c.id, 'fight'))} />
          <Action label="Offer terms" hint={`A smaller result for both sides, and about ${formatMoney(multiply(c.fee, 0.6), { date: s.day })}.`} reason={locked ?? (read ? undefined : 'Read the papers before you offer terms.')} onClick={() => act(() => hearing(sim, c.id, 'deal'))} />
          <Action label="Send your junior" hint="Half the fee. They mean well." reason={locked} onClick={() => act(() => hearing(sim, c.id, 'junior'))} />
        </div>
      ) : (
        <>
          <p className="meta">{prepLeft(sim) === 2 ? 'There is time to do two things on your cases this month.' : prepLeft(sim) === 1 ? 'There is time for one more thing this month.' : 'That is all there is time for this month.'}</p>
          <div className="acts">
            {prepOptions(sim, c).filter((o) => o.reason !== 'Done.').map((o) => <Action key={o.id} label={o.label} hint={o.hint} reason={locked ?? o.reason} onClick={() => act(() => prepare(sim, c.id, o.id))} />)}
          </div>
        </>
      )}
    </Group>
  );
}

const SENTENCE_SIZES = [{ share: 0.15, label: 'a light sentence' }, { share: 0.45, label: 'a middling sentence' }, { share: 0.9, label: 'a heavy sentence' }] as const;

function Bench({ game, locked, actFlow }: { game: Game; locked?: string; actFlow: (fn: () => { outcome?: { text: string } }) => void }) {
  const { sim } = game;
  const s = game.state;
  const waiting = benchOffers(sim).slice(0, 3);
  const again = appealList(sim);
  const past = (s.courtCases ?? []).filter((c) => c.judgeId === s.player.id).slice(-5).reverse();
  return (
    <>
      <Group title="Before you this month" tone={waiting.length ? 'active' : undefined}>
        {waiting.length === 0 && <p>The list is empty. You read, and sign things.</p>}
        {waiting.map((c) => {
          const incident = incidentOf(s, c);
          const accused = s.npcs[c.defendantIds[0] ?? ''];
          const limit = benchLimitWeeks(sim, c.court, incident?.severity);
          const envelope = envelopeFor(sim, c);
          const civil = (incident?.severity ?? 5) <= 3 && (incident?.kind === 'negligence' || incident?.kind === 'business_misconduct');
          return (
            <section key={c.id} className="law-offer">
              <h4>{cap(c.charges[0] ?? 'A case')}{accused ? `: ${fullName(accused)}` : ''}</h4>
              <p>{incident?.summary}</p>
              <ul className="law-papers">{incident?.evidence.map((e) => <li key={e.id}>{e.note} <span className="meta">{e.strength >= 55 ? 'It stands up well to questions.' : e.strength >= 35 ? 'It stands up, mostly.' : 'It does not stand up for long.'}</span></li>)}</ul>
              <div className="acts">
                {SENTENCE_SIZES.map((x) => <Action key={x.share} label={`Guilty: ${sentenceText(Math.max(2, Math.round(limit * x.share)))}`} hint={cap(x.label)} reason={locked} onClick={() => actFlow(() => ruleCase(sim, c.id, 'guilty', Math.max(2, Math.round(limit * x.share))))} />)}
                <Action label="Not guilty" hint="They go home." reason={locked} onClick={() => actFlow(() => ruleCase(sim, c.id, 'not_guilty'))} />
                {envelope && <Action label="Take the envelope" hint={`Somebody left ${formatMoney(weeksMoney(sim, envelope), { date: s.day })} in your coat. They would like it to be not guilty.`} reason={locked} onClick={() => actFlow(() => ({ outcome: takeEnvelope(sim, c.id) }))} />}
                {civil && <Action label="Send them out to settle" hint="They come back in an hour with a number." reason={locked} onClick={() => actFlow(() => ruleCase(sim, c.id, 'settled'))} />}
              </div>
            </section>
          );
        })}
      </Group>
      {again.length > 0 && (
        <Group title="People who say the court got it wrong" tone="active">
          {again.map((c) => {
            const who = s.npcs[c.defendantIds[0] ?? ''];
            return (
              <section key={c.id} className="law-offer">
                <h4>{who ? fullName(who) : cap(c.charges[0] ?? 'A case')}</h4>
                <p>{incidentOf(s, c)?.summary} {c.ruling}</p>
                <ul className="law-papers">{incidentOf(s, c)?.evidence.map((e) => <li key={e.id}>{e.note}</li>)}</ul>
                <div className="acts">
                  <Action label="Let them out" hint="The conviction is gone. So is somebody’s reputation." reason={locked} onClick={() => actFlow(() => ({ outcome: decideAppeal(sim, c.id, true) }))} />
                  <Action label="The conviction stands" hint="They go back." reason={locked} onClick={() => actFlow(() => ({ outcome: decideAppeal(sim, c.id, false) }))} />
                </div>
              </section>
            );
          })}
        </Group>
      )}
      {past.length > 0 && (
        <Group title="What you decided">
          <ul className="law-papers">{past.map((c) => <li key={c.id}>{c.defendantIds.map((id) => (s.npcs[id] ? fullName(s.npcs[id]!) : '')).filter(Boolean).join(', ')}{': '}{c.ruling}</li>)}</ul>
        </Group>
      )}
    </>
  );
}
