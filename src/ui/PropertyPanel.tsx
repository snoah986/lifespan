/**
 * Property tab: the portfolio's weekly balance sheet (rent − mortgage and costs = net), the live bank rate and news
 * effect, one-click manager delegation, and buy/sell in two clicks. Built so ten houses read as one table.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney, multiply } from '../engine/money';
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
import { Action, ButtonRow, Facts, Group, PanelHead, Pill, Pills } from './kit';

export function PropertyPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const [affordableOnly, setAffordableOnly] = useState(false);
  const s = game.state;
  const view = portfolioView(game.sim);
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
        <p className="meta">
          {view.manager
            ? 'The manager takes 8% of the rent and handles voids, repairs and tenants. The table already shows the fee.'
            : 'Without a manager a property can sit empty for a month, with the mortgage still due. The fee is 8% of the rent.'}
        </p>
        <Action
          label={view.manager ? 'Take the portfolio back' : 'Hand the portfolio to a manager'}
          hint={view.manager ? 'More rent, more weekends.' : 'One click: voids and repairs stop being your problem.'}
          onClick={manage}
        />
      </Group>

      <Group title="Buy" meta="Price · monthly mortgage · net cashflow" collapsible open>
        <div className="property-filter" role="group" aria-label="Property listings">
          <button data-nav type="button" aria-pressed={!affordableOnly} className={!affordableOnly ? 'active' : ''} onClick={() => setAffordableOnly(false)}>All listings</button>
          <button data-nav type="button" aria-pressed={affordableOnly} className={affordableOnly ? 'active' : ''} onClick={() => setAffordableOnly(true)}>I can afford</button>
        </div>
        <div className="property-buy">
          {(Object.keys(PROPERTY_KINDS) as PropertyKind[]).map((kind) => {
            const price = propertyPrice(game.sim, kind);
            const mortgage = estimateProperty(game.sim, kind, 'variable', 'mortgage');
            const cashDeal = estimateProperty(game.sim, kind, 'variable', 'cash');
            const deposit = depositFor(game.sim, kind);
            const cashReady = s.player.money.units >= price.units;
            const depositReady = s.player.money.units >= deposit.units;
            if (affordableOnly && !cashReady && !depositReady) return null;
            const monthlyMortgage = multiply(mortgage.mortgage, 52 / 12);
            const monthlyNet = multiply(mortgage.net, 52 / 12);
            const cashNet = multiply(cashDeal.net, 52 / 12);
            return (
              <div className="property-card" key={kind}>
                <strong>{PROPERTY_KINDS[kind].label}</strong>
                <p className="meta">{PROPERTY_KINDS[kind].hint}</p>
                <Facts rows={[
                  ['Price', money(price)],
                  ['Monthly cost', `${money(monthlyMortgage)}/mo`],
                  ['Net cashflow', `${money(monthlyNet)}/mo`],
                  ['If paid in cash', `${money(cashNet)}/mo net · no mortgage`],
                  ['Affordability', cashReady ? 'Cash ready' : depositReady ? `Deposit ${money(deposit)} ready` : `Needs ${money(deposit)}`],
                ]} />
                <div className="property-card-actions">
                  <button data-nav type="button" className="opening-apply" disabled={!cashReady} onClick={() => buy(kind, 'cash')}>
                    {cashReady ? 'Buy Cash' : 'Cash short'}
                  </button>
                  <button data-nav type="button" className="link" disabled={!depositReady} onClick={() => buy(kind, 'mortgage')}>
                    Mortgage
                  </button>
                </div>
                {!depositReady && <p className="meta">Needs a {money(deposit)} deposit.</p>}
              </div>
            );
          })}
        </div>
        {affordableOnly && <ButtonRow><button data-nav type="button" className="link" onClick={() => setAffordableOnly(false)}>Show all listings</button></ButtonRow>}
      </Group>
    </div>
  );
}
