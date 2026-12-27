/** Things worth doing yourself: the way there, one thing to decide, and the way home. */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SceneResult } from '../../contracts/city';
import type { Game } from '../../engine/game';
import { canDriveIn, chooseWay, finishJourney } from '../../systems/city/journey';
import { SHIFT, finishOuting, outingsOpen, type Outing } from '../../systems/city/outings';
import { weatherFor } from '../streetView';
import { CityStage } from './CityStage';
import { facesOf } from './faces';
import './city.css';

type Step = 'there' | 'moment' | 'shift' | 'back';
interface Trip { outing: Outing; step: Step; onTime: boolean; bumps: number; /** The job had something of its own ready when you got there. */ shift?: boolean; choice?: string; told?: string }

export interface OutingsProps {
  game: Game;
  onChange: () => void;
  /** The job's own game or difficult day, when it has one ready. Resolves to true when it opened. */
  onShift: () => Promise<boolean>;
  shiftReady: boolean;
}

/** A way home still to be made once the shift is over. Kept outside the page, because the shift takes the page's place. */
let waiting: { lifeId: string; day: number; trip: Trip } | undefined;

export function Outings({ game, onChange, onShift, shiftReady }: OutingsProps) {
  const s = game.state;
  const [trip, setTrip] = useState<Trip>();
  const [said, onSaid] = useState('');
  const sky = weatherFor(s.seed, s.day);
  const open = trip ? [] : outingsOpen(game.sim, sky);
  const blocked = game.blocked || Boolean(game.currentCard) || s.ended;

  // Back from the shift: the way home is still to do.
  useEffect(() => {
    if (!waiting || trip || blocked) return;
    const mine = waiting.lifeId === s.player.id && waiting.day === s.day ? waiting.trip : undefined;
    waiting = undefined;
    if (mine) setTrip({ ...mine, step: 'back' });
  });

  const end = (t: Trip, bumps = 0) => {
    setTrip(undefined);
    const text = finishOuting(game.sim, t.outing.id, { onTime: t.onTime, bumps: t.bumps + bumps, ...(t.choice ? { choice: t.choice } : {}) });
    onSaid([t.told, text].filter(Boolean).join(' '));
    onChange();
  };
  const arrived = (r: SceneResult) => {
    const t = trip!;
    const { outing } = t;
    if (outing.id !== 'work') { setTrip({ ...t, step: 'moment', onTime: r.arrived && r.seconds <= (outing.there.seconds ?? Infinity), bumps: r.bumps }); return; }
    // The journey settles lateness, and any dents on the way in.
    const told = finishJourney(game.sim, outing.there, r);
    const next: Trip = { ...t, told };
    if (!s.player.job) { setTrip(undefined); onSaid(told); onChange(); return; }
    setTrip({ ...next, step: 'moment', shift: shiftReady });
    onChange();
  };
  const work = () => {
    const t = { ...trip!, choice: SHIFT };
    waiting = { lifeId: s.player.id, day: s.day, trip: t };
    void onShift().then((opened) => {
      if (opened) { setTrip(undefined); return; }
      waiting = undefined;
      setTrip({ ...t, shift: false });
    });
  };
  const decide = (choice: string) => { const t = { ...trip!, choice }; if (t.outing.back) setTrip({ ...t, step: 'back' }); else end(t); };
  const skip = (o: Outing) => { onSaid(finishOuting(game.sim, o.id, { skipped: true })); onChange(); };

  if (!trip) {
    if (!open.length && !said) return null;
    return (
      <section className="outings" aria-label="Do it yourself">
        <h2>Do it yourself <small>Leave any of these and life carries on as usual</small></h2>
        {said && <p className="outing-said" role="status">{said}</p>}
        <ul>
          {open.map((o) => (
            <li key={o.id}>
              <p><strong>{o.label}</strong>{o.line}</p>
              <button data-nav type="button" className="outing-play" disabled={blocked} onClick={() => { onSaid(''); setTrip({ outing: o, step: 'there', onTime: true, bumps: 0 }); }}>Play</button>
              {o.id === 'work' && canDriveIn(game.sim) && <button data-nav type="button" className="link" disabled={blocked} onClick={() => { chooseWay(game.sim, 'car'); onChange(); }}>Take the car instead</button>}
              {o.id !== 'work' && <button data-nav type="button" className="link" disabled={blocked} onClick={() => skip(o)}>Skip to the end</button>}
            </li>
          ))}
        </ul>
      </section>
    );
  }
  const { outing } = trip;
  if (trip.step === 'there') return <CityStage key="there" brief={outing.there} faces={facesOf(game)} title={outing.title} onDone={arrived} />;
  if (trip.step === 'back' && outing.back) return <CityStage key="back" brief={outing.back} faces={facesOf(game)} title="The way home" onDone={(r) => end(trip, r.bumps)} />;
  const shift = outing.id === 'work' && trip.shift;
  return createPortal(
    <div className="outing-moment" role="dialog" aria-modal="true" aria-label={shift ? 'Your shift' : outing.moment.title}>
      <div>
        {trip.told && <p className="outing-told">{trip.told}</p>}
        {outing.id !== 'work' && !trip.onTime && <p className="outing-told">You are late.</p>}
        <h2>{shift ? 'Your shift' : outing.moment.title}</h2>
        <p>{shift ? 'You are at your place. The day is yours to run.' : outing.moment.body}</p>
        {shift ? <button data-nav data-autofocus autoFocus type="button" onClick={work}><strong>Take charge</strong></button> : outing.moment.choices.map((c, i) => (
          <button key={c.id} data-nav type="button" autoFocus={i === 0} {...(i === 0 ? { 'data-autofocus': true } : {})} disabled={Boolean(c.reason)} onClick={() => decide(c.id)}>
            <strong>{c.label}</strong>{(c.reason ?? c.hint) && <small>{c.reason ?? c.hint}</small>}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
