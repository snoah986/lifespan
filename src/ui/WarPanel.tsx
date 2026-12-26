/**
 * The War tab on the Politics page. Most people only read it: who the war is against, how it is going, how many are
 * dead. A leader or commander also sets this month's orders; whoever holds office can answer the other side's
 * offer. Months pass with the calendar and nowhere else.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { declareWar, defenceOrder, defenceOrderBlocker, launchStrike, officePowers, politicsState, type DefenceOrder } from '../paths/politics';
import { WAR_COUNTRIES, peaceDeal, planCampaign } from '../systems/war';
import { peaceOptions, planOptions, warStatus, warViews, type PlanOptionView, type WarView } from './warModel';
import { Action, ButtonRow, Field, Group, adultReason } from './kit';

const DEFENCE_ORDERS: { id: DefenceOrder; label: string; hint: string }[] = [
  { id: 'recruit', label: 'Recruit', hint: 'More people in uniform, and a bill for their boots.' },
  { id: 'readiness', label: 'Exercises and spares', hint: 'Things that are meant to start, start.' },
  { id: 'domestic', label: 'Buy at home', hint: 'Dearer kit, and jobs in the constituency.' },
  { id: 'import', label: 'Buy abroad', hint: 'Sooner and cheaper, and questions about the contract.' },
  { id: 'morale', label: 'Tour the bases', hint: 'They like to be asked. It costs a little.' },
  { id: 'budget_up', label: 'Ask the Treasury for more', hint: 'The party will grumble.' },
  { id: 'budget_down', label: 'Give some back', hint: 'Popular everywhere but the officers’ mess.' },
];

/** Nobody has a constituency or a party once there is no vote. */
const RULER_HINTS: Partial<Record<DefenceOrder, string>> = {
  domestic: 'Dearer kit, and jobs for people here.',
  budget_up: 'It comes out of something else, and people will notice.',
};

const month = (n: number) => (n === 0 ? 'It has only just begun.' : n === 1 ? 'It is a month old.' : n < 24 ? `It is ${n} months old.` : `It is ${Math.floor(n / 12)} years old.`);

function going(view: WarView): string {
  if (view.phase === 'peace_talks') return 'Both sides are at a table somewhere, and the shooting has mostly stopped.';
  const front = view.phase === 'advance' ? 'Your side is moving forward' : view.phase === 'retreat' ? 'Your side is falling back' : view.phase === 'stalemate' ? 'Neither side is moving' : 'The first units are going in';
  const kit = view.supply < 25 ? 'with almost nothing left to fire' : view.supply < 45 ? 'and running short of everything' : 'and the supplies are getting through';
  const home = view.weariness >= 55 ? 'At home, people want it over.' : view.weariness >= 30 ? 'At home, people have begun to ask what it is for.' : 'At home, most people still back it.';
  return `${front}, ${kit}. ${home}`;
}

/** What the chiefs of staff would do: rest a spent army, press a weak enemy, otherwise hold. */
function advice(view: WarView): string {
  if (view.supply < 45 || view.morale < 35) return 'The chiefs of staff say: feed them and rest them before asking for anything else.';
  if (view.enemy <= 45) return 'The chiefs of staff say: they are weak now. Push.';
  if (view.player < view.enemy - 10) return 'The chiefs of staff say: dig in. You are outmatched on open ground.';
  return 'The chiefs of staff say: wear them down from the air and the sea first.';
}

