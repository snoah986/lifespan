/**
 * Lifestyle tab: status purchases, hidden cash, the upper-echelon party circuit and relocation bases. Four tight
 * sub-tabs, each showing the price and the risk next to the button rather than behind it.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import { multiply, zero, type Money } from '../engine/money';
import { playerAge } from '../engine/sim';
import {
  PARTY_DEFAULTS,
  PARTY_GUEST_LABELS,
  PARTY_OUTCOME_LABELS,
  PARTY_SECURITY_LABELS,
  PARTY_VIBE_LABELS,
  STATUS_ITEMS,
  STASH_HINTS,
  attendParty,
  buyStatus,
  hasStatus,
  hideCash,
  hostParty,
  partyAccess,
  partyCost,
  partyRisk,
  partyTier,
  recentParties,
  recoverCash,
  spendBlackmail,
  stashLabel,
  stashTotal,
  washBlocker,
  washCash,
  scrutinyOf,
  WASH_METHODS,
  type PartyConfig,
  type WashMethod,
} from '../systems/lifestyle';
import {
  HUBS,
  fleeAbroad,
  hubOf,
  hubList,
  jurisdictionNote,
  moveCost,
  relocationBlocker,
  relocate,
  returnHome,
  taxBreakBp,
  travelState,
} from '../systems/travel';
import type { HubId, StashMethod } from '../engine/state';
import { Action, Group, Meter, OutcomeTags, PanelHead, Pill, Pills } from './kit';
import { HUB_PERKS } from '../systems/bases';
import { youPageAccess } from './lifeGates';

type LifestyleTab = 'status' | 'travel';
const TABS: { id: LifestyleTab; label: string }[] = [
  { id: 'status', label: 'Style & possessions' },
  { id: 'travel', label: 'Moving abroad' },
];

export function LifestylePanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const [tab, setTab] = useState<LifestyleTab>('status');
  const access = youPageAccess(game.age);
  return (
    <div className="lifestyle-workspace">
      <PanelHead kicker="Lifestyle" title="Style, possessions and moving abroad">
        <p className="meta">Nights out live under Public life. Hidden cash, laundering and exile live under Crime.</p>
      </PanelHead>
      {access.minor ? (
        <p className="meta">Style and possessions, nights out, hidden money and moving abroad are grown-up parts of life. Not yet.</p>
      ) : (
        <>
          <div className="family-subtabs" role="tablist" aria-label="Lifestyle">
            {TABS.map((entry) => (
              <button key={entry.id} data-nav type="button" role="tab" aria-selected={tab === entry.id} className={`seg${tab === entry.id ? ' active' : ''}`} onClick={() => setTab(entry.id)}>
                {entry.label}
              </button>
            ))}
          </div>
          {tab === 'status' && <Status game={game} onChange={onChange} />}
          {tab === 'travel' && <Travel game={game} onChange={onChange} />}
        </>
      )}
    </div>
  );
}

function Status({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [note, setNote] = useState<string>();
  const money = (value: Money) => formatMoney(value, { date: s.day });
  const buy = (id: string) => {
    setNote(buyStatus(game.sim, id));
    onChange();
  };
  return (
    <>
      {note && <p className="shift-note">{note}</p>}
      <Group title="Status purchases" meta={`${s.lifestyle?.items.length ?? 0} owned`} collapsible open>
        <p className="meta">These raise clout, presence and the kind of attention that opens VIP lists. They are not investments; they are sentences in a language.</p>
        <div className="property-buy">
          {STATUS_ITEMS.map((item) => {
            const owned = hasStatus(game.sim, item.id);
            const cost = multiply(game.sim.economy.averageWeeklyEarnings(s.country, s.day), item.weeks);
            const affordable = s.player.money.units >= cost.units;
            return (
              <div className="property-card" key={item.id}>
                <strong>{item.label}</strong>
                <p className="meta">{item.hint}</p>
                <p className="meta">{money(cost)} · clout +{item.clout}{item.safety ? ` · safety +${item.safety}` : ''}</p>
                <button data-nav type="button" className="opening-apply" disabled={owned || !affordable} onClick={() => buy(item.id)}>
                  {owned ? 'Owned' : affordable ? 'Buy' : 'Not this week'}
                </button>
              </div>
            );
          })}
        </div>
      </Group>
    </>
  );
}

export function Stash({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [weeks, setWeeks] = useState(5);
  const [note, setNote] = useState<string>();
  const awe = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
  const amount = multiply(awe, Math.max(0, weeks));
  const money = (value: Money) => formatMoney(value, { date: s.day });
  const lifestyle = s.lifestyle;
  const hide = (method: StashMethod) => {
    setNote(hideCash(game.sim, method, amount));
    onChange();
  };
  const recover = (method: StashMethod) => {
    setNote(recoverCash(game.sim, method));
    onChange();
  };
  const scrutiny = scrutinyOf(game.sim);
  const wash = (method: WashMethod) => {
    setNote(washCash(game.sim, amount, method));
    onChange();
  };
  if (youPageAccess(game.age).minor) return <p className="meta">Hidden cash and laundering are grown-up parts of life. Not yet.</p>;
  return (
    <>
      {note && <p className="shift-note">{note}</p>}
      <Group title="Stash & wash" meta={money(stashTotal(game.sim))} collapsible open>
        <p className="meta">Hidden cash is out of the bank and out of the estate, and can be lost to a search. A Dubai or Swiss account is hardest to touch; buried cash is easiest to find.</p>
        <label className="dating-filters">
          <span className="meta">Amount, in weeks of pay</span>
          <input type="number" min={0} max={500} value={weeks} onChange={(event) => setWeeks(Math.max(0, Number(event.target.value) || 0))} />
        </label>
        <p className="meta">Moving {money(amount)}.</p>
        <div className="parenting-actions">
          {(['buried', 'crypto', 'offshore'] as const).map((method) => {
            const held = lifestyle?.stash[method] ?? zero(s.player.money.currency);
            return (
              <button key={method} data-nav type="button" className="link" disabled={amount.units <= 0n} onClick={() => hide(method)} title={STASH_HINTS[method]}>
                Stash in {stashLabel(method).toLowerCase()} · {money(held)} held
              </button>
            );
          })}
        </div>
        <div className="parenting-actions">
          {(['buried', 'crypto', 'offshore'] as const).map((method) => (
            <button key={method} data-nav type="button" className="link" disabled={(lifestyle?.stash[method].units ?? 0n) <= 0n} onClick={() => recover(method)}>
              Recover {stashLabel(method).toLowerCase()}
            </button>
          ))}
        </div>
      </Group>
      <Group title="Wash it clean" meta={`Scrutiny ${scrutiny}/100`} collapsible open>
        <p className="meta">Pick a route. The fee is real, and every wash leaves a trail; at 60 scrutiny the tax office comes calling.</p>
        <Meter label="Scrutiny" value={scrutiny} tone="bad" word={scrutiny >= 60 ? 'Audit likely' : scrutiny >= 30 ? 'Noticed' : 'Quiet'} />
        {(Object.keys(WASH_METHODS) as WashMethod[]).map((method) => {
          const def = WASH_METHODS[method];
          const why = amount.units <= 0n ? 'Pick an amount first.' : washBlocker(game.sim, method);
          return <Action key={method} label={`${def.label} · ${money(amount)}`} hint={def.hint} reason={why} tags={def.tags} onClick={() => wash(method)} />;
        })}
      </Group>
      <Group title="Leverage" meta={`${lifestyle?.blackmail ?? 0}/100`} collapsible open>
        <p className="meta">Secrets and favours. Spending 30 makes a police problem smaller and returns a favour in cash.</p>
        <button data-nav type="button" className="link" disabled={(lifestyle?.blackmail ?? 0) < 30} onClick={() => { setNote(spendBlackmail(game.sim)); onChange(); }}>
          Call in a favour
        </button>
      </Group>
    </>
  );
}

export function Parties({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [config, setConfig] = useState<PartyConfig>(PARTY_DEFAULTS);
  const [note, setNote] = useState<string>();
  const money = (value: Money) => formatMoney(value, { date: s.day });
  const tier = partyTier(game.sim);
  const risk = Math.round(partyRisk(game.sim, config) * 100);
  const cost = partyCost(game.sim, config);
  const update = (patch: Partial<PartyConfig>) => setConfig((current) => ({ ...current, ...patch }));
  if (youPageAccess(game.age).minor) return <p className="meta">Nights out are a grown-up part of life. Not yet.</p>;
  return (
    <>
      <Pills>
        <Pill label="Access" value={`Tier ${tier}/4`} tone={tier >= 3 ? 'good' : tier > 0 ? undefined : 'bad'} />
        <Pill label="Hosting" value={tier >= 3 ? 'Unlocked' : 'Locked'} tone={tier >= 3 ? 'good' : 'bad'} />
        <Pill label="Risk" value={`${risk}%`} tone={risk >= 35 ? 'bad' : risk >= 18 ? undefined : 'good'} />
      </Pills>
      <p className="meta">{partyAccess(game.sim)}</p>
      {note && <p className="shift-note">{note}</p>}
      <Group title="Attend an afterparty" meta="4 weeks" collapsible open>
        <p className="meta">Mansion, yacht or a private room with a guest list that mixes a minister, a striker and a man nobody introduces. Clout, leverage and a small chance a phone comes out.</p>
        <Action label="Go as a guest" hint="Costs four weeks of pay. Requires tier 1 and one party a month." onClick={() => { setNote(attendParty(game.sim)); onChange(); }} />
      </Group>
      <Group title="Host your own" meta={`${money(cost)} · ${risk}% risk`} collapsible open>
        <div className="dating-filters">
          <label>
            Guest list
            <select value={config.guestTier} onChange={(event) => update({ guestTier: event.target.value as PartyConfig['guestTier'] })}>
              <option value="mixed">{PARTY_GUEST_LABELS.mixed}</option>
              <option value="power">{PARTY_GUEST_LABELS.power}: politics and money</option>
              <option value="underworld">{PARTY_GUEST_LABELS.underworld}</option>
            </select>
          </label>
          <label>
            Security
            <select value={config.security} onChange={(event) => update({ security: event.target.value as PartyConfig['security'] })}>
              <option value="nda">{PARTY_SECURITY_LABELS.nda}</option>
              <option value="phones">{PARTY_SECURITY_LABELS.phones}</option>
              <option value="none">{PARTY_SECURITY_LABELS.none}</option>
            </select>
          </label>
          <label>
            Vibe
            <select value={config.vibe} onChange={(event) => update({ vibe: event.target.value as PartyConfig['vibe'] })}>
              <option value="networking">{PARTY_VIBE_LABELS.networking}</option>
              <option value="wild">{PARTY_VIBE_LABELS.wild}</option>
              <option value="charity">{PARTY_VIBE_LABELS.charity}</option>
            </select>
          </label>
          <label>
            Wildness
            <select value={config.wildness} onChange={(event) => update({ wildness: Number(event.target.value) as PartyConfig['wildness'] })}>
              <option value={1}>1 — restrained</option>
              <option value={2}>2 — talked about</option>
              <option value={3}>3 — never spoken of</option>
            </select>
          </label>
        </div>
        <p className="meta">The room is yours: {PARTY_GUEST_LABELS[config.guestTier]}, {PARTY_VIBE_LABELS[config.vibe]}, wildness {config.wildness}. Every extra degree buys more leverage and more ways for the night to follow you home.</p>
        <Action
          label={tier >= 3 ? `Host (${money(cost)})` : 'Hosting locked'}
          hint={tier >= 3 ? `Risk: ${risk}%. Leaks, raids, lawsuits, RICO.` : 'Needs party tier 3: serious money, fame, office or criminal rank.'}
          onClick={() => { setNote(hostParty(game.sim, config)); onChange(); }}
        />
      </Group>
      <Group title="Recently" meta={`${recentParties(game.sim).length} nights`} collapsible open>
        {recentParties(game.sim).length === 0 ? <p className="meta">No parties yet.</p> : (
          <ul className="desk-list">
            {recentParties(game.sim).map((party, index) => (
              <li key={`${party.day}-${index}`}>
                <strong>{party.headline}</strong>
                <span className="meta"> · {party.guests} guests · {PARTY_OUTCOME_LABELS[party.outcome]}</span>
              </li>
            ))}
          </ul>
        )}
      </Group>
    </>
  );
}

function Travel({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [note, setNote] = useState<string>();
  const current = hubOf(game.sim);
  const travel = travelState(game.sim);
  const money = (value: Money) => formatMoney(value, { date: s.day });
  const move = (hub: HubId) => {
    setNote(relocate(game.sim, hub));
    onChange();
  };
  return (
    <>
      <Pills>
        <Pill label="Based" value={current.label} tone="accent" />
        <Pill label="Tax break" value={`${(taxBreakBp(game.sim) / 100).toFixed(0)}%`} />
        <Pill label="Extradition" value={current.extradition} tone={current.extradition === 'none' ? 'good' : undefined} />
        <Pill label="Moves" value={String(travel.moves)} />
      </Pills>
      <p className="meta">{jurisdictionNote(game.sim)}</p>
      {note && <p className="shift-note">{note}</p>}
      <Group title="Bases" meta={`Move: ${money(moveCost(game.sim))}`} collapsible open>
        <p className="meta">London and New York are full cities. Dubai, Marbella and the bolt-hole are bases: they change the tax, the police and who can reach you.</p>
        <div className="property-buy">
          {hubList().map((hub) => {
            const blocker = relocationBlocker(game.sim, hub.id);
            return (
              <div className="property-card" key={hub.id}>
                <strong>{hub.label}</strong>
                <p className="meta">{hub.hint}</p>
                <OutcomeTags tags={HUB_PERKS[hub.id]} />
                <p className="meta">Tax break {Math.max(0, 4000 - hub.taxBp) / 100}% · {hub.extradition} extradition · {hub.minWeeks} weeks minimum</p>
                <button data-nav type="button" className="opening-apply" disabled={Boolean(blocker)} onClick={() => move(hub.id)}>
                  {hub.id === travel.hub ? 'Current base' : blocker ? 'Locked' : 'Move here'}
                </button>
                {blocker && <p className="meta bad">{blocker}</p>}
              </div>
            );
          })}
        </div>
      </Group>
    </>
  );
}

/** Exile moved to the Crime screen (B-LP-05): it belongs with heat, not holidays. */
export function Exile({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const travel = travelState(game.sim);
  if (youPageAccess(game.age).minor) return <p className="meta">Exile belongs to grown-up trouble. Not yet.</p>;
  return (
    <>
      {note && <p className="shift-note">{note}</p>}
      <Group title="Exile" meta={travel.exile ? 'In exile' : 'Not in exile'} collapsible open>
        <p className="meta">A one-way move that ignores a felony record. Heat falls because nobody can reach you — not because anybody stopped looking.</p>
        <div className="parenting-actions">
          {(['dubai', 'marbella', 'safe_haven'] as const).map((hub) => (
            <button key={hub} data-nav type="button" className="link" onClick={() => { setNote(fleeAbroad(game.sim, hub)); onChange(); }}>
              Flee to {HUBS[hub].label}
            </button>
          ))}
          <button data-nav type="button" className="link" disabled={!travel.exile} onClick={() => { setNote(returnHome(game.sim)); onChange(); }}>
            Fly home
          </button>
        </div>
      </Group>
    </>
  );
}
