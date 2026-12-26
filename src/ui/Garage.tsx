/** The car: buy it outright or on finance, or sell the one you have. */
import { licenceReason } from '../systems/ordinary/driving';
import { useState } from 'react';
import type { Game } from '../engine/game';
import { multiply, sub } from '../engine/money';
import { VEHICLE_KINDS, buyVehicle, fuelFillCost, fuelPermille, fuelRangeKm, ownedVehicle, sellVehicle, vehicleQuote } from '../systems/vehicles';
import { ButtonRow, Facts, Group, adultReason, cashOf } from './kit';

export function Garage({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [garageNote, setGarageNote] = useState<string>();
  const [affordableCarsOnly, setAffordableCarsOnly] = useState(true);
  const car = ownedVehicle(game.sim);
  const m = (x: Parameters<typeof cashOf>[1]) => cashOf(game, x);
  if (adultReason(game, 17, 'A car')) return null;
  const noLicence = licenceReason(game.sim);
  return (
    <Group title="Cars" meta={car ? `${car.label} · ${m(multiply({ currency: car.weeklyPayment.currency, units: car.weeklyPayment.units + car.weeklyUpkeep.units }, 52 / 12))}/mo` : 'No car'} collapsible open={Boolean(car)}>
      <p className="meta">A car is not an investment. Buy it outright and the running costs are yours; finance it and the loan is a weekly line in the household account.</p>
      {garageNote && <p className="shift-note">{garageNote}</p>}
      {car ? (
        <>
          <Facts rows={[
            ['Car', car.label],
            ['Value', m(car.value)],
            ['Loan left', m(car.loanBalance)],
            ['Monthly cost', `${m(multiply({ currency: car.weeklyPayment.currency, units: car.weeklyPayment.units + car.weeklyUpkeep.units }, 52 / 12))}/mo`],
            ['Fuel', `${Math.round(fuelPermille(car) / 10)}% · about ${Math.round(fuelRangeKm(car))} km left`],
            ['Fill the tank', fuelFillCost(game.sim, car).units > 0n ? m(fuelFillCost(game.sim, car)) : 'Already full'],
          ]} />
          <div className="meter" role="meter" aria-label="Fuel remaining" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fuelPermille(car) / 10)}>
            <span className="meter-label">Fuel left</span>
            <div className="track"><div className="fill good" style={{ width: `${fuelPermille(car) / 10}%` }} /></div>
            <strong className="meter-value">{Math.round(fuelPermille(car) / 10)}%</strong>
          </div>
          <p className="meta">Fill up with one tap when you reach a petrol station on the map. Older saves start with a full tank.</p>
          <ButtonRow>
            <button data-nav type="button" onClick={() => { setGarageNote(sellVehicle(game.sim)); onChange(); }}>Sell car</button>
          </ButtonRow>
        </>
      ) : (
        <>
        {noLicence && <p className="meta">{noLicence} You can look.</p>}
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
                  <button data-nav type="button" className="opening-apply" disabled={!cashReady || Boolean(noLicence)} title={cashReady ? undefined : `Need ${m(sub(cashQuote.price, s.player.money))} more.`} onClick={() => { setGarageNote(buyVehicle(game.sim, kind, 'cash')); onChange(); }}>Buy it</button>
                  <button data-nav type="button" className="link" disabled={!depositReady || Boolean(noLicence)} title={depositReady ? undefined : `Need ${m(sub(financeQuote.deposit, s.player.money))} more for the deposit.`} onClick={() => { setGarageNote(buyVehicle(game.sim, kind, 'finance')); onChange(); }}>Finance</button>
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
  );
}
