/**
 * Partner sub-tab inside Love: the shared home, the money, the work conversation, family plans, strain and the exit.
 * All rules live in systems/partner.ts; this file is a status header and priced actions.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { partnerOf } from '../systems/dating';
import {
  PARTNER_REQUESTS,
  askPartner,
  counseling,
  dateNight,
  divorce,
  haveAffair,
  moveIn,
  partnerSummary,
  planFamily,
  setFinances,
  setPrenup,
  tripAway,
  upgradeHome,
  type PartnerRequest,
} from '../systems/partner';
import { Action, ButtonRow, Group, LockNote, Meter, PanelHead, Pill, Pills } from './kit';

export function PartnerPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const partner = partnerOf(game.sim);
  const summary = partnerSummary(s);
  const [note, setNote] = useState<string>();
  const act = (fn: () => { ok: boolean; text: string }) => {
    const result = fn();
    setNote(result.text);
    onChange();
  };

  if (!partner || !summary) {
    return (
      <div>
        <PanelHead kicker="Love" title="No partner yet">
          <Pills>
            <Pill label="Partner" value="None" />
            <Pill label="Home" value="—" />
          </Pills>
        </PanelHead>
        <LockNote title="Dating comes first">Meet somebody in the Dating tab, get to know them, then move in or propose. This tab opens when there is a partner or spouse.</LockNote>
      </div>
    );
  }

  const state = s.partner ?? { living: 'separate' as const, finances: 'separate' as const, prenup: false, strain: 0, sharedHomeWeeks: 0, incomeWeeks: 0 };
  return (
    <div>
      <PanelHead kicker="Partner" title={summary.name}>
        <Pills>
          <Pill label="Affection" value={Math.round(summary.affection)} tone={summary.affection >= 60 ? 'good' : summary.affection < 30 ? 'bad' : 'warn'} />
          <Pill label="Living" value={summary.living === 'together' ? 'Together' : 'Apart'} />
          <Pill label="Money" value={summary.finances === 'joint' ? 'Joint' : 'Separate'} />
          <Pill label="Their income" value={`${summary.incomeWeeks.toFixed(1)}w`} tone={summary.incomeWeeks > 0 ? 'good' : 'neutral'} />
          {state.prenup && <Pill value="Prenup" tone="accent" />}
        </Pills>
      </PanelHead>
      <Meter label="Strain" value={state.strain} tone={state.strain > 55 ? 'bad' : 'good'} />
      {note && <p className="meta">{note}</p>}

      <Group title="Home and time" meta={summary.living === 'together' ? `Shared home ${state.sharedHomeWeeks}w` : 'Separate addresses'} collapsible open>
        <div className="acts">
          {summary.living !== 'together' && <Action label="Move in together" hint="Needs 50% affection. Deposit and keys cost 1.4 weeks." onClick={() => act(() => moveIn(game.sim))} />}
          {summary.living === 'together' && <Action label="Upgrade the shared home" hint="Bigger place, better address, real cost." onClick={() => act(() => upgradeHome(game.sim))} />}
          <Action label="A date night" hint="0.45 weeks. Affection up, strain down." onClick={() => act(() => dateNight(game.sim))} />
          <Action label="Take a trip" hint="3 weeks. The best strain relief there is." onClick={() => act(() => tripAway(game.sim))} />
        </div>
      </Group>

      <Group title="Money" meta={summary.finances === 'joint' ? 'One account' : 'Two accounts'} collapsible>
        <ButtonRow>
          <Action label="Joint accounts" hint="Needs 55% affection. Strain down; a divorce costs more." onClick={() => act(() => setFinances(game.sim, 'joint'))} />
          <Action label="Separate accounts" hint="Simpler now, sharper later." onClick={() => act(() => setFinances(game.sim, 'separate'))} />
        </ButtonRow>
        {partner.bond !== 'spouse' && (
          <Action
            label={state.prenup ? 'Drop the prenup' : 'Sign a prenup'}
            hint="Agreed before the marriage. Protects more of the money in a divorce."
            tag={state.prenup ? 'Signed' : 'Not signed'}
            onClick={() => act(() => setPrenup(game.sim, !state.prenup))}
          />
        )}
        <p className="meta">A prenup keeps 65% of the accounts in a divorce; joint money without one keeps 45%.</p>
      </Group>

      <Group title="Work and the household" meta="Income vs. affection" collapsible open>
        <div className="acts">
          {PARTNER_REQUESTS.map((request) => (
            <Action key={request.id} label={request.label} hint={request.hint} onClick={() => act(() => askPartner(game.sim, request.id as PartnerRequest))} />
          ))}
        </div>
      </Group>

      <Group title="Family" meta={s.player.flags.find((flag) => flag.startsWith('family_plan_'))?.replace('family_plan_', '') ?? 'No plan yet'} collapsible>
        <ButtonRow>
          <Action label="Try for a child" hint="The appointments and the waiting become part of the marriage." onClick={() => act(() => planFamily(game.sim, 'trying'))} />
          <Action label="Wait" hint="The conversation has been had properly." onClick={() => act(() => planFamily(game.sim, 'wait'))} />
          <Action label="Decide the family is complete" hint="A relief, and a decision." onClick={() => act(() => planFamily(game.sim, 'done'))} />
        </ButtonRow>
      </Group>

      <Group title="When it strains" meta={`Strain ${state.strain.toFixed(0)}`} collapsible>
        <ButtonRow>
          <Action label="Counselling" hint="1.5 weeks. Strain down sharply, affection up." onClick={() => act(() => counseling(game.sim))} />
          <Action label="Have an affair" hint="Affection down hard. A 40% chance it becomes public." tag="Risk" onClick={() => act(() => haveAffair(game.sim))} />
        </ButtonRow>
        <Action
          label="Divorce"
          hint="Split the accounts and end it. A prenup keeps more."
          reason={partner.bond === 'spouse' || state.living === 'together' ? undefined : 'Not married or living together.'}
          tag="Final"
          onClick={() => act(() => divorce(game.sim))}
        />
      </Group>
    </div>
  );
}
