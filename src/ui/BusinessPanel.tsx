/**
 * Business tab: four clean sub-tabs — My Businesses, Deals, Stocks and My Bag.
 *
 * My Businesses: simple levers (prices, staff and pay, growth and ads, cash out vs reinvest) with a live read on
 * expected monthly profit, owner stress and risk, plus the boss calls that actually need a decision.
 * Deals: three cards side by side (start a business, buy a franchise, buy a company or back a pitch) with the cost,
 * expected monthly profit, demand, borrowing effect and risk in everyday words.
 * Stocks: street buzz and news above a chart, a Steady / Hot / Wild tag, buy and sell, and a capped-risk bet.
 * My Bag: net worth (cash + stocks + bets + businesses), every holding with profit or loss in £ and %, and quick
 * actions. Studio and release tools live on the Career tab, not here.
 */
import { useEffect, useState } from 'react';
import type { Game } from '../engine/game';
import { add, formatMoney, multiply, zero, type Money } from '../engine/money';
import { formatDate } from '../engine/calendar';
import { appointExecutive, buyMarketAsset, buyPosition, businessExit, buyoutListing, BUYOUT_BOARD, chooseStaffAgreement, chooseSupplierStrategy, closeOption, estimateOptionPremium, foundBusiness, injectCapital, investPrivateVenture, ipo, issueDebt, linkCrimeFront, openOption, optionPayoutAtPrice, publicAssets, quarterlyAction, repayDebt, scaleBusiness, scaleBusinessToFranchise, sellPosition, sweepDividend, tuneOperations, VENTURE_BOARD } from '../world/business';
import type { BusinessCompany, MarketAsset, OptionContract, PortfolioPosition } from '../engine/state';
import { Action, ButtonRow, Facts, Field, Group, LockNote, PanelHead, Pill, Pills, adultReason, cashOf, fundsReason } from './kit';

const SECTORS: BusinessCompany['sector'][] = ['hospitality', 'retail', 'franchise', 'media', 'tech', 'logistics', 'finance', 'property'];
const SECTOR_LABELS: Record<BusinessCompany['sector'], string> = {
  hospitality: 'Food and drink', retail: 'Shops', franchise: 'Franchise', media: 'Media', tech: 'Tech', logistics: 'Deliveries', finance: 'Finance', property: 'Property',
};

/** Mirrors the per-sector revenue multiplier in world/business.ts (display estimates only). */
const SECTOR_YIELD: Record<BusinessCompany['sector'], number> = { hospitality: 0.85, retail: 0.75, franchise: 0.9, media: 0.5, tech: 0.55, logistics: 0.8, finance: 0.65, property: 0.7 };

/** Franchise fee in weeks of average earnings and royalty — mirrors the specs in world/business.ts (display only). */
const FRANCHISES = [
  { id: 'coffee', label: 'High-street coffee', weeks: 30, royalty: 0.06 },
  { id: 'convenience', label: 'Neighbourhood convenience', weeks: 38, royalty: 0.05 },
  { id: 'gym', label: 'Local fitness', weeks: 48, royalty: 0.08 },
  { id: 'parcel', label: 'Parcel hub', weeks: 34, royalty: 0.04 },
] as const;

type BusinessTab = 'businesses' | 'deals' | 'stocks' | 'bag';
type OrderPreset = '100' | '1000' | '10000' | 'max' | 'custom';

function majorAmount(value: string, currency: Money['currency']): Money {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) return zero(currency);
  return { currency, units: BigInt(Math.round(amount * (currency === 'GBP' ? 4800 : 100))) };
}

/** Rough monthly trading profit from the same inputs the ledger uses. Labelled as an estimate in the UI. */
function estimateMonthly(game: Game, spec: { sector: BusinessCompany['sector']; units: number; staff: number; weeklyWage?: Money; marginBp?: number; marketingBp?: number; morale?: number; debt?: Money }): Money {
  const s = game.state;
  const awe = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
  const margin = spec.marginBp ?? 2800;
  const marketing = spec.marketingBp ?? 500;
  const morale = spec.morale ?? 60;
  const revenue = multiply(awe, 4 * Math.max(1, spec.units) * SECTOR_YIELD[spec.sector] * (margin / 2800) * (1 + marketing / 25000) * (0.85 + morale / 400));
  const wage = multiply(spec.weeklyWage ?? awe, spec.staff * 4);
  const supplier = multiply(revenue, 0.03);
  const interest = multiply(spec.debt ?? zero(awe.currency), 0.005);
  const profit = revenue.units - wage.units - supplier.units - interest.units;
  return { currency: awe.currency, units: profit };
}

function riskWord(company: BusinessCompany): { label: string; tone: 'good' | 'warn' | 'bad' } {
  const leveraged = company.valuation.units > 0n ? Number(company.debt.units) / Number(company.valuation.units) : 0;
  if (company.status === 'distressed' || leveraged > 0.6 || company.auditHeat >= 70) return { label: 'High risk', tone: 'bad' };
  if (leveraged > 0.2 || company.staffMorale < 45 || company.auditHeat >= 45) return { label: 'Some risk', tone: 'warn' };
  return { label: 'Steady', tone: 'good' };
}

function hypeWord(asset: MarketAsset): { label: string; tone: 'good' | 'warn' | 'bad' } {
  return asset.volatility >= 0.4 ? { label: 'Wild', tone: 'bad' } : asset.volatility >= 0.15 ? { label: 'Hot', tone: 'warn' } : { label: 'Steady', tone: 'good' };
}

