import { useEffect, useState } from 'react';
import type { Game } from '../engine/game';
import { yearOfDay } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import type { PathActionView } from '../paths/paths';
import { findPlayable } from './minigames';
import { Action, Group, Meter, PanelHead, Pill, Pills } from './kit';

const FACILITY: Record<NonNullable<Game['state']['player']['paths']['crime']['prison']>['facilityCategory'], string> = {
  local: 'Local custody', regional: 'Regional prison', high_security: 'High-security prison',
};

function facilityLine(game: Game): string {
  const prison = game.state.player.paths.crime.prison!;
  return `${FACILITY[prison.facilityCategory]} · security tier ${prison.securityTier} · ${game.state.region === 'uk' ? 'UK custody' : 'New York custody'}`;
}

export function PrisonStage({ game, onAdvance }: { game: Game; onAdvance: (mode: 'month') => void }) {
  const prison = game.state.player.paths.crime.prison!;
  const paroleRemaining = Math.max(0, prison.paroleEligibleMonth + (prison.paroleHearings ?? 0) * 6 - prison.monthsServed);
  const progress = Math.min(100, Math.round(prison.monthsServed / Math.max(1, prison.sentenceMonths) * 100));
  const visitors = (prison.visitors ?? []).map((id) => game.state.npcs[id]).filter((person) => person && person.deathDay === undefined);
  return (
    <section className="prison-stage" aria-label="Prison life">
      <div className="prison-stage-heading">
        <div><p className="panel-kicker">Custody · {yearOfDay(game.state.day)}</p><h1>The Prison Wing</h1><p className="meta">{facilityLine(game)}</p></div>
        <Pill label="Sentence" value={`${prison.monthsServed} / ${prison.sentenceMonths} months`} tone="warn" />
      </div>
      <div className="prison-progress"><span style={{ width: `${progress}%` }} /></div>
      <p className="prison-progress-caption">{progress}% served · {paroleRemaining > 0 ? `Parole review in ${paroleRemaining} month${paroleRemaining === 1 ? '' : 's'}` : prison.sentenceMonths >= 6 ? 'Parole review available' : 'Short sentence: release at warrant expiry'}</p>
      <div className="prison-meters">
        <Meter label="Wing standing" value={prison.wingRep} tone="good" />
        <Meter label="Prison heat" value={prison.prisonHeat} tone="bad" />
        <Meter label="Safety" value={prison.safety} tone="accent" />
        <Meter label="Conduct" value={prison.behaviour} tone="good" />
      </div>
      <div className="prison-stage-grid">
        <article><span className="panel-kicker">Routine</span><strong>{prison.prisonJob ? `${prison.prisonJob} detail` : 'No prison job'}</strong><p>{prison.certificates?.length ? prison.certificates.join(' · ') : 'Education credits'} · {prison.educationCredits ?? 0}/100</p><p>Commissary {formatMoney(prison.commissary ?? { currency: game.state.player.money.currency, units: 0n }, { date: game.state.day })}</p></article>
        <article><span className="panel-kicker">People outside</span><strong>{visitors.length ? visitors.map((person) => `${person!.firstName} ${person!.surname}`).join(', ') : 'No recent visit'}</strong><p>{prison.visitorCount ?? 0} visit(s) · {prison.lettersSent ?? 0} letter(s) sent · {prison.lettersReceived ?? 0} received</p><p>{visitors.length ? 'The visit is logged in the relationship record.' : 'Letters and visits help keep close relationships alive.'}</p></article>
        <article><span className="panel-kicker">Conduct record</span><strong>{prison.behaviourRecord.goodMonths} good months · {prison.behaviourRecord.infractions} infraction(s)</strong><p>{prison.behaviourRecord.solitaryDays} days in segregation · {prison.contraband} contraband marker(s)</p><p>Release licence: {prison.licenceMonths} months of supervision</p></article>
      </div>
      <div className="prison-stage-footer"><div><strong>One month at a time</strong><p>Time in custody advances month by month. Yard trouble, searches, visits and board reviews can interrupt.</p></div><button data-nav type="button" className="primary" onClick={() => onAdvance('month')}>Continue one month</button></div>
    </section>
  );
}

