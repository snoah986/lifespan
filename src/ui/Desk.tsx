import { formatDate } from '../engine/calendar';
import type { Game } from '../engine/game';
import { formatMoney, multiply } from '../engine/money';
import { netWorth } from '../engine/sim';
import { buyHome, contribute, homePrice, sellHome } from '../systems/finance';

export function Desk({ game, onChange }: { game: Game; onChange: () => void }) {
  const items = [...game.state.inbox].reverse();
  const assets = game.state.player.assets!;
  const price = homePrice(game.sim);
  const contribution = multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 4);
  const fame = game.state.player.paths.fame;
  return (
    <div className="desk">
      <p className="meta">Letters, bills, job notices and later email.</p>
      <article className="desk-item">
        <h3>Household accounts</h3>
        <p>Available cash: {formatMoney(game.state.player.money, { date: game.state.day })}</p>
        <p>Estimated net worth: {formatMoney(netWorth(game.state.player), { date: game.state.day })}</p>
        <p>Savings: {formatMoney(assets.savings, { date: game.state.day })} · Index fund: {formatMoney(assets.indexFund, { date: game.state.day })}</p>
        <p>Pension: {formatMoney(assets.pensionPot, { date: game.state.day })}</p>
        <p>Home: {assets.housing.tenure === 'renting' ? `Renting · typical purchase price ${formatMoney(price, { date: game.state.day })}` : `${assets.housing.tenure} · ${formatMoney(assets.housing.homeValue, { date: game.state.day })} · mortgage ${formatMoney(assets.housing.mortgageBalance, { date: game.state.day })}`}</p>
        {assets.housing.tenure === 'renting' ? <div className="choices">
          <button data-nav disabled={game.state.player.money.units < price.units / 10n} onClick={() => { buyHome(game.sim, 'fixed'); onChange(); }}>Buy with 10% deposit · fixed rate</button>
          <button data-nav disabled={game.state.player.money.units < price.units / 10n} onClick={() => { buyHome(game.sim, 'variable'); onChange(); }}>Buy with 10% deposit · variable rate</button>
        </div> : <button data-nav onClick={() => { sellHome(game.sim); onChange(); }}>Sell home</button>}
        <div className="choices">
          <button data-nav disabled={game.state.player.money.units < contribution.units} onClick={() => { contribute(game.sim, 'savings', contribution); onChange(); }}>Save {formatMoney(contribution, { date: game.state.day })}</button>
          <button data-nav disabled={game.state.player.money.units < contribution.units} onClick={() => { contribute(game.sim, 'indexFund', contribution); onChange(); }}>Invest same amount</button>
          <button data-nav disabled={game.state.player.money.units < contribution.units} onClick={() => { contribute(game.sim, 'pensionPot', contribution); onChange(); }}>Add to pension</button>
        </div>
        <p className="meta">Home values follow earnings; cash savings and pension keep pace with prices, while the broad index fund includes a modest long-run real return. Variable mortgages follow the historical bank rate when available.</p>
      </article>
      {(fame.active || fame.works?.length || fame.contracts?.length) && <article className="desk-item">
        <h3>Public life accounts</h3>
        <p>Fanbase: {fame.fanbase ?? 0}/100 · clout: {fame.clout ?? 0}/100 · reputation: {fame.reputation ?? 50}/100 · press heat: {fame.heat}/100</p>
        <p>{fame.works?.length ?? 0} released work(s) and {fame.contracts?.filter((c) => c.until > game.state.day).length ?? 0} active deal(s). Royalties and offers respond to audience size and reputation.</p>
      </article>}
      {items.length === 0 && <p className="empty">The desk is clear. Letters and account notices will arrive here.</p>}
      {items.map((item) => (
        <article key={item.id} className={`desk-item ${item.read ? 'read' : 'unread'}`}>
          <div className="desk-item-head">
            <span className="desk-kind">{item.kind.replace('_', ' ')}</span>
            <span className="meta">{formatDate(item.day, game.state.region)}</span>
          </div>
          <h3>{item.subject}</h3>
          <p className="meta">From {item.sender}</p>
          <p>{item.body}</p>
          <button data-nav className="link" onClick={() => { item.read = !item.read; onChange(); }}>
            Mark {item.read ? 'unread' : 'read'}
          </button>
        </article>
      ))}
    </div>
  );
}