export function BusinessPanel({ game, wide, onToggleWide, onExitWorkspace, onAdvance, onChange }: { game: Game; wide: boolean; onToggleWide: () => void; onExitWorkspace: () => void; onAdvance: (mode: 'month' | 'year') => void; onChange: () => void }) {
  const [name, setName] = useState('');
  const [sector, setSector] = useState<BusinessCompany['sector']>('retail');
  const [view, setView] = useState<BusinessTab>('businesses');
  const [note, setNote] = useState<string>();
  const [orderPreset, setOrderPreset] = useState<OrderPreset>('max');
  const [customOrder, setCustomOrder] = useState('');
  const [selectedAssetId, setSelectedAssetId] = useState('uk_broad_market');
  const [optionSide, setOptionSide] = useState<'call' | 'put'>('call');
  const [strikePercent, setStrikePercent] = useState(100);
  const [expiryMonths, setExpiryMonths] = useState(6);
  const [contractCount, setContractCount] = useState(1);
  const [buyoutDiscount, setBuyoutDiscount] = useState(5);
  const [ventureStake, setVentureStake] = useState(5);
  const s = game.state;
  const book = s.business ?? { companies: [], positions: [], marketAssets: [] };
  const currency = s.player.money.currency;
  const awe = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
  const personalCapital = multiply(awe, 52);
  const availableCash = s.player.money.units > 0n ? s.player.money : zero(currency);
  const marketStake = orderPreset === 'custom'
    ? (customOrder ? majorAmount(customOrder, currency) : zero(currency))
    : orderPreset === 'max' ? availableCash : majorAmount(orderPreset, currency);
  const assets = publicAssets(game.sim);
  const selectedAsset = assets.find((asset) => asset.id === selectedAssetId) ?? assets[0]!;
  const optionStrike = multiply(selectedAsset.price, strikePercent / 100);
  const optionPremium = estimateOptionPremium(selectedAsset, contractCount, expiryMonths);
  const optionScenario = multiply(selectedAsset.price, optionSide === 'call' ? 1.2 : 0.8);
  const optionScenarioPayout = optionPayoutAtPrice(optionSide, optionStrike, contractCount, optionScenario);
  const local = (m: Money): Money => (m.currency === currency ? m : game.sim.economy.convert(m, currency, s.day));
  const options = (book.optionContracts ?? []).filter((option) => option.status === 'open');
  const stockValue = book.positions.reduce((sum, position) => add(sum, local(position.currentValue)), zero(currency));
  const betValue = options.reduce((sum, option) => add(sum, local(option.currentValue)), zero(currency));
  const owned = book.companies.filter((c) => c.playerManaged && c.status !== 'exited');
  const passive = book.companies.filter((c) => !c.playerManaged && c.equityPct > 0);
  const businessValue = owned.reduce((sum, company) => add(sum, local(multiply(company.valuation, company.equityPct / 100))), zero(currency));
  const netWorth = add(add(add(s.player.money, stockValue), betValue), businessValue);
  const age = adultReason(game, 18, 'Running a business');
  const blocked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const lock = age ?? blocked;
  const selectedHype = hypeWord(selectedAsset);
  const selectedLots = book.positions.filter((position) => position.assetId === selectedAsset.id);
  const headline = s.headlines?.at(-1);
  const signed = (m: Money) => `${m.units < 0n ? '−' : ''}${cashOf(game, { currency: m.currency, units: m.units < 0n ? -m.units : m.units })}`;

  /** Run a ledger action; show its error inline instead of throwing. */
  const run = (fn: () => unknown, done?: string) => {
    try {
      const before = s.player.money;
      fn();
      const change = s.player.money.units - before.units;
      const movement = change === 0n ? 'Personal cash unchanged.' : `Personal cash ${change > 0n ? '+' : '−'}${cashOf(game, { currency: before.currency, units: change > 0n ? change : -change })}.`;
      setNote(`${done ?? 'Decision recorded.'} ${movement}`);
      onChange();
    } catch (err) {
      setNote((err as Error).message);
    }
  };

  return (
    <div className="business-panel">
      <div className="business-toolbar">
        <div className="business-toolbar-status">
          <span className="market-regime-badge">Trading date · {formatDate(s.day, s.region)}</span>
          <span className="meta">Available cash {cashOf(game, s.player.money)}</span>
        </div>
        <div className="business-toolbar-actions">
          {wide && <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => onAdvance('month')}>Advance a month</button>}
          {wide && <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => onAdvance('year')}>Advance a year</button>}
          {wide && <button data-nav type="button" onClick={onExitWorkspace}>Return to life view</button>}
          {!wide && <button data-nav type="button" className="btn-play" aria-pressed={false} onClick={onToggleWide}>Expand workspace</button>}
        </div>
      </div>
      <PanelHead kicker="Business" title="Money in motion">
        <Pills>
          <Pill label="Cash" value={cashOf(game, s.player.money)} tone="good" />
          <Pill label="Net worth" value={cashOf(game, netWorth)} />
          <Pill label="Businesses" value={owned.length} />
          <Pill label="Investments" value={book.positions.length + options.length} />
        </Pills>
      </PanelHead>
      {note && <p className="shift-note business-feedback" role="status" aria-live="polite">{note}</p>}
      <div className="business-tabs" role="tablist" aria-label="Business workspace">
        {([['businesses', 'My Businesses'], ['deals', 'Deals'], ['stocks', 'Stocks'], ['bag', 'My Bag']] as const).map(([id, label]) => (
          <button key={id} data-nav type="button" role="tab" aria-selected={view === id} className={view === id ? 'active' : ''} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>
      {age && (
        <LockNote title="Not yet">
          {age} You can look around now. Starting or buying a business and trading open when you are 18.
        </LockNote>
      )}

      {view === 'businesses' && (
        <section className="business-view">
          <div className="business-view-heading">
            <div>
              <h3>Your businesses</h3>
              <p className="meta">Set prices, pay people, buy attention, and decide whether to take money out or put it back in.</p>
            </div>
            <span className="market-regime-badge">{owned.length} owned · {cashOf(game, businessValue)} value</span>
          </div>
          {owned.length === 0 ? (
            <Group title="No business yet" meta="Start with a small idea">
              <p className="meta">A shop, a local service, a studio, a delivery round. You can start one from Deals with one year of average pay.</p>
              <ButtonRow><button data-nav type="button" onClick={() => setView('deals')}>See the deals</button></ButtonRow>
            </Group>
          ) : (
            owned.map((c, i) => <CompanyCard key={c.id} open={i === 0} game={game} c={c} lock={lock} marketStake={marketStake} run={run} />)
          )}
          <BossCalls game={game} owned={owned} lock={lock} marketStake={marketStake} run={run} />
          {passive.length > 0 && (
            <Group title="Shares you own but do not run" meta={`${passive.length}`} collapsible>
              {passive.map((c) => (
                <div className="listing" key={c.id}>
                  <span className="listing-name">{c.name}</span>
                  <span className="listing-price">{cashOf(game, local(c.valuation))}</span>
                  <span className="meta">Your share: {c.equityPct.toFixed(1)}%</span>
                </div>
              ))}
            </Group>
          )}
        </section>
      )}

      {view === 'deals' && (
        <section className="business-view">
          <div className="business-view-heading">
            <div>
              <h3>Pick your next move</h3>
              <p className="meta">Each deal uses your cash. Staff, demand, bills and competition decide what comes back.</p>
            </div>
          </div>
          <div className="deal-cards">
            <article className="deal-card">
              <span className="panel-kicker">Deal 1</span>
              <h3>Start a Business</h3>
              <p>Name it and choose the trade. Your first year of average pay becomes the opening cash pot.</p>
              <p className="deal-cost">Cost to start <strong>{cashOf(game, personalCapital)}</strong></p>
              <ul className="deal-facts">
                <li>Expected profit: about {signed(local(estimateMonthly(game, { sector, units: 1, staff: 0 })))} a month once trading</li>
                <li>Demand: depends on the sector and the neighbourhood</li>
                <li>Loans: none at the start; you can borrow later</li>
                <li>Risk: you can lose the capital you put in</li>
              </ul>
              {!age ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(() => {
                      foundBusiness(game.sim, name, sector, personalCapital);
                      setName('');
                      setView('businesses');
                    }, 'Your business is open.');
                  }}
                >
                  <div className="fields">
                    <Field label="Business name"><input data-nav value={name} onChange={(e) => setName(e.target.value)} placeholder="A local venture" maxLength={48} /></Field>
                    <Field label="What kind"><select data-nav value={sector} onChange={(e) => setSector(e.target.value as BusinessCompany['sector'])}>{SECTORS.map((x) => <option key={x} value={x}>{SECTOR_LABELS[x]}</option>)}</select></Field>
                  </div>
                  <Action primary label="Open it" hint="You own the company. Monthly income rises and falls with demand, prices and costs." reason={blocked ?? fundsReason(game, personalCapital)} submit />
                </form>
              ) : <p className="meta">This opens at 18.</p>}
            </article>

            <article className="deal-card">
              <span className="panel-kicker">Deal 2</span>
              <h3>Buy a Franchise</h3>
              <p>A known name and a ready-made setup. Pay up front, then share some sales with the brand owner.</p>
              {FRANCHISES.map((f) => {
                const cost = multiply(awe, f.weeks);
                const why = lock ?? fundsReason(game, cost);
                const profit = estimateMonthly(game, { sector: 'franchise', units: 1, staff: 0, marginBp: 2800 * (1 - f.royalty) });
                return (
                  <div className="deal-choice" key={f.id}>
                    <strong>{f.label}</strong>
                    <span>Buy-in {cashOf(game, cost)} · about {signed(local(profit))} a month · royalty {Math.round(f.royalty * 100)}% of sales</span>
                    <span className="meta">Steady demand; the brand takes a cut of everything you sell.</span>
                    <button data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => run(() => { scaleBusinessToFranchise(game.sim, f.id); setView('businesses'); }, `${f.label} franchise opened.`)}>Buy this</button>
                  </div>
                );
              })}
            </article>

            <article className="deal-card">
              <span className="panel-kicker">Deal 3</span>
              <h3>Buy a company or back a team</h3>
              <p>Take over a small local company, or back a new team for a share of it.</p>
              <details className="sub-details">
                <summary data-nav>Offer {100 - buyoutDiscount}% of asking</summary>
                <label className="plan-slider">Offer cut <strong>{buyoutDiscount}%</strong>
                  <input data-nav type="range" min="0" max="10" step="1" value={buyoutDiscount} onChange={(e) => setBuyoutDiscount(Number(e.target.value))} />
                </label>
              </details>
              {BUYOUT_BOARD.map((l) => {
                const ask = multiply(awe, l.weeks);
                const offer = multiply(ask, 1 - buyoutDiscount / 100);
                const why = lock ?? fundsReason(game, offer);
                const profit = estimateMonthly(game, { sector: l.sector, units: l.units, staff: l.staff, weeklyWage: multiply(awe, 0.55), marginBp: 2800 });
                return (
                  <div className="deal-choice" key={l.id}>
                    <strong>{l.name}</strong>
                    <span>{l.units} site{l.units === 1 ? '' : 's'} · {l.staff} staff · {SECTOR_LABELS[l.sector]} · asking {cashOf(game, ask)}</span>
                    <span className="meta">About {signed(local(profit))} a month · reputation {l.reputation} · you take on its staff and bills, not its debts.</span>
                    <button data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => run(() => { buyoutListing(game.sim, l.id, 1 - buyoutDiscount / 100); setView('businesses'); }, `Company bought for ${cashOf(game, offer)}.`)}>Offer {cashOf(game, offer)}</button>
                  </div>
                );
              })}
              <details className="sub-details">
                <summary data-nav>Your share in a pitch: {ventureStake}%</summary>
                <label className="plan-slider">Your share <strong>{ventureStake}%</strong>
                  <input data-nav type="range" min="1" max="20" step="1" value={ventureStake} onChange={(e) => setVentureStake(Number(e.target.value))} />
                </label>
              </details>
              {VENTURE_BOARD.map((l) => {
                const value = multiply(game.sim.economy.averageWeeklyEarnings(l.city === 'new_york' ? 'US' : 'UK', s.day), l.weeks);
                const cost = local(multiply(value, ventureStake / 100));
                const why = lock ?? fundsReason(game, cost);
                return (
                  <div className="deal-choice" key={l.id}>
                    <strong>{l.name}</strong>
                    <span>{SECTOR_LABELS[l.sector]} · {l.city === 'london' ? 'London' : 'New York'} · whole company worth about {cashOf(game, local(value))}</span>
                    <span className="meta">No profit yet: valued on growth, and the shares are hard to sell.</span>
                    <button data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => run(() => investPrivateVenture(game.sim, l.id, ventureStake), `${ventureStake}% share bought.`)}>Buy {ventureStake}% · {cashOf(game, cost)}</button>
                  </div>
                );
              })}
            </article>
          </div>
        </section>
      )}

      {view === 'stocks' && (
        <section className="business-view stock-view">
          <div className="business-view-heading">
            <div>
              <h3>Stocks and high-risk bets</h3>
              <p className="meta">Prices move with the market and the world around it. You can lose money.</p>
            </div>
            <span className={`market-regime-badge ${selectedHype.tone === 'bad' ? 'risk-high' : selectedHype.tone === 'warn' ? 'risk-mid' : 'risk-low'}`}>{selectedHype.label}</span>
          </div>
          <div className="street-buzz">
            <span className="panel-kicker">Street Buzz / News</span>
            <strong>{headline?.title ?? 'No big market story right now'}</strong>
            <p>{headline?.text ?? 'Prices still move with sector mood and the wider economy. No headline means no fresh push.'}</p>
          </div>
          <Group title="Pick a stock" meta={`${assets.length} choices`}>
            <div className="order-ticket">
              <div>
                <strong>How much to invest</strong>
                <p className="meta">Pick an amount. No borrowing, no margin calls.</p>
              </div>
              <div className="order-presets" role="group" aria-label="Amount to invest">
                {([['100', `${currency === 'GBP' ? '£' : '$'}100`], ['1000', `${currency === 'GBP' ? '£' : '$'}1,000`], ['10000', `${currency === 'GBP' ? '£' : '$'}10,000`], ['max', 'Max Affordable']] as const).map(([preset, label]) => (
                  <button key={preset} data-nav type="button" aria-pressed={orderPreset === preset} className={orderPreset === preset ? 'active' : ''} onClick={() => { setCustomOrder(''); setOrderPreset(preset); }}>{label}</button>
                ))}
              </div>
              <label className="order-custom">Or type an amount
                <span><input data-nav type="number" min="0" step="0.01" value={customOrder} onChange={(e) => { setCustomOrder(e.target.value); setOrderPreset('custom'); }} placeholder="Use a preset" /> <em>{currency === 'GBP' ? '£' : '$'}</em></span>
              </label>
              <div className="order-risk"><span>Amount</span><strong>{cashOf(game, marketStake)}</strong>{(marketStake.units <= 0n ? 'Choose an amount greater than zero.' : fundsReason(game, marketStake)) && <small>{marketStake.units <= 0n ? 'Choose an amount greater than zero.' : fundsReason(game, marketStake)}</small>}</div>
            </div>
            <div className="market-grid">{assets.map((asset) => {
              const why = lock ?? (marketStake.units <= 0n ? 'Choose an amount greater than zero.' : fundsReason(game, marketStake));
              const hype = hypeWord(asset);
              const held = book.positions.filter((position) => position.assetId === asset.id);
              return (
                <article className={`listing market-card${selectedAsset.id === asset.id ? ' selected' : ''}`} key={asset.id}>
                  <div className="market-card-heading">
                    <button data-nav type="button" className="market-select" aria-pressed={selectedAsset.id === asset.id} onClick={() => setSelectedAssetId(asset.id)}>{asset.ticker} <span className="meta">{asset.name}</span></button>
                    <span className={`market-regime-badge ${hype.tone === 'bad' ? 'risk-high' : hype.tone === 'warn' ? 'risk-mid' : 'risk-low'}`}>{hype.label}</span>
                  </div>
                  <div className="market-quote-row">
                    <div><span className="market-quote-label">Last quote</span><strong className="listing-price">{cashOf(game, local(asset.price))}</strong></div>
                    <MarketSparkline asset={asset} />
                  </div>
                  <p className="meta">{asset.sector} · {asset.city === 'london' ? 'London' : 'New York'} · price swings about {Math.round(asset.volatility * 100)}%{asset.sector === 'memecoin' ? ' · very speculative' : ''}</p>
                  {!age && (
                    <ButtonRow>
                      <button data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => run(() => buyMarketAsset(game.sim, asset.id, marketStake), `Bought ${cashOf(game, marketStake)} of ${asset.ticker}.`)}>
                        Buy {cashOf(game, marketStake)}
                      </button>
                      {held.length > 0 && (
                        <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => run(() => held.forEach((position) => sellPosition(game.sim, position.id)), `${asset.ticker} sold.`)}>
                          Sell all
                        </button>
                      )}
                    </ButtonRow>
                  )}
                </article>
              );
            })}</div>
          </Group>
          <section className="asset-detail">
            <div className="asset-detail-head">
              <div>
                <p className="panel-kicker">Selected asset</p>
                <h3>{selectedAsset.ticker} · {selectedAsset.name}</h3>
                <p className="meta">{selectedAsset.sector} · {selectedAsset.city === 'london' ? 'London' : 'New York'} · {Math.round(selectedAsset.volatility * 100)}% typical swing · {selectedHype.label.toLowerCase()}</p>
              </div>
              <strong>{cashOf(game, local(selectedAsset.price))}</strong>
            </div>
            <MarketHistory asset={selectedAsset} game={game} />
            <p className="market-catalyst"><span>Why it may move</span>{headline?.title ?? 'No fresh headline. The price follows its sector and the wider economy.'}</p>
            {selectedLots.length > 0 && (
              <ButtonRow>
                <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => run(() => selectedLots.forEach((position) => sellPosition(game.sim, position.id)), `${selectedAsset.ticker} sold.`)}>Sell all {selectedAsset.ticker}</button>
              </ButtonRow>
            )}
            <div className="option-ticket">
              <div className="option-ticket-head">
                <div><p className="panel-kicker">High-Risk Bet</p><h4>Pick a direction</h4></div>
                <div className="option-side">
                  <button data-nav type="button" aria-pressed={optionSide === 'call'} className={optionSide === 'call' ? 'active' : ''} onClick={() => setOptionSide('call')}>Bet Up</button>
                  <button data-nav type="button" aria-pressed={optionSide === 'put'} className={optionSide === 'put' ? 'active' : ''} onClick={() => setOptionSide('put')}>Bet Down</button>
                </div>
              </div>
              <div className="option-controls">
                <label className="plan-slider">Bet size <strong>{contractCount} unit{contractCount === 1 ? '' : 's'}</strong><input data-nav type="range" min="1" max="20" step="1" value={contractCount} onChange={(e) => setContractCount(Number(e.target.value))} /></label>
                <label className="plan-slider">Target price <strong>{strikePercent}% of today · {cashOf(game, local(optionStrike))}</strong><input data-nav type="range" min="80" max="120" step="5" value={strikePercent} onChange={(e) => setStrikePercent(Number(e.target.value))} /></label>
                <label className="plan-slider">Time limit <strong>{expiryMonths} months</strong><input data-nav type="range" min="1" max="24" step="1" value={expiryMonths} onChange={(e) => setExpiryMonths(Number(e.target.value))} /></label>
              </div>
              <div className="option-risk-preview">
                <span>Your stake <b>{cashOf(game, local(optionPremium))}</b></span>
                <span>If it moves your way, it could be worth <b>{cashOf(game, local(optionScenarioPayout))}</b></span>
                <span>Most you can lose <b>{cashOf(game, local(optionPremium))}</b></span>
                <small>This is a bet, not a savings account. If {selectedAsset.ticker} goes the other way you lose the stake — never more than the stake. The payout shown is a what-if at a {optionSide === 'call' ? '+20%' : '−20%'} move.</small>
              </div>
              <button data-nav type="button" className="primary" disabled={Boolean(lock) || optionPremium.units <= 0n || Boolean(fundsReason(game, local(optionPremium)))} onClick={() => run(() => openOption(game.sim, selectedAsset.id, optionSide, contractCount, strikePercent / 100, expiryMonths), `Bet opened. Maximum loss is your ${cashOf(game, local(optionPremium))} stake.`)}>
                {optionSide === 'call' ? 'Place Bet Up' : 'Place Bet Down'} · stake {cashOf(game, local(optionPremium))}
              </button>
            </div>
          </section>
        </section>
      )}

      {view === 'bag' && (
        <section className="business-view">
          <div className="business-view-heading">
            <div>
              <h3>My Bag</h3>
              <p className="meta">Everything you own, what it is worth now, and what you have made or lost on it.</p>
            </div>
          </div>
          <div className="bag-summary">
            <div><span>Cash</span><strong>{cashOf(game, s.player.money)}</strong></div>
            <div><span>Shares and bets</span><strong>{cashOf(game, stockValue)}</strong></div>
            <div><span>Open bets</span><strong>{cashOf(game, betValue)}</strong></div>
            <div><span>Businesses</span><strong>{cashOf(game, businessValue)}</strong></div>
            <div className="bag-total"><span>Net worth</span><strong>{cashOf(game, netWorth)}</strong></div>
          </div>
          <Group title="Investments" meta={book.positions.length ? `${book.positions.length} investments` : 'Empty'}>
            {book.positions.length === 0 && <p className="meta">Nothing held yet. Buy shares or take a stake from the Stocks and Deals tabs.</p>}
            {groupPositions(book.positions, local).map((holding) => {
              const { positions, shares, currentValue, invested } = holding;
              const p = positions[0]!;
              const company = book.companies.find((c) => c.id === p.companyId);
              const asset = assets.find((a) => a.id === p.assetId);
              const gain = currentValue.units - invested.units;
              const gainPct = invested.units > 0n ? Number(gain) / Number(invested.units) * 100 : 0;
              const label = company?.ticker ?? asset?.ticker ?? company?.name ?? p.companyId;
              return (
                <div className="listing holding-card" key={`${p.companyId}:${p.assetId}:${p.kind}`}>
                  <span className="listing-name">{label} <span className="meta">{p.kind.replace(/_/g, ' ')} · {shares.toFixed(2)} units</span></span>
                  <strong className="listing-price">{cashOf(game, currentValue)}</strong>
                  <div className="holding-metrics">
                    <span>Paid in <b>{cashOf(game, invested)}</b></span>
                    <span className={gain >= 0n ? 'gain-positive' : 'gain-negative'}>
                      {gain >= 0n ? 'Profit' : 'Loss'} <b>{gainPct >= 0 ? '+' : ''}{gainPct.toFixed(1)}% · {cashOf(game, { currency, units: gain >= 0n ? gain : -gain })}</b>
                    </span>
                  </div>
                  <ButtonRow>
                    <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => run(() => positions.forEach((position) => sellPosition(game.sim, position.id)), `${label} sold.`)}>Sell</button>
                    <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => run(() => positions.forEach((position) => sellPosition(game.sim, position.id, 0.5)), `Trimmed 50% of ${label}.`)}>Sell half</button>
                  </ButtonRow>
                </div>
              );
            })}
            {options.map((option) => (
              <OptionPosition key={option.id} game={game} option={option} asset={assets.find((asset) => asset.id === option.assetId)} local={local} run={run} blocked={blocked} />
            ))}
          </Group>
          <Group title="Businesses" meta={owned.length ? cashOf(game, businessValue) : 'None'}>
            {owned.length === 0 && <p className="meta">No businesses owned. Deals has three ways in.</p>}
            {owned.map((c) => (
              <div className="listing holding-card" key={c.id}>
                <span className="listing-name">{c.name} <span className="meta">{SECTOR_LABELS[c.sector]} · {c.equityPct.toFixed(1)}% yours</span></span>
                <strong className="listing-price">{cashOf(game, local(multiply(c.valuation, c.equityPct / 100)))}</strong>
                <div className="holding-metrics">
                  <span>Monthly profit <b>{signed(local(estimateMonthly(game, { sector: c.sector, units: c.units, staff: c.staff, weeklyWage: c.weeklyWage, marginBp: c.marginBp, marketingBp: c.marketingBp, morale: c.staffMorale, debt: c.debt })))}</b></span>
                  <span>Debt <b>{cashOf(game, local(c.debt))}</b></span>
                  <span>Risk <b>{riskWord(c).label}</b></span>
                </div>
                <ButtonRow>
                  <button data-nav type="button" onClick={() => setView('businesses')}>Manage</button>
                  <button data-nav type="button" disabled={Boolean(lock)} onClick={() => run(() => businessExit(game.sim, c.id), `Your share in ${c.name} sold.`)}>Cash out</button>
                </ButtonRow>
              </div>
            ))}
          </Group>
          {passive.length > 0 && (
            <Group title="Private bets" meta={`${passive.length}`} collapsible>
              {passive.map((c) => (
                <div className="listing" key={c.id}>
                  <span className="listing-name">{c.name}</span>
                  <span className="listing-price">{cashOf(game, local(c.valuation))}</span>
                  <span className="meta">Your share: {c.equityPct.toFixed(1)}%</span>
                </div>
              ))}
            </Group>
          )}
        </section>
      )}
    </div>
  );
}

