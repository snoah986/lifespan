/**
 * Partner sub-tab inside Love: the shared home, the money, the work conversation, family plans, strain and the exit.
 * All rules live in systems/partner.ts; this file is a status header and priced actions.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import { partnerOf, proposeBlocker, proposeTo, ringCost } from '../systems/dating';
import { teenOuting, youngCouple } from '../systems/teenLove';
import {
  PARTNER_REQUESTS,
  askPartner,
  breakUp,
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

  if (youngCouple(game.sim)) {
    return (
      <div>
        <PanelHead kicker="Going out with" title={summary.name} />
        {note && <p className="shift-note" role="status">{note}</p>}
        <div className="acts">
          <Action label="See each other" hint="Chips, a wall, the last bus." onClick={() => act(() => ({ ok: true, text: teenOuting(game.sim) }))} />
          <Action label="End it kindly" hint="In person, not by note." onClick={() => act(() => breakUp(game.sim))} />
        </div>
      </div>
    );
  }

  const state = s.partner ?? { living: 'separate' as const, finances: 'separate' as const, prenup: false, strain: 0, sharedHomeWeeks: 0, incomeWeeks: 0 };
  return (
    <div>
      <PanelHead kicker="Partner" title={summary.name}>
        <Pills>
          <Pill label="Living" value={summary.living === 'together' ? 'Together' : 'Apart'} />
          <Pill label="Money" value={summary.finances === 'joint' ? 'Joint' : 'Separate'} />
          {summary.incomeWeeks > 0 && <Pill label="Their pay" value={summary.incomeWeeks >= 1.4 ? 'A good wage' : summary.incomeWeeks >= 1 ? 'A full wage' : 'A modest wage'} tone="good" />}
          {state.prenup && <Pill value="Prenup" tone="accent" />}
        </Pills>
      </PanelHead>
      <Meter label="Strain" value={state.strain} tone={state.strain > 55 ? 'bad' : 'good'} word={state.strain > 80 ? 'Close to the end' : state.strain > 55 ? 'You need to talk' : state.strain > 25 ? 'Some' : 'Hardly any'} />
      {note && <p className="meta">{note}</p>}

      <Group title="Home and time" meta={summary.living === 'together' ? 'One address' : 'Separate addresses'} collapsible open>
        <div className="acts">
          {summary.living !== 'together' && <Action label="Move in together" hint="They have to be close to you. Deposit and keys cost about a week and a half’s wages." onClick={() => act(() => moveIn(game.sim))} />}
          {summary.living === 'together' && <Action label="Upgrade the shared home" hint="Bigger place, better address, real cost." onClick={() => act(() => upgradeHome(game.sim))} />}
          <Action label="A date night" hint="About half a week’s wages. Good for both of you." onClick={() => act(() => dateNight(game.sim))} />
          <Action label="Take a trip" hint="Three weeks’ wages. The best cure for strain there is." onClick={() => act(() => tripAway(game.sim))} />
        </div>
      </Group>

      {partner.bond !== 'spouse' && (
        <Group title="The question" meta="Not married" collapsible open>
          <Action
            label={`Ask ${partner.firstName} to marry you`}
            hint={`A ring: ${formatMoney(ringCost(game.sim), { date: s.day })}.`}
            reason={proposeBlocker(game.sim, partner.id)}
            onClick={() => act(() => ({ ok: true, text: proposeTo(game.sim, partner.id) }))}
          />
        </Group>
      )}

      <Group title="Money" meta={summary.finances === 'joint' ? 'One account' : 'Two accounts'} collapsible>
        <ButtonRow>
          <Action label="Joint accounts" hint="They have to trust you. Less strain; a divorce costs more." onClick={() => act(() => setFinances(game.sim, 'joint'))} />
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

      <Group title="When it strains" meta="Help, or an ending" collapsible>
        <ButtonRow>
          <Action label="Counselling" hint="A week and a half’s wages. It helps a lot." onClick={() => act(() => counseling(game.sim))} />
          <Action label="Have an affair" hint="It will hurt them, and it may well come out." tag="Risk" onClick={() => act(() => haveAffair(game.sim))} />
        </ButtonRow>
        {partner.bond === 'spouse' || state.living === 'together' ? (
          <Action label={partner.bond === 'spouse' ? 'Divorce' : 'Separate'} hint="Split the accounts and end it. A prenup keeps more." tag="Final" onClick={() => act(() => divorce(game.sim))} />
        ) : (
          <Action label="End it" hint="No lawyers, no split. Just the conversation." tag="Final" onClick={() => act(() => breakUp(game.sim))} />
        )}
      </Group>
    </div>
  );
}
