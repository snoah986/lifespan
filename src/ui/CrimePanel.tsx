/**
 * The Crime tab: a "Now" brief (cash split, heat and raid risk, what you can do, one next step), then four sub-tabs
 * (Scores & Ops, Crew & Turf, Supply & OpSec, Heat & Stash). Moves you can make come first; the rest fold into
 * "Not now". Tier-locked rooms (big score prep, leverage, safehouses, getting out) stay folded until they open.
 * Numbers come from paths/crimeScale.ts and paths/crimeBrief.ts.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import { yearOfDay } from '../engine/calendar';
import { rankTitle } from '../paths/types';
import { ACTION_COOLDOWN_DAYS, busyDaysLeft, type PathActionView } from '../paths/paths';
import { bigScoreOdds, bigScoreTake, crimeStatus } from '../paths/crime';
import {
  CRIME_TIERS,
  DOCTRINES,
  HEAT_STAGES,
  PREP_BEATS,
  SUPPLY_ROUTES,
  coalition,
  corruptionOffers,
  crimeTier,
  endgameOptions,
  factionsOf,
  opsecProtection,
} from '../paths/crimeScale';
import { CRIME_TABS, crimeTabForGroup, type CrimeTab } from './tabs';
import { usePlayable } from './PathsPanel';
import { Action, Group, Meter, PanelHead, Pill, Pills } from './kit';
import { formatDate } from '../engine/calendar';
import { crimeBrief, sortMoves } from '../paths/crimeBrief';
import { connectFront, fundInformant, hireLieutenant, secureSupplyRoute, startSyndicate } from '../paths/syndicate';
import { addFraudPartner, adjustFraudSplit, closeFraud, recruitFraudPartner, startFraud } from '../paths/fraud';
import type { FraudKind } from '../engine/state';

const HIDDEN_GROUPS = new Set(['Prison', 'Routine & rehabilitation', 'Licence conditions']);

function loyaltyWord(loyalty: number): string {
  return loyalty >= 80 ? 'would take a bullet' : loyalty >= 60 ? 'solid' : loyalty >= 40 ? 'reliable enough' : loyalty >= 20 ? 'looking elsewhere' : 'about to talk';
}

function Act({ action, playable, locked, onAct, onPlay }: { action: PathActionView; playable: string | null | undefined; locked: boolean; onAct: (id: string) => void; onPlay: (id: string) => void }) {
  const reason = locked ? 'Answer the card in front of you first.' : action.available ? undefined : action.reason ?? 'Not available now.';
  return (
    <div className={playable && !locked ? 'path-action' : 'path-action solo'}>
      <Action label={action.label} hint={action.hint} reason={reason} onClick={() => onAct(action.id)} />
      {playable && !locked && (
        <button data-nav type="button" className="play-btn" disabled={!action.available} title="Play it yourself: how well you do decides how it goes." onClick={() => onPlay(action.id)}>
          Play it
        </button>
      )}
    </div>
  );
}

/** Ready moves first; everything else folds into "Not now", or one line when the month's move is spent. */
function MoveList({ game, actions, playable, onAct, onPlay, title }: { game: Game; actions: PathActionView[]; playable: Record<string, string | null>; onAct: (id: string) => void; onPlay: (id: string) => void; title: string }) {
  const locked = game.blocked || game.state.ended;
  const { ready, notNow, monthUsed } = sortMoves(actions);
  const c = game.state.player.paths.crime;
  if (!actions.length) return null;
  return (
    <Group title={title} meta={ready.length ? `${ready.length} ready` : 'none ready'} tone={ready.length ? 'active' : undefined}>
      {ready.map((a) => <Act key={a.id} action={a} playable={playable[a.id]} locked={locked} onAct={onAct} onPlay={onPlay} />)}
      {monthUsed && c.lastActionDay !== undefined ? (
        <p className="meta move-wait">Month used. Next move {formatDate(c.lastActionDay + ACTION_COOLDOWN_DAYS, game.state.region)}.</p>
      ) : notNow.length > 0 ? (
        <Group title={`Not now (${notNow.length})`} collapsible className="not-now">
          {notNow.map((a) => <Act key={a.id} action={a} playable={playable[a.id]} locked={locked} onAct={onAct} onPlay={onPlay} />)}
        </Group>
      ) : null}
    </Group>
  );
}

