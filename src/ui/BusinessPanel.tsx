/**
 * Business tab: your companies, buying in (franchise, acquisition, venture), public markets and the portfolio.
 * Every action shows its price and, when it can't be taken, why (age, cash). Errors from the business ledger are
 * shown inline rather than in a blocking alert, so a gamepad player never gets stuck on a browser dialog.
 */
import { useEffect, useState } from 'react';
import type { Game } from '../engine/game';
import { add, formatMoney, multiply, zero, type Money } from '../engine/money';
import { formatDate } from '../engine/calendar';
import { appointExecutive, buyMarketAsset, buyPosition, businessExit, buyoutListing, BUYOUT_BOARD, chooseStaffAgreement, chooseSupplierStrategy, closeOption, estimateOptionPremium, foundBusiness, injectCapital, investPrivateVenture, ipo, issueDebt, linkCrimeFront, openOption, optionPayoutAtPrice, publicAssets, quarterlyAction, repayDebt, scaleBusiness, scaleBusinessToFranchise, sellPosition, sweepDividend, tuneOperations, VENTURE_BOARD } from '../world/business';
import type { BusinessCompany, MarketAsset, OptionContract, PortfolioPosition } from '../engine/state';
import { Action, ButtonRow, Facts, Field, Group, LockNote, PanelHead, Pill, Pills, adultReason, cashOf, fundsReason } from './kit';

const SECTORS: BusinessCompany['sector'][] = ['hospitality', 'retail', 'franchise', 'media', 'tech', 'logistics', 'finance', 'property'];

/** Franchise fee in weeks of average earnings and royalty — mirrors the specs in world/business.ts (display only). */
const FRANCHISES = [
  { id: 'coffee', label: 'High-street coffee', weeks: 30, royalty: 0.06 },
  { id: 'convenience', label: 'Neighbourhood convenience', weeks: 38, royalty: 0.05 },
  { id: 'gym', label: 'Local fitness', weeks: 48, royalty: 0.08 },
  { id: 'parcel', label: 'Parcel hub', weeks: 34, royalty: 0.04 },
] as const;

type BusinessTab = 'businesses' | 'deals' | 'stocks' | 'bag';

function majorAmount(value: string, currency: Money['currency']): Money {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) return zero(currency);
  return { currency, units: BigInt(Math.round(amount * (currency === 'GBP' ? 4800 : 100))) };
}

