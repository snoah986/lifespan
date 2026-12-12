/**
 * Property tab: the portfolio's weekly balance sheet (rent − mortgage and costs = net), the live bank rate and news
 * effect, one-click manager delegation, and buy/sell in two clicks. Built so ten houses read as one table.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney, multiply, sub } from '../engine/money';
import {
  PROPERTY_KINDS,
  buyProperty,
  depositFor,
  estimateProperty,
  portfolioView,
  propertyPrice,
  sellProperty,
  setPropertyManager,
  type PropertyKind,
} from '../world/property';
import { LONDON_NEIGHBOURHOODS } from '../data/london';
import { NEW_YORK_NEIGHBOURHOODS } from '../data/locations';
import {
  moveHome,
  purchasePlan,
  remortgage,
  rentHome,
  sellHomeNow,
  takeMortgage,
  housingView,
  incomeMultipleForYear,
} from '../systems/housing';
import { yearOfDay } from '../engine/calendar';
import { Action, ButtonRow, Facts, Group, PanelHead, Pill, Pills } from './kit';

export function PropertyPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const [affordableOnly, setAffordableOnly] = useState(true);
  const s = game.state;
  const view = portfolioView(game.sim);
  const noAffordableProperties = affordableOnly && (Object.keys(PROPERTY_KINDS) as PropertyKind[]).every((kind) => s.player.money.units < depositFor(game.sim, kind).units && s.player.money.units < propertyPrice(game.sim, kind).units);
  const money = (value: Parameters<typeof formatMoney>[0]) => formatMoney(value, { date: s.day });
  const buy = (kind: PropertyKind, mode: 'mortgage' | 'cash') => {
    const text = buyProperty(game.sim, kind, 'variable', mode);
    setNote(text);
    onChange();
  };
  const sell = (id: string) => {
    setNote(sellProperty(game.sim, id));
    onChange();
  };
  const manage = () => {
    setNote(setPropertyManager(game.sim, !view.manager));
    onChange();
  };
  const home = housingView(game.sim);
  const plan = purchasePlan(game.sim, { termYears: 25 });
  const multiple = incomeMultipleForYear(yearOfDay(s.day));
  const streets = (s.city === 'new_york' ? NEW_YORK_NEIGHBOURHOODS : LONDON_NEIGHBOURHOODS)[s.player.socialClass].filter((n) => n !== s.player.neighbourhood);
  const act = (result: { ok: boolean; message: string }) => {
    setNote(result.message);
    onChange();
  };
  return (
    <div className="property-workspace">
      <PanelHead kicker="Property" title="The portfolio">
        <p className="meta">
          Every row is weekly: rent, minus the mortgage and running costs, is what actually reaches you. Rates come from
          the economy; headlines move them. A manager is one switch for the whole portfolio.
        </p>
        <Pills>
          <Pill label="Properties" value={String(view.rows.length)} />
          <Pill label="Rent" value={`${money(view.totals.rent)}/wk`} tone="good" />
          <Pill label="Net" value={`${money(view.totals.net)}/wk`} tone={view.totals.net.units >= 0n ? 'good' : 'bad'} />
          <Pill label="Equity" value={money(view.totals.equity)} tone="accent" />
          <Pill label="Bank rate" value={`${(view.bankRateBp / 100).toFixed(2)}%`} />
        </Pills>
        <p className={`meta${view.news.rateBp > 0 ? ' bad' : ''}`}>Market: {view.news.label}</p>
      </PanelHead>
      {note && <p className="shift-note">{note}</p>}

      <Group title="Your home" meta={home.tenure === 'renting' ? 'Renting' : home.tenure === 'mortgaged' ? 'Mortgaged' : 'Owned outright'} collapsible open>
        <Facts rows={[
          ['Tenure', home.tenure === 'renting' ? `${home.tenantKind ?? 'private'} let` : home.tenure === 'mortgaged' ? 'Mortgaged' : 'Owned outright'],
          ...(home.tenure === 'renting'
            ? ([['Rent', `${money(home.rentWeekly ?? plan.price)}/wk`]] as [string, string][])
            : ([['Value', money(home.homeValue)], ['Equity', money(home.equity)], ['Mortgage left', money(home.mortgageBalance)], ...(home.rateBp !== undefined ? ([['Rate', `${(home.rateBp / 100).toFixed(2)}% · ${home.monthsLeft} months left`]] as [string, string][]) : [])] as [string, string][])),
          ...(home.arrearsMonths > 0 ? ([['Arrears', `${home.arrearsMonths} months · ${money(home.arrearsOwed)}`]] as [string, string][]) : []),
          ...(home.arrearsWeeks > 0 ? ([['Arrears', `${home.arrearsWeeks} weeks · ${money(home.arrearsOwed)}`]] as [string, string][]) : []),
          ['Repossessions · evictions', `${home.history.repossessions} · ${home.history.evictions}`],
        ]} />
        <p className="meta">
          A home costs what {money(plan.price)} buys on this city’s market today. The lender wants {money(plan.deposit)} down and will lend up to {multiple}× a year’s income.
        </p>
        <ButtonRow>
          {home.tenure === 'renting' && (
            <button data-nav type="button" onClick={() => act(rentHome(game.sim))}>Sign a tenancy</button>
          )}
          {home.tenure === 'renting' && (
            <button data-nav type="button" disabled={!plan.canBuy} title={plan.reasons[0]} onClick={() => act(takeMortgage(game.sim, { termYears: 25, rateType: 'variable' }))}>Buy · mortgage</button>
          )}
          {home.tenure === 'mortgaged' && (
            <>
              <button data-nav type="button" onClick={() => act(remortgage(game.sim, 'fixed'))}>Remortgage · fixed</button>
              <button data-nav type="button" onClick={() => act(remortgage(game.sim, 'variable'))}>Remortgage · variable</button>
            </>
          )}
          {home.tenure !== 'renting' && (
            <button data-nav type="button" onClick={() => act(sellHomeNow(game.sim))}>Sell</button>
          )}
        </ButtonRow>
        {home.tenure === 'renting' && (
          <details className="sub-details"><summary data-nav>Move</summary>
            <p className="meta">A move is a new tenancy: the rent follows the street, and the deposit moves with it.</p>
            <div className="property-card-actions">
              {streets.slice(0, 4).map((street) => (
                <button data-nav type="button" className="link" key={street} onClick={() => act(moveHome(game.sim, street))}>{street}</button>
              ))}
            </div>
          </details>
        )}
        {!plan.canBuy && home.tenure === 'renting' && <p className="meta">{plan.reasons[0]}</p>}
      </Group>

      <Group title="Rent − mortgage and costs = net cashflow" meta={`${view.rows.length} owned`} collapsible open>
        {view.rows.length === 0 ? (
          <p className="meta">Nothing owned yet. Buying below adds the first row; the deposit is clean money.</p>
        ) : (
          <div className="property-table" role="table" aria-label="Property portfolio">
            <div className="property-row head" role="row">
              <span>Property</span>
              <span>Rent</span>
              <span>Mortgage</span>
              <span>Costs</span>
              <span>Net / wk</span>
              <span>Equity</span>
              <span />
            </div>
            {view.rows.map((row) => (
              <div className="property-row" role="row" key={row.property.id}>
                <span>
                  <strong>{PROPERTY_KINDS[row.property.kind].label}</strong>
                  <span className="meta"> {row.property.rateType} at {(row.rateBp / 100).toFixed(2)}%</span>
                </span>
                <span>{money(row.rent)}</span>
                <span>{money(row.mortgage)}</span>
                <span>{money(row.costs)}{view.manager ? ` + ${money(row.managerFee)} mgmt` : ''}</span>
                <span className={row.net.units >= 0n ? 'good' : 'bad'}>{money(row.net)}</span>
                <span>{money(row.equity)}</span>
                <span>
                  <button data-nav type="button" className="link" onClick={() => sell(row.property.id)}>
                    Sell
                  </button>
                </span>
              </div>
            ))}
            <div className="property-row total" role="row">
              <span>Total</span>
              <span>{money(view.totals.rent)}</span>
              <span>{money(view.totals.mortgage)}</span>
              <span>{money(view.totals.costs)}</span>
              <span className={view.totals.net.units >= 0n ? 'good' : 'bad'}>{money(view.totals.net)}</span>
              <span>{money(view.totals.equity)}</span>
              <span />
            </div>
          </div>
        )}
      </Group>

      <Group title="Property manager" meta={view.manager ? 'Running it' : 'You run it'} collapsible open>
        <p className="meta">Handles empty months, repairs and tenants for 8% of rent.</p>
        <Action
          label={view.manager ? 'Turn manager off' : 'Turn manager on'}
          hint={view.manager ? 'You handle tenants and repairs.' : 'One switch for the whole portfolio.'}
          onClick={manage}
        />
      </Group>

      <Group title="Buy a property" meta="Price · monthly cost · rent after costs" collapsible open>
        <div className="property-filter" role="group" aria-label="Property listings">
          <button data-nav type="button" aria-pressed={affordableOnly} className={affordableOnly ? 'active' : ''} onClick={() => setAffordableOnly(true)}>Affordable now</button>
          <button data-nav type="button" aria-pressed={!affordableOnly} className={!affordableOnly ? 'active' : ''} onClick={() => setAffordableOnly(false)}>All listings</button>
        </div>
        <div className="property-buy">
          {(Object.keys(PROPERTY_KINDS) as PropertyKind[]).map((kind) => {
            const price = propertyPrice(game.sim, kind);
            const mortgage = estimateProperty(game.sim, kind, 'variable', 'mortgage');
            const deposit = depositFor(game.sim, kind);
            const cashReady = s.player.money.units >= price.units;
            const depositReady = s.player.money.units >= deposit.units;
            if (affordableOnly && !cashReady && !depositReady) return null;
            const monthlyMortgage = multiply(mortgage.mortgage, 52 / 12);
            const monthlyNet = multiply(mortgage.net, 52 / 12);
            const moreNeeded = sub(deposit, s.player.money);
            const canBuyNow = cashReady || depositReady;
            return (
              <div className="property-card" key={kind}>
                <strong>{PROPERTY_KINDS[kind].label}</strong>
                <Facts rows={[
                  ['Price', money(price)],
                  ['Monthly cost', `${money(monthlyMortgage)}/mo`],
                  ['Net cashflow', `${money(monthlyNet)}/mo`],
                  ['Can buy now', canBuyNow ? cashReady ? 'Yes · cash or finance' : 'Yes · deposit ready' : `No · need ${money(moreNeeded)} more`],
                ]} />
                <div className="property-card-actions">
                  <button data-nav type="button" className="opening-apply" disabled={!cashReady} title={cashReady ? undefined : `Need ${money(sub(price, s.player.money))} more.`} onClick={() => buy(kind, 'cash')}>Buy Cash</button>
                  <button data-nav type="button" className="link" disabled={!depositReady} title={depositReady ? undefined : `Need ${money(moreNeeded)} more for the deposit.`} onClick={() => buy(kind, 'mortgage')}>Mortgage</button>
                </div>
                <details className="sub-details"><summary data-nav>Details</summary><p className="meta">{PROPERTY_KINDS[kind].hint} A {money(deposit)} deposit starts the standard variable mortgage.</p></details>
              </div>
            );
          })}
        </div>
        {noAffordableProperties && <p className="meta">Nothing fits your budget yet. Save up or show all listings.</p>}
      </Group>
    </div>
  );
}
