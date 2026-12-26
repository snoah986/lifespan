/** One clear, one-tap fuel stop for a station POI in the city map. */
import { useState } from 'react';
import type { Game } from '../../engine/game';
import { fuelFillCost, fuelPermille, fuelRangeKm, ownedVehicle, refuelAtStation, type FuelStationVisit } from '../../systems/vehicles';
import { cashOf } from '../kit';

export function FuelPump({ game, station, playerPosition, onChange }: { game: Game; station: FuelStationVisit; playerPosition?: { x: number; z: number }; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const car = ownedVehicle(game.sim);
  if (!car) return <p className="meta">You need a car before you can fill up.</p>;

  const level = fuelPermille(car);
  const cost = fuelFillCost(game.sim, car);
  const full = level >= 1_000;
  const short = game.state.player.money.units < cost.units;
  const disabled = Boolean(game.blocked || game.state.ended || full || short);

  return (
    <div className="fuel-pump">
      <p className="meta">{car.label} · {Math.round(level / 10)}% full · about {Math.round(fuelRangeKm(car))} km left.</p>
      {note && <p role="status" className="shift-note">{note}</p>}
      {full ? (
        <p>The tank is full.</p>
      ) : (
        <>
          <button
            data-nav
            type="button"
            disabled={disabled}
            title={short ? `You need ${cashOf(game, { currency: cost.currency, units: cost.units - game.state.player.money.units })} more.` : undefined}
            onClick={() => { setNote(refuelAtStation(game.sim, station, playerPosition)); onChange(); }}
          >
            Fill tank · {cashOf(game, cost)}
          </button>
          {short && <p className="meta">You need {cashOf(game, { currency: cost.currency, units: cost.units - game.state.player.money.units })} more for a full tank.</p>}
        </>
      )}
    </div>
  );
}
