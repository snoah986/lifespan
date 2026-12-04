/**
 * The Crime tab: a status strip and four clean sub-tabs (Scores & Ops, Crew & Turf, Supply & OpSec, Heat & Stash).
 * Replaces the wall of "Play it" buttons. Numbers come from paths/crimeScale.ts; actions are the crime path's actions,
 * grouped into these tabs.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import { yearOfDay } from '../engine/calendar';
import { rankTitle } from '../paths/types';
import { busyDaysLeft, type PathActionView } from '../paths/paths';
import { bigScoreOdds, bigScoreTake, crimeStatus } from '../paths/crime';
import {
  CRIME_TIERS,
  DOCTRINES,
  HEAT_STAGES,
  PREP_BEATS,
  SUPPLY_ROUTES,
  coalition,
  corruptionOffers,
  endgameOptions,
  factionsOf,
  opsecProtection,
} from '../paths/crimeScale';
import { CRIME_TABS, crimeTabForGroup, type CrimeTab } from './tabs';
import { usePlayable } from './PathsPanel';
import { Action, Group, Meter, PanelHead, Pill, Pills } from './kit';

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

function StatusStrip({ game }: { game: Game }) {
  const s = game.state;
  const c = s.player.paths.crime;
  const status = crimeStatus(game.sim);
  const clean = formatMoney(status.clean, { date: s.day });
  const dirty = formatMoney(status.dirty, { date: s.day });
  return (
    <section className="crime-strip">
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
    </section>
  );
}

function Scores({ game, onChange, onPlay, actions, playable }: { game: Game; onChange: () => void; onPlay: (id: string) => void; actions: PathActionView[]; playable: Record<string, string | null> }) {
  const s = game.state;
  const c = s.player.paths.crime;
  const status = crimeStatus(game.sim);
  const locked = game.blocked || game.state.ended;
  const acts = (id: string) => { if (game.takePathAction(id)) onChange(); };
  return (
    <div className="crime-scores">
      {!c.active && (
        <Group title="Not in the life yet" meta="Street level" collapsible open>
          <p className="meta">A first job for somebody: carry a parcel, keep a lookout, ask nothing. It pays little and starts everything.</p>
          {actions.map((a) => <Act key={a.id} action={a} playable={playable[a.id]} locked={locked} onAct={acts} onPlay={onPlay} />)}
        </Group>
      )}
      {c.active && (
        <>
          <Group title="Big score" meta={status.pendingScore ? 'Waiting on your call' : `${Math.round(bigScoreOdds(game.sim) * 100)}% odds`} collapsible open>
            <p className="meta">
              A bigger job with prep behind it: about {formatMoney(bigScoreTake(game.sim), { date: s.day })} if it comes off.
              Prep beats add up to +12%. If it goes well you make the call mid-score.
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
          <Group title="Scores and hustles" meta={`${actions.length} options`} collapsible open>
            <p className="meta">Odds, pay and heat are all on the card. Small jobs are quick; the big ones want prep and people. Each move uses your month on this path.</p>
            {actions.map((a) => <Act key={a.id} action={a} playable={playable[a.id]} locked={locked} onAct={acts} onPlay={onPlay} />)}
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
  const locked = game.blocked || game.state.ended;
  const acts = (id: string) => { if (game.takePathAction(id)) onChange(); };
  const crew = c.crew ?? [];
  const factions = factionsOf(c, s.day);
  const note = coalition(factions);
  return (
    <div className="crime-crew">
      <Group title="Your people" meta={`${crew.length} named · ${status.capacity.lieutenants} lieutenant slots`} collapsible open>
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
      <Group title="Factions" meta={note ?? 'Three names worth knowing'} collapsible open>
        <p className="meta">They trade, fight for lanes and form coalitions when someone grows too fast. Warm relations open doors; hostile ones close them.</p>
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
      <Group title="Crew and turf moves" meta={`${actions.length}`} collapsible open>
        {actions.map((a) => <Act key={a.id} action={a} playable={playable[a.id]} locked={locked} onAct={acts} onPlay={onPlay} />)}
      </Group>
    </div>
  );
}

function Supply({ game, onChange, onPlay, actions, playable }: { game: Game; onChange: () => void; onPlay: (id: string) => void; actions: PathActionView[]; playable: Record<string, string | null> }) {
  const s = game.state;
  const c = s.player.paths.crime;
  const status = crimeStatus(game.sim);
  const locked = game.blocked || game.state.ended;
  const acts = (id: string) => { if (game.takePathAction(id)) onChange(); };
  return (
    <div className="crime-supply">
      <Group title="Supply" meta={SUPPLY_ROUTES[status.supply.route].label} collapsible open>
        <p className="meta">{SUPPLY_ROUTES[status.supply.route].hint}</p>
        <Meter label="Product quality" value={status.supply.quality} tone={status.supply.quality >= 55 ? 'good' : 'bad'} word={status.supply.quality >= 70 ? 'clean' : status.supply.quality >= 40 ? 'cut' : 'stepped on'} />
        <p className="meta">Cutting raises margin and lowers quality; quality keeps the repeat custom and the police file thin.</p>
      </Group>
      <Group title="Safehouses and OpSec" meta={`${status.safehouses} safehouse${status.safehouses === 1 ? '' : 's'}`} collapsible open>
        <div className="opsec-grid">
          <Meter label="Burners" value={Math.min(100, status.opsec.burners * 20)} tone="good" word={`${status.opsec.burners}`} />
          <Meter label="Encrypted comms" value={Math.min(100, status.opsec.encryption * 25)} tone="good" word={`${status.opsec.encryption}`} />
          <Meter label="Sweeps" value={Math.min(100, status.opsec.sweeps * 25)} tone="good" word={`${status.opsec.sweeps}`} />
        </div>
        <p className="meta">OpSec cover: {Math.round(opsecProtection(c) * 100)}%. A raid that finds nothing is a very different morning.</p>
      </Group>
      <Group title="Supply and OpSec moves" meta={`${actions.length}`} collapsible open>
        {actions.map((a) => <Act key={a.id} action={a} playable={playable[a.id]} locked={locked} onAct={acts} onPlay={onPlay} />)}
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
  const locked = game.blocked || game.state.ended;
  const acts = (id: string) => { if (game.takePathAction(id)) onChange(); };
  const offers = corruptionOffers(c);
  const ends = endgameOptions(c);
  return (
    <div className="crime-heat">
      <Group title="Heat" meta={status.stage.label} collapsible open>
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
      <Group title="Cash and laundering" meta={`${Math.round(status.laundering * 100)}% cleanable a month`} collapsible open>
        <ul className="path-facts">
          <li>Clean: {formatMoney(status.clean, { date: s.day })}</li>
          <li>Dirty (in the stash): {formatMoney(status.dirty, { date: s.day })}</li>
          <li>Fronts: {c.fronts?.length ?? 0} · clean businesses: {c.cleanBusinesses ?? 0}</li>
          <li>Routine income needs a front or a company to pass through; otherwise it waits and the police can take it.</li>
        </ul>
      </Group>
      <Group title="Leverage" meta={`${offers.filter((o) => o.available).length} on offer`} collapsible open>
        <p className="meta">Local bribes only work while the heat is low. Port officials, detectives and politicians take time, dirt or a steady retainer, and can still fail under a taskforce.</p>
        <ul className="path-facts">
          {offers.map((offer) => (
            <li key={offer.id}>
              {offer.label} — {offer.available ? `${Math.round(offer.realOdds * 100)}% it sticks` : offer.reason}
            </li>
          ))}
        </ul>
      </Group>
      <Group title="Getting out, or going under" meta={`${ends.filter((o) => o.available).length} paths`} collapsible open>
        <p className="meta">Every life in the trade ends one of these ways. Each one leaves marks on the business, the fame or the record.</p>
        <ul className="path-facts">
          {ends.map((option) => (
            <li key={option.id}>{option.label} — {option.available ? option.effect : option.reason}</li>
          ))}
        </ul>
      </Group>
      <Group title="Heat and stash moves" meta={`${actions.length}`} collapsible open>
        {actions.map((a) => <Act key={a.id} action={a} playable={playable[a.id]} locked={locked} onAct={acts} onPlay={onPlay} />)}
      </Group>
    </div>
  );
}

export function CrimePanel({ game, onChange, onPlay }: { game: Game; onChange: () => void; onPlay: (actionId: string) => void }) {
  const [tab, setTab] = useState<CrimeTab>('scores');
  const s = game.state;
  const c = s.player.paths.crime;
  const actions = game.pathActions().filter((a) => a.path === 'crime' && !HIDDEN_GROUPS.has(a.group ?? ''));
  const playable = usePlayable(game, actions.map((a) => a.id));
  const byTab = (id: CrimeTab) => actions.filter((a) => crimeTabForGroup(a.group) === id);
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
                ? 'Street jobs, people, supply and heat: four rooms, one life.'
                : 'Not in the life. The first job is on the Scores tab.'}
        </p>
      </PanelHead>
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
          </button>
        ))}
      </div>
      <div className="sub-tab-body" role="tabpanel" aria-label={CRIME_TABS.find((entry) => entry.id === tab)?.label}>
        {tab === 'scores' && <Scores {...common} actions={byTab('scores')} />}
        {tab === 'crew' && <Crew {...common} actions={byTab('crew')} />}
        {tab === 'supply' && <Supply {...common} actions={byTab('supply')} />}
        {tab === 'heat' && <Heat {...common} actions={byTab('heat')} />}
      </div>
      {locked && <p className="meta">Answer the card in front of you first.</p>}
    </div>
  );
}