/** The decisions that actually need the owner: pay, borrowing, and what to do with cash. */
function BossCalls({ game, owned, lock, marketStake, run }: { game: Game; owned: BusinessCompany[]; lock?: string; marketStake: Money; run: (fn: () => unknown, done?: string) => void }) {
  const calls = owned.flatMap((c) => {
    const list: { id: string; title: string; body: string; primary: { label: string; action: () => void }; secondary?: { label: string; action: () => void } }[] = [];
    if (c.staff > 0 && c.staffMorale < 50) {
      list.push({
        id: `${c.id}-pay`,
        title: `${c.name}: the staff want a word`,
        body: `Morale is ${Math.round(c.staffMorale)}/100. A union agreement costs more in wages but steadies the room.`,
        primary: { label: 'Give them the union terms', action: () => run(() => chooseStaffAgreement(game.sim, c.id, 'union'), 'Union terms agreed; wages rise, morale with them.') },
        secondary: { label: 'Keep costs lean', action: () => run(() => chooseStaffAgreement(game.sim, c.id, 'lean'), 'Lean terms imposed. The room goes quiet.') },
      });
    }
    if (c.debt.units > 0n) {
      list.push({
        id: `${c.id}-debt`,
        title: `${c.name}: the bank is watching the debt`,
        body: `The company owes ${cashOf(game, c.debt)}. Interest runs at 0.5% a month, and heavy debt scares customers away.`,
        primary: { label: 'Repay what the company can afford', action: () => run(() => repayDebt(game.sim, c.id, multiply(c.debt, 0.5)), 'Half the debt repaid from company cash.') },
        secondary: { label: 'Borrow to expand', action: () => run(() => issueDebt(game.sim, c.id, marketStake), 'More debt taken on; the expansion money is in the company account.') },
      });
    }
    if (c.treasury.units > multiply(c.valuation, 0.1).units) {
      list.push({
        id: `${c.id}-cash`,
        title: `${c.name}: cash is piling up`,
        body: 'Take it out and it is yours to spend; leave it in and the company can grow, or absorb a bad year.',
        primary: { label: 'Take 10% of the cash', action: () => run(() => sweepDividend(game.sim, c.id, multiply(c.treasury, 0.1)), 'Your 10% is paid out of the company cash.') },
        secondary: { label: 'Reinvest in growth', action: () => run(() => quarterlyAction(game.sim, c.id, 'marketing'), 'Brand campaign funded from company cash.') },
      });
    }
    return list;
  }).slice(0, 3);
  if (calls.length === 0) return null;
  return (
    <Group title="Calls to make" meta={`${calls.length} waiting`}>
      <p className="meta">The calls that come with the keys. Each one changes the numbers in a different direction.</p>
      {calls.map((call) => (
        <article className="boss-call" key={call.id}>
          <strong>{call.title}</strong>
          <p>{call.body}</p>
          <ButtonRow>
            <button data-nav type="button" disabled={Boolean(lock)} onClick={call.primary.action}>{call.primary.label}</button>
            {call.secondary && <button data-nav type="button" disabled={Boolean(lock)} onClick={call.secondary.action}>{call.secondary.label}</button>}
          </ButtonRow>
        </article>
      ))}
    </Group>
  );
}