/** Current state and next step: the four numbers that matter and one plain instruction. */
function Brief({ game }: { game: Game }) {
  const s = game.state;
  const b = crimeBrief(game.sim);
  const cash = (m: typeof b.clean) => formatMoney(m, { date: s.day });
  return (
    <section className="crime-brief" aria-label="Current state and next step">
      <div className="crime-brief-row">
        <div className="crime-brief-cell">
          <span className="meta">Clean</span>
          <strong>{cash(b.clean)}</strong>
        </div>
        <div className="crime-brief-cell">
          <span className="meta">Dirty</span>
          <strong className={b.dirty.units > b.clean.units ? 'warn' : undefined}>{cash(b.dirty)}</strong>
        </div>
        <div className="crime-brief-cell">
          <span className="meta">Heat</span>
          <strong className={b.heatStage >= 2 ? 'bad' : b.heatStage === 1 ? 'warn' : undefined}>{b.heatLabel}</strong>
          <span className="meta">{b.taskforce ? 'Taskforce on you' : b.active ? `Raid risk ${(b.raidRisk * 100).toFixed(1)}%` : `${b.heat}/100`}</span>
        </div>
        <div className="crime-brief-cell">
          <span className="meta">Moves</span>
          <strong>{b.ready} ready</strong>
          <span className="meta">{b.nextMoveDay !== undefined ? `next ${formatDate(b.nextMoveDay, s.region)}` : `of ${b.total}`}</span>
        </div>
      </div>
      <p className="crime-next"><span>Next</span>{b.nextStep}</p>
      {b.street && !b.active && (
        <div className="street-record">
          <Pills>
            <Pill label="Street jobs" value={String(b.street.hustles)} />
            <Pill label="Cautions" value={String(b.street.cautions)} tone={b.street.cautions ? 'bad' : 'neutral'} />
            <Pill label="Conduct" value={`${Math.round(b.street.conduct)}/100`} tone={b.street.conduct < 40 ? 'bad' : 'neutral'} />
            <Pill label="Truancies" value={String(b.street.truancies)} />
          </Pills>
          {b.street.costs.map((line) => <p key={line} className="meta gate-note">{line}</p>)}
        </div>
      )}
    </section>
  );
}

function StatusStrip({ game }: { game: Game }) {
  const s = game.state;
  const c = s.player.paths.crime;
  const status = crimeStatus(game.sim);
  const clean = formatMoney(status.clean, { date: s.day });
  const dirty = formatMoney(status.dirty, { date: s.day });
  return (
    <Group title="The numbers" meta={`${status.tier.label} · ${status.headcount} crew`} collapsible className="crime-strip">
      <div className="crime-strip-row">
        <div className="crime-strip-cell">
          <span className="meta">Tier and standing</span>
          <strong>{status.tier.label} · {rankTitle('crime', c, s.region)}</strong>
          <span className="meta">{status.tier.scale}</span>
        </div>
        <div className="crime-strip-cell">
          <span className="meta">Police heat</span>
          <strong className={status.stage.index >= 2 ? 'bad' : undefined}>{status.stage.label}</strong>
          <span className="meta">{status.taskforce ? 'Taskforce active' : `Raid risk ${(status.raidRisk * 100).toFixed(1)}%`}</span>
        </div>
        <div className="crime-strip-cell">
          <span className="meta">Cash</span>
          <strong>{clean}</strong>
          <span className="meta">clean · {dirty} dirty</span>
        </div>
        <div className="crime-strip-cell">
          <span className="meta">Crew / headcount</span>
          <strong>{status.headcount} named{status.lieutenants ? ` · ${status.lieutenants} lieutenant${status.lieutenants === 1 ? '' : 's'}` : ''}</strong>
          <span className="meta">{status.squads ? `${status.squads} in squads` : 'no cells yet'} · turf {status.turf}/100</span>
        </div>
      </div>
      <div className="crime-strip-row slim">
        <Pills>
          <Pill label="Doctrine" value={DOCTRINES[status.doctrine].label} />
          <Pill label="Laundering" value={`${Math.round(status.laundering * 100)}% a month`} tone={status.laundering > 0 ? 'good' : 'bad'} />
          <Pill label="Prep" value={`${status.prep}/9 beats`} />
          <Pill label="OpSec" value={`${Math.round(opsecProtection(c) * 100)}% cover`} tone={opsecProtection(c) > 0.2 ? 'good' : 'neutral'} />
        </Pills>
      </div>
    </Group>
  );
}

