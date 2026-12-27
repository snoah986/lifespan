/** Somewhere to buy a car, a moped or a motorbike: the showroom in person, or the same stock on a phone. */
import { useEffect, useMemo, useState } from 'react';
import { CLASSES, CLASS_LABEL, PAINTS, carModel, isTwoWheeled, zeroToSixty, type CarClass, type CarModel } from '../data/cars';
import { yearOfDay } from '../engine/calendar';
import type { Game } from '../engine/game';
import { formatMoney, type Money } from '../engine/money';
import { carPicture, closeStudio } from '../render/city3d/studio';
import { finishTestDrive, testDriveBrief } from '../systems/city/testDrive';
import { byRegion } from '../world/countries';
import { buyBlocker, buyVehicle, fillUp, fillUpReason, forSale, fuelFillCost, fuelPermille, fuelRangeKm, inWords, ownedVehicle, partExchange, rideReason, sellVehicle, vehicleQuote } from '../systems/vehicles';
import { CityStage } from './city/CityStage';
import { facesOf } from './city/faces';
import { weatherFor } from './streetView';
import './carShop.css';

export interface CarShopProps { game: Game; onChange: () => void; /** On a phone you can buy, but not sit in one. */ where: 'phone' | 'store'; name?: string }

export function CarShop({ game, onChange, where, name }: CarShopProps) {
  const { sim } = game;
  const s = game.state;
  const year = yearOfDay(s.day);
  const stock = forSale(sim);
  const [cls, setCls] = useState<CarClass | 'all'>('all');
  const [open, setOpen] = useState<string>();
  const [paint, setPaint] = useState('red');
  const [said, setSaid] = useState('');
  const [trying, setTrying] = useState<string>();
  useEffect(() => closeStudio, []);
  const drive = useMemo(() => (trying ? testDriveBrief(sim, weatherFor(s.seed, s.day), trying, paint) : undefined), [trying]); // eslint-disable-line react-hooks/exhaustive-deps
  const cash = (m: Money): string => { const t = formatMoney(m, { date: s.day }); return /\d{3}\.\d\d$/.test(t) ? t.slice(0, -3) : t; };
  const kmh = byRegion(s.region, { uk: false, us: false, de: true });
  const fast = (c: CarModel): string => (kmh ? `${Math.round((c.top * 3.6) / 5) * 5} km/h` : `${Math.round((c.top * 2.237) / 5) * 5} mph`);
  const mine = ownedVehicle(sim);
  const back = partExchange(sim);
  const locked = game.blocked || s.ended ? 'Answer the card in front of you first.' : undefined;
  const shown = stock.filter((c) => cls === 'all' || c.class === cls).sort((a, b) => a.weeks - b.weeks);
  const c = stock.find((x) => x.id === open);
  const buy = (mode: 'cash' | 'finance') => { setSaid(buyVehicle(sim, c!.id, mode, paint)); setOpen(undefined); onChange(); };

  if (drive) return <CityStage brief={drive} faces={facesOf(game)} title="Test drive" leave="Hand the keys back" onDone={(r) => { const t = trying!; setTrying(undefined); setSaid(finishTestDrive(sim, t, r.bumps)); onChange(); }} />;
  return (
    <section className={`cars cars-${where}`} aria-label={where === 'phone' ? 'Cars for sale' : 'Showroom'}>
      <header>
        <h2>{name ?? (where === 'phone' ? 'Cars near you' : 'The showroom')}</h2>
        <p>You have {cash(s.player.money)}.{mine && back ? ` Your ${inWords(mine.label)} is worth ${back.units >= 0n ? cash(back) : 'less than you owe'} against another.` : ''}</p>
        {mine && <p className="car-fuel">{carModel(mine.kind).electric ? `Battery ${Math.round(fuelPermille(mine) / 10)}% · about ${Math.round(fuelRangeKm(mine))} km left.` : `Tank ${Math.round(fuelPermille(mine) / 10)}% full · about ${Math.round(fuelRangeKm(mine))} km left.`}</p>}
        {mine && !c && !fillUpReason(sim) && <button data-nav type="button" className="link" disabled={Boolean(locked)} onClick={() => { setSaid(fillUp(sim)); onChange(); }}>{carModel(mine.kind).electric ? 'Charge it' : 'Fill it up'} for {cash(fuelFillCost(sim, mine))}</button>}
        {mine && !c && <button data-nav type="button" className="link" disabled={Boolean(locked)} onClick={() => { setSaid(sellVehicle(sim)); onChange(); }}>Just sell mine</button>}
      </header>
      {said && <p className="cars-said" role="status">{said}</p>}
      {c ? (() => {
        const [all, loan] = [vehicleQuote(sim, c.id, 'cash'), vehicleQuote(sim, c.id, 'finance')];
        const [no, noLoan] = [locked ?? buyBlocker(sim, c.id, 'cash'), locked ?? buyBlocker(sim, c.id, 'finance')];
        const noTry = locked ?? rideReason(sim, c.id);
        const sixty = zeroToSixty(c);
        return (
          <div className="car-one">
            <button data-nav type="button" className="link" onClick={() => setOpen(undefined)}>Back to all of them</button>
            <img src={carPicture(c.id, paint, year, 1200, 560)} alt={`${c.name}, ${PAINTS.find((q) => q.id === paint)?.label.toLowerCase()}`} />
            <div className="car-paints" role="group" aria-label="Colour">{PAINTS.map((q) => <button key={q.id} data-nav type="button" aria-label={q.label} title={q.label} aria-pressed={q.id === paint} style={{ background: q.hex }} onClick={() => setPaint(q.id)} />)}</div>
            <h3>{c.name}</h3>
            <p className="car-line">{c.line}</p>
            <dl>
              <div><dt>Top speed</dt><dd>{fast(c)}</dd></div>
              {sixty && <div><dt>{kmh ? '0 to 100' : '0 to 60'}</dt><dd>{sixty} seconds</dd></div>}
              <div><dt>Gears</dt><dd>{c.gears === 1 ? 'One, electric' : c.gears}</dd></div>
              <div><dt>Costs to run</dt><dd>{cash({ ...all.weeklyUpkeep, units: (all.weeklyUpkeep.units * 52n) / 12n })} a month</dd></div>
            </dl>
            <div className="car-buy">
              <div><button data-nav type="button" className="car-go" disabled={Boolean(no)} onClick={() => buy('cash')}>Buy it, {cash(all.price)}</button>{no && <small>{no}</small>}</div>
              <div><button data-nav type="button" disabled={Boolean(noLoan)} onClick={() => buy('finance')}>{cash(loan.deposit)} down, then {cash({ ...loan.weeklyPayment, units: (loan.weeklyPayment.units * 52n) / 12n })} a month</button><small>{noLoan && noLoan !== no ? noLoan : 'For five years.'}</small></div>
              {where === 'store' ? <div><button data-nav type="button" disabled={Boolean(noTry)} onClick={() => { setSaid(''); setTrying(c.id); }}>Take it for a drive</button>{noTry && noTry !== no && <small>{noTry}</small>}</div> : <small>To try one first, go to the garage in {s.player.neighbourhood}.</small>}
            </div>
          </div>
        );
      })() : (
        <>
          <div className="car-kinds" role="group" aria-label="Kind">
            {(['all', ...CLASSES] as const).filter((k) => k === 'all' || stock.some((x) => x.class === k)).map((k) => <button key={k} data-nav type="button" aria-pressed={cls === k} onClick={() => setCls(k)}>{k === 'all' ? 'Everything' : CLASS_LABEL[k]}</button>)}
          </div>
          <ul className="car-grid">
            {shown.map((x, i) => {
              const price = vehicleQuote(sim, x.id, 'cash').price;
              const colour = PAINTS[(i * 3 + x.id.length) % PAINTS.length]!.id;
              return <li key={x.id}><button data-nav type="button" onClick={() => { setSaid(''); setPaint(colour); setOpen(x.id); }}><img src={carPicture(x.id, colour, year)} alt="" loading="lazy" className={isTwoWheeled(x.id) ? 'small' : ''} /><strong>{x.name}</strong><span>{cash(price)}</span></button></li>;
            })}
          </ul>
        </>
      )}
    </section>
  );
}
