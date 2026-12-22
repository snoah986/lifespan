/**
 * The crown tab: who you are in the house, what the powers actually allow, and the next move at court.
 * Layout and gates only — every rule lives in systems/royalty.ts.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate } from '../engine/calendar';
import { politicsState } from '../paths/politics';
import {
  ROYAL_DECREES,
  ROYAL_DUTIES,
  abdicate,
  claimThrone,
  coronate,
  disinheritRival,
  handleRoyalScandal,
  palaceIntrigue,
  royalDecree,
  royalDuty,
  royaltyView,
  suspendParliament,
  type RoyalDecree,
  type RoyalDuty,
} from '../systems/royalty';
import { Action, ButtonRow, Group, LockNote, Meter, PanelHead, Pill, Pills } from './kit';
import { byCountry } from '../world/countries';
import { officeById } from '../paths/politicsOffices';

export function RoyaltyPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  if (game.age < 18) return (
    <div className="youth-command-board">
      <PanelHead kicker="The crown · Heir prep" title="Learn the job first" />
      <div className="board-grid">
        <Group title="Royal tutoring"><p>Build your schooling, public confidence and knowledge of the country. Court powers open at 18.</p></Group>
        <Group title="What opens later"><p>Public duties · court decisions · the line of succession</p></Group>
      </div>
    </div>
  );
  const s = game.state;
  const r = royaltyView(s);
  const p = politicsState(s);
  const [note, setNote] = useState<string>();
  const [decree, setDecree] = useState<RoyalDecree>('tax');
  const act = (fn: () => { ok: boolean; text: string }) => {
    const result = fn();
    setNote(result.text);
    onChange();
  };

  if (!r) {
    const canClaim = Boolean(p.regime) || officeById(s.politics?.office?.officeId)?.tier === 'executive';
    return (
      <div>
        <PanelHead kicker="The crown" title="No throne, yet">
          <Pills>
            <Pill label="Crown" value="None" />
            <Pill label="Legitimacy" value="—" />
          </Pills>
        </PanelHead>
        <LockNote title="You were not born to this">
          A royal life starts at birth in the UK, through a royal marriage, or by taking a throne from a position of power. The last route is open to a dictator or a sitting head of government.
        </LockNote>
        {canClaim ? (
          <Action
            label="Crown yourself"
            hint="Declare a monarchy and rule directly. Legitimacy decides whether the army agrees."
            primary
            tags={['Ruling powers', 'Sanctions risk']}
            onClick={() => act(() => claimThrone(game.sim))}
          />
        ) : (
          <Action label="Crown yourself" reason="Only a dictator or a sitting prime minister/president can make this claim." onClick={() => undefined} />
        )}
        {note && <p className="meta">{note}</p>}
      </div>
    );
  }

  const heir = r.rank === 'heir' || r.rank === 'consort' || r.rank === 'claimant';
  const war = (s.world?.wars ?? []).some((entry) => entry.endedDay === undefined);
  const crisis = s.policyModifiers.unrestBp >= 1200 || war || p.standing.scandal >= 40 || r.republicanPressure >= 55;
  const backing = r.loyalistPressure >= 45 && (p.forces.loyalty >= 50 || p.standing.party >= 55);

  return (
    <div>
      <PanelHead kicker={`${byCountry(r.country, { UK: 'British crown', US: 'Sovereign throne', DE: 'Sovereign throne' })}${r.house ? ` · House of ${r.house}` : ''}`} title={`${r.title} ${s.player.firstName}`}>
        <Pills>
          <Pill label="Rank" value={r.rank === 'heir' ? `Heir #${r.successionRank ?? '—'}` : r.rank} tone="accent" />
          <Pill label="Powers" value={r.powers === 'ruling' ? 'Ruling' : 'Ceremonial'} tone={r.powers === 'ruling' ? 'bad' : 'neutral'} />
          <Pill label="Treasury" value={`${r.treasuryWeeks.toFixed(0)}w`} />
          {r.regency && <Pill value={`Regency until ${formatDate(r.regency.untilDay)}`} tone="warn" />}
          {r.abdicatedDay && <Pill value="Abdicated" tone="bad" />}
        </Pills>
      </PanelHead>

      <Group title="The house" meta={r.line?.length ? `${r.line.length} in line` : undefined}>
        <Meter label="Legitimacy" value={r.legitimacy} tone="good" />
        <Meter label="Public approval" value={r.publicApproval} tone="accent" />
        <Meter label="Republican pressure" value={r.republicanPressure} tone="bad" />
        <Meter label="Loyalists at court" value={r.loyalistPressure} tone="good" />
        {r.scandals > 0 && <Pill label="Scandal" value={r.scandals} tone="bad" />}
        {r.line && r.line.length > 0 && (
          <ol className="career-entries">
            {r.line.map((entry) => (
              <li key={`${entry.name}-${entry.rank}`}>
                <span className="meta">#{entry.rank}</span> <strong>{entry.name}</strong> <span className="meta">{entry.relation}</span>
              </li>
            ))}
          </ol>
        )}
      </Group>

      {note && <p className="meta">{note}</p>}

      <Group title="Royal duties" meta="Approval · legitimacy" collapsible open>
        <div className="acts">
          {ROYAL_DUTIES.map((duty) => (
            <Action key={duty.id} label={duty.label} hint={duty.hint} onClick={() => act(() => royalDuty(game.sim, duty.id as RoyalDuty))} />
          ))}
        </div>
      </Group>

      {r.scandals > 0 && (
        <Group title="A story is running" meta={`Scandal ${r.scandals}`} collapsible open>
          <ButtonRow>
            <Action label="Deny it" hint="A coin-flip: kill the story or give it a second week." tag="Risk" onClick={() => act(() => handleRoyalScandal(game.sim, 'deny'))} />
            <Action label="Apologise" hint="Short statement, no excuses, approval cost." onClick={() => act(() => handleRoyalScandal(game.sim, 'apologise'))} />
            <Action label="Say nothing" hint="The story burns out; the goodwill burns with it." onClick={() => act(() => handleRoyalScandal(game.sim, 'silence'))} />
          </ButtonRow>
        </Group>
      )}

      <Group title="Palace intrigue" meta="Loyalists · scandal" collapsible>
        <div className="acts">
          <Action label="Undermine a rival heir" hint="Move up the line, at the cost of a story." tag="Succession" onClick={() => act(() => palaceIntrigue(game.sim, 'sibling'))} />
          <Action label="Cultivate a minister" hint="Loyalists at court; republicans notice." onClick={() => act(() => palaceIntrigue(game.sim, 'minister'))} />
          <Action label="Brief the press" hint="Approval now; scandal and a favour later." onClick={() => act(() => palaceIntrigue(game.sim, 'press'))} />
        </div>
      </Group>

      {heir && (
        <Group title="The succession" meta="The next step" collapsible open>
          <Action
            label="Take the throne"
            hint="Coronation now. Under 18, a regency rules until you come of age."
            primary
            reason={r.disinherited ? 'You have been struck from the line.' : undefined}
            tags={['Legitimacy +6', 'Approval +5']}
            onClick={() => act(() => coronate(game.sim))}
          />
        </Group>
      )}

      {r.rank === 'monarch' && (
        <Group title="The powers of the crown" meta={r.powers === 'ruling' ? 'Direct rule' : 'Constitutional'} collapsible open>
          {r.powers === 'ceremonial' ? (
            <Action
              label="Suspend Parliament"
              hint="Rule by decree. Needs a crisis and the army or the party."
              reason={!crisis ? 'No crisis: unrest, a war or a serious scandal is required.' : !backing ? 'You need loyalists plus the army or the party.' : undefined}
              tags={['Ruling powers', 'Republicans +22', 'Unrest +6%']}
              onClick={() => act(() => suspendParliament(game.sim))}
            />
          ) : (
            <div className="acts">
              <label className="field">
                <span className="field-label">Decree</span>
                <select value={decree} onChange={(event) => setDecree(event.target.value as RoyalDecree)}>
                  {ROYAL_DECREES.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </label>
              <Action label="Sign the decree" hint={ROYAL_DECREES.find((entry) => entry.id === decree)?.hint} tags={['No vote']} onClick={() => act(() => royalDecree(game.sim, decree))} />
            </div>
          )}
          <ButtonRow>
            <Action label="Abdicate" hint="Give up the throne; keep the title and the questions." onClick={() => act(() => abdicate(game.sim))} />
            <Action label="Strike a rival from the line" hint="Removes the first name in the line. The family remembers." onClick={() => act(() => disinheritRival(game.sim))} />
          </ButtonRow>
        </Group>
      )}
    </div>
  );
}