function War({ game, view, sign, onAct }: { game: Game; view: WarView; sign: boolean; onAct: (text: string | undefined) => void }) {
  const options = planOptions(game.sim, view);
  const orders = (list: PlanOptionView[]) => (
    <div className="acts">
      {list.map((o) => <Action key={o.id} label={o.label} hint={o.hint} tag={o.chosen ? 'This month' : undefined} primary={o.chosen} reason={game.blocked ? 'Answer the card in front of you first.' : o.reason} onClick={() => onAct(planCampaign(game.sim, view.id, o.id).outcome?.text)} />)}
    </div>
  );
  return (
    <section className="war-now">
      <h3>The war against {view.country}</h3>
      <p>{month(view.turn)} {going(view)}</p>
      <p>{view.casualties > 0 ? <><strong>{view.casualties.toLocaleString('en-GB')}</strong> of your side are dead. Each one is a letter to somebody.</> : 'Nobody on your side has been killed yet.'}</p>
      <div className="war-map" role="group" aria-label="The front">
        {view.regions.map((r) => <div key={r.id} className={`war-region war-${r.control}`}><strong>{r.name}</strong><span>{r.control === 'taken' ? 'Yours' : r.control === 'lost' ? 'Theirs' : 'Fought over'}</span></div>)}
      </div>
      {view.canPlan && view.phase !== 'peace_talks' && (
        <>
          <h4>Orders for this month</h4>
          <p className="meta">{advice(view)}</p>
          {orders(options.filter((o) => o.lawful))}
          <details className="war-crimes">
            <summary data-nav>Orders that would be war crimes</summary>
            {orders(options.filter((o) => !o.lawful))}
          </details>
        </>
      )}
      {sign && view.peaceOpen && (
        <>
          <h4>Ending it</h4>
          <div className="acts">
            {peaceOptions(view).map((o) => <Action key={o.id} label={o.label} hint={o.hint} reason={game.blocked ? 'Answer the card in front of you first.' : o.reason} onClick={() => onAct(peaceDeal(game.sim, view.id, o.id).outcome?.text)} />)}
          </div>
        </>
      )}
    </section>
  );
}

export function WarPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const [target, setTarget] = useState(WAR_COUNTRIES[0]!.id);
  const s = game.state;
  const act = (text: string | undefined) => {
    setNote(text);
    onChange();
  };
  const { active, ended } = warViews(game.sim);
  const { tension } = warStatus(game.sim);
  const powers = adultReason(game, 18, 'War') ? [] : officePowers(s);
  const lock = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const forces = politicsState(s).forces;
  return (
    <div className="war-screen">
      {note && <p className="shift-note" role="status">{note}</p>}
      {active.length === 0 && <p className="war-peace">The country is at peace. {tension === 'High' ? 'The papers are not sure for how long.' : tension === 'Rising' ? 'The news from abroad is getting worse.' : 'Nobody is talking about it ending.'}</p>}
      {active.map((view) => <War key={view.id} game={game} view={view} sign={powers.includes('war') || powers.includes('defence')} onAct={act} />)}
      {powers.includes('defence') && (
        <Group title="The Ministry" meta={`${forces.troops.toLocaleString('en-GB')} in uniform`} collapsible open={active.length === 0}>
          <p className="meta">{forces.readiness >= 60 ? 'They could go tomorrow.' : forces.readiness >= 35 ? 'They could go, given a few weeks.' : 'Half the vehicles do not start.'} {forces.morale >= 60 ? 'Spirits are good.' : forces.morale >= 35 ? 'Spirits are as you would expect.' : 'They are leaving as fast as they join.'}</p>
          <div className="acts">
            {DEFENCE_ORDERS.map((o) => <Action key={o.id} label={o.label} hint={(s.politics?.regime && RULER_HINTS[o.id]) || o.hint} reason={lock ?? defenceOrderBlocker(s, o.id)} onClick={() => act(defenceOrder(game.sim, o.id).text)} />)}
          </div>
        </Group>
      )}
      {powers.includes('war') && (
        <Group title="Sending them in" collapsible open={false}>
          <p className="meta">A strike is one night. A war is not up to you once it starts.</p>
          <Field label="Against">
            <select data-nav value={target} onChange={(e) => setTarget(e.target.value)}>{WAR_COUNTRIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </Field>
          <ButtonRow>
            <button data-nav type="button" disabled={Boolean(lock)} title={lock} onClick={() => { const r = launchStrike(game.sim, target); act(r.ok ? r.text : r.reason ?? r.text); }}>Order a strike</button>
            <button data-nav type="button" disabled={Boolean(lock)} title={lock} onClick={() => { const r = declareWar(game.sim, target); act(r.ok ? r.text : r.reason ?? r.text); }}>Declare war</button>
          </ButtonRow>
        </Group>
      )}
      {ended.length > 0 && (
        <Group title="Wars that are over" collapsible open={false}>
          <ul className="law-cases">{ended.map((w) => <li key={w.id}><strong>{w.country}</strong><span className="meta">{w.outcome}. {w.casualties.toLocaleString('en-GB')} dead.</span></li>)}</ul>
        </Group>
      )}
    </div>
  );
}