function groupPositions(positions: PortfolioPosition[], local: (value: Money) => Money) {
  const groups = new Map<string, { positions: PortfolioPosition[]; shares: number; currentValue: Money; invested: Money; equityPct: number }>();
  for (const position of positions) {
    const key = `${position.companyId}:${position.assetId ?? ''}:${position.kind}`;
    const currentValue = local(position.currentValue);
    const invested = local(position.invested);
    const group = groups.get(key);
    if (group) {
      group.positions.push(position);
      group.shares += position.shares;
      group.currentValue = add(group.currentValue, currentValue);
      group.invested = add(group.invested, invested);
      group.equityPct += position.equityPct;
    } else groups.set(key, { positions: [position], shares: position.shares, currentValue, invested, equityPct: position.equityPct });
  }
  return [...groups.values()];
}

function MarketSparkline({ asset }: { asset: MarketAsset }) {
  const history = asset.priceHistory?.slice(-18) ?? [];
  if (history.length < 2) return <div className="market-sparkline empty">Monthly price history starts with your first market update.</div>;
  const values = history.map((point) => Number(point.price.units));
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${26 - ((value - min) / span) * 22}`).join(' ');
  const change = values.at(-1)! - values[0]!;
  const pct = values[0] ? change / values[0] * 100 : 0;
  return (
    <div className={`market-sparkline ${change >= 0 ? 'up' : 'down'}`}>
      <svg viewBox="0 0 100 30" role="img" aria-label={`${history.length} monthly quotes, ${pct >= 0 ? 'up' : 'down'} ${Math.abs(pct).toFixed(1)} percent`} preserveAspectRatio="none">
        <polyline points={points} fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
      <span>{pct >= 0 ? '+' : '−'}{Math.abs(pct).toFixed(1)}% · {history.length} quotes</span>
    </div>
  );
}

function MarketHistory({ asset, game }: { asset: MarketAsset; game: Game }) {
  const history = asset.priceHistory?.slice(-24) ?? [];
  if (history.length < 2) return <p className="meta">Monthly price history begins as quotes are recorded during play.</p>;
  const values = history.map((point) => Number(point.price.units));
  const min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${94 - ((value - min) / range) * 84}`).join(' ');
  return <div className="market-history"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${asset.ticker} history chart, ${history.length} monthly quotes`}><polyline points={points} fill="none" vectorEffect="non-scaling-stroke" /></svg><div><span>{formatDate(history[0]!.day, game.state.region)} · {cashOf(game, history[0]!.price)}</span><strong>{history.length} monthly quotes</strong><span>{formatDate(history.at(-1)!.day, game.state.region)} · {cashOf(game, history.at(-1)!.price)}</span></div></div>;
}

function OptionPosition({ game, option, asset, local, run, blocked }: { game: Game; option: OptionContract; asset?: MarketAsset; local: (value: Money) => Money; run: (fn: () => unknown, done?: string) => void; blocked?: string }) {
  const profit = local(option.currentValue).units - local(option.premiumPaid).units;
  const returnPct = option.premiumPaid.units > 0n ? Number(option.currentValue.units - option.premiumPaid.units) / Number(option.premiumPaid.units) * 100 : 0;
  return (
    <div className="listing holding-card option-position">
      <span className="listing-name">{asset?.ticker ?? option.assetId} {option.side === 'call' ? 'BET UP' : 'BET DOWN'} · {option.contracts} unit{option.contracts === 1 ? '' : 's'}</span>
      <strong className="listing-price">{cashOf(game, local(option.currentValue))}</strong>
      <div className="holding-metrics">
        <span>Target <b>{cashOf(game, local(option.strike))}</b></span>
        <span>Runs out <b>{formatDate(option.expiryDay, game.state.region)}</b></span>
        <span>At risk · most you can lose <b>{cashOf(game, local(option.premiumPaid))}</b></span>
        <span className={profit >= 0n ? 'gain-positive' : 'gain-negative'}>{profit >= 0n ? 'Winning' : 'Losing'} <b>{returnPct >= 0 ? '+' : ''}{returnPct.toFixed(1)}% · {cashOf(game, { currency: game.state.player.money.currency, units: profit >= 0n ? profit : -profit })}</b></span>
      </div>
      <ButtonRow><button data-nav type="button" disabled={Boolean(blocked)} onClick={() => run(() => closeOption(game.sim, option.id), `${asset?.ticker ?? option.assetId} bet cashed out.`)}>Cash out bet</button></ButtonRow>
    </div>
  );
}

function CompanyCard({ open, game, c, lock, marketStake, run }: { open: boolean; game: Game; c: BusinessCompany; lock?: string; marketStake: Money; run: (fn: () => unknown, done?: string) => void }) {
  const [marginDraft, setMarginDraft] = useState(c.marginBp);
  const [marketingDraft, setMarketingDraft] = useState(c.marketingBp);
  const [staffDraft, setStaffDraft] = useState(c.staff);
  useEffect(() => {
    setMarginDraft(c.marginBp);
    setMarketingDraft(c.marketingBp);
    setStaffDraft(c.staff);
  }, [c.marginBp, c.marketingBp, c.staff]);
  const m = (x: Money) => formatMoney(x, { date: game.state.day });
  const off = Boolean(lock);
  const risk = riskWord(c);
  const monthlyProfit = estimateMonthly(game, { sector: c.sector, units: c.units, staff: c.staff, weeklyWage: c.weeklyWage, marginBp: c.marginBp, marketingBp: c.marketingBp, morale: c.staffMorale, debt: c.debt });
  const projectedProfit = estimateMonthly(game, { sector: c.sector, units: c.units, staff: staffDraft, weeklyWage: c.weeklyWage, marginBp: marginDraft, marketingBp: marketingDraft, morale: c.staffMorale, debt: c.debt });
  const profitDelta = projectedProfit.units - monthlyProfit.units;
  const ownerStress = (staffDraft > c.staff ? 2 : staffDraft < c.staff ? 3 : 0) + (marginDraft > c.marginBp + 500 ? 1 : 0) + (c.debt.units > 0n ? 1 : 0);
  const planRisk = staffDraft < c.staff || marginDraft > 6000 ? 'High risk' : staffDraft > c.staff || marketingDraft > 1500 ? 'Some risk' : risk.label;
  const growthProfit = estimateMonthly(game, { sector: c.sector, units: c.units, staff: c.staff + 2, weeklyWage: c.weeklyWage, marginBp: 2800, marketingBp: 1500, morale: c.staffMorale, debt: c.debt });
  const maxProfit = estimateMonthly(game, { sector: c.sector, units: c.units, staff: Math.max(0, c.staff - 1), weeklyWage: c.weeklyWage, marginBp: 6500, marketingBp: 300, morale: c.staffMorale, debt: c.debt });
  return (
    <Group title={c.name} meta={`${SECTOR_LABELS[c.sector]} · ${c.public ? `listed${c.ticker ? ` ${c.ticker}` : ''}` : 'private'}`} tone="active" collapsible open={open}>
      <Pills>
        <Pill label="Status" value={c.status} tone={c.status === 'operating' ? 'good' : c.status === 'distressed' ? 'bad' : 'neutral'} />
        <Pill label="Risk" value={risk.label} tone={risk.tone} />
        <Pill label="Reputation" value={Math.round(c.reputation)} tone={c.reputation >= 60 ? 'good' : c.reputation < 35 ? 'bad' : 'neutral'} />
        <Pill label="Your share" value={`${c.equityPct.toFixed(1)}%`} tone="accent" />
      </Pills>
      <Facts
        rows={[
          ['What it is worth', m(c.valuation)],
          ['Company cash', m(c.treasury)],
          ['Debt', m(c.debt)],
          ['Monthly profit', `${monthlyProfit.units >= 0n ? '' : '−'}${m({ currency: monthlyProfit.currency, units: monthlyProfit.units >= 0n ? monthlyProfit.units : -monthlyProfit.units })}`],
          ['Sites · staff', `${c.units} · ${c.staff}`],
          ['Prices · morale', `${Math.round(c.marginBp / 100)}% · ${Math.round(c.staffMorale)}`],
          ...(c.public ? ([['Shares on sale · dividend', `${c.publicFloatPct.toFixed(1)}% · ${(c.dividendYield * 100).toFixed(1)}%`]] as [string, string][]) : []),
        ]}
      />
      {lock && <p className="meta">{lock}</p>}
      <h4>Run it</h4>
      <p className="meta">Three calls, one tap each. Fine-tune the levers below only if you want to.</p>
      <div className="plan-actions">
        <button data-nav type="button" className="primary" disabled={off} title={`Higher prices, more ads, two more staff. Estimated ${m(growthProfit)} a month; some risk.`} onClick={() => run(() => tuneOperations(game.sim, c.id, { marginBp: 2800, marketingBp: 1500, staff: c.staff + 2 }), 'Growth push applied: more ads, more staff, thinner margin.')}>
          <strong>Push Growth</strong>
          <small>About {m(growthProfit)}/mo · some risk</small>
        </button>
        <button data-nav type="button" disabled={off} title={`Raise prices, cut ads and staffing. Estimated ${m(maxProfit)} a month; high risk.`} onClick={() => run(() => tuneOperations(game.sim, c.id, { marginBp: 6500, marketingBp: 300, staff: Math.max(0, c.staff - 1) }), 'Max profit applied: higher prices, leaner staff, no ad spend.')}>
          <strong>Max Profit</strong>
          <small>About {m(maxProfit)}/mo · high risk</small>
        </button>
        <button data-nav type="button" disabled={off || c.treasury.units <= 0n} title={c.treasury.units <= 0n ? 'The treasury is empty.' : `Move 10% of ${m(c.treasury)} to your own account.`} onClick={() => run(() => sweepDividend(game.sim, c.id, multiply(c.treasury, 0.1)), 'Cash taken out of the company.')}>
          <strong>Take Cash Out</strong>
          <small>{c.treasury.units > 0n ? `${m(multiply(c.treasury, 0.1))} to you` : 'Company cash empty'}</small>
        </button>
      </div>
      <details className="sub-details">
        <summary data-nav>Fine-tune prices, ads and staff</summary>
        <div className="operating-plan">
        <label className="plan-slider">Prices (margin) <strong>{(marginDraft / 100).toFixed(1)}%</strong>
          <input data-nav type="range" min="500" max="8000" step="100" value={marginDraft} disabled={off} onChange={(e) => setMarginDraft(Number(e.target.value))} />
        </label>
        <label className="plan-slider">Growth / ads <strong>{(marketingDraft / 100).toFixed(1)}% of sales</strong>
          <input data-nav type="range" min="0" max="3000" step="100" value={marketingDraft} disabled={off} onChange={(e) => setMarketingDraft(Number(e.target.value))} />
        </label>
        <label className="plan-slider">Staff &amp; pay <strong>{staffDraft} people</strong>
          <input data-nav type="range" min="0" max={Math.max(20, c.staff + 20)} step="1" value={staffDraft} disabled={off} onChange={(e) => setStaffDraft(Number(e.target.value))} />
        </label>
        <div className="plan-preview">
          <span>Expected monthly profit</span>
          <strong className={projectedProfit.units >= monthlyProfit.units ? 'gain-positive' : 'gain-negative'}>{m(projectedProfit)}</strong>
          <span>Change from today <b className={profitDelta >= 0n ? 'gain-positive' : 'gain-negative'}>{profitDelta >= 0n ? '+' : '−'}{m({ currency: monthlyProfit.currency, units: profitDelta >= 0n ? profitDelta : -profitDelta })}</b></span>
          <span>Owner stress <b>{ownerStress > 0 ? `+${ownerStress}` : 'no change'}</b> · risk <b>{planRisk}</b></span>
          <small>Estimate from the latest trading month. Real results move with demand, the economy and the odd supplier failure.</small>
        </div>
        <button data-nav type="button" className="primary" disabled={off} onClick={() => run(() => tuneOperations(game.sim, c.id, { marginBp: marginDraft, marketingBp: marketingDraft, staff: staffDraft }), 'Operating plan applied; the next trading months will show the result.')}>Apply plan</button>
        </div>
      </details>
      <h4>Money out</h4>
      <ButtonRow>
        <button data-nav type="button" disabled={off || c.debt.units <= 0n || c.treasury.units < c.debt.units} title={c.treasury.units < c.debt.units ? `Treasury has ${m(c.treasury)}; full repayment needs ${m(c.debt)}.` : `Treasury −${m(c.debt)}; debt −${m(c.debt)}; owner stress −2.`} onClick={() => run(() => repayDebt(game.sim, c.id, c.debt), `Repaid ${m(c.debt)} of company debt.`)}>Repay debt · {m(c.debt)}</button>
        <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'marketing'), 'Brand campaign funded from reserves.')}>Reinvest in growth</button>
      </ButtonRow>
      <details className="sub-details">
        <summary data-nav>Ownership, staff terms and finance</summary>
        <h4>Ownership and listing</h4>
        <ButtonRow>
          {c.public ? (
            <button data-nav type="button" disabled={off || Boolean(fundsReason(game, marketStake)) || c.publicFloatPct <= 0} title={c.publicFloatPct <= 0 ? 'No public float remains available.' : fundsReason(game, marketStake)} onClick={() => run(() => buyPosition(game.sim, c.id, 'public_stock', marketStake), 'Listed shares bought directly.')}>
              Buy listed shares · {cashOf(game, marketStake)}
            </button>
          ) : (
            <button data-nav type="button" disabled={off} title="Floats 20% of founder equity if the reserve, reputation and compliance checks pass." onClick={() => run(() => ipo(game.sim, c.id, 20), 'IPO completed; 20% of available founder equity was floated into the market.')}>
              List shares · 20% on sale
            </button>
          )}
        </ButtonRow>
        <p className="meta">Your share {c.equityPct.toFixed(1)}% · shares on sale {c.publicFloatPct.toFixed(1)}% · the market price follows monthly company accounts.</p>
        <ButtonRow>
          <button data-nav type="button" disabled={off} title={`Costs ${m(multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 52))} from company reserves.`} onClick={() => run(() => scaleBusiness(game.sim, c.id, 1), 'New unit opened; cash flow and exposure both increase.')}>Open a unit · {m(multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 52))}</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'research'), 'Research funded; what the company could be worth rises while cash falls.')}>Fund research</button>
        </ButtonRow>
        <h4>Quarterly decisions</h4>
        <ButtonRow>
          <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'marketing'), 'Brand campaign launched; reserves fund added reach.')}>Brand campaign</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'cost_cuts'), 'Costs tighten; staff morale takes a hit.')}>Cut costs</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'layoffs'), 'Workforce reduced; morale and reputation are exposed.')}>Restructure</button>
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
          <button data-nav type="button" disabled={off || marketStake.units <= 0n} title={`Adds ${m(marketStake)} of debt at 0.5% monthly. Owner stress +2.`} onClick={() => run(() => issueDebt(game.sim, c.id, marketStake), `Borrowed ${m(marketStake)}; monthly interest is 0.5% of the outstanding balance.`)}>Borrow {m(marketStake)}</button>
          <button data-nav type="button" disabled={off || marketStake.units <= 0n || Boolean(fundsReason(game, marketStake))} title={fundsReason(game, marketStake) ?? `Personal cash −${m(marketStake)}; reserves +${m(marketStake)} and valuation +80% of the injection. Owner stress +1.`} onClick={() => run(() => injectCapital(game.sim, c.id, marketStake), `Injected ${m(marketStake)} into company reserves.`)}>Inject {m(marketStake)}</button>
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
