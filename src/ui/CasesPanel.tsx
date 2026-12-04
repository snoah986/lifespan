/**
 * Case files (state.justiceLedger). Open cases can be worked as a heist_ops detective session, and charged cases taken
 * to court as a courtroom_trial session (engine/bridges.ts). Each also has an "On the facts" option that resolves the
 * session on stats.
 */
import type { Game } from '../engine/game';
import type { BridgeSpec, CaseMode } from '../engine/bridges';
import { formatMoney } from '../engine/money';
import type { JusticeCase } from '../engine/state';

const MODE_LABEL: Record<CaseMode, string> = {
  investigate: 'Work the case',
  prosecution: 'Prosecute',
  defence: 'Defend yourself in court',
  civil: 'Face the tribunal',
};

function modesFor(game: Game, c: JusticeCase): CaseMode[] {
  return (['investigate', 'prosecution', 'defence', 'civil'] as const).filter((mode) => !game.bridgeUnavailable({ kind: 'case', caseId: c.caseId, mode }));
}

export function CasesPanel({ game, onBridge, onAutoBridge }: { game: Game; onChange: () => void; onBridge: (spec: BridgeSpec) => void; onAutoBridge: (spec: BridgeSpec) => void }) {
  const s = game.state;
  const cases = s.justiceLedger ?? [];
  const name = (id: string) => (id === s.player.id ? `${s.player.firstName} (you)` : s.npcs[id] ? `${s.npcs[id]!.firstName} ${s.npcs[id]!.surname}` : id);
  return (
    <div>
      <h3>Case files</h3>
      {cases.length === 0 ? (
        <p className="meta">No linked case files yet. Crimes, investigations and hearings will be recorded here.</p>
      ) : (
        [...cases].reverse().map((c) => {
          const modes = modesFor(game, c);
          return (
            <section key={c.caseId}>
              <strong>
                {c.caseId} · {c.crimeType.replace(/_/g, ' ')}
              </strong>
              <p>
                {c.city === 'london' ? 'London' : 'New York'}, {c.year} · {c.status}
                {c.sentenceYears ? ` · ${c.sentenceYears} year${c.sentenceYears === 1 ? '' : 's'}` : ''}
                {c.settlement ? ` · paid ${formatMoney(c.settlement, { date: s.day })}` : ''} · {c.forensicClues.length} clue(s), {c.witnessIds.length} witness(es)
                {c.stolenAmount.units > 0n ? ` · ${formatMoney(c.stolenAmount, { date: s.day })} taken` : ''}
              </p>
              <p className="meta">People: {c.perpetratorIds.map(name).join(', ')}</p>
              {c.forensicClues.length > 0 && <p className="meta">Evidence: {c.forensicClues.join('; ')}</p>}
              {modes.length > 0 && (
                <div className="actions">
                  {modes.map((mode) => {
                    const spec: BridgeSpec = { kind: 'case', caseId: c.caseId, mode };
                    return (
                      <span key={mode}>
                        <button data-nav onClick={() => onBridge(spec)}>
                          {MODE_LABEL[mode]}
                        </button>{' '}
                        <button data-nav onClick={() => onAutoBridge(spec)}>
                          On the facts
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
