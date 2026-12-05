/**
 * Desk tab: household accounts (home, savings, pension), public-life accounts, and correspondence. Unread letters come
 * first; read ones fold into a collapsed archive so a long life doesn't make the drawer endless.
 */
import { useState } from 'react';
import { formatDate } from '../engine/calendar';
import type { Game } from '../engine/game';
import { multiply, sub } from '../engine/money';
import { netWorth } from '../engine/sim';
import type { Correspondence } from '../engine/state';
import { buyHome, contribute, homePurchase, sellHome } from '../systems/finance';
import { VEHICLE_KINDS, buyVehicle, ownedVehicle, sellVehicle, vehicleQuote } from '../systems/vehicles';
import { ButtonRow, Facts, Group, PanelHead, Pill, Pills, adultReason, cashOf, fundsReason } from './kit';

const ARCHIVE_PAGE = 25;

export function Desk({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const items = [...s.inbox].reverse();
  const unread = items.filter((i) => !i.read);
  const read = items.filter((i) => i.read);
  const [shown, setShown] = useState(ARCHIVE_PAGE);
  const [shownUnread, setShownUnread] = useState(ARCHIVE_PAGE);
  const [garageNote, setGarageNote] = useState<string>();
  const [affordableCarsOnly, setAffordableCarsOnly] = useState(true);
  const assets = s.player.assets!;
  const purchase = homePurchase(game.sim);
  const car = ownedVehicle(game.sim);
  const contribution = multiply(game.sim.economy.averageWeeklyEarnings(s.country, s.day), 4);
  const fame = s.player.paths.fame;
  const minor = adultReason(game, 18, 'Buying a home and investing');
  const homeWhy = minor ?? fundsReason(game, purchase.deposit);
  const cashHomeWhy = minor ?? fundsReason(game, purchase.price);
  const saveWhy = minor ?? fundsReason(game, contribution);
  const m = (x: Parameters<typeof cashOf>[1]) => cashOf(game, x);
  return (
    <div className="desk">
      <PanelHead kicker="Desk" title="Accounts & correspondence">
        <Pills>
          <Pill label="Cash" value={m(s.player.money)} tone="good" />
          <Pill label="Net worth" value={m(netWorth(s.player))} />
          <Pill label="Unread" value={unread.length} tone={unread.length ? 'accent' : 'neutral'} />
        </Pills>
      </PanelHead>

      <Group title="Household accounts" collapsible open={!minor}>
        <Facts
          rows={[
            ['Savings', m(assets.savings)],
            ['Index fund', m(assets.indexFund)],
            ['Pension', m(assets.pensionPot)],
            ['Home', assets.housing.tenure === 'renting' ? 'Renting' : `${assets.housing.tenure} · ${m(assets.housing.homeValue)}`],
            ...(assets.housing.tenure === 'renting' ? ([['Typical home', m(purchase.price)]] as [string, string][]) : ([['Mortgage', m(assets.housing.mortgageBalance)]] as [string, string][])),
          ]}
        />
        {minor && <p className="meta">{minor}</p>}
        {!minor && (
          <>
            {assets.housing.tenure === 'renting' ? (
              <>
                <h4>Buy a home</h4>
                <Facts rows={[
                  ['Price', m(purchase.price)],
                  ['Deposit (10%)', m(purchase.deposit)],
                  ['Monthly cost', `${m(purchase.monthly)}/mo`],
                  ['Can buy now', minor ? minor : !homeWhy ? (cashHomeWhy ? 'Yes · deposit ready' : 'Yes · cash or mortgage') : `No · need ${m(sub(purchase.deposit, s.player.money))} more`],
                ]} />
                <ButtonRow>
                  <button data-nav type="button" disabled={Boolean(cashHomeWhy)} title={cashHomeWhy} onClick={() => { buyHome(game.sim, 'cash'); onChange(); }}>Buy Cash</button>
                  <button data-nav type="button" disabled={Boolean(homeWhy)} title={homeWhy} onClick={() => { buyHome(game.sim, 'variable'); onChange(); }}>Mortgage</button>
                </ButtonRow>
                <details className="sub-details"><summary data-nav>Details</summary><p className="meta">Buy outright or take the standard variable mortgage with a 10% deposit.</p></details>
              </>
            ) : (
              <ButtonRow>
                <button data-nav type="button" onClick={() => { sellHome(game.sim); onChange(); }}>Sell home</button>
              </ButtonRow>
            )}
            <h4>Put away {m(contribution)}</h4>
            <ButtonRow>
              <button data-nav type="button" disabled={Boolean(saveWhy)} title={saveWhy} onClick={() => { contribute(game.sim, 'savings', contribution); onChange(); }}>Savings</button>
              <button data-nav type="button" disabled={Boolean(saveWhy)} title={saveWhy} onClick={() => { contribute(game.sim, 'indexFund', contribution); onChange(); }}>Index fund</button>
              <button data-nav type="button" disabled={Boolean(saveWhy)} title={saveWhy} onClick={() => { contribute(game.sim, 'pensionPot', contribution); onChange(); }}>Pension</button>
            </ButtonRow>
            <p className="note">Home values follow earnings; cash savings and pension keep pace with prices, while the index fund adds a modest long-run real return. Variable mortgages follow the historical bank rate where known.</p>
          </>
        )}
      </Group>

      <Group title="Garage" meta={car ? `${car.label} · ${m(multiply({ currency: car.weeklyPayment.currency, units: car.weeklyPayment.units + car.weeklyUpkeep.units }, 52 / 12))}/mo` : 'No car'} collapsible open={!car}>
        <p className="meta">A car is not an investment. Buy it outright and the running costs are yours; finance it and the loan is a weekly line in the household account.</p>
        {garageNote && <p className="shift-note">{garageNote}</p>}
        {car ? (
          <>
            <Facts rows={[
              ['Car', car.label],
              ['Value', m(car.value)],
              ['Loan left', m(car.loanBalance)],
              ['Monthly cost', `${m(multiply({ currency: car.weeklyPayment.currency, units: car.weeklyPayment.units + car.weeklyUpkeep.units }, 52 / 12))}/mo`],
            ]} />
            <ButtonRow>
              <button data-nav type="button" onClick={() => { setGarageNote(sellVehicle(game.sim)); onChange(); }}>Sell car</button>
            </ButtonRow>
          </>
        ) : (
          <>
          <div className="property-filter" role="group" aria-label="Car listings">
            <button data-nav type="button" aria-pressed={affordableCarsOnly} className={affordableCarsOnly ? 'active' : ''} onClick={() => setAffordableCarsOnly(true)}>Affordable now</button>
            <button data-nav type="button" aria-pressed={!affordableCarsOnly} className={!affordableCarsOnly ? 'active' : ''} onClick={() => setAffordableCarsOnly(false)}>All listings</button>
          </div>
          <div className="property-buy">
            {(Object.keys(VEHICLE_KINDS) as (keyof typeof VEHICLE_KINDS)[]).map((kind) => {
              const cashQuote = vehicleQuote(game.sim, kind, 'cash');
              const financeQuote = vehicleQuote(game.sim, kind, 'finance');
              const cashReady = s.player.money.units >= cashQuote.price.units;
              const depositReady = s.player.money.units >= financeQuote.deposit.units;
              if (affordableCarsOnly && !cashReady && !depositReady) return null;
              return (
                <div className="property-card" key={kind}>
                  <strong>{cashQuote.label}</strong>
                  <Facts rows={[
                    ['Price', m(cashQuote.price)],
                    ['Monthly cost', `${m(financeQuote.monthlyCost)}/mo`],
                    ['Can buy now', cashReady ? 'Yes · cash or finance' : depositReady ? 'Yes · deposit ready' : `No · need ${m(sub(financeQuote.deposit, s.player.money))} more`],
                  ]} />
                  <div className="property-card-actions">
                    <button data-nav type="button" className="opening-apply" disabled={!cashReady} title={cashReady ? undefined : `Need ${m(sub(cashQuote.price, s.player.money))} more.`} onClick={() => { setGarageNote(buyVehicle(game.sim, kind, 'cash')); onChange(); }}>Buy Cash</button>
                    <button data-nav type="button" className="link" disabled={!depositReady} title={depositReady ? undefined : `Need ${m(sub(financeQuote.deposit, s.player.money))} more for the deposit.`} onClick={() => { setGarageNote(buyVehicle(game.sim, kind, 'finance')); onChange(); }}>Finance</button>
                  </div>
                  <details className="sub-details"><summary data-nav>Details</summary><p className="meta">{VEHICLE_KINDS[kind].hint} Finance uses the standard deposit and monthly payment.</p></details>
                </div>
              );
            })}
          </div>
          {affordableCarsOnly && (Object.keys(VEHICLE_KINDS) as (keyof typeof VEHICLE_KINDS)[]).every((kind) => {
            const cash = vehicleQuote(game.sim, kind, 'cash');
            const finance = vehicleQuote(game.sim, kind, 'finance');
            return s.player.money.units < cash.price.units && s.player.money.units < finance.deposit.units;
          }) && <p className="meta">No cars fit your budget yet. Save up or show all listings.</p>}
          </>
        )}
      </Group>

      {(fame.active || fame.works?.length || fame.contracts?.length) && (
        <Group title="Public life accounts" collapsible>
          <Pills>
            <Pill label="Fanbase" value={fame.fanbase ?? 0} />
            <Pill label="Clout" value={fame.clout ?? 0} />
            <Pill label="Rep" value={fame.reputation ?? 50} tone={(fame.reputation ?? 50) >= 60 ? 'good' : (fame.reputation ?? 50) < 35 ? 'bad' : 'neutral'} />
            <Pill label="Press heat" value={fame.heat} tone={fame.heat >= 60 ? 'bad' : 'neutral'} />
          </Pills>
          <p className="note">
            {fame.works?.length ?? 0} released work(s) and {fame.contracts?.filter((c) => c.until > s.day).length ?? 0} active deal(s). Royalties and offers respond to audience size and reputation.
          </p>
        </Group>
      )}

      <h3 className="drawer-sub">
        Letters {unread.length > 0 && `· ${unread.length} unread`}
        {unread.length > 1 && (
          <button
            data-nav
            type="button"
            className="link inline-link"
            onClick={() => {
              for (const i of unread) i.read = true;
              onChange();
            }}
          >
            Mark all read
          </button>
        )}
      </h3>
      {items.length === 0 && <p className="meta">The desk is clear. Letters and account notices will arrive here.</p>}
      {unread.slice(0, shownUnread).map((item) => (
        <Letter key={item.id} game={game} item={item} onChange={onChange} />
      ))}
      {unread.length > shownUnread && (
        <button data-nav type="button" className="link" onClick={() => setShownUnread((n) => n + ARCHIVE_PAGE)}>
          Show {Math.min(ARCHIVE_PAGE, unread.length - shownUnread)} more unread
        </button>
      )}
      {read.length > 0 && (
        <Group title="Earlier correspondence" meta={`${read.length}`} collapsible open={unread.length === 0}>
          {read.slice(0, shown).map((item) => (
            <Letter key={item.id} game={game} item={item} onChange={onChange} />
          ))}
          {read.length > shown && (
            <button data-nav type="button" className="link" onClick={() => setShown((n) => n + ARCHIVE_PAGE)}>
              Show {Math.min(ARCHIVE_PAGE, read.length - shown)} more
            </button>
          )}
        </Group>
      )}
    </div>
  );
}

function Letter({ game, item, onChange }: { game: Game; item: Correspondence; onChange: () => void }) {
  return (
    <article className={`desk-item ${item.read ? 'read' : 'unread'}`}>
      <div className="desk-item-head">
        <span className="desk-kind">{item.kind.replace(/_/g, ' ')}</span>
        <span className="meta">{formatDate(item.day, game.state.region)}</span>
      </div>
      <h3>{item.subject}</h3>
      <p className="meta">From {item.sender}</p>
      <p>{item.body}</p>
      <button data-nav type="button" className="link" onClick={() => { item.read = !item.read; onChange(); }}>
        Mark {item.read ? 'unread' : 'read'}
      </button>
    </article>
  );
}
