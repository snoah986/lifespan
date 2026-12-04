import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney, multiply } from '../engine/money';
import { appointExecutive, buyMarketAsset, buyPosition, businessExit, buyoutListing, BUYOUT_BOARD, chooseStaffAgreement, chooseSupplierStrategy, foundBusiness, injectCapital, investPrivateVenture, issueDebt, linkCrimeFront, publicAssets, quarterlyAction, scaleBusiness, scaleBusinessToFranchise, sellPosition, sweepDividend, tuneOperations, VENTURE_BOARD } from '../world/business';
import type { BusinessCompany } from '../engine/state';
import type { BridgeSpec } from '../engine/bridges';

export type MarketTarget = { kind: 'company' | 'asset'; id: string };

export function BusinessPanel({ game, onChange, onMarket, onAutoMarket, onBridge, onAutoBridge }: { game: Game; onChange: () => void; onMarket: (target: MarketTarget) => void; onAutoMarket: (target: MarketTarget) => void; onBridge: (spec: BridgeSpec) => void; onAutoBridge: (spec: BridgeSpec) => void }) {
  const [name, setName] = useState('');
  const [sector, setSector] = useState<BusinessCompany['sector']>('retail');
  const state = game.state.business ?? { companies: [], positions: [], marketAssets: [] };
  const personalCapital = multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 52);
  const marketStake = multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 13);
  const assets = publicAssets(game.sim);
  const currency = game.state.player.money.currency;
  const showError = (error: unknown) => alert((error as Error).message);

  return <div>
    <h3>Markets &amp; Ventures</h3>
    <p className="meta">Personal cash: {formatMoney(game.state.player.money, { date: game.state.day })} · Portfolio positions: {state.positions.length}</p>

    <section>
      <h4>Start a business</h4>
      <form onSubmit={(e) => { e.preventDefault(); try { foundBusiness(game.sim, name, sector, personalCapital); setName(''); onChange(); } catch (err) { showError(err); } }}>
        <label>Company name <input value={name} onChange={(e) => setName(e.target.value)} placeholder="A local venture" /></label>
        <label>Sector <select value={sector} onChange={(e) => setSector(e.target.value as BusinessCompany['sector'])}>{['hospitality','retail','franchise','media','tech','logistics','finance','property'].map((x) => <option key={x}>{x}</option>)}</select></label>
        <button type="submit" disabled={game.state.player.money.units < personalCapital.units}>Found with one year of earnings ({formatMoney(personalCapital, { date: game.state.day })})</button>
      </form>
    </section>

    <section>
      <h4>Franchise marketplace</h4>
      <p className="meta">A local unit with brand fees and a defined rollout model.</p>
      <div className="actions">{(['coffee','convenience','gym','parcel'] as const).map((concept) => <button key={concept} onClick={() => { try { scaleBusinessToFranchise(game.sim, concept); onChange(); } catch (err) { showError(err); } }}>Buy {concept} franchise</button>)}</div>
    </section>

    <section>
      <h4>Local acquisition board</h4>
      <div className="actions">{BUYOUT_BOARD.map((listing) => <span key={listing.id}><button onClick={() => { try { buyoutListing(game.sim, listing.id); onChange(); } catch (err) { showError(err); } }}>Acquire {listing.name}</button> <button onClick={() => onBridge({ kind: 'buyout', listingId: listing.id })}>Negotiate (terminal)</button></span>)}</div>
    </section>

    <section>
      <h4>Private venture round</h4>
      <div className="actions">{VENTURE_BOARD.map((listing) => <span key={listing.id}><button onClick={() => { try { investPrivateVenture(game.sim, listing.id, 5); onChange(); } catch (err) { showError(err); } }}>Invest for 5%: {listing.name}</button> <button onClick={() => onBridge({ kind: 'venture', listingId: listing.id })}>Pitch for a stake (terminal)</button></span>)}</div>
    </section>

    <section>
      <h4>Markets</h4>
      {assets.map((asset) => {
        const localQuote = asset.currency === currency ? asset.price : game.sim.economy.convert(asset.price, currency, game.state.day);
        return <p key={asset.id}>
          <strong>{asset.ticker}</strong> · {asset.name} · {formatMoney(localQuote, { date: game.state.day })} · volatility {Math.round(asset.volatility * 100)}%
          <button onClick={() => { try { buyMarketAsset(game.sim, asset.id, marketStake); onChange(); } catch (err) { showError(err); } }}>Buy ({formatMoney(marketStake, { date: game.state.day })})</button>
          <button onClick={() => onMarket({ kind: 'asset', id: asset.id })}>Open market terminal</button>
          <button onClick={() => onAutoMarket({ kind: 'asset', id: asset.id })}>Auto-resolve market</button>
        </p>;
      })}
    </section>

    <section>
      <h4>Portfolio</h4>
      {state.positions.map((p) => {
        const company = state.companies.find((c) => c.id === p.companyId);
        const asset = assets.find((a) => a.id === p.assetId);
        return <p key={p.id}><strong>{company?.ticker ?? asset?.ticker ?? p.companyId}</strong> · {p.kind.replace('_', ' ')} · {p.shares.toFixed(3)} shares · current value {formatMoney(p.currentValue, { date: game.state.day })} · cost {formatMoney(p.invested, { date: game.state.day })}
          <button onClick={() => { try { sellPosition(game.sim, p.id); onChange(); } catch (err) { showError(err); } }}>Sell holding</button>
        </p>;
      })}
      {state.positions.length === 0 && <p className="meta">No positions yet. Buy a broad-market fund, sector shares, a private stake, or a speculative token.</p>}
    </section>

    {state.companies.map((c) => <section key={c.id}>
      <h4>{c.name} <small>· {c.sector} · {c.public ? `public ${c.ticker ? `(${c.ticker})` : ''}` : 'private'} · {c.status}</small></h4>
      <p>{c.units} operating unit{c.units === 1 ? '' : 's'} · {c.staff} staff · reputation {Math.round(c.reputation)} · treasury {formatMoney(c.treasury, { date: game.state.day })} · debt {formatMoney(c.debt, { date: game.state.day })}</p>
      <p>Valuation {formatMoney(c.valuation, { date: game.state.day })} · quarterly revenue {formatMoney(c.quarterlyRevenue, { date: game.state.day })} · costs {formatMoney(c.quarterlyCosts, { date: game.state.day })} · founder stake {c.equityPct.toFixed(1)}% · public float {c.publicFloatPct.toFixed(1)}% · dividend yield {(c.dividendYield * 100).toFixed(1)}%</p>
      <p>Operations: {Math.round(c.marginBp / 100)}% margin · marketing {Math.round(c.marketingBp / 100)}% · staff morale {Math.round(c.staffMorale)} · audit/insider heat {Math.round(c.auditHeat)}</p>
      {c.playerManaged && <p>Supply strategy: {c.supplierStrategy} · workforce agreement: {c.staffAgreement}</p>}
      {c.playerManaged && <div className="actions">
        <button onClick={() => { try { tuneOperations(game.sim, c.id, { marginBp: c.marginBp + 200 }); onChange(); } catch (err) { showError(err); } }}>Adjust pricing</button>
        <button onClick={() => { try { tuneOperations(game.sim, c.id, { marketingBp: c.marketingBp + 150 }); onChange(); } catch (err) { showError(err); } }}>Marketing push</button>
        <button onClick={() => { try { scaleBusiness(game.sim, c.id, 1); onChange(); } catch (err) { showError(err); } }}>Expand one unit</button>
        <button onClick={() => { try { tuneOperations(game.sim, c.id, { staff: c.staff + 2 }); onChange(); } catch (err) { showError(err); } }}>Hire staff</button>
        <button onClick={() => { try { issueDebt(game.sim, c.id, marketStake); onChange(); } catch (err) { showError(err); } }}>Take business loan</button>
        <button onClick={() => { try { injectCapital(game.sim, c.id, marketStake); onChange(); } catch (err) { showError(err); } }}>Inject personal capital</button>
        <button onClick={() => { try { quarterlyAction(game.sim, c.id, 'research'); onChange(); } catch (err) { showError(err); } }}>Fund R&amp;D</button>
        <button onClick={() => { try { quarterlyAction(game.sim, c.id, 'marketing'); onChange(); } catch (err) { showError(err); } }}>Fund brand campaign</button>
        <button onClick={() => { try { quarterlyAction(game.sim, c.id, 'cost_cuts'); onChange(); } catch (err) { showError(err); } }}>Cut costs</button>
        <button onClick={() => { try { quarterlyAction(game.sim, c.id, 'layoffs'); onChange(); } catch (err) { showError(err); } }}>Restructure staffing</button>
        <label>Supplier terms <select value={c.supplierStrategy} onChange={(e) => { chooseSupplierStrategy(game.sim, c.id, e.target.value as typeof c.supplierStrategy); onChange(); }}><option value="local">Local supplier</option><option value="resilient">Resilient supply</option><option value="discount">Discount supply</option></select></label>
        <label>Staff terms <select value={c.staffAgreement} onChange={(e) => { chooseStaffAgreement(game.sim, c.id, e.target.value as typeof c.staffAgreement); onChange(); }}><option value="standard">Standard</option><option value="union">Union agreement</option><option value="lean">Lean staffing</option></select></label>
        <button onClick={() => { try { sweepDividend(game.sim, c.id, multiply(c.treasury, 0.1)); onChange(); } catch (err) { showError(err); } }}>Sweep 10% treasury dividend</button>
        {game.state.player.paths.crime.active && <button onClick={() => { try { linkCrimeFront(game.sim, c.id); onChange(); } catch (err) { showError(err); } }}>Link as Crime cash front</button>}
        {c.public ? <button onClick={() => { try { buyPosition(game.sim, c.id, 'public_stock', marketStake, 1); onChange(); } catch (err) { showError(err); } }}>Buy own listed shares</button> : <><button onClick={() => onBridge({ kind: 'market', target: { kind: 'company', id: c.id }, deal: 'ipo' })}>IPO roadshow (terminal)</button> <button onClick={() => onAutoBridge({ kind: 'market', target: { kind: 'company', id: c.id }, deal: 'ipo' })}>IPO on the numbers</button></>}
        <button onClick={() => onMarket({ kind: 'company', id: c.id })}>Market terminal</button>
        <button onClick={() => onAutoMarket({ kind: 'company', id: c.id })}>Auto-resolve market</button>
        <button onClick={() => onBridge({ kind: 'market', target: { kind: 'company', id: c.id }, deal: 'board' })}>Board meeting (terminal)</button>
        <button onClick={() => onAutoBridge({ kind: 'market', target: { kind: 'company', id: c.id }, deal: 'board' })}>Board meeting on the papers</button>
        {c.executives.length < 3 && (c.units >= 3 || c.public) && <button onClick={() => { try { appointExecutive(game.sim, c.id, 'Operations director'); onChange(); } catch (err) { showError(err); } }}>Appoint executive</button>}
        <button onClick={() => { try { businessExit(game.sim, c.id); onChange(); } catch (err) { showError(err); } }}>Sell founder stake</button>
      </div>}
      {!c.playerManaged && <p className="meta">Passive private venture stake. Founder shares remaining: {c.equityPct.toFixed(1)}%.</p>}
      {c.executives.length > 0 && <p>Boardroom: {c.executives.map((x) => `${game.state.npcs[x.npcId]?.firstName ?? 'Director'} ${game.state.npcs[x.npcId]?.surname ?? ''} (${x.title}, competence ${x.competence}, loyalty ${x.loyalty}, scandal risk ${x.scandalRisk})`).join(' · ')}</p>}
    </section>)}
    {state.companies.length === 0 && <p className="meta">Start a company or buy from the local board to open its treasury, operations and market tools.</p>}
  </div>;
}
