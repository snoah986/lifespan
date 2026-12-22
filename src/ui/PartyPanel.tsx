/**
 * Party and ruler screen (B-WS-06, docs/WORLD_SYSTEMS.md §7): found and grow your own party, contest an election,
 * take the coup road, and watch the ruler's pressures and risk of overthrow. Every rule and change lives in
 * systems/politicsParty.ts and paths/politics.ts; this screen only calls them.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import type { PartyIdeology } from '../engine/state';
import {
  attemptPartyCoup,
  contestPartyElection,
  extendAuthoritarianControl,
  faceRiskBlocker,
  faceTheRisk,
  foundParty,
  growParty,
} from '../systems/politicsParty';
import {
  coupView,
  electionReason,
  foundingReason,
  growthOptions,
  ideologyOptions,
  partyView,
  rulerView,
} from './partyModel';
import { Action, Facts, Group, Meter } from './kit';

export function PartyPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [note, setNote] = useState<string>();
  const [name, setName] = useState('');
  const [ideology, setIdeology] = useState<PartyIdeology>('liberal');
  /** Action-flow results carry their plain text on the outcome. */
  const actFlow = (fn: () => { outcome?: { ok: boolean; text: string } }) => {
    const result = fn();
    setNote(result.outcome?.text ?? '');
    onChange();
  };
  const party = partyView(s);
  const founding = foundingReason(game.sim);
  const ideologies = ideologyOptions();
  const picked = ideologies.find((entry) => entry.id === ideology) ?? ideologies[0]!;
  const growth = growthOptions(s);
  const electionLock = electionReason(game.sim);
  const coup = coupView(game.sim);
  const ruler = rulerView(game.sim);
  const nameReason = name.trim().length < 2 ? 'Give the party a name of at least two letters.' : undefined;

  return (
    <div className="party-screen">
      {note && <p className="meta">{note}</p>}

      {party ? (
        <Group title={`Your party: ${party.name}`} meta={`${party.label} · ${party.membersWord}`} tone="active" collapsible open>
          <Facts
            rows={[
              ['Ideology', party.label],
              ['Members', `${party.members} — ${party.membersWord.toLowerCase()}`],
              ['Press', party.pressWord],
              ['Seats', String(party.seats)],
              ['Funds', `${party.fundsWeeks.toFixed(1)} weeks of pay`],
              ['Founded', String(party.foundedYear)],
            ]}
          />
          <p className="meta">{party.note}</p>
          <dl className="facts party-axes">
            {party.axes.map((axis) => (
              <div key={axis.label}>
                <dt>{axis.label}</dt>
                <dd>{axis.word}</dd>
              </div>
            ))}
          </dl>
          <h4 className="party-sub">Party work</h4>
          <div className="acts">
            {growth.map((option) => (
              <Action
                key={option.id}
                label={option.label}
                hint={option.hint}
                reason={option.reason}
                onClick={() => actFlow(() => growParty(game.sim, option.id))}
              />
            ))}
          </div>
        </Group>
      ) : (
        <Group title="Find your own party" meta="Name, platform and an honest label" collapsible open>
          <p className="meta">Found a party with an honest ideology label, from social democratic to fascist. The label sets the platform; the four axes describe it in plain words.</p>
          <label className="field">
            <span className="field-label">Party name</span>
            <input data-nav value={name} maxLength={40} placeholder="Civic Alliance" onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Ideology</span>
            <select data-nav value={ideology} onChange={(event) => setIdeology(event.target.value as PartyIdeology)}>
              {ideologies.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <p className="meta">{picked.note}</p>
          <Action
            label="Found the party"
            hint="Starts with 50 members, a little press and two weeks of funds."
            primary
            reason={founding ?? nameReason}
            onClick={() => actFlow(() => foundParty(game.sim, { name: name.trim(), ideology }))}
          />
        </Group>
      )}

      <Group title="Two roads to power" meta={party ? 'Elections or a coup' : 'Elections and the coup road'} collapsible open>
        <p className="meta">Elections are slow and public. A coup is tried once and answered at once. Coup readiness: {coup.readinessWord.toLowerCase()}.</p>
        <Meter label="Coup readiness" value={coup.readiness} tone={coup.readiness >= 45 ? 'accent' : 'good'} word={coup.readinessWord} />
        <Action
          label="Contest an election under your party"
          hint="Stands for the next open seat. Members, press and seats decide the odds."
          primary
          reason={electionLock}
          onClick={() => actFlow(() => contestPartyElection(game.sim))}
        />
        <Action
          label="Attempt a coup"
          hint={coup.hint}
          tag="Once"
          reason={coup.reason}
          onClick={() => actFlow(() => attemptPartyCoup(game.sim))}
        />
      </Group>

      {ruler && (
        <Group title="Ruler’s pressures" meta={s.politics?.regime ? 'You rule without a ballot' : 'Pressures on the regime'} tone="active" collapsible open>
          <Meter label="Risk of overthrow" value={ruler.risk} tone={ruler.tone} word={ruler.riskWord} />
          <p className="meta">
            These pressures are public. Any of them can bring the ruler down, and a yearly check rolls the risk.
            {ruler.sinceYear !== undefined ? ` In power without a ballot since ${ruler.sinceYear}.` : ''}
          </p>
          <div className="mil-meters">
            {ruler.pressures.map((item) => (
              <Meter key={item.id} label={item.label} value={item.value} tone={item.tone} word={item.word} />
            ))}
          </div>
          <div className="acts">
            <Action label="Face the crowd" hint="Settle it today instead of waiting for them. Keep the chair and it stays quiet for a year; lose, and it is over." tag="All or nothing" reason={faceRiskBlocker(game.sim)} onClick={() => actFlow(() => faceTheRisk(game.sim))} />
          </div>
          <h4 className="party-sub">Controls</h4>
          <div className="acts">
            {ruler.controls.map((control) => (
              <Action
                key={control.id}
                label={control.action}
                hint={control.hint}
                tag={control.value > 0 ? `${control.value} of 100` : undefined}
                onClick={() => actFlow(() => extendAuthoritarianControl(game.sim, control.id))}
              />
            ))}
          </div>
        </Group>
      )}
    </div>
  );
}
