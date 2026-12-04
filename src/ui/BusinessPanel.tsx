/**
 * Business tab: your companies, buying in (franchise, acquisition, venture), public markets and the portfolio.
 * Every action shows its price and, when it can't be taken, why (age, cash). Errors from the business ledger are
 * shown inline rather than in a blocking alert, so a gamepad player never gets stuck on a browser dialog.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { add, formatMoney, multiply, zero, type Money } from '../engine/money';
import { appointExecutive, buyMarketAsset, buyPosition, businessExit, buyoutListing, BUYOUT_BOARD, chooseStaffAgreement, chooseSupplierStrategy, foundBusiness, injectCapital, investPrivateVenture, issueDebt, linkCrimeFront, publicAssets, quarterlyAction, scaleBusiness, scaleBusinessToFranchise, sellPosition, sweepDividend, tuneOperations, VENTURE_BOARD } from '../world/business';
import type { BusinessCompany } from '../engine/state';
import type { BridgeSpec } from '../engine/bridges';
import { Action, ButtonRow, Facts, Field, Group, LockNote, PanelHead, Pill, Pills, adultReason, cashOf, fundsReason } from './kit';

export type MarketTarget = { kind: 'company' | 'asset'; id: string };

const SECTORS: BusinessCompany['sector'][] = ['hospitality', 'retail', 'franchise', 'media', 'tech', 'logistics', 'finance', 'property'];

/** Franchise fee in weeks of average earnings and royalty — mirrors the specs in world/business.ts (display only). */
const FRANCHISES = [
  { id: 'coffee', label: 'High-street coffee', weeks: 30, royalty: 0.06 },
  { id: 'convenience', label: 'Neighbourhood convenience', weeks: 38, royalty: 0.05 },
  { id: 'gym', label: 'Local fitness', weeks: 48, royalty: 0.08 },
  { id: 'parcel', label: 'Parcel hub', weeks: 34, royalty: 0.04 },
] as const;

type BuyTab = 'franchise' | 'acquire' | 'venture';

