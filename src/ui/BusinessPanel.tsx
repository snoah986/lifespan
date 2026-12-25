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
import { useState } from 'react';
import type { Game } from '../engine/game';
import { add, currencySymbol, formatMoney, fromMajor, multiply, sub, toMajor, zero, type Money } from '../engine/money';
import { formatDate } from '../engine/calendar';
import { appointExecutive, buyMarketAsset, buyPosition, businessExit, buyoutListing, BUYOUT_BOARD, borrowingBlocker, chooseStaffAgreement, chooseSupplierStrategy, closeOption, dividendBlocker, estimateOptionPremium, foundBusiness, growthPlan, injectCapital, investPrivateVenture, ipo, issueDebt, linkCrimeFront, listingBlocker, maxProfitPlan, openOption, optionPayoutAtPrice, previewMonthlyProfit, projectedProfit, publicAssets, pushMaxProfit, quarterlyAction, quarterlyBlocker, repayDebt, scaleBusiness, scaleBusinessToFranchise, sellPosition, sweepDividend, tuneOperations, unitCost, VENTURE_BOARD } from '../world/business';
import { borrowingRoom, companyWorth, isOwnCompany, ownStake, spareCash } from '../world/companyWorth';
import { worthOf } from '../engine/worth';
import type { BusinessCompany, MarketAsset, OptionContract, PortfolioPosition } from '../engine/state';
import { BigPlays } from './WealthPanel';
import { FraudGroup } from './VenturesPanel';
import { ButtonRow, Facts, Field, Group, LockNote, PanelHead, Pill, Pills, adultReason, cashOf, fundsReason } from './kit';
import { cityName, countryOfCity } from '../world/countries';
import { founderHolding } from './businessModel';
import { VenturePanel } from './VenturePanel';
import { CompanyGrowth } from './CompanyGrowth';

const SECTORS: BusinessCompany['sector'][] = ['hospitality', 'retail', 'franchise', 'media', 'tech', 'logistics', 'finance', 'property'];
const SECTOR_LABELS: Record<BusinessCompany['sector'], string> = {
  hospitality: 'Food and drink', retail: 'Shops', franchise: 'Franchise', media: 'Media', tech: 'Tech', logistics: 'Deliveries', finance: 'Finance', property: 'Property',
};

/** Franchise fee in weeks of average earnings and royalty — mirrors the specs in world/business.ts (display only). */
const FRANCHISES = [
  { id: 'coffee', label: 'High-street coffee', weeks: 30, royalty: 0.06 },
  { id: 'convenience', label: 'Neighbourhood convenience', weeks: 38, royalty: 0.05 },
  { id: 'gym', label: 'Local fitness', weeks: 48, royalty: 0.08 },
  { id: 'parcel', label: 'Parcel hub', weeks: 34, royalty: 0.04 },
] as const;

type BusinessTab = 'businesses' | 'deals' | 'stocks' | 'bag';
type OrderPreset = '100' | '1000' | '10000' | 'max';

function majorAmount(value: string, currency: Money['currency'], date: number): Money {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) return zero(currency);
  return fromMajor(currency, amount, date);
}

/** Money with its sign, so a loss reads as one. */
const signedOf = (m: Money, show: (m: Money) => string): string => (m.units < 0n ? `−${show({ currency: m.currency, units: -m.units })}` : show(m));

function riskWord(company: BusinessCompany, profit: Money): { label: string; tone: 'good' | 'warn' | 'bad' } {
  const leveraged = company.valuation.units > 0n ? Number(company.debt.units) / Number(company.valuation.units) : company.debt.units > 0n ? 1 : 0;
  if (company.status === 'distressed' || leveraged > 0.6 || company.auditHeat >= 70) return { label: 'High risk', tone: 'bad' };
  if (profit.units < 0n) return { label: 'Losing money', tone: 'bad' };
  if (leveraged > 0.2 || company.staffMorale < 45 || company.auditHeat >= 45) return { label: 'Some risk', tone: 'warn' };
  return { label: 'Steady', tone: 'good' };
}