function Scores({ game, onChange, onPlay, actions, playable }: { game: Game; onChange: () => void; onPlay: (id: string) => void; actions: PathActionView[]; playable: Record<string, string | null> }) {
  const s = game.state;
  const c = s.player.paths.crime;
  const status = crimeStatus(game.sim);
  const acts = (id: string) => { if (game.takePathAction(id)) onChange(); };
  return (
    <div className="crime-scores">
      {!c.active && <MoveList game={game} actions={actions} playable={playable} onAct={acts} onPlay={onPlay} title="First job" />}
      {c.active && (
        <>
          <MoveList game={game} actions={actions} playable={playable} onAct={acts} onPlay={onPlay} title="Scores and hustles" />
          <Group
            title="Big score"
            meta={c.rank < 2 ? 'Locked · rank 2 and two crew' : status.pendingScore ? 'Waiting on your call' : `${Math.round(bigScoreOdds(game.sim) * 100)}% odds · prep ${status.prep}/9`}
            collapsible
            open={c.rank >= 2 && (Boolean(status.pendingScore) || status.prep > 0)}
            tone={c.rank < 2 ? 'locked' : undefined}
          >
            <p className="meta">
              {c.rank < 2 ? 'Opens at rank 2 with two crew. ' : ''}About {formatMoney(bigScoreTake(game.sim), { date: s.day })} if it comes off. Prep adds up to +12%.
            </p>
            {status.pendingScore && <p className="shift-note">A score is waiting on your call: look at the card in front of you.</p>}
            <div className="prep-row">
              {PREP_BEATS.map((beat) => (
                <div key={beat.id} className="prep-beat">
                  <strong>{beat.label}</strong>
                  <span className="meta">{c.prep?.[beat.id] ?? 0}/3</span>
                </div>
              ))}
            </div>
          </Group>
        </>
      )}
    </div>
  );
}

