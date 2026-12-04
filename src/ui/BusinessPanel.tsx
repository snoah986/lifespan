import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney, money, multiply } from '../engine/money';
import { buyPosition, foundBusiness, ipo, issueDebt, scaleBusiness, sweepDividend, tuneOperations } from '../world/business';
import type { BusinessCompany } from '../engine/state';

export function BusinessPanel({ game, onChange, onMarket }: { game: Game; onChange: () => void; onMarket: (company: BusinessCompany) => void }) {
  const [name, setName] = useState(''); const [sector, setSector] = useState<BusinessCompany['sector']>('retail');
  const state = game.state.business ?? { companies: [], positions: [] };
  const capital = money(game.state.player.money.currency, BigInt(game.state.player.money.currency === 'USD' ? 100000 : 4800000));
  return <div><h3>Business &amp; portfolio</h3><p className="meta">Personal cash: {formatMoney(game.state.player.money, { date: game.state.day })} · Holdings: {state.positions.length}</p>
    <form onSubmit={(e) => { e.preventDefault(); try { foundBusiness(game.sim, name, sector, capital); setName(''); onChange(); } catch (err) { alert((err as Error).message); } }}>
      <label>Company name <input value={name} onChange={(e) => setName(e.target.value)} placeholder="A local venture" /></label>
      <label>Sector <select value={sector} onChange={(e) => setSector(e.target.value as BusinessCompany['sector'])}>{['hospitality','retail','franchise','media','tech','logistics','finance','property'].map(x => <option key={x}>{x}</option>)}</select></label>
      <button type="submit" disabled={game.state.player.money.units < capital.units}>Found ({formatMoney(capital, { date: game.state.day })})</button>
    </form>
    {state.companies.map(c => <section key={c.id}><h4>{c.name} <small>· {c.sector} · {c.public ? 'public' : 'private'}</small></h4><p>{c.units} unit{c.units === 1 ? '' : 's'} · treasury {formatMoney(c.treasury,{date:game.state.day})} · debt {formatMoney(c.debt,{date:game.state.day})} · valuation {formatMoney(c.valuation,{date:game.state.day})}</p>
      <p>Operations: {Math.round(c.marginBp/100)}% margin · {c.staff} staff · morale {Math.round(c.staffMorale)} · audit exposure {Math.round(c.auditHeat)}</p>
      <button onClick={() => { try { issueDebt(game.sim,c.id,multiply(capital,1)); onChange(); } catch {} }}>Borrow working capital</button> <button onClick={() => { try { scaleBusiness(game.sim,c.id,1); onChange(); } catch (err) { alert((err as Error).message); } }}>Open unit</button> <button onClick={() => { tuneOperations(game.sim,c.id,{marginBp:c.marginBp+300,staff:c.staff+1,marketingBp:c.marketingBp+100}); onChange(); }}>Raise prices, hire, and market</button> <button onClick={() => { try { sweepDividend(game.sim,c.id,multiply(c.treasury,0.1)); onChange(); } catch {} }}>Pay 10% dividend</button> {c.public ? <><button onClick={()=>{try{buyPosition(game.sim,c.id,'public_stock',multiply(capital,0.25),1);onChange();}catch(err){alert((err as Error).message)}}}>Buy shares</button><button onClick={()=>{try{buyPosition(game.sim,c.id,'memecoin',multiply(capital,0.1));onChange();}catch(err){alert((err as Error).message)}}}>Speculative token position</button></> : <button onClick={()=>{try{ipo(game.sim,c.id);onChange();}catch(err){alert((err as Error).message)}}}>Launch IPO (sell 20%)</button>} <button onClick={() => onMarket(c)}>Market terminal</button>
    </section>)}{state.companies.length === 0 && <p className="meta">Start with one company; its treasury and valuation become the market session’s target.</p>}</div>;
}