export function BusinessPanel({ game, onChange, onMarket, onAutoMarket, onBridge, onAutoBridge }: { game: Game; onChange: () => void; onMarket: (target: MarketTarget) => void; onAutoMarket: (target: MarketTarget) => void; onBridge: (spec: BridgeSpec) => void; onAutoBridge: (spec: BridgeSpec) => void }) {
  const [name, setName] = useState('');
  const [sector, setSector] = useState<BusinessCompany['sector']>('retail');
  const [buyTab, setBuyTab] = useState<BuyTab>('franchise');
  const [note, setNote] = useState<string>();
  const s = game.state;
  const book = s.business ?? { companies: [], positions: [], marketAssets: [] };
  const awe = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
  const personalCapital = multiply(awe, 52);
  const marketStake = multiply(awe, 13);
  const assets = publicAssets(game.sim);
  const currency = s.player.money.currency;
  const local = (m: Money): Money => (m.currency === currency ? m : game.sim.economy.convert(m, currency, s.day));
  const portfolio = book.positions.reduce((sum, p) => add(sum, local(p.currentValue)), zero(currency));
  const owned = book.companies.filter((c) => c.playerManaged && c.status !== 'exited');
  const passive = book.companies.filter((c) => !c.playerManaged && c.equityPct > 0);
  const age = adultReason(game, 18, 'Running a business');
  const blocked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const lock = age ?? blocked;

  /** Run a ledger action; show its error inline instead of throwing. */
  const run = (fn: () => unknown, done?: string) => {
    try {
      fn();
      setNote(done);
      onChange();
    } catch (err) {
      setNote((err as Error).message);
    }
  };

  return (
    <div className="business-panel">
      <PanelHead kicker="Business" title="Markets & Ventures">
        <Pills>
          <Pill label="Cash" value={cashOf(game, s.player.money)} tone="good" />
          <Pill label="Portfolio" value={cashOf(game, portfolio)} />
          <Pill label="Companies" value={owned.length} />
          <Pill label="Holdings" value={book.positions.length} />
        </Pills>
      </PanelHead>
      {note && <p className="shift-note">{note}</p>}
      {age && (
        <LockNote title="Not yet">
          {age} You can follow the markets below; buying, founding and investing open when you come of age.
        </LockNote>
      )}

      {owned.map((c, i) => (
        <CompanyCard key={c.id} open={i === 0} game={game} c={c} lock={lock} marketStake={marketStake} run={run} onMarket={onMarket} onAutoMarket={onAutoMarket} onBridge={onBridge} onAutoBridge={onAutoBridge} />
      ))}

      {!age && (
        <Group title="Start a business" meta={`Costs ${cashOf(game, personalCapital)}`} collapsible open={owned.length === 0}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(() => {
                foundBusiness(game.sim, name, sector, personalCapital);
                setName('');
              }, 'Company registered.');
            }}
          >
            <div className="fields">
              <Field label="Company name">
                <input data-nav value={name} onChange={(e) => setName(e.target.value)} placeholder="A local venture" maxLength={48} />
              </Field>
              <Field label="Sector">
                <select data-nav value={sector} onChange={(e) => setSector(e.target.value as BusinessCompany['sector'])}>
                  {SECTORS.map((x) => (
                    <option key={x} value={x}>
                      {x[0]!.toUpperCase() + x.slice(1)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Action primary label="Found the company" hint="One year of average earnings goes in as starting capital." reason={blocked ?? fundsReason(game, personalCapital)} submit />
          </form>
        </Group>
      )}

      {!age && (
        <Group title="Buy in" meta="Franchise · acquisition · venture">
          <div className="segmented-tabs" role="tablist">
            {(['franchise', 'acquire', 'venture'] as const).map((t) => (
              <button key={t} data-nav type="button" role="tab" aria-selected={buyTab === t} className={buyTab === t ? 'active' : ''} onClick={() => setBuyTab(t)}>
                {t === 'franchise' ? 'Franchise' : t === 'acquire' ? 'Acquisition' : 'Venture'}
              </button>
            ))}
          </div>
          {buyTab === 'franchise' && (
            <>
              <p className="note">A branded unit with a set fee and a royalty on revenue.</p>
              {FRANCHISES.map((f) => {
                const cost = multiply(awe, f.weeks);
                const why = blocked ?? fundsReason(game, cost);
                return (
                  <div className="listing" key={f.id}>
                    <span className="listing-name">{f.label}</span>
                    <span className="listing-price">{cashOf(game, cost)}</span>
                    <span className="meta">Royalty {Math.round(f.royalty * 100)}% of revenue{why ? ` · ${why}` : ''}</span>
                    <ButtonRow>
                      <button data-nav type="button" disabled={Boolean(why)} onClick={() => run(() => scaleBusinessToFranchise(game.sim, f.id), 'Franchise agreement signed.')}>
                        Buy franchise
                      </button>
                    </ButtonRow>
                  </div>
                );
              })}
            </>
          )}
          {buyTab === 'acquire' && (
            <>
              <p className="note">Local businesses for sale. Negotiate on the terminal to move the price.</p>
              {BUYOUT_BOARD.map((l) => {
                const cost = multiply(awe, l.weeks);
                const why = blocked ?? fundsReason(game, cost);
                return (
                  <div className="listing" key={l.id}>
                    <span className="listing-name">{l.name}</span>
                    <span className="listing-price">{cashOf(game, cost)}</span>
                    <span className="meta">
                      {l.sector} · {l.units} unit{l.units === 1 ? '' : 's'} · {l.staff} staff · reputation {l.reputation}
                      {why ? ` · ${why}` : ''}
                    </span>
                    <ButtonRow>
                      <button data-nav type="button" disabled={Boolean(why)} onClick={() => run(() => buyoutListing(game.sim, l.id), 'Acquisition complete.')}>
                        Pay asking
                      </button>
                      <button data-nav type="button" className="btn-play" disabled={Boolean(blocked)} onClick={() => onBridge({ kind: 'buyout', listingId: l.id })}>
                        Negotiate
                      </button>
                    </ButtonRow>
                  </div>
                );
              })}
            </>
          )}
          {buyTab === 'venture' && (
            <>
              <p className="note">Private rounds. Pitch on the terminal for a bigger stake, or take a fixed 5%.</p>
              {VENTURE_BOARD.map((l) => {
                const valuation = multiply(game.sim.economy.averageWeeklyEarnings(l.city === 'new_york' ? 'US' : 'UK', s.day), l.weeks);
                const cost = multiply(valuation, 0.05);
                const why = blocked ?? fundsReason(game, cost);
                return (
                  <div className="listing" key={l.id}>
                    <span className="listing-name">{l.name}</span>
                    <span className="listing-price">{cashOf(game, local(valuation))}</span>
                    <span className="meta">
                      {l.sector} · {l.city === 'london' ? 'London' : 'New York'} · 5% costs {cashOf(game, local(cost))}
                      {why ? ` · ${why}` : ''}
                    </span>
                    <ButtonRow>
                      <button data-nav type="button" disabled={Boolean(why)} onClick={() => run(() => investPrivateVenture(game.sim, l.id, 5), 'Stake recorded.')}>
                        Take 5%
                      </button>
                      <button data-nav type="button" className="btn-play" disabled={Boolean(blocked)} onClick={() => onBridge({ kind: 'venture', listingId: l.id })}>
                        Pitch
                      </button>
                    </ButtonRow>
                  </div>
                );
              })}
            </>
          )}
        </Group>
      )}

      <Group title="Public markets" meta={`${assets.length} quotes`} collapsible open={!age}>
        {assets.map((asset) => {
          const why = lock ?? fundsReason(game, marketStake);
          return (
            <div className="listing" key={asset.id}>
              <span className="listing-name">
                {asset.ticker} <span className="meta">{asset.name}</span>
              </span>
              <span className="listing-price">{cashOf(game, local(asset.price))}</span>
              <span className="meta">
                Volatility {Math.round(asset.volatility * 100)}%{asset.sector === 'memecoin' ? ' · speculative' : ''}
              </span>
              {!age && (
                <ButtonRow>
                  <button data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => run(() => buyMarketAsset(game.sim, asset.id, marketStake), 'Position opened.')}>
                    Buy {cashOf(game, marketStake)}
                  </button>
                  <button data-nav type="button" className="btn-play" disabled={Boolean(lock)} onClick={() => onMarket({ kind: 'asset', id: asset.id })}>
                    Trade on terminal
                  </button>
                  <button data-nav type="button" disabled={Boolean(lock)} onClick={() => onAutoMarket({ kind: 'asset', id: asset.id })}>
                    Quick session
                  </button>
                </ButtonRow>
              )}
            </div>
          );
        })}
      </Group>

      <Group title="Portfolio" meta={book.positions.length ? cashOf(game, portfolio) : 'Empty'} collapsible open={book.positions.length > 0}>
        {book.positions.length === 0 && <p className="meta">No positions yet. Buy a broad-market fund, sector shares, a private stake or a speculative token.</p>}
        {book.positions.map((p) => {
          const company = book.companies.find((c) => c.id === p.companyId);
          const asset = assets.find((a) => a.id === p.assetId);
          const gain = local(p.currentValue).units - local(p.invested).units;
          return (
            <div className="listing" key={p.id}>
              <span className="listing-name">
                {company?.ticker ?? asset?.ticker ?? company?.name ?? p.companyId} <span className="meta">{p.kind.replace(/_/g, ' ')}</span>
              </span>
              <span className="listing-price">{cashOf(game, local(p.currentValue))}</span>
              <span className="meta">
                Cost {cashOf(game, local(p.invested))} · {gain >= 0n ? 'up' : 'down'} {cashOf(game, { currency, units: gain >= 0n ? gain : -gain })}
                {p.equityPct ? ` · ${p.equityPct.toFixed(1)}% stake` : ''}
              </span>
              <ButtonRow>
                <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => run(() => sellPosition(game.sim, p.id), 'Holding sold.')}>
                  Sell
                </button>
              </ButtonRow>
            </div>
          );
        })}
      </Group>

      {passive.length > 0 && (
        <Group title="Private stakes" meta={`${passive.length}`} collapsible>
          {passive.map((c) => (
            <div className="listing" key={c.id}>
              <span className="listing-name">{c.name}</span>
              <span className="listing-price">{cashOf(game, local(c.valuation))}</span>
              <span className="meta">Founder shares remaining: {c.equityPct.toFixed(1)}%</span>
            </div>
          ))}
        </Group>
      )}
    </div>
  );
}