function Crew({ game, onChange, onPlay, actions, playable }: { game: Game; onChange: () => void; onPlay: (id: string) => void; actions: PathActionView[]; playable: Record<string, string | null> }) {
  const status = crimeStatus(game.sim);
  const s = game.state;
  const c = s.player.paths.crime;
  const acts = (id: string) => { if (game.takePathAction(id)) onChange(); };
  const crew = c.crew ?? [];
  if (!c.active) return <NotInYet />;
  const factions = factionsOf(c, s.day);
  const note = coalition(factions);
  return (
    <div className="crime-crew">
      <MoveList game={game} actions={actions} playable={playable} onAct={acts} onPlay={onPlay} title="Crew and turf moves" />
      <Group title="Your people" meta={`${crew.length} named · ${status.capacity.lieutenants} lieutenant slots`} collapsible open={crew.length > 0}>
        {crew.length === 0 ? (
          <p className="meta">Nobody yet. Recruit a driver, muscle, a lookout or a fixer; or run solo and keep the whole share.</p>
        ) : (
          <ul className="crew-list">
            {crew.map((m) => {
              const npc = s.npcs[m.npcId];
              return (
                <li key={m.npcId}>
                  <div>
                    <strong>{npc ? `${npc.firstName} ${npc.surname}` : 'Someone reliable'}</strong>
                    <span className="meta">
                      {m.role}{m.lieutenant ? ` · lieutenant${m.squadSize ? ` of ${m.squadSize}` : ''}` : ''} · {loyaltyWord(m.loyalty)}
                    </span>
                  </div>
                  <div className="crew-bars">
                    <Meter label="Loyalty" value={m.loyalty} tone={m.loyalty >= 50 ? 'good' : 'bad'} />
                    <Meter label="Nerve" value={m.nerve ?? m.loyalty} tone="accent" />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Group>
      <Group title="Factions" meta={note ?? 'Three names worth knowing'} collapsible open={factions.some((f) => f.diplomacy === 'open_war')}>
        <p className="meta">Warm relations open doors. Hostile ones close them.</p>
        <ul className="faction-list">
          {factions.map((f) => (
            <li key={f.id}>
              <div>
                <strong>{f.name}</strong>
                <span className="meta">{f.strength}</span>
                <span className="meta">Wants: {f.want}</span>
                <span className="meta">
                  {f.diplomacy === 'allied' ? 'Allied' : f.diplomacy === 'truce' ? `Truce until ${yearOfDay(f.pactUntil!)}` : f.diplomacy === 'cold_war' ? 'Cold war' : f.diplomacy === 'open_war' ? 'Active beef · open war' : 'No deal'}
                </span>
              </div>
              <div className="faction-standing">
                <Meter label="Standing" value={Math.round(50 + f.relation / 2)} tone={f.diplomacy === 'allied' || f.diplomacy === 'truce' || f.relation >= 0 ? 'good' : 'bad'} word={f.stance} />
              </div>
            </li>
          ))}
        </ul>
      </Group>
    </div>
  );
}

function Supply({ game, onChange, onPlay, actions, playable }: { game: Game; onChange: () => void; onPlay: (id: string) => void; actions: PathActionView[]; playable: Record<string, string | null> }) {
  const s = game.state;
  const c = s.player.paths.crime;
  const status = crimeStatus(game.sim);
  const acts = (id: string) => { if (game.takePathAction(id)) onChange(); };
  if (!c.active) return <NotInYet />;
  const opsecOn = status.safehouses > 0 || status.opsec.burners + status.opsec.encryption + status.opsec.sweeps > 0;
  return (
    <div className="crime-supply">
      <MoveList game={game} actions={actions} playable={playable} onAct={acts} onPlay={onPlay} title="Supply and OpSec moves" />
      <Group title="Supply" meta={`${SUPPLY_ROUTES[status.supply.route].label} · quality ${status.supply.quality}`} collapsible>
        <p className="meta">{SUPPLY_ROUTES[status.supply.route].hint}</p>
        <Meter label="Product quality" value={status.supply.quality} tone={status.supply.quality >= 55 ? 'good' : 'bad'} word={status.supply.quality >= 70 ? 'clean' : status.supply.quality >= 40 ? 'cut' : 'stepped on'} />
        <p className="meta">Cutting buys margin. Quality keeps custom and the file thin.</p>
      </Group>
      <Group title="Safehouses and OpSec" meta={opsecOn ? `${status.safehouses} safehouse${status.safehouses === 1 ? '' : 's'} · ${Math.round(opsecProtection(c) * 100)}% cover` : 'None yet'} collapsible open={opsecOn} tone={opsecOn ? undefined : 'locked'}>
        <div className="opsec-grid">
          <Meter label="Burners" value={Math.min(100, status.opsec.burners * 20)} tone="good" word={`${status.opsec.burners}`} />
          <Meter label="Encrypted comms" value={Math.min(100, status.opsec.encryption * 25)} tone="good" word={`${status.opsec.encryption}`} />
          <Meter label="Sweeps" value={Math.min(100, status.opsec.sweeps * 25)} tone="good" word={`${status.opsec.sweeps}`} />
        </div>
        <p className="meta">OpSec cover: {Math.round(opsecProtection(c) * 100)}%. A raid that finds nothing is a very different morning.</p>
      </Group>
      {c.crimeScale?.lieutenants ? (
        <p className="meta">Your lieutenants handle the routine weeks: {c.crimeScale.squads ?? 0} people across {CRIME_TIERS[status.tier.index]!.squadCap} cells. Set the doctrine in Crew & Turf.</p>
      ) : null}
    </div>
  );
}

function Heat({ game, onChange, onPlay, actions, playable }: { game: Game; onChange: () => void; onPlay: (id: string) => void; actions: PathActionView[]; playable: Record<string, string | null> }) {
  const s = game.state;
  const c = s.player.paths.crime;
  const status = crimeStatus(game.sim);
  const acts = (id: string) => { if (game.takePathAction(id)) onChange(); };
  const offers = corruptionOffers(c);
  const ends = endgameOptions(c);
  const leverage = offers.filter((o) => o.available).length;
  const exits = ends.filter((o) => o.available).length;
  return (
    <div className="crime-heat">
      <MoveList game={game} actions={actions} playable={playable} onAct={acts} onPlay={onPlay} title="Heat and stash moves" />
      <Group title="Heat" meta={c.heat <= 0 ? 'Clean' : status.stage.label} collapsible open={c.heat > 0}>
        <ol className="heat-ladder">
          {HEAT_STAGES.map((stage) => (
            <li key={stage.label} className={stage.index === status.stage.index ? 'active' : stage.index < status.stage.index ? 'past' : ''}>
              <strong>{stage.label}</strong>
              <span className="meta">{stage.pressure}</span>
            </li>
          ))}
        </ol>
        <Meter label="Police heat" value={c.heat} tone="bad" />
        {status.taskforce && <p className="shift-note">A taskforce is on you. Leverage is harder and small bribes will not be taken.</p>}
      </Group>
      {c.active && (
        <Group title="Cash and laundering" meta={`${Math.round(status.laundering * 100)}% washed a month`} collapsible open={status.dirty.units > 0n}>
          <ul className="path-facts">
            <li>Dirty (in the stash): {formatMoney(status.dirty, { date: s.day })}</li>
            <li>Fronts: {c.fronts?.length ?? 0} · clean businesses: {c.cleanBusinesses ?? 0}</li>
            <li>No front, no washing. A raid takes what is dirty.</li>
          </ul>
        </Group>
      )}
      {c.active && <Group title="Leverage" meta={leverage ? `${leverage} on offer` : 'Locked'} collapsible open={false} tone={leverage ? undefined : 'locked'}>
        <p className="meta">Bribes work while heat is low. Bigger names want time, dirt or a retainer.</p>
        <ul className="path-facts">
          {offers.map((offer) => (
            <li key={offer.id}>
              {offer.label} — {offer.available ? `${Math.round(offer.realOdds * 100)}% it sticks` : offer.reason}
            </li>
          ))}
        </ul>
      </Group>}
      {c.active && <Group title="Getting out" meta={exits ? `${exits} way${exits === 1 ? '' : 's'} open` : 'Locked'} collapsible open={false} tone={exits ? undefined : 'locked'}>
        <p className="meta">Every life in the trade ends one of these ways.</p>
        <ul className="path-facts">
          {ends.map((option) => (
            <li key={option.id}>{option.label} — {option.available ? option.effect : option.reason}</li>
          ))}
        </ul>
      </Group>}
    </div>
  );
}

function NotInYet() {
  return <p className="meta not-in-yet">Opens once you are in the life. The first job is on Scores &amp; Ops.</p>;
}

const FRAUD_MOVES: { id: FraudKind; label: string }[] = [
  { id: 'shell_invoices', label: 'Shell-company invoices' },
  { id: 'insider_ring', label: 'Insider trading ring' },
  { id: 'grant_fraud', label: 'Grant and tax fraud' },
  { id: 'rigged_tender', label: 'Rigged tender' },
  { id: 'crypto_fund', label: 'Crypto fund scheme' },
];

function Enterprise({ game, onChange }: { game: Game; onChange: () => void }) {
  const [message, setMessage] = useState('');
  const run = (fn: () => string | unknown) => {
    try { const result = fn(); setMessage(typeof result === 'string' ? result : 'The move is done.'); onChange(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'That move did not go through.'); }
  };
  const s = game.state;
  const syndicate = s.syndicate;
  const fraud = s.fraud;
  const money = (value: typeof s.player.money) => formatMoney(value, { date: s.day });
  const fronts = (s.business?.companies ?? []).filter((company) => company.playerManaged && company.status !== 'exited' && ['hospitality', 'retail', 'franchise'].includes(company.sector) && !syndicate?.fronts.includes(company.id));
  const livingContact = Object.values(s.npcs).find((npc) => npc.deathDay === undefined && npc.occupation && !fraud?.partnerIds.includes(npc.id));
  return (
    <Group title="Enterprise" meta="Big money · bigger heat" collapsible>
      <div className="crime-enterprise-grid">
        <section className="crime-enterprise-card">
          <h3>Cartel &amp; syndicate</h3>
          {syndicate?.active ? <>
            <Pills><Pill label="Rank" value={syndicate.tier} /><Pill label="Bankroll" value={money(syndicate.bankroll)} /><Pill label="Heat" value={`${syndicate.heat}/100`} tone={syndicate.heat > 60 ? 'bad' : 'warn'} /><Pill label="Lieutenants" value={syndicate.lieutenants.length} /></Pills>
            <div className="btn-row">
              <button type="button" onClick={() => run(() => hireLieutenant(game.sim))}>Hire lieutenant · 12 weeks</button>
              <button type="button" onClick={() => run(() => secureSupplyRoute(game.sim))}>Open a route</button>
              <button type="button" onClick={() => run(() => fundInformant(game.sim))}>Pay a source</button>
            </div>
            {fronts.length > 0 && <div className="btn-row">{fronts.map((company) => <button key={company.id} type="button" onClick={() => run(() => connectFront(game.sim, company.id))}>Link {company.name}</button>)}</div>}
            <p className="meta">{syndicate.lieutenants.map((lieutenant) => `${lieutenant.name} · ${lieutenant.role} · ${lieutenant.loyalty}% loyalty`).join(' | ') || 'No lieutenants yet.'}</p>
          </> : <>
            <p className="meta">Back a larger crew with clean cash. Routes and fronts bring more income, but also more police and customs attention.</p>
            <Action label="Start with 80 weeks' pay" hint="Requires an active, organised Crime path and the cash to fund it." reason={!s.player.paths.crime.active || crimeTier(s.player.paths.crime).index < 2 ? 'Build an organised crew first.' : undefined} onClick={() => run(() => { startSyndicate(game.sim, 80); return 'The enterprise is open. Its cash flow and heat now tick each month.'; })} primary />
          </>}
        </section>
        <section className="crime-enterprise-card">
          <h3>Money schemes</h3>
          {fraud?.active ? <>
            <Pills><Pill label="Scheme" value={FRAUD_MOVES.find((move) => move.id === fraud.kind)?.label ?? fraud.kind} /><Pill label="Audit heat" value={`${fraud.auditHeat}/100`} tone={fraud.auditHeat > 55 ? 'bad' : 'warn'} /><Pill label="Months" value={fraud.months} /><Pill label="Case" value={fraud.caseId ? 'Open' : 'No file yet'} tone={fraud.caseId ? 'bad' : 'neutral'} /></Pills>
            <p className="meta">Partners: {fraud.partnerIds.map((id) => s.npcs[id]?.firstName ?? 'Unknown').join(', ') || 'solo'}. Proceeds enter the dirty stash. An audit can freeze them.</p>
            {fraud.partnerIds.map((id, index) => <button key={id} type="button" onClick={() => run(() => { adjustFraudSplit(game.sim, index, (fraud.partnerCuts[index] ?? 0) + 5); return `${s.npcs[id]?.firstName ?? 'Your partner'} gets a bigger cut.`; })}>Raise {s.npcs[id]?.firstName ?? 'partner'}'s cut · now {fraud.partnerCuts[index] ?? 0}%</button>)}
            {livingContact && fraud.partnerIds.length < 4 && <button type="button" onClick={() => run(() => { const person = recruitFraudPartner(game.sim); addFraudPartner(game.sim, person.id); return `${person.name} joins the deal.`; })}>Bring in an insider</button>}
            <button type="button" onClick={() => run(() => closeFraud(game.sim, Boolean(fraud.caseId)))}>Close scheme{fraud.caseId ? ' and settle the case' : ''}</button>
          </> : <>
            <p className="meta">Pick one scheme. Each needs 15 weeks' pay up front. Partners can grow the take—or talk.</p>
            {livingContact && (s.fraudContacts?.length ?? 0) === 0 && <button type="button" onClick={() => run(() => { const person = recruitFraudPartner(game.sim); return `${person.name} is ready to join a scheme.`; })}>Recruit an insider</button>}
            <div className="btn-row">{FRAUD_MOVES.map((move) => <button key={move.id} type="button" onClick={() => run(() => { startFraud(game.sim, move.id); return `${move.label} is under way.`; })}>{move.label}</button>)}</div>
          </>}
        </section>
      </div>
      {message && <p className="shift-note" role="status">{message}</p>}
    </Group>
  );
}

export function CrimePanel({ game, onChange, onPlay }: { game: Game; onChange: () => void; onPlay: (actionId: string) => void }) {
  const [tab, setTab] = useState<CrimeTab>('scores');
  const s = game.state;
  const c = s.player.paths.crime;
  const actions = game.pathActions().filter((a) => a.path === 'crime' && !HIDDEN_GROUPS.has(a.group ?? ''));
  const playable = usePlayable(game, actions.map((a) => a.id));
  const byTab = (id: CrimeTab) => actions.filter((a) => crimeTabForGroup(a.group) === id);
  const readyIn = (id: CrimeTab) => byTab(id).filter((a) => a.available).length;
  const locked = game.blocked || s.ended;
  const act = (id: string) => { if (game.takePathAction(id)) onChange(); };
  const common = { game, onChange, onPlay, playable };
  return (
    <div className="crime-workspace">
      <PanelHead kicker="Crime" title="The trade">
        <p className="meta">
          {c.busy === 'prison'
            ? `Inside until ${yearOfDay(c.busyUntil ?? s.day)}. The prison actions are in Custody.`
            : c.busy
              ? `Away: ${busyDaysLeft(c, s.day)} days left.`
              : c.active
                ? 'Four rooms, one life. Ready moves first.'
                : 'Not in the life. Yet.'}
        </p>
      </PanelHead>
      <Brief game={game} />
      {c.active || c.busy ? <StatusStrip game={game} /> : null}
      <div className="sub-tabs" role="tablist" aria-label="Crime sections">
        {CRIME_TABS.map((entry) => (
          <button
            key={entry.id}
            data-nav
            role="tab"
            type="button"
            aria-selected={tab === entry.id}
            className={tab === entry.id ? 'sub-tab active' : 'sub-tab'}
            title={entry.hint}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
            {readyIn(entry.id) > 0 && <span className="tab-badge">{readyIn(entry.id)}</span>}
          </button>
        ))}
      </div>
      <div className="sub-tab-body" role="tabpanel" aria-label={CRIME_TABS.find((entry) => entry.id === tab)?.label}>
        {tab === 'scores' && <Scores {...common} actions={byTab('scores')} />}
        {tab === 'crew' && <Crew {...common} actions={byTab('crew')} />}
        {tab === 'supply' && <Supply {...common} actions={byTab('supply')} />}
        {tab === 'heat' && <Heat {...common} actions={byTab('heat')} />}
      </div>
      <Enterprise game={game} onChange={onChange} />
      {locked && <p className="meta">Answer the card in front of you first.</p>}
    </div>
  );
}