export function BusinessPanel({ game, wide, onToggleWide, onExitWorkspace, onAdvance, onChange }: { game: Game; wide: boolean; onToggleWide: () => void; onExitWorkspace: () => void; onAdvance: (mode: 'month' | 'year') => void; onChange: () => void }) {
  const [name, setName] = useState('');
  const [sector, setSector] = useState<BusinessCompany['sector']>('retail');
  const [view, setView] = useState<BusinessTab>('businesses');
  const [note, setNote] = useState<string>();
  const [orderPercent, setOrderPercent] = useState(10);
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
  const marketStake = customOrder ? majorAmount(customOrder, currency) : multiply(s.player.money, orderPercent / 100);
  const assets = publicAssets(game.sim);
  const selectedAsset = assets.find((asset) => asset.id === selectedAssetId) ?? assets[0]!;
  const optionStrike = multiply(selectedAsset.price, strikePercent / 100);
  const optionPremium = estimateOptionPremium(selectedAsset, contractCount, expiryMonths);
  const optionScenario = multiply(selectedAsset.price, optionSide === 'call' ? 1.2 : 0.8);
  const optionScenarioPayout = optionPayoutAtPrice(optionSide, optionStrike, contractCount, optionScenario);
  const local = (m: Money): Money => (m.currency === currency ? m : game.sim.economy.convert(m, currency, s.day));
  const options = (book.optionContracts ?? []).filter((option) => option.status === 'open');
  const selectedPositions = book.positions.filter((position) => position.assetId === selectedAsset.id && position.kind !== 'private_equity');
  const portfolio = [...book.positions.map((p) => p.currentValue), ...options.map((option) => option.currentValue)].reduce((sum, value) => add(sum, local(value)), zero(currency));
  const owned = book.companies.filter((c) => c.playerManaged && c.status !== 'exited');
  const passive = book.companies.filter((c) => !c.playerManaged && c.equityPct > 0);
  const businessValue = owned.reduce((sum, company) => add(sum, local(multiply(company.valuation, company.equityPct / 100))), zero(currency));
  const netWorth = add(add(s.player.money, portfolio), businessValue);
  const age = adultReason(game, 18, 'Running a business');
  const blocked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const lock = age ?? blocked;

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
      <PanelHead kicker="Business" title="Markets & Ventures">
        <Pills>
          <Pill label="Cash" value={cashOf(game, s.player.money)} tone="good" />
          <Pill label="Shares & bets" value={cashOf(game, portfolio)} />
          <Pill label="Businesses" value={owned.length} />
          <Pill label="Positions" value={book.positions.length} />
        </Pills>
      </PanelHead>
      {note && <p className="shift-note business-feedback" role="status" aria-live="polite">{note}</p>}
      <div className="business-tabs" role="tablist" aria-label="Business workspace">
        {([
          ['businesses', 'My Businesses'], ['deals', 'Deals'], ['stocks', 'Stocks'], ['bag', 'My Bag'],
        ] as const).map(([id, label]) => <button key={id} data-nav type="button" role="tab" aria-selected={view === id} className={view === id ? 'active' : ''} onClick={() => setView(id)}>{label}</button>)}
      </div>
      {age && (
        <LockNote title="Not yet">
          {age} You can look around now. Starting or buying a business and trading open when you are 18.
        </LockNote>
      )}

      {view === 'businesses' && <section className="business-view">
        <div className="business-view-heading"><div><h3>Your businesses</h3><p className="meta">Change prices, staffing, growth and cash plans. Results show up as time moves.</p></div><span className="market-regime-badge">{owned.length} owned</span></div>
        {owned.length ? owned.map((c, i) => <CompanyCard key={c.id} open={i === 0} game={game} c={c} lock={lock} marketStake={marketStake} run={run} />) : <Group title="No business yet" meta="Start with a small idea"><p className="meta">Try a shop, local service, studio or delivery business. You can build one in Deals.</p><button data-nav type="button" onClick={() => setView('deals')}>See business deals</button></Group>}
      </section>}

      {view === 'deals' && <section className="business-view">
        <div className="business-view-heading"><div><h3>Pick your next move</h3><p className="meta">Each deal uses your cash. Staff, demand, bills and competition shape what comes back.</p></div></div>
        <div className="deal-cards">
          <article className="deal-card"><span className="panel-kicker">Deal 1</span><h3>Start a Business</h3><p>Choose a name and line of work. Your first year of average pay becomes the opening cash pot.</p><p className="deal-cost">Cost to start <strong>{cashOf(game, personalCapital)}</strong></p>
            {!age ? <form onSubmit={(e) => { e.preventDefault(); run(() => { foundBusiness(game.sim, name, sector, personalCapital); setName(''); setView('businesses'); }, 'Your business is open.'); }}>
              <div className="fields"><Field label="Business name"><input data-nav value={name} onChange={(e) => setName(e.target.value)} placeholder="A local venture" maxLength={48} /></Field><Field label="What kind"><select data-nav value={sector} onChange={(e) => setSector(e.target.value as BusinessCompany['sector'])}>{SECTORS.map((x) => <option key={x} value={x}>{x[0]!.toUpperCase() + x.slice(1)}</option>)}</select></Field></div>
              <Action primary label="Open it" hint="You own the company. Monthly income can rise or fall with demand and costs." reason={blocked ?? fundsReason(game, personalCapital)} submit />
            </form> : <p className="meta">This move opens at 18.</p>}
          </article>
          <article className="deal-card"><span className="panel-kicker">Deal 2</span><h3>Buy a Franchise</h3><p>Use a known name and a ready-made setup. Pay up front, then share some sales with the brand owner.</p>
            {FRANCHISES.map((f) => { const cost = multiply(awe, f.weeks); const why = lock ?? fundsReason(game, cost); return <div className="deal-choice" key={f.id}><strong>{f.label}</strong><span>Buy-in {cashOf(game, cost)} · pays {Math.round(f.royalty * 100)}% of sales</span><button data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => run(() => scaleBusinessToFranchise(game.sim, f.id), `${f.label} franchise opened.`)}>Buy this</button></div>; })}
          </article>
          <article className="deal-card"><span className="panel-kicker">Deal 3</span><h3>Buy a Company / Pitch</h3><p>Take over a small local company or back a new team. Check the price and the people before you jump in.</p>
            <label className="plan-slider">Offer cut <strong>{buyoutDiscount}%</strong><input data-nav type="range" min="0" max="10" step="1" value={buyoutDiscount} onChange={(e) => setBuyoutDiscount(Number(e.target.value))} /></label>
            {BUYOUT_BOARD.map((l) => { const ask = multiply(awe, l.weeks); const offer = multiply(ask, 1 - buyoutDiscount / 100); const why = lock ?? fundsReason(game, offer); return <div className="deal-choice" key={l.id}><strong>{l.name}</strong><span>{l.units} unit(s) · {l.staff} staff · {l.sector} · asking {cashOf(game, ask)}</span><button data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => run(() => buyoutListing(game.sim, l.id, 1 - buyoutDiscount / 100), `Company bought for ${cashOf(game, offer)}.`)}>Offer {cashOf(game, offer)}</button></div>; })}
            <label className="plan-slider">Your share in a pitch <strong>{ventureStake}%</strong><input data-nav type="range" min="1" max="20" step="1" value={ventureStake} onChange={(e) => setVentureStake(Number(e.target.value))} /></label>
            {VENTURE_BOARD.map((l) => { const value = multiply(game.sim.economy.averageWeeklyEarnings(l.city === 'new_york' ? 'US' : 'UK', s.day), l.weeks); const cost = local(multiply(value, ventureStake / 100)); const why = lock ?? fundsReason(game, cost); return <div className="deal-choice" key={l.id}><strong>{l.name}</strong><span>{l.sector} · {l.city === 'london' ? 'London' : 'New York'} · whole company worth about {cashOf(game, local(value))}</span><button data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => run(() => investPrivateVenture(game.sim, l.id, ventureStake), `${ventureStake}% share bought.`)}>Buy {ventureStake}% · {cashOf(game, cost)}</button></div>; })}
          </article>
        </div>
      </section>}

      {view === 'stocks' && <section className="business-view stock-view">
      <div className="business-view-heading"><div><h3>Stocks and high-risk bets</h3><p className="meta">Prices move with the market and the world around it. You can lose money.</p></div></div>
      <div className="street-buzz"><span className="panel-kicker">Street Buzz / News</span><strong>{s.headlines?.at(-1)?.title ?? 'No big market story right now'}</strong><p>{s.headlines?.at(-1)?.text ?? 'Prices still move with sector mood and the wider economy.'}</p></div>
      <Group title="Pick a stock" meta={`${assets.length} choices`}>
        <div className="order-ticket">
          <div>
            <strong>Order size</strong>
            <p className="meta">Choose how much cash to use. Share buys do not borrow money.</p>
          </div>
          <div className="order-presets" role="group" aria-label="Order size as a share of cash">
            {[10, 25, 50, 100].map((percent) => <button key={percent} data-nav type="button" aria-pressed={!customOrder && orderPercent === percent} className={!customOrder && orderPercent === percent ? 'active' : ''} onClick={() => { setCustomOrder(''); setOrderPercent(percent); }}>{percent === 100 ? 'Max' : `${percent}%`}</button>)}
          </div>
          <label className="order-custom">Custom amount
            <span><input data-nav type="number" min="0" step="0.01" value={customOrder} onChange={(e) => setCustomOrder(e.target.value)} placeholder="Use a preset" /> <em>{currency === 'GBP' ? '£' : '$'}</em></span>
          </label>
          <div className="order-risk"><span>Ticket value</span><strong>{cashOf(game, marketStake)}</strong>{(marketStake.units <= 0n ? 'Choose an amount greater than zero.' : fundsReason(game, marketStake)) && <small>{marketStake.units <= 0n ? 'Choose an amount greater than zero.' : fundsReason(game, marketStake)}</small>}</div>
        </div>
        <div className="market-grid">{assets.map((asset) => {
          const why = lock ?? (marketStake.units <= 0n ? 'Choose an amount greater than zero.' : fundsReason(game, marketStake));
          const lastHeadline = s.headlines?.at(-1);
          return (
            <article className={`listing market-card${selectedAsset.id === asset.id ? ' selected' : ''}`} key={asset.id}>
              <div className="market-card-heading">
                <button data-nav type="button" className="market-select" aria-pressed={selectedAsset.id === asset.id} onClick={() => setSelectedAssetId(asset.id)}>{asset.ticker} <span className="meta">{asset.name}</span></button>
                <span className={`market-regime-badge ${asset.volatility >= 0.4 ? 'risk-high' : asset.volatility >= 0.15 ? 'risk-mid' : 'risk-low'}`}>{asset.volatility >= 0.4 ? 'Wild' : asset.volatility >= 0.15 ? 'Hot' : 'Steady'}</span>
              </div>
              <div className="market-quote-row">
                <div><span className="market-quote-label">Last quote</span><strong className="listing-price">{cashOf(game, local(asset.price))}</strong></div>
                <MarketSparkline asset={asset} />
              </div>
              <p className="meta">{asset.sector} · {asset.city === 'london' ? 'London' : 'New York'} · price swings about {Math.round(asset.volatility * 100)}%{asset.sector === 'memecoin' ? ' · very speculative' : ''}</p>
              {lastHeadline && <p className="market-catalyst"><span>World catalyst</span>{lastHeadline.title}</p>}
              {!age && (
                <ButtonRow>
                  <button data-nav type="button" disabled={Boolean(why)} title={why} onClick={() => run(() => buyMarketAsset(game.sim, asset.id, marketStake), 'Position opened.')}>
                    Buy {cashOf(game, marketStake)}
                  </button>
                  {asset.id === selectedAsset.id && selectedPositions.length > 0 && <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => run(() => selectedPositions.forEach((position) => sellPosition(game.sim, position.id)), `${asset.ticker} shares sold.`)}>Sell {asset.ticker}</button>}
                </ButtonRow>
              )}
            </article>
          );
        })}</div>
        <section className="asset-detail">
          <div className="asset-detail-head">
            <div><p className="panel-kicker">Selected asset</p><h3>{selectedAsset.ticker} · {selectedAsset.name}</h3><p className="meta">{selectedAsset.sector} · {selectedAsset.city === 'london' ? 'London' : 'New York'} · {Math.round(selectedAsset.volatility * 100)}% volatility · {selectedAsset.volatility >= 0.4 ? 'extreme-risk regime' : selectedAsset.volatility >= 0.15 ? 'high-volatility regime' : 'steadier regime'}</p></div>
            <strong>{cashOf(game, local(selectedAsset.price))}</strong>
          </div>
          <MarketHistory asset={selectedAsset} game={game} />
              <p className="market-catalyst"><span>Why it may move</span>{s.headlines?.at(-1)?.title ?? 'No fresh headline. The price follows its sector and the wider economy.'}</p>
          <div className="option-ticket">
            <div className="option-ticket-head"><div><p className="panel-kicker">High-Risk Bet</p><h4>Pick a direction</h4></div><div className="option-side"><button data-nav type="button" aria-pressed={optionSide === 'call'} className={optionSide === 'call' ? 'active' : ''} onClick={() => setOptionSide('call')}>Bet Up</button><button data-nav type="button" aria-pressed={optionSide === 'put'} className={optionSide === 'put' ? 'active' : ''} onClick={() => setOptionSide('put')}>Bet Down</button></div></div>
            <div className="option-controls">
              <label className="plan-slider">Bet size <strong>{contractCount} unit(s)</strong><input data-nav type="range" min="1" max="20" step="1" value={contractCount} onChange={(e) => setContractCount(Number(e.target.value))} /></label>
              <label className="plan-slider">Target price <strong>{strikePercent}% of today · {cashOf(game, local(optionStrike))}</strong><input data-nav type="range" min="80" max="120" step="5" value={strikePercent} onChange={(e) => setStrikePercent(Number(e.target.value))} /></label>
              <label className="plan-slider">Time limit <strong>{expiryMonths} months</strong><input data-nav type="range" min="1" max="24" step="1" value={expiryMonths} onChange={(e) => setExpiryMonths(Number(e.target.value))} /></label>
            </div>
            <div className="option-risk-preview"><span>Your stake <b>{cashOf(game, local(optionPremium))}</b></span><span>If it moves your way, it could be worth <b>{cashOf(game, local(optionScenarioPayout))}</b></span><span>Most you can lose <b>{cashOf(game, local(optionPremium))}</b></span><small>This is a high-risk bet. The price can move the wrong way. You cannot lose more than the stake shown here.</small></div>
            <button data-nav type="button" className="primary" disabled={Boolean(lock) || optionPremium.units <= 0n || Boolean(fundsReason(game, local(optionPremium)))} onClick={() => run(() => openOption(game.sim, selectedAsset.id, optionSide, contractCount, strikePercent / 100, expiryMonths), `Bet opened. Maximum loss is your ${cashOf(game, local(optionPremium))} stake.`)}>{optionSide === 'call' ? 'Place Bet Up' : 'Place Bet Down'} · stake {cashOf(game, local(optionPremium))}</button>
          </div>
        </section>
      </Group>
      </section>}

      {view === 'bag' && <section className="business-view">
        <div className="business-view-heading"><div><h3>Your money and stuff</h3><p className="meta">Cash plus shares, bets and your share of the companies you run.</p></div><Pill label="Net Worth" value={cashOf(game, netWorth)} tone="accent" /></div>
      <div className="bag-summary"><span>Cash <b>{cashOf(game, s.player.money)}</b></span><span>Stocks and bets <b>{cashOf(game, portfolio)}</b></span><span>Your businesses <b>{cashOf(game, businessValue)}</b></span></div>
      <Group title="Holdings" meta={book.positions.length || options.length ? cashOf(game, portfolio) : 'Nothing yet'}>
        {book.positions.length === 0 && options.length === 0 && <p className="meta">No positions yet. Buy shares, open a capped-risk option or take a private venture stake.</p>}
        {groupPositions(book.positions, local).map((holding) => {
          const { positions, shares, currentValue, invested, equityPct } = holding;
          const p = positions[0]!;
          const company = book.companies.find((c) => c.id === p.companyId);
          const asset = assets.find((a) => a.id === p.assetId);
          const gain = currentValue.units - invested.units;
          const gainPct = invested.units > 0n ? Number(gain) / Number(invested.units) * 100 : 0;
          const avgEntry = shares > 0 ? { currency, units: BigInt(Math.round(Number(invested.units) / shares)) } : zero(currency);
          return (
            <div className="listing holding-card" key={`${p.companyId}:${p.assetId}:${p.kind}`}>
              <span className="listing-name">
                {company?.ticker ?? asset?.ticker ?? company?.name ?? p.companyId} <span className="meta">{p.kind.replace(/_/g, ' ')} · {positions.length} lot{positions.length === 1 ? '' : 's'}</span>
              </span>
              <strong className="listing-price">{cashOf(game, currentValue)}</strong>
              <div className="holding-metrics"><span>Invested <b>{cashOf(game, invested)}</b></span><span>Avg entry / unit <b>{cashOf(game, avgEntry)}</b></span><span>Units <b>{shares.toFixed(3)}</b></span><span className={gain >= 0n ? 'gain-positive' : 'gain-negative'}>Unrealized P&amp;L <b>{gainPct >= 0 ? '+' : ''}{gainPct.toFixed(1)}% · {cashOf(game, { currency, units: gain >= 0n ? gain : -gain })}</b></span>{equityPct > 0 && <span>Equity <b>{equityPct.toFixed(1)}%</b></span>}</div>
              <ButtonRow>
                <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => run(() => positions.forEach((position) => sellPosition(game.sim, position.id, 0.5)), `Trimmed 50% of ${asset?.ticker ?? company?.ticker ?? 'holding'}.`)}>Trim 50%</button>
                <button data-nav type="button" disabled={Boolean(blocked)} onClick={() => run(() => positions.forEach((position) => sellPosition(game.sim, position.id)), `${asset?.ticker ?? company?.ticker ?? 'Holding'} closed.`)}>Close position</button>
              </ButtonRow>
            </div>
          );
        })}
        {options.map((option) => <OptionPosition key={option.id} game={game} option={option} asset={assets.find((asset) => asset.id === option.assetId)} local={local} run={run} blocked={blocked} />)}
      </Group>

      {passive.length > 0 && (
        <Group title="Company pitches you backed" meta={`${passive.length}`}>
          {passive.map((c) => (
            <div className="listing" key={c.id}>
              <span className="listing-name">{c.name}</span>
              <span className="listing-price">Your share · {cashOf(game, local(multiply(c.valuation, c.equityPct / 100)))}</span>
              <span className="meta">Company value {cashOf(game, local(c.valuation))} · you own {c.equityPct.toFixed(1)}%</span>
            </div>
          ))}
        </Group>
      )}
      </section>}
    </div>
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
  return <div className="listing holding-card option-position"><span className="listing-name">{asset?.ticker ?? option.assetId} {option.side.toUpperCase()} · {option.contracts} contract{option.contracts === 1 ? '' : 's'}</span><strong className="listing-price">{cashOf(game, local(option.currentValue))}</strong><div className="holding-metrics"><span>Strike <b>{cashOf(game, local(option.strike))}</b></span><span>Expires <b>{formatDate(option.expiryDay, game.state.region)}</b></span><span>Premium / max loss <b>{cashOf(game, local(option.premiumPaid))}</b></span><span className={profit >= 0n ? 'gain-positive' : 'gain-negative'}>Unrealized P&amp;L <b>{returnPct >= 0 ? '+' : ''}{returnPct.toFixed(1)}% · {cashOf(game, { currency: game.state.player.money.currency, units: profit >= 0n ? profit : -profit })}</b></span></div><ButtonRow><button data-nav type="button" disabled={Boolean(blocked)} onClick={() => run(() => closeOption(game.sim, option.id), `${asset?.ticker ?? option.assetId} option closed.`)}>Close contract</button></ButtonRow></div>;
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
  const profit = c.quarterlyRevenue.units - c.quarterlyCosts.units;
  const projectedRevenueDelta = multiply(c.quarterlyRevenue, marginDraft / Math.max(1, c.marginBp) * (1 + marketingDraft / 25_000) / (1 + c.marketingBp / 25_000) - 1);
  const projectedWageDelta = multiply(c.weeklyWage, (staffDraft - c.staff) * 12);
  const projectedFlow = { currency: c.treasury.currency, units: projectedRevenueDelta.units - projectedWageDelta.units };
  const projectedMonthlyProfit = Math.round(Number(profit / 3n) + Number(projectedFlow.units / 3n));
  const stakeValue = multiply(c.valuation, c.equityPct / 100);
  const riskLevel = c.auditHeat >= 60 || Math.abs(marginDraft - c.marginBp) >= 1500 || Math.abs(staffDraft - c.staff) >= 10 ? 'High' : c.auditHeat >= 35 || Math.abs(marginDraft - c.marginBp) >= 700 || Math.abs(staffDraft - c.staff) >= 5 ? 'Medium' : 'Lower';
  const projectedValuationDelta = multiply(projectedRevenueDelta, c.sector === 'tech' || c.sector === 'media' ? 1.1 : 0.45);
  const ownerStressDelta = staffDraft > c.staff ? 2 : staffDraft < c.staff ? 3 : 0;
  const moraleDelta = staffDraft > c.staff ? -2 : staffDraft < c.staff ? 2 : 0;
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
          ['Whole business value', m(c.valuation)],
          ['Your share is worth', m(stakeValue)],
          ['Cash in business', m(c.treasury)],
          ['Business loans', m(c.debt)],
          ['Last quarter after costs', `${profit < 0n ? '−' : ''}${m({ currency: c.quarterlyRevenue.currency, units: profit < 0n ? -profit : profit })}`],
          ['Locations · team', `${c.units} · ${c.staff}`],
          ['Price margin · team mood', `${Math.round(c.marginBp / 100)}% · ${Math.round(c.staffMorale)}`],
          ...(c.public ? ([['Float · yield', `${c.publicFloatPct.toFixed(1)}% · ${(c.dividendYield * 100).toFixed(1)}%`]] as [string, string][]) : []),
        ]}
      />
      {lock && <p className="meta">{lock}</p>}
      <h4>Your share</h4>
      <ButtonRow>
        {c.public ? (
          <button data-nav type="button" disabled={off || Boolean(fundsReason(game, marketStake)) || c.publicFloatPct <= 0} title={c.publicFloatPct <= 0 ? 'No public float remains available.' : fundsReason(game, marketStake)} onClick={() => run(() => buyPosition(game.sim, c.id, 'public_stock', marketStake), 'Listed shares bought directly.')}>
            Buy listed shares · {cashOf(game, marketStake)}
          </button>
        ) : (
          <button data-nav type="button" disabled={off} title="Floats 20% of founder equity if the reserve, reputation and compliance checks pass." onClick={() => run(() => ipo(game.sim, c.id, 20), 'IPO completed; 20% of available founder equity was floated into the market.') }>
            Launch IPO · float 20%
          </button>
        )}
      </ButtonRow>
      <p className="meta">Equity retained {c.equityPct.toFixed(1)}% · public float {c.publicFloatPct.toFixed(1)}% · the exchange price follows monthly company accounts.</p>
      <details className="sub-details">
        <summary data-nav>Operations and finance</summary>
        <h4>Operations</h4>
        <div className="operating-plan">
          <label className="plan-slider">Pricing / margin <strong>{(marginDraft / 100).toFixed(1)}%</strong>
            <input data-nav type="range" min="500" max="8000" step="100" value={marginDraft} disabled={off} onChange={(e) => setMarginDraft(Number(e.target.value))} />
          </label>
          <label className="plan-slider">Marketing intensity <strong>{(marketingDraft / 100).toFixed(1)}%</strong>
            <input data-nav type="range" min="0" max="3000" step="100" value={marketingDraft} disabled={off} onChange={(e) => setMarketingDraft(Number(e.target.value))} />
          </label>
          <label className="plan-slider">Staffing <strong>{staffDraft} people</strong>
            <input data-nav type="range" min="0" max={Math.max(20, c.staff + 20)} step="1" value={staffDraft} disabled={off} onChange={(e) => setStaffDraft(Number(e.target.value))} />
          </label>
          <div className="plan-preview"><span>Expected monthly profit after this change</span><strong className={projectedMonthlyProfit >= 0 ? 'gain-positive' : 'gain-negative'}>{projectedMonthlyProfit >= 0 ? '' : '−'}{cashOf(game, { currency: projectedFlow.currency, units: BigInt(Math.abs(projectedMonthlyProfit)) })}</strong><span>Possible value change <b>{projectedValuationDelta.units >= 0n ? '+' : '−'}{cashOf(game, { currency: projectedValuationDelta.currency, units: projectedValuationDelta.units >= 0n ? projectedValuationDelta.units : -projectedValuationDelta.units })}</b></span><span>Owner stress <b>{ownerStressDelta > 0 ? `+${ownerStressDelta}` : 'no change'} · team mood {moraleDelta > 0 ? '+' : ''}{moraleDelta}</b></span><span>Risk <b>{riskLevel}</b> · current warning level {Math.round(c.auditHeat)} / 100</span><small>Based on the latest quarter and current pay. Actual results can change with demand, bills and risk.</small></div>
          <button data-nav type="button" className="primary" disabled={off} onClick={() => run(() => tuneOperations(game.sim, c.id, { marginBp: marginDraft, marketingBp: marketingDraft, staff: staffDraft }), 'Operating plan applied; the next trading months will show the result.')}>Apply operating plan</button>
        </div>
        <ButtonRow>
          <button data-nav type="button" disabled={off} title={`Costs ${m(multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 52))} from company reserves.`} onClick={() => run(() => scaleBusiness(game.sim, c.id, 1), 'New unit opened; cash flow and exposure both increase.')}>Open a unit · {m(multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 52))}</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => tuneOperations(game.sim, c.id, { marketingBp: Math.min(3000, c.marketingBp + 150) }), 'Marketing intensity increased; spend and reach rise together.')}>Marketing push · +1.5 points</button>
        </ButtonRow>
        <h4>Quarterly decision</h4>
        <ButtonRow>
          <button data-nav type="button" disabled={off} title={`Uses up to 8% of treasury (${m(multiply(c.treasury, 0.08))}).`} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'research'), 'R&D funded; valuation potential rises while reserves fall.')}>Fund R&amp;D · 8% treasury</button>
          <button data-nav type="button" disabled={off} title={`Uses up to 6% of treasury (${m(multiply(c.treasury, 0.06))}).`} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'marketing'), 'Brand campaign launched; reserves fund added reach.')}>Brand campaign · 6% treasury</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'cost_cuts'), 'Costs tighten; staff morale takes a hit.')}>Cut costs · morale risk</button>
          <button data-nav type="button" disabled={off} onClick={() => run(() => quarterlyAction(game.sim, c.id, 'layoffs'), 'Workforce reduced; morale and reputation are exposed.')}>Restructure · morale risk</button>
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
          <button data-nav type="button" disabled={off || marketStake.units <= 0n} title={`Costs no upfront cash; adds ${m(marketStake)} of debt. Interest is 0.5% monthly. Owner stress +2.`} onClick={() => run(() => issueDebt(game.sim, c.id, marketStake), `Borrowed ${m(marketStake)}; monthly interest is 0.5% of the outstanding balance.`)}>Borrow {m(marketStake)}</button>
          <button data-nav type="button" disabled={off || marketStake.units <= 0n || Boolean(fundsReason(game, marketStake))} title={fundsReason(game, marketStake) ?? `Personal cash −${m(marketStake)}; reserves +${m(marketStake)} and valuation +80% of the injection. Owner stress +1.`} onClick={() => run(() => injectCapital(game.sim, c.id, marketStake), `Injected ${m(marketStake)} into company reserves.`)}>Inject {m(marketStake)}</button>
          <button data-nav type="button" disabled={off || c.debt.units <= 0n || c.treasury.units < c.debt.units} title={c.treasury.units < c.debt.units ? `Company treasury has ${m(c.treasury)}; full repayment needs ${m(c.debt)}.` : `Treasury −${m(c.debt)}; debt −${m(c.debt)}; owner stress −2.`} onClick={() => run(() => repayDebt(game.sim, c.id, c.debt), `Repaid ${m(c.debt)} of company debt.`)}>Repay debt · {m(c.debt)}</button>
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