function CompanyCard({ open, game, c, lock, marketStake, run, onMarket, onAutoMarket, onBridge, onAutoBridge }: { open: boolean; game: Game; c: BusinessCompany; lock?: string; marketStake: Money; run: (fn: () => unknown, done?: string) => void; onMarket: (t: MarketTarget) => void; onAutoMarket: (t: MarketTarget) => void; onBridge: (spec: BridgeSpec) => void; onAutoBridge: (spec: BridgeSpec) => void }) {
  const m = (x: Money) => formatMoney(x, { date: game.state.day });
  const target: MarketTarget = { kind: 'company', id: c.id };
  const off = Boolean(lock);
  const profit = c.quarterlyRevenue.units - c.quarterlyCosts.units;
  return (
    <Group title={c.name} meta={`${c.sector} · ${c.public ? `listed${c.ticker ? ` ${c.ticker}` : ''}` : 'private'}`} tone="active" collapsible open={open}>
      <Pills>
        <Pill label="Status" value={c.status} tone={c.status === 'operating' ? 'good' : c.status === 'distressed' ? 'bad' : 'neutral'} />
        <Pill label="Rep" value={Math.round(c.reputation)} tone={c.reputation >= 60 ? 'good' : c.reputation < 35 ? 'bad' : 'neutral'} />
        <Pill label="Heat" value={Math.round(c.auditHeat)} tone={c.auditHeat >= 60 ? 'bad' : c.auditHeat >= 35 ? 'warn' : 'neutral'} />
        <Pill label="Stake" value={`${c.equityPct.toFixed(1)}%`} tone="accent" />
      </Pills>
      <Facts
        rows={[
          ['Valuation', m(c.valuation)],
          ['Treasury', m(c.treasury)],
          ['Debt', m(c.debt)],
          ['Quarter profit', `${profit < 0n ? '−' : ''}${m({ currency: c.quarterlyRevenue.currency, units: profit < 0n ? -profit : profit })}`],
          ['Units · staff', `${c.units} · ${c.staff}`],
          ['Margin · morale', `${Math.round(c.marginBp / 100)}% · ${Math.round(c.staffMorale)}`],
          ...(c.public ? ([['Float · yield', `${c.publicFloatPct.toFixed(1)}% · ${(c.dividendYield * 100).toFixed(1)}%`]] as [string, string][]) : []),
        ]}
      />
      {lock && <p className="meta">{lock}</p>}
      <h4>Markets and the board</h4>
      <ButtonRow>
        <button data-nav type="button" className="btn-play" disabled={off} onClick={() => onBridge({ kind: 'market', target, deal: 'board' })}>
          Board meeting
        </button>
        {c.public ? (
          <button data-nav type="button" disabled={off} onClick={() => run(() => buyPosition(game.sim, c.id, 'public_stock', marketStake, 1), 'Shares bought.')}>
            Buy own shares
          </button>
        ) : (
          <button data-nav type="button" className="btn-play" disabled={off} onClick={() => onBridge({ kind: 'market', target, deal: 'ipo' })}>
            IPO roadshow
          </button>
        )}
        <button data-nav type="button" className="btn-play" disabled={off} onClick={() => onMarket(target)}>
          Treasury trading
        </button>
      </ButtonRow>
      <ButtonRow>
        <button data-nav type="button" disabled={off} onClick={() => onAutoBridge({ kind: 'market', target, deal: 'board' })}>
          Board on the papers
        </button>
        {!c.public && (
          <button data-nav type="button" disabled={off} onClick={() => onAutoBridge({ kind: 'market', target, deal: 'ipo' })}>
            IPO on the numbers
          </button>
        )}
        <button data-nav type="button" disabled={off} onClick={() => onAutoMarket(target)}>
          Quick trading session
        </button>
      </ButtonRow>
      <details className="sub-details">
        <summary data-nav>Operations and finance</summary>
        <h4>Operations</h4>
        <ButtonRow>
          <button data-nav type="button" disabled={off} onClick={() => run(() => tuneOperations(game.sim, c.id, { marginBp: c.marginBp + 200 }))}>Raise prices</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => tuneOperations(game.sim, c.id, { marketingBp: c.marketingBp + 150 }))}>Marketing push</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => scaleBusiness(game.sim, c.id, 1))}>Open a unit</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => tuneOperations(game.sim, c.id, { staff: c.staff + 2 }))}>Hire two staff</button>
        </ButtonRow>
        <h4>Quarterly decision</h4>
        <ButtonRow>
          <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'research'))}>Fund R&amp;D</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'marketing'))}>Brand campaign</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'cost_cuts'))}>Cut costs</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'layoffs'))}>Restructure</button>
        </ButtonRow>
        <div className="fields">
          <Field label="Supplier terms">
            <select data-nav disabled={off} value={c.supplierStrategy} onChange={(e) => run(() => chooseSupplierStrategy(game.sim, c.id, e.target.value as typeof c.supplierStrategy))}>
              <option value="local">Local supplier</option>
              <option value="resilient">Resilient supply</option>
              <option value="discount">Discount supply</option>
            </select>
          </Field>
          <Field label="Staff terms">
            <select data-nav disabled={off} value={c.staffAgreement} onChange={(e) => run(() => chooseStaffAgreement(game.sim, c.id, e.target.value as typeof c.staffAgreement))}>
              <option value="standard">Standard</option>
              <option value="union">Union agreement</option>
              <option value="lean">Lean staffing</option>
            </select>
          </Field>
        </div>
        <h4>Finance</h4>
        <ButtonRow>
          <button data-nav type="button" disabled={off} onClick={() => run(() => issueDebt(game.sim, c.id, marketStake))}>Borrow {m(marketStake)}</button>
          <button data-nav type="button" disabled={off || Boolean(fundsReason(game, marketStake))} title={fundsReason(game, marketStake)} onClick={() => run(() => injectCapital(game.sim, c.id, marketStake))}>Inject {m(marketStake)}</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => sweepDividend(game.sim, c.id, multiply(c.treasury, 0.1)))}>Pay 10% dividend</button>
          {c.executives.length < 3 && (c.units >= 3 || c.public) && (
            <button data-nav type="button" disabled={off} onClick={() => run(() => appointExecutive(game.sim, c.id, 'Operations director'))}>Appoint executive</button>
          )}
          {game.state.player.paths.crime.active && (
            <button data-nav type="button" disabled={off} onClick={() => run(() => linkCrimeFront(game.sim, c.id))}>Use as a cash front</button>
          )}
          <button data-nav type="button" disabled={off} onClick={() => run(() => businessExit(game.sim, c.id), 'Stake sold.')}>Sell founder stake</button>
        </ButtonRow>
      </details>
      {c.executives.length > 0 && (
        <>
          <h4>Boardroom</h4>
          <ul className="path-facts">
            {c.executives.map((x) => {
              const n = game.state.npcs[x.npcId];
              return (
                <li key={x.npcId}>
                  {n ? `${n.firstName} ${n.surname}` : 'Director'}, {x.title.toLowerCase()} · competence {x.competence} · loyalty {x.loyalty}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Group>
  );
}
