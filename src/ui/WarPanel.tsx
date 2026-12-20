/**
 * War tab (B-WS-05, docs/WORLD_SYSTEMS.md §6): a simple theatre map of the regions, the war's goals, the monthly
 * campaign plan (lawful plans and unlawful orders side by side), the next month and peace talks. Every rule and
 * change lives in systems/war.ts and paths/politics.ts; this screen only calls them.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { peaceDeal, planCampaign, resolveWarTurn } from '../systems/war';
import {
  commandNote,
  peaceOptions,
  planOptions,
  warStatus,
  warViews,
  type WarView,
} from './warModel';
import { Action, ButtonRow, Facts, Group, LockNote, Meter, PanelHead, Pill, Pills } from './kit';

function WarCard({ game, view, onAct }: { game: Game; view: WarView; onAct: (fn: () => { outcome?: { ok: boolean; text: string } }) => void }) {
  const options = planOptions(game.sim, view);
  const lawful = options.filter((option) => option.lawful);
  const unlawful = options.filter((option) => !option.lawful);
  const terms = peaceOptions(view);
  return (
    <>
      <Group title={`The war against ${view.country}`} meta={`${view.theatre} · ${view.phaseText}`} tone="active" collapsible open>
        <Facts
          rows={[
            ['Theatre', view.theatre],
            ['Phase', view.phaseText],
            ['Goal', view.goalText],
            ['Plan', view.planText],
            ['Month', view.turn === 0 ? 'Before the first month' : `After month ${view.turn}`],
            ['War budget', `${view.budgetWeeks} week${view.budgetWeeks === 1 ? '' : 's'} set by Politics`],
            ['Casualties', view.casualties.toLocaleString('en-GB')],
          ]}
        />
        <p className="meta">{view.goalHint}</p>
        <div className="mil-meters war-meters">
          <Meter label="Supply" value={view.supply} tone={view.supply >= 45 ? 'good' : 'bad'} word={view.supplyWord} />
          <Meter label="Morale" value={view.morale} tone={view.morale >= 45 ? 'good' : 'bad'} word={view.moraleWord} />
          <Meter label="Your strength" value={view.player} tone={view.player >= 45 ? 'good' : 'bad'} word={view.playerWord} />
          <Meter label="Enemy strength" value={view.enemy} tone={view.enemy >= 55 ? 'bad' : 'good'} word={view.enemyWord} />
          <Meter label="War weariness at home" value={view.weariness} tone={view.weariness >= 55 ? 'bad' : 'good'} word={view.wearinessWord} />
        </div>
      </Group>

      <Group title="Theatre map" meta={`${view.taken} taken · ${view.lost} lost of ${view.regions.length}`} collapsible open>
        <div className="war-map" role="group" aria-label={`Theatre map: ${view.theatre}`}>
          {view.regions.map((region) => (
            <div key={region.id} className={`war-region war-${region.control}`}>
              <strong>{region.name}</strong>
              <span>{region.controlWord}</span>
            </div>
          ))}
        </div>
        <p className="meta">Taken means your forces hold it. Contested is still fought over. Lost is in enemy hands.</p>
      </Group>

      <Group title="Monthly plan" meta={view.planText} collapsible open>
        {!view.canPlan && <p className="meta">{commandNote(game.sim)}</p>}
        <h4 className="war-sub">Lawful plans</h4>
        <div className="acts">
          {lawful.map((option) => (
            <Action
              key={option.id}
              label={option.label}
              hint={option.hint}
              tag={option.chosen ? 'Chosen' : undefined}
              primary={option.chosen}
              reason={option.reason}
              onClick={() => onAct(() => planCampaign(game.sim, view.id, option.id))}
            />
          ))}
        </div>
        <h4 className="war-sub">Unlawful orders</h4>
        <p className="meta">Each unlawful order sits beside a lawful plan. Carrying one out creates a war-crime incident and diplomatic fallout.</p>
        <div className="acts">
          {unlawful.map((option) => (
            <Action
              key={option.id}
              label={option.label}
              hint={option.hint}
              tag={option.chosen ? 'Chosen' : 'Unlawful'}
              reason={option.reason}
              onClick={() => onAct(() => planCampaign(game.sim, view.id, option.id))}
            />
          ))}
        </div>
      </Group>

      <Group title="Next month" meta={view.turnReason ?? 'One month resolves through the action flow'} collapsible open>
        <p className="meta">Each month moves supply, morale, casualties, weariness at home and the economy by one step.</p>
        <Action
          label="Resolve next month"
          hint="Orders, supply, morale and the enemy all move in one month. The result goes to your Inbox."
          primary
          reason={view.turnReason}
          onClick={() => onAct(() => resolveWarTurn(game.sim, view.id))}
        />
      </Group>

      <Group title="Peace talks" meta={view.peaceOpen ? 'Terms are possible' : 'Not open yet'} collapsible open={view.peaceOpen}>
        {!view.peaceOpen && <p className="meta">Terms are not on the table yet. The other side talks when your goals are met, weariness bites or their strength falls.</p>}
        <ButtonRow>
          {terms.map((option) => (
            <Action
              key={option.id}
              label={option.label}
              hint={option.hint}
              reason={option.reason}
              onClick={() => onAct(() => peaceDeal(game.sim, view.id, option.id))}
            />
          ))}
        </ButtonRow>
      </Group>
    </>
  );
}

export function WarPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  /** Action-flow results carry their plain text on the outcome. */
  const actFlow = (fn: () => { outcome?: { ok: boolean; text: string } }) => {
    const result = fn();
    setNote(result.outcome?.text ?? '');
    onChange();
  };
  const status = warStatus(game.sim);
  const { active, ended } = warViews(game.sim);

  return (
    <div className="war-screen">
      <PanelHead kicker="War" title="The campaign room">
        <Pills>
          <Pill label="Wars now" value={String(status.active)} tone={status.active ? 'bad' : 'neutral'} />
          <Pill label="World tension" value={status.tension} tone={status.tension === 'High' ? 'bad' : status.tension === 'Rising' ? 'warn' : 'good'} />
          <Pill label="Planning" value={status.canPlan ? 'Yours' : 'Politics'} tone={status.canPlan ? 'good' : 'neutral'} />
        </Pills>
      </PanelHead>
      {note && <p className="meta">{note}</p>}

      {active.length === 0 && (
        <LockNote title="No war to fight">Your country is not at war. Politics decides whether to enter a war, who allies with you and what the war budget is.</LockNote>
      )}
      {active.map((view) => (
        <WarCard key={view.id} game={game} view={view} onAct={actFlow} />
      ))}

      {ended.length > 0 && (
        <Group title="Wars on the record" meta={`${ended.length} settled`} collapsible>
          <ul className="law-cases">
            {ended.map((item) => (
              <li key={item.id}>
                <strong>{item.country}</strong>
                <span className="meta">
                  {item.outcome} · {item.casualties.toLocaleString('en-GB')} casualties on the record
                </span>
              </li>
            ))}
          </ul>
        </Group>
      )}
    </div>
  );
}