function hypeWord(asset: MarketAsset): { label: string; tone: 'good' | 'warn' | 'bad' } {
  return asset.volatility >= 0.4 ? { label: 'Wild', tone: 'bad' } : asset.volatility >= 0.15 ? { label: 'Hot', tone: 'warn' } : { label: 'Steady', tone: 'good' };
}

export function BusinessPanel({ game, wide, onToggleWide, onExitWorkspace, onChange }: { game: Game; wide: boolean; onToggleWide: () => void; onExitWorkspace: () => void; onChange: () => void }) {
  const [name, setName] = useState('');
  const [sector, setSector] = useState<BusinessCompany['sector']>('retail');
  const [view, setView] = useState<BusinessTab>('businesses');
  const [note, setNote] = useState<string>();
  const [orderPreset, setOrderPreset] = useState<OrderPreset>('100');
  const [selectedAssetId, setSelectedAssetId] = useState('uk_broad_market');
  const [optionSide, setOptionSide] = useState<'call' | 'put'>('call');
  const strikePercent = 100;
  const expiryMonths = 6;
  const contractCount = 1;
  const buyoutDiscount = 0;
  const ventureStake = 5;
  const s = game.state;
  const book = s.business ?? { companies: [], positions: [], marketAssets: [] };
  const currency = s.player.money.currency;
  const awe = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
  const personalCapital = multiply(awe, 52);
  const availableCash = s.player.money.units > 0n ? s.player.money : zero(currency);
  const marketStake = orderPreset === 'max' ? availableCash : majorAmount(orderPreset, currency, s.day);
  const assets = publicAssets(game.sim);
  const selectedAsset = assets.find((asset) => asset.id === selectedAssetId) ?? assets[0]!;
  const optionStrike = multiply(selectedAsset.price, strikePercent / 100);
  const optionPremium = estimateOptionPremium(selectedAsset, contractCount, expiryMonths);
  const optionScenario = multiply(selectedAsset.price, optionSide === 'call' ? 1.2 : 0.8);
  const optionScenarioPayout = optionPayoutAtPrice(optionSide, optionStrike, contractCount, optionScenario);
  const local = (m: Money): Money => (m.currency === currency ? m : game.sim.economy.convert(m, currency, s.day));
  const options = (book.optionContracts ?? []).filter((option) => option.status === 'open');
  const owned = book.companies.filter(isOwnCompany);
  const startup = founderHolding(game.sim);
  const worth = worthOf(game.sim);
  const businessValue = add(worth.companies, worth.startup);
  const homes = sub(worth.household, s.player.money);
  const age = adultReason(game, 18, 'Running a business');
  const blocked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const lock = age ?? blocked;
  const selectedHype = hypeWord(selectedAsset);
  const selectedLots = book.positions.filter((position) => position.assetId === selectedAsset.id);
  const headline = s.headlines?.at(-1);
  const signed = (m: Money) => signedOf(m, (x) => cashOf(game, x));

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
          {wide && <button data-nav type="button" onClick={onExitWorkspace}>Return to life view</button>}
          {!wide && <button data-nav type="button" className="btn-play" aria-pressed={false} onClick={onToggleWide}>Expand workspace</button>}
        </div>
      </div>
      <PanelHead kicker="Business" title="Money in motion">
        <Pills>
          <Pill label="Cash" value={cashOf(game, s.player.money)} tone="good" />
          <Pill label="Net worth" value={signed(worth.total)} />
          <Pill label="Businesses" value={owned.length + (startup ? 1 : 0)} />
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
              <p className="meta">Three quick calls: grow it, squeeze it, or take cash out.</p>
            </div>
            <span className="market-regime-badge">{owned.length + Number(Boolean(startup))} owned · {cashOf(game, businessValue)} value</span>
          </div>
          {owned.length === 0 && !startup ? (
            <Group title="No business yet" meta="Start with a small idea">
              <p className="meta">A shop, a local service, a studio, a delivery round. You can start one from Deals with one year of average pay.</p>
              <ButtonRow><button data-nav type="button" onClick={() => setView('deals')}>See the deals</button></ButtonRow>
            </Group>
          ) : (
            <>
            {owned.map((c, i) => <CompanyCard key={c.id} open={i === 0} game={game} c={c} lock={lock} marketStake={marketStake} run={run} />)}
            </>
          )}
          {!age && (startup ? <VenturePanel game={game} onChange={onChange} /> : (
            <Group title="Found a software start-up" meta="Raise money, give away shares, sell up" collapsible>
              <VenturePanel game={game} onChange={onChange} />
            </Group>
          ))}
          <BossCalls game={game} owned={owned} lock={lock} run={run} />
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
              <span className="panel-kicker">Start</span>
              <h3>Start a Business</h3>
              <p>Open a small business with a ready-made name and trade.</p>
              <p className="deal-cost">Cost to start <strong>{cashOf(game, personalCapital)}</strong></p>
              <p>Expected profit <strong>{signed(local(previewMonthlyProfit(game.sim, { sector })))}/mo</strong> · Risk <strong>Medium</strong></p>
              {!age ? (
                <>
                  <button data-nav type="button" className="primary" disabled={Boolean(lock ?? fundsReason(game, personalCapital))} title={lock ?? fundsReason(game, personalCapital)} onClick={() => run(() => { foundBusiness(game.sim, name.trim() || 'Corner Shop', sector, personalCapital); setName(''); setView('businesses'); }, 'Your business is open.')}>{fundsReason(game, personalCapital) ? 'Need more cash' : 'Start'}</button>
                  <details className="sub-details"><summary data-nav>Details · choose a name or trade</summary>
                    <div className="fields">
                      <Field label="Business name"><input data-nav value={name} onChange={(e) => setName(e.target.value)} placeholder="Corner Shop" maxLength={48} /></Field>
                      <Field label="Trade"><select data-nav value={sector} onChange={(e) => setSector(e.target.value as BusinessCompany['sector'])}>{SECTORS.map((x) => <option key={x} value={x}>{SECTOR_LABELS[x]}</option>)}</select></Field>
                    </div>
                  </details>
                </>
              ) : <p className="meta">This opens at 18.</p>}
            </article>

            <article className="deal-card">
              <span className="panel-kicker">Franchise</span>
              <h3>Buy a Franchise</h3>
              <p>Pick a ready-made shop, gym or local service.</p>
              {FRANCHISES.map((f) => {
                const cost = multiply(awe, f.weeks);
                const why = lock ?? fundsReason(game, cost);
                const profit = previewMonthlyProfit(game.sim, { sector: 'franchise', royaltyBp: Math.round(f.royalty * 10_000) });
                return (
                  <div className="deal-choice" key={f.id}>
                    <strong>{f.label}</strong>
                    <span>Buy {cashOf(game, cost)} · About {signed(local(profit))}/mo · Risk Low</span>
                    <details className="sub-details"><summary data-nav>Details</summary><span className="meta">Steady demand. The brand owner takes {Math.round(f.royalty * 100)}% of sales.</span></details>
                    <button data-nav type="button" disabled={Boolean(why)} title={why ?? `Need ${cashOf(game, cost)} to buy.`} onClick={() => run(() => { scaleBusinessToFranchise(game.sim, f.id); setView('businesses'); }, `${f.label} franchise opened.`)}>{why ? 'Need more cash' : 'Buy'}</button>
                  </div>
                );
              })}
            </article>

            <article className="deal-card">
              <span className="panel-kicker">Buy or back</span>
              <h3>Buy a Company / Pitch</h3>
              <p>Buy a small company at its asking price or take a small share in a new team.</p>
              <details className="sub-details deal-list">
                <summary data-nav>Companies for sale · {BUYOUT_BOARD.length}</summary>
                {BUYOUT_BOARD.map((l) => {
                const ask = multiply(awe, l.weeks);
                const offer = multiply(ask, 1 - buyoutDiscount / 100);
                const why = lock ?? fundsReason(game, offer);
                const profit = previewMonthlyProfit(game.sim, { sector: l.sector, units: l.units, staff: l.staff, reputation: l.reputation });
                return (
                  <div className="deal-choice" key={l.id}>
                    <strong>{l.name}</strong>
                    <span>Buy {cashOf(game, offer)} · About {signed(local(profit))}/mo · Risk {profit.units < 0n ? 'High' : 'Medium'}</span>
                    {profit.units < 0n && <span className="meta">It loses money as it stands. Jobs would have to go before it paid.</span>}
                    <details className="sub-details"><summary data-nav>Details · {l.units} site{l.units === 1 ? '' : 's'}, {l.staff} staff</summary><span className="meta">{SECTOR_LABELS[l.sector]} · reputation {l.reputation} · you take on the staff and bills, not its debts.</span></details>
                    <button data-nav type="button" disabled={Boolean(why)} title={why ?? `Need ${cashOf(game, offer)} to buy.`} onClick={() => run(() => { buyoutListing(game.sim, l.id, 1 - buyoutDiscount / 100); setView('businesses'); }, `Company bought for ${cashOf(game, offer)}.`)}>{why ? 'Need more cash' : 'Buy'}</button>
                  </div>
                );
                })}
              </details>
              <details className="sub-details deal-list">
                <summary data-nav>New pitches · {VENTURE_BOARD.length}</summary>
                {VENTURE_BOARD.map((l) => {
                const value = multiply(game.sim.economy.averageWeeklyEarnings(countryOfCity(l.city), s.day), l.weeks);
                const cost = local(multiply(value, ventureStake / 100));
                const why = lock ?? fundsReason(game, cost);
                return (
                  <div className="deal-choice" key={l.id}>
                    <strong>{l.name}</strong>
                    <span>Buy {cashOf(game, cost)} for {ventureStake}% · Risk High</span>
                    <details className="sub-details"><summary data-nav>Details · {SECTOR_LABELS[l.sector]} in {cityName(l.city)}</summary><span className="meta">Worth about {cashOf(game, local(value))}. No profit yet; these shares can be hard to sell.</span></details>
                    <button data-nav type="button" disabled={Boolean(why)} title={why ?? `Need ${cashOf(game, cost)} to invest.`} onClick={() => run(() => investPrivateVenture(game.sim, l.id, ventureStake), `${ventureStake}% share bought.`)}>{why ? 'Need more cash' : `Buy ${ventureStake}%`}</button>
                  </div>
                );
                })}
              </details>
            </article>
          </div>
          <BigPlays game={game} lock={lock} onNote={(text) => { setNote(text); onChange(); }} />
          {!age && <FraudGroup game={game} onChange={onChange} />}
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
                {([['100', `${currencySymbol(currency, s.day)}100`], ['1000', `${currencySymbol(currency, s.day)}1,000`], ['10000', `${currencySymbol(currency, s.day)}10,000`], ['max', 'Max Affordable']] as const).map(([preset, label]) => (
                  <button key={preset} data-nav type="button" aria-pressed={orderPreset === preset} className={orderPreset === preset ? 'active' : ''} onClick={() => setOrderPreset(preset)}>{label}</button>
                ))}
              </div>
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
                  <p className="meta">{asset.sector} · {cityName(asset.city)} · price swings about {Math.round(asset.volatility * 100)}%{asset.sector === 'memecoin' ? ' · very speculative' : ''}</p>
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
                <p className="meta">{selectedAsset.sector} · {cityName(selectedAsset.city)} · {Math.round(selectedAsset.volatility * 100)}% typical swing · {selectedHype.label.toLowerCase()}</p>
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
                <p className="meta">One bet · target today’s price ({cashOf(game, local(optionStrike))}) · runs out in six months</p>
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
            {homes.units !== 0n && <div><span>Home, car and savings</span><strong>{signed(homes)}</strong></div>}
            {worth.lets.units !== 0n && <div><span>Homes you let, less their loans</span><strong>{signed(worth.lets)}</strong></div>}
            <div><span>Shares and funds</span><strong>{cashOf(game, worth.shares)}</strong></div>
            <div><span>Open bets</span><strong>{cashOf(game, worth.bets)}</strong></div>
            <div><span>Businesses</span><strong>{cashOf(game, businessValue)}</strong></div>
            {worth.bigPlays.units !== 0n && <div><span>Big plays</span><strong>{signed(worth.bigPlays)}</strong></div>}
            <div className="bag-total"><span>Net worth</span><strong>{signed(worth.total)}</strong></div>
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
          <BigPlays game={game} lock={lock} onNote={(text) => { setNote(text); onChange(); }} />
          <Group title="Businesses" meta={owned.length || startup ? cashOf(game, businessValue) : 'None'}>
            {owned.length === 0 && !startup && <p className="meta">No businesses owned. Deals has three ways in.</p>}
            {owned.map((c) => (
              <div className="listing holding-card" key={c.id}>
                <span className="listing-name">{c.name} <span className="meta">{SECTOR_LABELS[c.sector]} · {c.equityPct.toFixed(1)}% yours</span></span>
                <strong className="listing-price">{cashOf(game, local(ownStake(c)))}</strong>
                <div className="holding-metrics">
                  <span>Monthly profit <b>{signed(local(projectedProfit(game.sim, c)))}</b></span>
                  <span>Debt <b>{cashOf(game, local(c.debt))}</b></span>
                  <span>Risk <b>{riskWord(c, projectedProfit(game.sim, c)).label}</b></span>
                </div>
                <ButtonRow>
                  <button data-nav type="button" onClick={() => setView('businesses')}>Manage</button>
                  <button data-nav type="button" disabled={Boolean(lock)} onClick={() => run(() => businessExit(game.sim, c.id), `Your share in ${c.name} sold.`)}>Cash out</button>
                </ButtonRow>
              </div>
            ))}
            {startup && <div className="listing holding-card">
              <span className="listing-name">{startup.name} <span className="meta">{startup.stage} · {startup.equityPct.toFixed(1)}% yours</span></span>
              <strong className="listing-price">{cashOf(game, local(startup.value))}</strong>
              <p className="meta">Run it from My Businesses.</p>
            </div>}
          </Group>
        </section>
      )}
    </div>
  );
}

