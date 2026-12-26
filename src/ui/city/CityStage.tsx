/** The playable street, full screen, with only what you need written over it. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SceneBrief, SceneNeighbour, SceneResult } from '../../contracts/city';
import type { CityScene, SceneTick } from '../../render/city3d/scene';
import { byCity } from '../../world/countries';
import { motionReduced } from '../frame/uiSettings';
import './city.css';

export interface CityStageProps {
  brief: SceneBrief;
  title: string;
  /** Going home, or finishing a journey. */
  onDone: (r: SceneResult) => void;
  /** Used a door. Returns what happened there. */
  onPlace?: (placeId: string) => string;
  /** What a door offers, before it is used. */
  doorHint?: (placeId: string) => string;
  onPerson?: (n: SceneNeighbour) => void;
}

const minutes = (n: number): string => `${Math.floor(Math.max(0, n) / 60)}:${String(Math.floor(Math.max(0, n) % 60)).padStart(2, '0')}`;

export function CityStage({ brief, title, onDone, onPlace, doorHint, onPerson }: CityStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const city = useRef<CityScene>(undefined);
  const [tick, setTick] = useState<SceneTick>();
  const [said, setSaid] = useState<{ who?: string; text: string; key: number }>();
  const [stopped, setStopped] = useState(false);
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const calls = useRef({ onDone, onPlace, onPerson });
  calls.current = { onDone, onPlace, onPerson };
  const over = useRef(false);
  const finish = (arrived: boolean, skipped = false) => {
    if (over.current) return;
    over.current = true;
    calls.current.onDone({ sceneId: brief.id, arrived, seconds: Math.min(3600, city.current?.seconds() ?? 0), bumps: Math.min(99, city.current?.bumps() ?? 0), skipped });
  };
  const allowed = (brief.seconds ?? 0) * (slow ? 1.5 : 1);
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;

  useEffect(() => {
    let gone = false;
    void import('../../render/city3d/scene').then(({ mountCity }) => {
      if (gone || !host.current) return;
      try {
        city.current = mountCity(host.current, brief, {
          onTick: (t) => { setTick(t); if (brief.seconds && t.seconds > allowedRef.current + 25) finish(false); },
          onPlace: (id) => { const text = calls.current.onPlace?.(id); if (text) setSaid({ text, key: performance.now() }); },
          onPerson: (n) => { setSaid({ who: n.name, text: n.line, key: performance.now() }); calls.current.onPerson?.(n); },
          onLocked: (why) => setSaid({ text: why, key: performance.now() }),
          onArrive: () => finish(true),
        }, { calm: motionReduced() });
      } catch (e) { console.error('The street could not be drawn', e); setFailed(true); }
    }).catch(() => setFailed(true));
    return () => { gone = true; city.current?.destroy(); city.current = undefined; };
    // One scene for one brief.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brief]);

  useEffect(() => { city.current?.pause(stopped); }, [stopped]);
  useEffect(() => {
    let was = false;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setStopped((x) => !x); } };
    window.addEventListener('keydown', key, true);
    const poll = window.setInterval(() => { const now = navigator.getGamepads?.().find((g) => g?.connected)?.buttons[9]?.pressed === true; if (now && !was) setStopped((x) => !x); was = now; }, 60);
    return () => { window.removeEventListener('keydown', key, true); window.clearInterval(poll); };
  }, []);
  useEffect(() => { if (!said) return; const t = window.setTimeout(() => setSaid(undefined), 6500); return () => window.clearTimeout(t); }, [said]);

  const plan = brief.plan;
  const metric = byCity(plan.city, { london: false, new_york: false, berlin: true });
  const place = tick?.nearPlace ? plan.places.find((p) => p.id === tick.nearPlace) : undefined;
  const left = brief.seconds ? allowed - (tick?.seconds ?? 0) : undefined;
  const wheels = tick?.driving || brief.mode === 'car' || brief.mode === 'bicycle' || brief.mode === 'moped';
  const map = useMemo(() => ({ min: -165, span: 330 }), []);

  // Over everything, the menu and the clock included.
  return createPortal(
    <div className="city-stage" data-street role="application" aria-label={title}>
      <div className="city-canvas" ref={host} />
      {!tick && !failed && <div className="city-wait"><p>{title}</p></div>}
      {failed && <div className="city-wait"><p>This computer cannot draw the street.</p><button type="button" onClick={() => finish(false, true)}>Carry on without it</button></div>}
      {tick && (
        <>
          <div className="city-top">
            <span className="city-road">{tick.road}</span>
            <span className="city-area">{plan.district}, {brief.year}</span>
          </div>
          {brief.to && (
            <div className={`city-goal${left !== undefined && left < 10 ? ' hurry' : ''}`}>
              <svg viewBox="-12 -12 24 24" aria-hidden style={{ transform: `rotate(${tick.bearing ?? 0}rad)` }}><path d="M0 -9 L7 8 L0 4 L-7 8 Z" /></svg>
              <span><strong>{brief.to.name}</strong><small>{Math.round(tick.toGo ?? 0)} m</small></span>
              {left !== undefined && <b>{left >= 0 ? minutes(left) : `${minutes(-left)} late`}</b>}
            </div>
          )}
          <svg className="city-map" viewBox={`${map.min} ${map.min} ${map.span} ${map.span}`} aria-hidden>
            <rect x={map.min} y={map.min} width={map.span} height={map.span} rx="26" className="ground" />
            {plan.greens.map((g) => <rect key={g.kind} x={g.x - g.w / 2} y={g.z - g.d / 2} width={g.w} height={g.d} className="green" />)}
            {plan.roads.map((r, i) => (r.along === 'x' ? <line key={i} x1={r.x - r.length / 2} x2={r.x + r.length / 2} y1={r.z} y2={r.z} /> : <line key={i} x1={r.x} x2={r.x} y1={r.z - r.length / 2} y2={r.z + r.length / 2} />))}
            {!brief.to && plan.places.map((p) => <circle key={p.id} cx={p.door.x} cy={p.door.z} r="6" className={brief.shut[p.id] ? 'gone' : p.kind === 'home' ? 'home' : 'door'} />)}
            {!brief.to && brief.neighbours.map((n) => <circle key={n.npcId} cx={n.at.x} cy={n.at.z} r="4.5" className="known" />)}
            {brief.to && <circle cx={brief.to.spot.x} cy={brief.to.spot.z} r="10" className="goal" />}
            {tick.car && !tick.driving && <rect x={tick.car.x - 5} y={tick.car.z - 5} width="10" height="10" rx="2" className="mine" />}
            <g transform={`translate(${tick.x} ${tick.z}) rotate(${(tick.angle * 180) / Math.PI})`}><path d="M13 0 L-8 8 L-4 0 L-8 -8 Z" className="me" /></g>
          </svg>
          {wheels && <div className="city-speed"><b>{Math.round(tick.speed * (metric ? 3.6 : 2.237))}</b><small>{metric ? 'km/h' : 'mph'}</small></div>}
          {tick.car?.near && !tick.nearPerson && !said && !stopped && <button type="button" className="city-door" onClick={() => city.current?.use()}><kbd>E</kbd><span><strong>Your car</strong><small>Get in and drive</small></span></button>}
          {tick.driving && brief.car && tick.speed < 2.5 && !said && !stopped && <button type="button" className="city-door quiet" onClick={() => city.current?.use()}><kbd>E</kbd><span><small>Get out</small></span></button>}
          {(place || tick.nearPerson) && !(tick.car?.near && !tick.nearPerson) && !said && !stopped && (
            <button type="button" className="city-door" onClick={() => city.current?.use()}>
              <kbd>E</kbd>
              <span><strong>{tick.nearPerson?.name ?? place!.name}</strong><small>{tick.nearPerson ? 'Stop and talk' : doorHint?.(place!.id) ?? ''}</small></span>
            </button>
          )}
          {said && <div className="city-said" key={said.key} role="status">{said.who && <strong>{said.who}</strong>}<p>{said.text}</p></div>}
          <div className="city-keys">{wheels ? 'Arrows or WASD to drive. Space to stop.' : 'Arrows or WASD to walk. Shift to hurry. Drag to look round.'} <button type="button" onClick={() => setStopped(true)}>Esc: pause</button></div>
        </>
      )}
      {stopped && (
        <div className="city-pause">
          <h2>{title}</h2>
          <button data-nav data-autofocus type="button" autoFocus onClick={() => setStopped(false)}>Carry on</button>
          {brief.seconds && <button data-nav type="button" onClick={() => setSlow((x) => !x)}>{slow ? 'Usual time' : 'Give me half as long again'}</button>}
          <button data-nav type="button" onClick={() => finish(false, brief.kind === 'journey')}>{brief.kind === 'stroll' ? 'Go home' : brief.seconds ? 'Leave it to chance' : 'Skip the way home'}</button>
        </div>
      )}
    </div>,
    document.body,
  );
}
