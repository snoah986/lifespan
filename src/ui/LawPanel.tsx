/**
 * Law tab (B-WS-02, docs/WORLD_SYSTEMS.md §3): the ladder, the briefs on offer from the incident pool, the case file
 * on the desk with its courtroom steps, the defend-yourself choice for an accused lawyer, and the court list.
 * Every rule and change lives in systems/law.ts and systems/lawLadder.ts; this screen only calls them.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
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
  reviewEvidence,
  startLawCareer,
  takeLawCase,
  useLeverage,
} from '../systems/law';
import { chooseDefence, resolveTakenCase, takeCase, type DefenceChoice, type LawSide } from '../systems/lawLadder';
import { appealCase, ruleCase } from '../systems/lawBench';
import type { LegalCaseKind } from '../engine/state';
import {
  BENCH_VERDICTS,
  activeCaseView,
  appealView,
  benchView,
  courtCaseList,
  offerGroups,
  type BenchCaseView,
} from './lawModel';
import { Action, ButtonRow, Facts, Group, LockNote, Meter, PanelHead, Pill, Pills } from './kit';

function BenchCase({ game, view, onAct }: { game: Game; view: BenchCaseView; onAct: (fn: () => { outcome?: { ok: boolean; text: string } }) => void }) {
  const [weeks, setWeeks] = useState('');
  const sentence = Math.round(Number(weeks));
  const hasSentence = Number.isFinite(sentence) && sentence > 0;
  const verdictReason = (id: string): string | undefined => {
    if (id !== 'guilty') return undefined;
    if (!hasSentence) return `Enter a sentence in weeks, up to ${view.sentenceLimitWords}.`;
    if (sentence > view.sentenceLimitWeeks) return `This court can impose at most ${view.sentenceLimitWords}.`;
    return undefined;
  };
  return (
    <section className="law-offer law-bench">
      <h4>{view.charge}</h4>
      <Facts
        rows={[
          ['Court', view.court],
          ['Defendant', view.defendant],
          ['Evidence', view.evidence],
        ]}
      />
      <p className="meta">{view.summary}</p>
      <label className="field">
        <span className="field-label">Sentence if guilty (weeks, at most {view.sentenceLimitWords})</span>
        <input
          data-nav
          type="number"
          min={1}
          max={view.sentenceLimitWeeks}
          value={weeks}
          placeholder="0"
          onChange={(event) => setWeeks(event.target.value)}
        />
      </label>
      <ButtonRow>
        {BENCH_VERDICTS.map((option) => (
          <Action
            key={option.id}
            label={option.label}
            hint={option.hint}
            reason={verdictReason(option.id)}
            primary={option.id === 'guilty'}
            onClick={() => onAct(() => ruleCase(game.sim, view.id, option.id, option.id === 'guilty' ? sentence : undefined))}
          />
        ))}
      </ButtonRow>
    </section>
  );
}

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
  /** Action-flow results carry their plain text on the outcome. */
  const actFlow = (fn: () => { outcome?: { ok: boolean; text: string } }) => {
    const result = fn();
    setNote(result.outcome?.text ?? '');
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

  const active = activeCaseView(game.sim);
  const groups = offerGroups(game.sim);
  const accusedGroups = groups.filter((g) => g.accusedPlayer);
  const briefGroups = groups.filter((g) => !g.accusedPlayer);
  const ready = promotionReady(s);
  const cases = courtCaseList(s).slice(0, 12);
  const judge = law.rank >= 3;
  const bench = judge ? benchView(game.sim) : [];
  const appeals = appealView(s);

  return (
    <div className="law-screen">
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
      {law.disbarred && <p className="meta bad">You are struck off. You cannot take a brief or appear in court.</p>}
      {note && <p className="meta">{note}</p>}

      {accusedGroups.map((group) => (
        <Group key={group.courtCaseId} title={`You are the accused: ${group.charge}`} meta={group.court} tone="active" collapsible open>
          <Facts
            rows={[
              ['Court', group.court],
              ['Charge', group.charge],
              ['Evidence so far', group.evidence],
            ]}
          />
          <p className="meta">You are the one charged. You can put your own case, or pay for a lawyer to do it.</p>
          <ButtonRow>
            {group.options.map((option) => (
              <Action
                key={option.id}
                label={option.actionWord}
                hint={option.hint}
                tag={option.mode === 'hire' ? option.fee : undefined}
                reason={option.reason}
                primary={option.mode === 'self'}
                onClick={() => actFlow(() => chooseDefence(game.sim, group.courtCaseId, option.mode as DefenceChoice))}
              />
            ))}
          </ButtonRow>
        </Group>
      ))}

      <Group title="Take a case" meta={briefGroups.length ? `${briefGroups.length} case${briefGroups.length === 1 ? '' : 's'} from reported incidents` : 'From reported incidents'} collapsible open>
        {briefGroups.length === 0 && (
          <p className="meta">No briefs on offer. Cases come from real incidents that were reported and investigated. Ask chambers below if the pool is empty.</p>
        )}
        {briefGroups.map((group) => (
          <section key={group.courtCaseId} className="law-offer">
            <h4>{group.title}</h4>
            <Facts
              rows={[
                ['Court', group.court],
                ['Accused', group.defendant],
                ['Evidence', group.evidence],
              ]}
            />
            <ButtonRow>
              {group.options.map((option) => (
                <Action
                  key={option.id}
                  label={option.actionWord}
                  hint={option.hint}
                  tag={option.fee}
                  reason={option.reason ?? (judge ? 'A judge does not appear as counsel.' : undefined)}
                  onClick={() => actFlow(() => takeCase(game.sim, group.courtCaseId, option.side as LawSide))}
                />
              ))}
            </ButtonRow>
          </section>
        ))}
        {!active && (
          <details className="law-chambers">
            <summary data-nav className="group-head">
              <span className="group-title">Ask chambers for a brief</span>
            </summary>
            <label className="field">
              <span className="field-label">Kind of work</span>
              <select value={kind} onChange={(event) => setKind(event.target.value as LegalCaseKind)}>
                {CASE_KINDS.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label} — {entry.hint}
                  </option>
                ))}
              </select>
            </label>
            <Action
              label="Take the brief"
              hint={CASE_KINDS.find((entry) => entry.id === kind)?.hint}
              primary
              tags={['Fee on verdict']}
              reason={judge ? 'A judge does not appear as counsel.' : undefined}
              onClick={() => act(() => takeLawCase(game.sim, kind))}
            />
          </details>
        )}
      </Group>

      {active && !active.closed && (
        <>
          <Group title={active.title} meta={`${active.side} · ${active.court ?? active.stake}`} tone="active" collapsible open>
            <Facts
              rows={[
                ['Side', active.side],
                ['Client', active.client],
                ['Charge', active.charge],
                ['Kind', `${active.kindWord} · ${active.stake}`],
                ['Fee', active.fee],
                ...(active.court ? ([['Court', active.court]] as [string, string][]) : []),
              ]}
            />
            <p className="meta">{active.summary}</p>
            {active.witnesses.length > 0 && (
              <>
                <p className="meta">Witnesses in the file:</p>
                <div className="chips">
                  {active.witnesses.map((name, i) => (
                    <span className="chip" key={`${name}-${i}`}>
                      {name}
                    </span>
                  ))}
                </div>
              </>
            )}
          </Group>

          <Group title="The case file" meta={`Read ${active.reviewed} of ${active.evidence.length}`} collapsible open>
            <p className="meta">Go through what the investigators gathered. Reading a file costs a little time and money.</p>
            <div className="acts">
              {active.evidence.map((item) => (
                <Action
                  key={item.id}
                  label={item.read ? `${item.label} (read)` : item.label}
                  hint={item.read ? item.hint : `${item.hint} Strength: ${item.strength}.`}
                  reason={item.lockedReason}
                  tag={item.read ? item.strength : 'Unread'}
                  onClick={() => act(() => reviewEvidence(game.sim, item.id))}
                />
              ))}
            </div>
          </Group>

          <Group title="Courtroom" meta="Tactic · witness · leverage" collapsible open>
            <ButtonRow>
              <Action
                label="Go to trial"
                hint="Best odds with strong evidence, but the risk is public."
                tag={active.tactic === 'trial' ? 'Chosen' : '+10%'}
                onClick={() => act(() => chooseTactic(game.sim, 'trial'))}
              />
              <Action
                label="Offer settlement"
                hint="Safer money, no win on the record."
                tag={active.tactic === 'settle' ? 'Chosen' : '+8%'}
                onClick={() => act(() => chooseTactic(game.sim, 'settle'))}
              />
              <Action
                label="Advise a plea"
                hint="Criminal only. Reduced fee, reduced risk."
                tag={active.tactic === 'plea' ? 'Chosen' : undefined}
                reason={active.kindWord === 'Criminal' || active.kindWord === 'Organised crime' ? undefined : 'No plea in a civil matter.'}
                onClick={() => act(() => chooseTactic(game.sim, 'plea'))}
              />
            </ButtonRow>
            <ButtonRow>
              <Action
                label="Call the witness"
                hint="Modest edge; the transcript is a gamble."
                tag={active.witness === 'call' ? 'Chosen' : undefined}
                onClick={() => act(() => handleWitness(game.sim, 'call'))}
              />
              <Action
                label="Discredit the witness"
                hint="Better odds, ethics cost."
                tag={active.witness === 'discredit' ? 'Chosen' : undefined}
                onClick={() => act(() => handleWitness(game.sim, 'discredit'))}
              />
              <Action
                label="Skip the witness"
                hint="No risk, no edge."
                tag={active.witness === 'skip' ? 'Chosen' : undefined}
                onClick={() => act(() => handleWitness(game.sim, 'skip'))}
              />
            </ButtonRow>
            <ButtonRow>
              <Action
                label="Buy a legal opinion"
                hint="0.6 weeks for a real but modest edge."
                tag={active.leverage === 'legal' ? 'Chosen' : 'Lawful'}
                onClick={() => act(() => useLeverage(game.sim, 'legal'))}
              />
              <Action
                label="Lean on the timetable"
                hint="Heat and ethics for a better case."
                tag={active.leverage === 'aggressive' ? 'Chosen' : undefined}
                onClick={() => act(() => useLeverage(game.sim, 'aggressive'))}
              />
              <Action
                label="Bribe the other side"
                hint="1.5 weeks, big edge, exposure and disbarment risk."
                tag={active.leverage === 'bribe' ? 'Chosen' : 'Ethics'}
                onClick={() => act(() => useLeverage(game.sim, 'bribe'))}
              />
            </ButtonRow>
            <Action
              label="Resolve the case"
              hint="The verdict is rolled on the legal stream and written to the Inbox."
              primary
              reason={active.resolveReason}
              tags={['Fee', 'Reputation', 'Risk']}
              onClick={() => actFlow(() => resolveTakenCase(game.sim))}
            />
          </Group>
        </>
      )}

      {active && active.closed && (
        <Group title={`${active.title}: ${active.result ?? 'closed'}`} meta={active.stake} collapsible open>
          {active.verdict && <p className="meta">Verdict: {active.verdict}</p>}
          {active.outcome && <p>{active.outcome}</p>}
          {active.ruling && <p className="meta">Ruling on the court record: {active.ruling}</p>}
          <Action
            label="File it away"
            hint="Clear the desk for the next brief."
            onClick={() => {
              clearLawCase(game.sim);
              onChange();
            }}
          />
        </Group>
      )}

      {bench.length > 0 && (
        <Group title="On the bench" meta={`${bench.length} case${bench.length === 1 ? '' : 's'} waiting for a judge`} tone="active" collapsible open>
          <p className="meta">Read both sides and make the ruling. The sentence must fit the court's limit.</p>
          {bench.map((view) => (
            <BenchCase key={view.id} game={game} view={view} onAct={actFlow} />
          ))}
        </Group>
      )}

      {appeals.length > 0 && (
        <Group title="Rulings open to appeal" meta={`${appeals.length} waiting to become final`} collapsible open>
          {appeals.map((item) => (
            <section key={item.id} className="law-offer">
              <h4>{item.charge}</h4>
              <Facts
                rows={[
                  ['Court', item.court],
                  ['Defendant', item.defendant],
                  ['Verdict', item.verdict],
                ]}
              />
              {item.ruling && <p className="meta">{item.ruling}</p>}
              <ButtonRow>
                {item.grounds.map((ground) => (
                  <Action
                    key={ground.id}
                    label={ground.label}
                    hint={ground.hint}
                    reason={item.reason}
                    onClick={() => actFlow(() => appealCase(game.sim, item.id, ground.id))}
                  />
                ))}
              </ButtonRow>
            </section>
          ))}
        </Group>
      )}

      {cases.length > 0 && (
        <Group title="Cases before the courts" meta={`${cases.length} from the last few files`} collapsible>
          <ul className="law-cases">
            {cases.map((item) => (
              <li key={item.id}>
                <strong>{item.charge}</strong>
                <span className="meta">
                  {item.court} · {item.defendant}
                  {item.verdict ? ` · ${item.verdict}` : ''}
                </span>
                {item.ruling && <span className="meta">{item.ruling}</span>}
              </li>
            ))}
          </ul>
        </Group>
      )}

      <Group title="The ladder" meta={ready.ready ? `Ready: ${ready.next}` : summary.rank} collapsible>
        <p className="meta">{ready.needs.join(' · ') || 'The next rung is open.'}</p>
        <Action
          label={`Apply for ${ready.next || 'the next rank'}`}
          hint="Wins, reputation and ethics decide."
          primary
          reason={ready.ready ? undefined : ready.needs.join(', ')}
          onClick={() => act(() => promoteLawyer(game.sim))}
        />
        <p className="meta">Current rank: {lawRankName(s, law.rank)}</p>
      </Group>
    </div>
  );
}