/** As much of the debt as the company's own cash will cover. */
const affordable = (c: BusinessCompany): Money => (c.treasury.units < c.debt.units ? c.treasury : c.debt);

/** The decisions that actually need the owner: pay, borrowing, and what to do with cash. */
function BossCalls({ game, owned, lock, run }: { game: Game; owned: BusinessCompany[]; lock?: string; run: (fn: () => unknown, done?: string) => void }) {
  const calls = owned.flatMap((c) => {
    const list: { id: string; title: string; body: string; primary: { label: string; off?: string; action: () => void }; secondary?: { label: string; off?: string; action: () => void } }[] = [];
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
        primary: { label: 'Repay what the company can afford', off: c.treasury.units <= 0n ? 'The company has no cash to pay with.' : undefined, action: () => run(() => repayDebt(game.sim, c.id, affordable(c)), `Repaid ${cashOf(game, affordable(c))} from company cash.`) },
      });
    }
    if (spareCash(c).units > multiply(c.valuation, 0.1).units) {
      list.push({
        id: `${c.id}-cash`,
        title: `${c.name}: cash is piling up`,
        body: 'Take it out and it is yours to spend; leave it in and the company can grow, or absorb a bad year.',
        primary: { label: 'Take 10% of the cash', action: () => run(() => sweepDividend(game.sim, c.id, multiply(spareCash(c), 0.1)), 'Your share of it is paid out of the company cash.') },
        secondary: { label: 'Reinvest in growth', off: quarterlyBlocker(game.sim, c, 'marketing'), action: () => run(() => quarterlyAction(game.sim, c.id, 'marketing'), 'Brand campaign funded from company cash.') },
      });
    }
    return list;
  }).slice(0, 3);
  if (calls.length === 0) return null;
  const urgent = owned.some((c) => c.status === 'distressed' || c.staffMorale < 25);
  return (
    <Group title="Boss calls" meta={`${calls.length} waiting`} collapsible open={urgent}>
      <p className="meta">Quick choices for trouble that needs your attention.</p>
      {calls.map((call) => (
        <article className="boss-call" key={call.id}>
          <strong>{call.title}</strong>
          <p>{call.body}</p>
          <ButtonRow>
            <button data-nav type="button" disabled={Boolean(lock ?? call.primary.off)} title={lock ?? call.primary.off} onClick={call.primary.action}>{call.primary.label}</button>
            {call.secondary && <button data-nav type="button" disabled={Boolean(lock ?? call.secondary.off)} title={lock ?? call.secondary.off} onClick={call.secondary.action}>{call.secondary.label}</button>}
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

const QUARTERLY = [
  { id: 'marketing', label: 'Brand campaign', costs: true, done: 'the campaign is paid for, and the name gets about.' },
  { id: 'research', label: 'Fund research', costs: true, done: 'the money goes into new ideas.' },
  { id: 'cost_cuts', label: 'Cut costs', costs: false, done: 'prices go up two points and the staff notice.' },
  { id: 'layoffs', label: 'Let staff go', costs: false, done: 'some of the staff go, and the rest are quieter.' },
] as const;

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** Rounded down to two figures, so a button never offers £4,871.33. */
function tidy(m: Money, day: number): Money {
  const major = toMajor(m, day);
  if (major < 1) return zero(m.currency);
  const step = 10 ** Math.max(0, Math.floor(Math.log10(major)) - 1);
  return fromMajor(m.currency, Math.floor(major / step) * step, day);
}
const distinct = (sums: Money[]): Money[] => sums.filter((x, i) => x.units > 0n && sums.findIndex((y) => y.units === x.units) === i);

function CompanyCard({ open, game, c, lock, marketStake, run }: { open: boolean; game: Game; c: BusinessCompany; lock?: string; marketStake: Money; run: (fn: () => unknown, done?: string) => void }) {
  const m = (x: Money) => formatMoney(x, { date: game.state.day });
  const off = Boolean(lock);
    const sm = (x: Money) => signedOf(x, m);
  const monthlyProfit = projectedProfit(game.sim, c);
  const risk = riskWord(c, monthlyProfit);
  const growth = growthPlan(game.sim, c.id);
  const squeeze = maxProfitPlan(game.sim, c.id);
  const growthCost = multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 4);
  const growthFundsShort = fundsReason(game, growthCost);
  const notNow = (q: (typeof QUARTERLY)[number]) => quarterlyBlocker(game.sim, c, q.id) ?? (q.id === 'layoffs' && c.staff < 1 ? 'There is nobody to let go.' : q.costs && c.treasury.units <= 0n ? 'The company has no cash.' : undefined);
  const payout = multiply(spareCash(c), 0.1);
  const noPayout = dividendBlocker(c);
  const noListing = c.public ? undefined : listingBlocker(game.sim, c);
  const noLoan = borrowingBlocker(game.sim, c);
  const siteCost = unitCost(game.sim, c);
  const noSite = c.treasury.units < siteCost.units ? `A new site costs ${m(siteCost)}, and the company has ${m(c.treasury)}.` : undefined;
  const ownSums = distinct([0.1, 0.5].map((share) => tidy(multiply(game.state.player.money, share), game.state.day)));
  const borrowSums = (firm: BusinessCompany) => distinct([0.25, 0.5, 1].map((share) => tidy(multiply(borrowingRoom(firm), share), game.state.day)));
  return (
    <Group title={c.name} meta={`${SECTOR_LABELS[c.sector]} · ${c.public ? `listed${c.ticker ? ` ${c.ticker}` : ''}` : 'private'}`} tone="active" collapsible open={open}>
      <Pills>
        <Pill label="Status" value={c.status === 'distressed' ? 'In trouble' : 'Trading'} tone={c.status === 'operating' ? 'good' : c.status === 'distressed' ? 'bad' : 'neutral'} />
        <Pill label="Risk" value={risk.label} tone={risk.tone} />
        <Pill label="Reputation" value={Math.round(c.reputation)} tone={c.reputation >= 60 ? 'good' : c.reputation < 35 ? 'bad' : 'neutral'} />
        <Pill label="Your share" value={`${c.equityPct.toFixed(1)}%`} tone="accent" />
      </Pills>
      <Facts
        rows={[
          ['What it is worth', m(companyWorth(c))],
          ['Company cash', m(c.treasury)],
          ['Debt', m(c.debt)],
          ['Monthly profit', sm(monthlyProfit)],
          ['Sites · staff', `${c.units} · ${c.staff}`],
          ['Prices · morale', `${Math.round(c.marginBp / 100)}% · ${Math.round(c.staffMorale)}`],
          ...(c.public ? ([['Shares on sale · dividend', `${c.publicFloatPct.toFixed(1)}% · ${(c.dividendYield * 100).toFixed(1)}%`]] as [string, string][]) : []),
        ]}
      />
      {lock && <p className="meta">{lock}</p>}
      <h4>Boss calls</h4>
      <div className="plan-actions">
        <button data-nav type="button" className="primary" disabled={off || Boolean(growthFundsShort)} title={growthFundsShort} onClick={() => run(() => { injectCapital(game.sim, c.id, growthCost); tuneOperations(game.sim, c.id, { marketingBp: growth.changes.marketingBp, ...(growth.staffAdded ? { staff: c.staff + growth.staffAdded } : {}) }); }, `${c.name}: your money goes in, and ${growth.staffAdded ? `${growth.staffAdded === 1 ? 'one more person is' : 'two more people are'} taken on` : 'into advertising'}.`)}>
          <strong>Push growth</strong>
          <small>{growthFundsShort ?? `Put in ${m(growthCost)} · ${growth.staffAdded ? `${growth.staffAdded} more staff · ` : ''}about ${sm(growth.profit)}/mo`}</small>
        </button>
        <button data-nav type="button" disabled={off || Boolean(squeeze.blocker)} title={squeeze.blocker} onClick={() => run(() => pushMaxProfit(game.sim, c.id), `${c.name}: prices up, spending down${squeeze.staffCut ? `, and ${count(squeeze.staffCut, 'job')} gone` : ''}. The staff notice.`)}>
          <strong>{squeeze.profit.units > 0n ? 'Max profit' : 'Cut the losses'}</strong>
          <small>{squeeze.blocker ?? `${squeeze.staffCut ? `${count(squeeze.staffCut, 'job')} would go · ` : ''}${squeeze.profit.units > 0n ? `about ${sm(squeeze.profit)}/mo` : `it would still lose ${m({ currency: squeeze.profit.currency, units: -squeeze.profit.units })} a month`} · morale dips`}</small>
        </button>
        <button data-nav type="button" disabled={off || Boolean(noPayout)} title={noPayout} onClick={() => run(() => sweepDividend(game.sim, c.id, payout), `${c.name} pays you your share of ${m(payout)}.`)}>
          <strong>Take cash out</strong>
          <small>{noPayout ?? `${m(multiply(payout, c.equityPct / 100))} to you`}</small>
        </button>
      </div>
      {c.debt.units > 0n && (
        <>
          <h4>What it owes</h4>
          <ButtonRow>
            <button data-nav type="button" disabled={off || c.treasury.units <= 0n} title={c.treasury.units <= 0n ? 'The company has no cash to pay with.' : undefined} onClick={() => run(() => repayDebt(game.sim, c.id, affordable(c)), `${c.name} repays ${m(affordable(c))}.`)}>{c.treasury.units <= 0n ? 'No company cash to repay with' : `Repay ${m(affordable(c))} of ${m(c.debt)}`}</button>
          </ButtonRow>
        </>
      )}
      <details className="sub-details">
        <summary data-nav>Ownership, staff terms and finance</summary>
        <h4>Ownership and listing</h4>
        <ButtonRow>
          {c.public ? (
            <button data-nav type="button" disabled={off || Boolean(fundsReason(game, marketStake)) || c.publicFloatPct <= 0} title={c.publicFloatPct <= 0 ? 'No public float remains available.' : fundsReason(game, marketStake)} onClick={() => run(() => buyPosition(game.sim, c.id, 'public_stock', marketStake), 'Listed shares bought directly.')}>
              Buy listed shares · {cashOf(game, marketStake)}
            </button>
          ) : (
            <button data-nav type="button" disabled={off || Boolean(noListing)} title={noListing} onClick={() => run(() => ipo(game.sim, c.id, 20), `${c.name} is listed. A fifth of it now belongs to strangers, and their money is in the company account.`)}>
              List shares · sell 20%
            </button>
          )}
        </ButtonRow>
        {!c.public && noListing && <p className="meta">{noListing}</p>}
        <p className="meta">Your share {c.equityPct.toFixed(1)}% · shares on sale {c.publicFloatPct.toFixed(1)}% · the market price follows monthly company accounts.</p>
        <h4>Once a quarter</h4>
        <ButtonRow>
          {QUARTERLY.map((q) => {
            const why = notNow(q);
            return <button key={q.id} data-nav type="button" disabled={off || Boolean(why)} title={why} onClick={() => run(() => quarterlyAction(game.sim, c.id, q.id), `${c.name}: ${q.done}`)}>{q.label}</button>;
          })}
        </ButtonRow>
        {QUARTERLY.map((q) => ({ q, why: notNow(q) })).filter((x) => x.why).map(({ q, why }) => <p className="meta" key={q.id}>{q.label}: {why}</p>)}
        <h4>A new site</h4>
        <ButtonRow>
          <button data-nav type="button" disabled={off || Boolean(noSite)} title={noSite} onClick={() => run(() => scaleBusiness(game.sim, c.id, 1), `${c.name} opens a new site.`)}>Open a site · {m(siteCost)} of company cash</button>
        </ButtonRow>
        {noSite && <p className="meta">{noSite}</p>}
        <div className="fields">
          <Field label="Supplier terms">
            <select data-nav disabled={off} value={c.supplierStrategy} onChange={(e) => run(() => chooseSupplierStrategy(game.sim, c.id, e.target.value as typeof c.supplierStrategy), `${c.name} changes its suppliers.`)}>
              <option value="local">Local supplier</option>
              <option value="resilient">Resilient supply</option>
              <option value="discount">Discount supply</option>
            </select>
          </Field>
          <Field label="Staff terms">
            <select data-nav disabled={off} value={c.staffAgreement} onChange={(e) => run(() => chooseStaffAgreement(game.sim, c.id, e.target.value as typeof c.staffAgreement), `${c.name} has new staff terms.`)}>
              <option value="standard">Standard</option>
              <option value="union">Union agreement</option>
              <option value="lean">Lean staffing</option>
            </select>
          </Field>
        </div>
        <h4>Finance</h4>
        <ButtonRow>
          {!noLoan && borrowSums(c).map((sum) => (
            <button key={String(sum.units)} data-nav type="button" disabled={off} onClick={() => run(() => issueDebt(game.sim, c.id, sum), `${c.name} borrows ${m(sum)} and now owes ${m(add(c.debt, sum))}.`)}>Borrow {m(sum)}</button>
          ))}
          {ownSums.map((sum) => (
            <button key={`in-${sum.units}`} data-nav type="button" disabled={off} onClick={() => run(() => injectCapital(game.sim, c.id, sum), `${m(sum)} of your own goes into ${c.name}.`)}>Put in {m(sum)}</button>
          ))}
          {c.executives.length < 3 && (c.units >= 3 || c.public) && (
            <button data-nav type="button" disabled={off} onClick={() => run(() => appointExecutive(game.sim, c.id, 'Operations director'), `${c.name} has an operations director.`)}>Appoint executive</button>
          )}
          {game.state.player.paths.crime.active && (
            <button data-nav type="button" disabled={off} onClick={() => run(() => linkCrimeFront(game.sim, c.id), `${c.name} now has two sets of books.`)}>Use as a cash front</button>
          )}
          <button data-nav type="button" disabled={off} onClick={() => run(() => businessExit(game.sim, c.id), `Your share of ${c.name} is sold.`)}>Sell your share · {m(ownStake(c))}</button>
        </ButtonRow>
        <p className="meta">{noLoan ?? 'Interest is half a per cent a month. The bank lends up to half of what the company is worth, and that money cannot be paid out to you.'}</p>
      </details>
      <CompanyGrowth game={game} c={c} off={off} run={run} />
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
