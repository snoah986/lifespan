/**
 * Case files (state.justiceLedger). Open cases can be worked as a heist_ops detective session, and charged cases taken
 * to court as a courtroom_trial session (engine/bridges.ts). Each also has an "On the facts" option that resolves the
 * session on stats.
 */
import type { Game } from '../engine/game';
import type { BridgeSpec, CaseMode } from '../engine/bridges';
import { formatMoney } from '../engine/money';
import type { JusticeCase } from '../engine/state';
import { ButtonRow, Group, PanelHead, Pill, Pills } from './kit';
import { cityName } from '../world/countries';

const MODE_LABEL: Record<CaseMode, string> = {
  investigate: 'Work the case',
  prosecution: 'Prosecute',
  defence: 'Defend yourself',
  civil: 'Face the tribunal',
};

const OPEN = new Set<JusticeCase['status']>(['unsolved', 'investigating', 'charged']);

function statusTone(status: JusticeCase['status']): string {
  if (status === 'charged') return 'status-bad';
  if (status === 'convicted') return 'status-bad';
  if (status === 'acquitted' || status === 'paroled') return 'status-good';
  return 'status-accent';
}

function modesFor(game: Game, c: JusticeCase): CaseMode[] {
  return (['investigate', 'prosecution', 'defence', 'civil'] as const).filter((mode) => !game.bridgeUnavailable({ kind: 'case', caseId: c.caseId, mode }));
}

export function CasesPanel({ game, onBridge, onAutoBridge }: { game: Game; onChange: () => void; onBridge: (spec: BridgeSpec) => void; onAutoBridge: (spec: BridgeSpec) => void }) {
  const s = game.state;
  const cases = s.justiceLedger ?? [];
  const open = cases.filter((c) => OPEN.has(c.status));
  const closed = cases.filter((c) => !OPEN.has(c.status));
  const name = (id: string) => (id === s.player.id ? `${s.player.firstName} (you)` : s.npcs[id] ? `${s.npcs[id]!.firstName} ${s.npcs[id]!.surname}` : id);
  const card = (c: JusticeCase) => {
    const modes = modesFor(game, c);
    const mine = c.perpetratorIds.includes(s.player.id);
    return (
      <Group key={c.caseId} title={`${c.crimeType.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase())}`} meta={<span className={`status ${statusTone(c.status)}`}>{c.status}</span>} tone={mine && c.status === 'charged' ? 'active' : undefined} collapsible open={OPEN.has(c.status)}>
        <Pills>
          <Pill value={`${cityName(c.city)} ${c.year}`} />
          <Pill label="Clues" value={c.forensicClues.length} />
          <Pill label="Witnesses" value={c.witnessIds.length} />
          {c.stolenAmount.units > 0n && <Pill label="Taken" value={formatMoney(c.stolenAmount, { date: s.day })} tone="warn" />}
          {c.sentenceYears ? <Pill label="Sentence" value={`${c.sentenceYears} yr`} tone="bad" /> : null}
          {c.settlement ? <Pill label="Paid" value={formatMoney(c.settlement, { date: s.day })} /> : null}
        </Pills>
        <p className="meta">
          {c.caseId} · Suspects: {c.perpetratorIds.map(name).join(', ')}
        </p>
        {c.forensicClues.length > 0 && (
          <div className="chips">
            {c.forensicClues.map((x) => (
              <span className="chip" key={x}>
                {x}
              </span>
            ))}
          </div>
        )}
        {modes.length > 0 ? (
          modes.map((mode) => {
            const spec: BridgeSpec = { kind: 'case', caseId: c.caseId, mode };
            return (
              <ButtonRow key={mode}>
                <button data-nav type="button" className="btn-play" onClick={() => onBridge(spec)}>
                  {MODE_LABEL[mode]}
                </button>
                <button data-nav type="button" onClick={() => onAutoBridge(spec)}>
                  On the facts
                </button>
              </ButtonRow>
            );
          })
        ) : OPEN.has(c.status) ? (
          <p className="meta">{caseReason(game, c)}</p>
        ) : null}
      </Group>
    );
  };
  return (
    <div className="cases-panel">
      <PanelHead kicker="Justice" title="Case files">
        <Pills>
          <Pill label="Open" value={open.length} tone={open.length ? 'warn' : 'neutral'} />
          <Pill label="Closed" value={closed.length} />
        </Pills>
      </PanelHead>
      {open.some((c) => c.perpetratorIds.includes(s.player.id)) && <p className="meta">When a case closes in on you, the choices come as a card: your lawyer, a witness, a deal, or silence.</p>}
      {cases.length === 0 && <p className="meta">No case files yet. Crimes, investigations and hearings will be recorded here.</p>}
      {open
        .slice()
        .reverse()
        .map(card)}
      {closed.length > 0 && <h3 className="drawer-sub">Closed</h3>}
      {closed
        .slice()
        .reverse()
        .map(card)}
    </div>
  );
}

/** Why nothing can be done on an open case right now (the first mode's reason is the most relevant). */
function caseReason(game: Game, c: JusticeCase): string {
  const mine = c.perpetratorIds.includes(game.state.player.id);
  const mode: CaseMode = mine ? 'defence' : c.status === 'charged' ? 'prosecution' : 'investigate';
  return game.bridgeUnavailable({ kind: 'case', caseId: c.caseId, mode }) ?? '';
}
