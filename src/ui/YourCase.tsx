/** The case against you: what you are charged with, what they have, and how to answer it. Only shown while there is one. */
import { offenceWords } from '../systems/youthJustice';
import type { Game } from '../engine/game';
import type { BridgeSpec, CaseMode } from '../engine/bridges';
import { formatMoney } from '../engine/money';
import { fullName } from '../engine/sim';
import type { GameState, JusticeCase } from '../engine/state';
import { coldLines } from '../systems/echoes/coldCases';
import { cityName } from '../world/countries';
import { Action, ButtonRow, Group } from './kit';
import { PersonLink } from './frame/Profiles';

const LIVE = new Set<JusticeCase['status']>(['investigating', 'charged']);
export const casesAgainstYou = (s: GameState): JusticeCase[] => (s.justiceLedger ?? []).filter((c) => LIVE.has(c.status) && c.perpetratorIds.includes(s.player.id));

export function YourCase({ game, onBridge, onAutoBridge }: { game: Game; onBridge: (spec: BridgeSpec) => void; onAutoBridge: (spec: BridgeSpec) => void }) {
  const s = game.state;
  const cases = casesAgainstYou(s).slice().reverse();
  const old = coldLines(s).slice().reverse();
  if (!cases.length && !old.length) return <p>There is no case against you.</p>;
  return (
    <div className="law-page">
      {old.length > 0 && (
        <Group title="Old cases" tone={old.some((c) => c.open) ? 'active' : undefined}>
          {old.map((c) => <p key={c.id}><strong>{c.title}.</strong> {c.text}</p>)}
        </Group>
      )}
      {cases.map((c) => {
        const spec = (mode: CaseMode): BridgeSpec => ({ kind: 'case', caseId: c.caseId, mode });
        const modes = (['defence', 'civil'] as const).filter((mode) => !game.bridgeUnavailable(spec(mode)));
        const mode = modes.at(-1);
        const others = c.perpetratorIds.filter((id) => id !== s.player.id && s.npcs[id]);
        const clues = c.forensicClues.filter((x) => !x.endsWith('_scene'));
        return (
          <Group key={c.caseId} title={offenceWords(c.crimeType).replace(/^./, (x) => x.toUpperCase())} meta={c.status === 'charged' ? 'You are charged' : 'The police are looking at it'} tone={c.status === 'charged' ? 'active' : undefined}>
            <p>{cityName(c.city)}, {c.year}.{c.stolenAmount.units > 0n ? ` ${formatMoney(c.stolenAmount, { date: s.day })} is missing.` : ''} {c.witnessIds.length ? `${c.witnessIds.length === 1 ? 'Somebody' : `${c.witnessIds.length} people`} saw it.` : 'Nobody has come forward as a witness.'}</p>
            {c.status === 'charged' && clues.length > 0 && <p>They have: {clues.map((x) => x.replace(/_/g, ' ')).join(', ')}.</p>}
            {others.length > 0 && <p className="meta">Named with you: {others.map((id, i) => <span key={id}>{i ? ', ' : ''}<PersonLink id={id}>{fullName(s.npcs[id]!)}</PersonLink></span>)}</p>}
            {c.status !== 'charged' ? <p className="meta">They have not charged anybody. There is nothing to answer yet.</p> : mode ? (
              <ButtonRow>
                <Action primary label={mode === 'civil' ? 'Face the tribunal' : 'Defend yourself in court'} hint="Play the hearing." onClick={() => onBridge(spec(mode))} />
                <Action label="Let the court decide" hint="No playing. You sit still and listen." onClick={() => onAutoBridge(spec(mode))} />
              </ButtonRow>
            ) : <p className="meta">{game.bridgeUnavailable(spec('defence'))}</p>}
          </Group>
        );
      })}
    </div>
  );
}
