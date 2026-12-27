/**
 * Law tab: the ladder, the case on the desk, and the real choices inside it — evidence, tactic, witness, leverage, verdict.
 * All case rules live in systems/law.ts.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import {
  CASE_KINDS,
  LAW_RANK_HINTS,
  chooseTactic,
  clearLawCase,
  handleWitness,
  lawRankName,
  lawSummary,
  lawView,
  promoteLawyer,
  promotionReady,
  resolveLawCase,
  reviewEvidence,
  startLawCareer,
  takeLawCase,
  useLeverage,
} from '../systems/law';
import type { LegalCaseKind } from '../engine/state';
import { Action, ButtonRow, Group, LockNote, Meter, PanelHead, Pill, Pills } from './kit';

export function LawPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const law = lawView(s);
  const summary = lawSummary(s);
  const [note, setNote] = useState<string>();
  const [kind, setKind] = useState<LegalCaseKind>('criminal');
  const act = (fn: () => { ok: boolean; text: string }) => {
    const result = fn();
    setNote(result.text);
    onChange();
  };

  if (!law || !summary) {
    return (
      <div>
        <PanelHead kicker="Law" title="Not called to the bar">
          <Pills>
            <Pill label="Practice" value="None" />
            <Pill label="Age" value={String(game.age)} />
          </Pills>
        </PanelHead>
        <LockNote title="The profession waits">A legal career opens at 18. There is no exam to click through: the work is the interview.</LockNote>
        <Action
          label="Join a chambers"
          hint="Trainee rank, a modest retainer, and a case file you can actually work."
          primary
          reason={game.age < 18 ? 'Opens at 18.' : undefined}
          onClick={() => act(() => startLawCareer(game.sim))}
        />
        {note && <p className="meta">{note}</p>}
      </div>
    );
  }

  const c = law.activeCase;
  const linkedCase = c?.justiceCaseId ? (s.justiceLedger ?? []).find((item) => item.caseId === c.justiceCaseId) : undefined;
  const victimMedical = linkedCase ? (s.medical?.episodes ?? []).filter((episode) => episode.sourceCaseId === linkedCase.caseId) : [];
  const names = (ids: readonly string[]) => ids.map((id) => {
    if (id === s.player.id) return `${s.player.firstName} ${s.player.surname}`;
    const npc = s.npcs[id];
    return npc ? `${npc.firstName} ${npc.surname}` : 'Unknown';
  });
  const ready = promotionReady(s);
  return (
    <div>
      <PanelHead kicker={law.firm} title={summary.rank}>
        <Pills>
          <Pill label="Reputation" value={summary.reputation} tone={summary.reputation >= 60 ? 'good' : 'neutral'} />
          <Pill label="Ethics" value={summary.ethics} tone={summary.ethics >= 50 ? 'good' : summary.ethics < 25 ? 'bad' : 'warn'} />
          <Pill label="Record" value={`${summary.wins}W · ${summary.losses}L`} />
          <Pill label="Retainer" value={`${law.retainerWeeks.toFixed(1)}w/wk`} />
          {law.disbarred && <Pill value="Disbarred" tone="bad" />}
        </Pills>
      </PanelHead>
      <Meter label="Ethics" value={law.ethics} tone={law.ethics < 30 ? 'bad' : 'good'} />
      <p className="meta">{LAW_RANK_HINTS[law.rank]}</p>
      {note && <p className="meta">{note}</p>}

      {!c && (
        <Group title="Take a case" meta="One on the desk at a time" collapsible open>
          <label className="field">
            <span className="field-label">Brief</span>
            <select value={kind} onChange={(event) => setKind(event.target.value as LegalCaseKind)}>
              {CASE_KINDS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label} — {entry.hint}
                </option>
              ))}
            </select>
          </label>
          <Action label="Take the brief" hint={CASE_KINDS.find((entry) => entry.id === kind)?.hint} primary tags={['Fee on verdict']} onClick={() => act(() => takeLawCase(game.sim, kind))} />
        </Group>
      )}

      {c && c.stage === 'review' && (
        <>
          <Group title={c.title} meta={`${c.kind} · ${c.stake} stake`} collapsible open>
            <p className="meta">
              {c.client} is charged with {c.charge}. Fee {formatMoney(c.fee, { date: s.day })}. Review up to three pieces of evidence.
            </p>
            {linkedCase && <p className="meta">Shared police file {linkedCase.caseId} · victims: {names(linkedCase.victimIds ?? []).join(', ') || 'none listed'} · witnesses: {names(linkedCase.witnessIds).join(', ') || 'none listed'}{victimMedical.length ? ` · care: ${victimMedical.map((episode) => `${episode.label} (${episode.status === 'admitted' ? 'hospital' : episode.status})`).join(', ')}` : ''}</p>}
            <div className="acts">
              {c.evidence.map((item) => (
                <Action
                  key={item.id}
                  label={c.reviewed.includes(item.id) ? `${item.label} (read)` : item.label}
                  hint={c.reviewed.includes(item.id) ? `Strength ${item.strength}` : 'Spend 0.15 weeks reading it.'}
                  reason={c.reviewed.includes(item.id) ? 'Already reviewed.' : c.reviewed.length >= 3 ? 'No time for another file.' : undefined}
                  tag={c.reviewed.includes(item.id) ? `S${item.strength}` : 'Unread'}
                  onClick={() => act(() => reviewEvidence(game.sim, item.id))}
                />
              ))}
            </div>
          </Group>

          <Group title="The case" meta="Tactic · witness · leverage" collapsible open>
            <ButtonRow>
              <Action label="Go to trial" hint="Best odds with strong evidence, but the risk is public." tag="+10%" onClick={() => act(() => chooseTactic(game.sim, 'trial'))} />
              <Action label="Offer settlement" hint="Safer money, no win on the record." tag="+8%" onClick={() => act(() => chooseTactic(game.sim, 'settle'))} />
              <Action
                label="Advise a plea"
                hint="Criminal only. Reduced fee, reduced risk."
                reason={c.kind === 'criminal' || c.kind === 'cartel' ? undefined : 'No plea in a civil matter.'}
                onClick={() => act(() => chooseTactic(game.sim, 'plea'))}
              />
            </ButtonRow>
            <ButtonRow>
              <Action label="Call the witness" hint="Modest edge; the transcript is a gamble." onClick={() => act(() => handleWitness(game.sim, 'call'))} />
              <Action label="Discredit the witness" hint="Better odds, ethics cost." onClick={() => act(() => handleWitness(game.sim, 'discredit'))} />
              <Action label="Skip the witness" hint="No risk, no edge." onClick={() => act(() => handleWitness(game.sim, 'skip'))} />
            </ButtonRow>
            <ButtonRow>
              <Action label="Buy a legal opinion" hint="0.6 weeks for a real but modest edge." onClick={() => act(() => useLeverage(game.sim, 'legal'))} />
              <Action label="Lean on the timetable" hint="Heat and ethics for a better case." onClick={() => act(() => useLeverage(game.sim, 'aggressive'))} />
              <Action label="Bribe the other side" hint="1.5 weeks, big edge, exposure and disbarment risk." tag="Ethics" onClick={() => act(() => useLeverage(game.sim, 'bribe'))} />
            </ButtonRow>
            <Action
              label="Resolve the case"
              hint="The verdict is rolled on the legal stream."
              primary
              reason={!c.tactic ? 'Choose a tactic first.' : undefined}
              tags={['Fee', 'Reputation', 'Risk']}
              onClick={() => act(() => resolveLawCase(game.sim))}
            />
          </Group>
        </>
      )}

      {c && c.stage === 'closed' && (
        <Group title={`${c.title}: ${c.result ?? 'closed'}`} meta={c.stake} collapsible open>
          <p>{c.outcome}</p>
          <Action label="File it away" hint="Clear the desk for the next brief." onClick={() => { clearLawCase(game.sim); onChange(); }} />
        </Group>
      )}

      <Group title="The ladder" meta={ready.ready ? `Ready: ${ready.next}` : summary.rank} collapsible>
        <p className="meta">{ready.needs.join(' · ') || 'The next rung is open.'}</p>
        <Action label={`Apply for ${ready.next || 'the next rank'}`} hint="Wins, reputation and ethics decide." primary reason={ready.ready ? undefined : ready.needs.join(', ')} onClick={() => act(() => promoteLawyer(game.sim))} />
        <p className="meta">Current rank: {lawRankName(s, law.rank)}</p>
      </Group>
    </div>
  );
}