export function PrisonBanner({ game }: { game: Game }) {
  const prison = game.state.player.paths.crime.prison!;
  return <div className="prison-banner"><span>IN CUSTODY</span><strong>{FACILITY[prison.facilityCategory]} · {prison.monthsServed}/{prison.sentenceMonths} months served</strong><span>Parole eligibility: month {prison.paroleEligibleMonth}</span></div>;
}

export function PrisonPanel({ game, onChange, onPlay }: { game: Game; onChange: () => void; onPlay: (actionId: string) => void }) {
  const prison = game.state.player.paths.crime.prison!;
  const allActions = game.pathActions();
  const actions = allActions.filter((action) => action.group && ['Prison', 'Routine & rehabilitation', 'Yard politics & hustles', 'Legal & escape routes', 'People & correspondence'].includes(action.group));
  const [playable, setPlayable] = useState<Record<string, boolean>>({});
  const key = actions.map((action) => action.id).join(',');
  useEffect(() => {
    let live = true;
    void Promise.all(actions.map(async (action) => [action.id, await findPlayable(game.pathSessionArchetypes(action.id)) !== undefined] as const))
      .then((pairs) => { if (live) setPlayable(Object.fromEntries(pairs)); });
    return () => { live = false; };
  }, [game, key]);
  const run = (action: PathActionView) => { if (game.takePathAction(action.id)) onChange(); };
  const groups = new Map<string, PathActionView[]>();
  for (const action of actions) { const group = action.group ?? 'Prison'; groups.set(group, [...(groups.get(group) ?? []), action]); }
  const companies = (game.state.business?.companies ?? []).filter((company) => company.playerManaged && company.status !== 'exited');
  return (
    <div className="prison-panel">
      <PanelHead kicker="Custody" title="Prison Wing"><Pills><Pill label="Facility" value={FACILITY[prison.facilityCategory]} tone="warn" /><Pill label="Security" value={`Tier ${prison.securityTier}`} /><Pill label="Parole month" value={prison.paroleEligibleMonth} /></Pills></PanelHead>
      <p className="meta">Choose one routine or yard action each month. Appeals, parole hearings and escape attempts use the existing legal and minigame bridges when available.</p>
      {Array.from(groups, ([group, groupActions]) => <Group key={group} title={group} meta={`${groupActions.filter((action) => action.available).length} available`}>
        <div className="prison-actions">{groupActions.map((action) => <div className="prison-action" key={action.id}><Action label={action.label} hint={action.hint} reason={action.available ? undefined : action.reason} onClick={() => run(action)} />{playable[action.id] && <button data-nav type="button" className="play-btn" disabled={!action.available} onClick={() => onPlay(action.id)}>Play it</button>}</div>)}</div>
      </Group>)}
      {companies.length > 0 && <Group title="Businesses while inside" meta={`${companies.length} company${companies.length === 1 ? '' : 'ies'}`}>
        <ul className="path-facts">{companies.map((company) => <li key={company.id}>{company.name}: {company.custodyOversight ?? 'unmanaged'} oversight{company.custodyManagerId ? ` · ${game.state.npcs[company.custodyManagerId]?.firstName ?? 'director'} managing` : ''}</li>)}</ul>
        <p className="meta">Unmanaged companies lose margin and reputation; remote oversight reduces neglect; a director may skim reserves.</p>
      </Group>}
      <Group title="Release and licence" meta={`${prison.licenceMonths} months planned`}>
        <p className="meta">A release licence carries monthly check-ins and a 10 pm curfew. Missed appointments raise police heat and can trigger a breach review.</p>
      </Group>
    </div>
  );
}
