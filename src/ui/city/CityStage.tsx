/** The playable street, full screen, with only what you need written over it. */
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SceneBrief, SceneNeighbour, SceneResult } from '../../contracts/city';
import type { CityScene, SceneTick } from '../../render/city3d/scene';
import { liveMapFor, type LiveMap } from '../../render/city3d/map/live';
import { byCity } from '../../world/countries';
import type { Gearbox } from '../../render/city3d/drive';
import { carModel, isTwoWheeled } from '../../data/cars';
import { GEARBOXES, readGearbox, writeGearbox } from './gearbox';
import { motionReduced } from '../frame/uiSettings';
import type { Game } from '../../engine/game';
import { finishDrive } from '../../systems/city/journey';
import { FuelPump } from './FuelPump';
import { StreetMap } from './StreetMap';
import { personPrompt, placePrompt } from './prompts';
import { streetKey } from './streetKeys';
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
  /** What stopping is called, when it is not going home. */
  leave?: string;
  game?: Game;
  onChange?: () => void;
  /** Still there, but out of sight and stood still: a page is open over it. */
  hidden?: boolean;
  /** What taking out the phone shows. Nobody without one has this. */
  phone?: (close: () => void) => ReactNode;
  /** Said once the street is there: how much time has gone by. */
  arrival?: string;
}

const minutes = (n: number): string => `${Math.floor(Math.max(0, n) / 60)}:${String(Math.floor(Math.max(0, n) % 60)).padStart(2, '0')}`;

/** Part of the rev counter, from one share of the dial to another. */
const arc = (from: number, to: number): string => { const at = (k: number): string => { const a = Math.PI * (0.86 + k * 1.28); return `${(Math.cos(a) * 50).toFixed(2)} ${(Math.sin(a) * 50).toFixed(2)}`; }; return `M${at(from)} A50 50 0 ${(to - from) * 1.28 > 1 ? 1 : 0} 1 ${at(to)}`; };

/** The streets on the small map. Drawn again only when a new stretch of them arrives. */
const RealRoads = memo(function RealRoads({ map }: { map: LiveMap; version: number }) {
  return <>{map.roads().map((r, i) => <polyline key={i} points={r.points.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(' ')} style={{ strokeWidth: Math.max(4, r.width) }} />)}</>;
});

export function CityStage({ brief, title, onDone, onPlace, doorHint, onPerson, leave, game, onChange, hidden = false, phone, arrival }: CityStageProps) {
  const [box, setBox] = useState<Gearbox>(readGearbox);
  const host = useRef<HTMLDivElement>(null);
  const city = useRef<CityScene>(undefined);
  const [tick, setTick] = useState<SceneTick>();
  const [streetMap, setStreetMap] = useState<LiveMap>();
  const [said, setSaid] = useState<{ who?: string; text: string; key: number }>();
  const [stopped, setStopped] = useState(false);
  const [phoneOut, setPhoneOut] = useState(false);
  const [mapOn, setMapOn] = useState(true);
  const [chartOpen, setChartOpen] = useState(false);
  const [waypoint, setWaypoint] = useState<{ id: string; name: string; x: number; z: number }>();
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
  /** Their own car, out for its own sake: the miles so far come out of its tank. A journey to work settles its own. */
  const settled = useRef(0);
  const settle = () => {
    if (!game || !brief.car || brief.kind !== 'stroll') return;
    const km = (city.current?.metres() ?? 0) / 1000 - settled.current;
    if (km < 0.05) return;
    settled.current += km; finishDrive(game.sim, 0, km); onChange?.();
  };
  const settleRef = useRef(settle); settleRef.current = settle;
  const allowed = (brief.seconds ?? 0) * (slow ? 1.5 : 1);
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;

  useEffect(() => {
    let gone = false;
    void Promise.all([import('../../render/city3d/scene'), liveMapFor(brief.plan, brief.year, { from: brief.from, driving: wheels, people: brief.neighbours.map((n) => n.at), ...(brief.to ? { to: brief.to.spot } : {}) }).catch(() => undefined)]).then(([{ mountCity }, map]) => {
      if (gone || !host.current) return;
      setStreetMap(map);
      try {
        city.current = mountCity(host.current, brief, {
          onTick: (t) => { setTick(t); if (brief.seconds && t.seconds > allowedRef.current + 25) finish(false); },
          onPlace: (id) => { const text = calls.current.onPlace?.(id); if (text) setSaid({ text, key: performance.now() }); },
          onPerson: (n) => { setSaid({ who: n.name, text: n.line, key: performance.now() }); calls.current.onPerson?.(n); },
          onLocked: (why) => setSaid({ text: why, key: performance.now() }),
          onArrive: () => finish(true),
        }, { calm: motionReduced(), gearbox: readGearbox(), ...(map ? { liveMap: map } : {}) });
        if (stillRef.current) city.current.pause(true);
      } catch (e) { console.error('The street could not be drawn', e); setFailed(true); }
    }).catch(() => setFailed(true));
    return () => { gone = true; settleRef.current(); settled.current = 0; city.current?.destroy(); city.current = undefined; setTick(undefined); };
    // One scene for one brief.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brief]);

  // A new stroll starts with no old waypoint or map left over.
  useEffect(() => { setWaypoint(undefined); setChartOpen(false); }, [brief]);

  const still = stopped || phoneOut || hidden || chartOpen;
  const stillRef = useRef(still); stillRef.current = still;
  useEffect(() => { city.current?.pause(still); }, [still]);
  // Nobody reads a phone at thirty miles an hour. Pull over first.
  const takeOut = () => {
    if (hidden || stopped || chartOpen || !phone || !tick) return;
    if (!phoneOut && wheels && tick.speed > 1) setSaid({ text: 'Pull over first.', key: performance.now() });
    else setPhoneOut(!phoneOut);
  };
  const keysRef = useRef({ hidden, phoneOut, chartOpen, takeOut }); keysRef.current = { hidden, phoneOut, chartOpen, takeOut };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { 
      const now = keysRef.current;
      if (now.hidden) return;
      // Letters typed into the map search belong to the field; Escape still closes the top overlay.
      const t = e.target as HTMLElement | null;
      const typing = Boolean(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable));
      const act = streetKey(e, { hidden: now.hidden, phoneOut: now.phoneOut, chartOpen: now.chartOpen, typing });
      if (act === 'none') return;
      e.preventDefault(); e.stopPropagation();
      if (act === 'close-map') setChartOpen(false);
      else if (act === 'close-phone') setPhoneOut(false);
      else if (act === 'toggle-pause') setStopped((x) => !x);
      else if (act === 'phone') now.takeOut();
      else if (act === 'toggle-map') setChartOpen((x) => !x);
      else if (act === 'toggle-mini-map') setMapOn((x) => !x);
    };
    window.addEventListener('keydown', key, true);
    // Start pauses, up on the D-pad takes the phone out, B puts either away, Back shows or hides the map.
    const held = [false, false, false, false];
    const poll = window.setInterval(() => {
      const b = navigator.getGamepads?.().find((g) => g?.connected)?.buttons;
      const at = keysRef.current;
      const hit = [9, 12, 1, 8].map((n, i) => { const on = b?.[n]?.pressed === true; const fresh = on && !held[i]; held[i] = on; return fresh; });
      if (at.hidden) return;
      if (hit[0]) { if (at.chartOpen) setChartOpen(false); else if (at.phoneOut) setPhoneOut(false); else setStopped((x) => !x); }
      if (hit[1] && !at.phoneOut && !at.chartOpen) at.takeOut();
      if (hit[2]) { setPhoneOut(false); setStopped(false); setChartOpen(false); }
      if (hit[3] && !at.phoneOut) setChartOpen((x) => !x);
    }, 60);
    return () => { window.removeEventListener('keydown', key, true); window.clearInterval(poll); };
  }, []);
  const here = tick !== undefined;
  useEffect(() => { if (here && arrival) setSaid({ text: arrival, key: performance.now() }); }, [here]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!said) return; const t = window.setTimeout(() => setSaid(undefined), 6500); return () => window.clearTimeout(t); }, [said]);

  const plan = brief.plan;
  const metric = byCity(plan.city, { london: false, new_york: false, berlin: true });
  const district = tick?.district ?? plan.district;
  const place = tick?.nearPlace ? plan.places.find((p) => p.id === tick.nearPlace) : undefined;
  const doorWords = place ? doorHint?.(place.id) : undefined;
  const prompt = place ? placePrompt(place, { ...(doorWords ? { hint: doorWords } : {}), ...(brief.shut[place.id] ? { shut: brief.shut[place.id]! } : {}) }) : undefined;
  const person = tick?.nearPerson ? personPrompt(tick.nearPerson.name) : undefined;
  const setWay = (placeId: string) => {
    const door = streetMap?.doors.find((d) => d.id === placeId);
    if (!door) { setSaid({ text: 'That door is not on this street.', key: performance.now() }); return; }
    const name = plan.places.find((p) => p.id === placeId)?.name ?? door.name;
    setWaypoint({ id: placeId, name, x: door.x, z: door.z });
    setChartOpen(false);
    city.current?.setGoal({ x: door.x, z: door.z });
  };
  const clearWay = () => { setWaypoint(undefined); city.current?.setGoal(undefined); };
  const left = brief.seconds ? allowed - (tick?.seconds ?? 0) : undefined;
  const wheels = tick?.driving || brief.mode === 'car' || brief.mode === 'bicycle' || brief.mode === 'moped';
  const engine = tick?.engine;
  const bike = isTwoWheeled(brief.ride?.model) && !brief.vehicle;
  const pickBox = (b: Gearbox) => { setBox(b); writeGearbox(b); city.current?.gearbox(b); };
  // On the real streets the small map keeps the player in the middle of it.
  const view = streetMap && tick ? { x: tick.x - 150, z: tick.z - 150, span: 300 } : { x: -165, z: -165, span: 330 };
  const station = tick?.nearFuelStation ? streetMap?.fuelStations().find((s) => s.id === tick.nearFuelStation) : undefined;
  // What has been driven so far comes out of the tank before the pump reads it.
  useEffect(() => { if (station) settle(); }, [station?.id]);

  // Over everything, the menu and the clock included.
  return createPortal(
    <div className="city-stage" data-street hidden={hidden} role="application" aria-label={title}>
      <div className="city-canvas" ref={host} />
      {!tick && !failed && <div className="city-wait"><p>{title}</p></div>}
      {failed && <div className="city-wait" data-nav-scope><p>This computer cannot draw the street.</p><button data-nav autoFocus type="button" onClick={() => finish(false, true)}>Carry on without it</button></div>}
      {tick && (
        <>
          <div className="city-top">
            <span className="city-road">{tick.road}</span>
            <span className="city-area">{district}, {brief.year}</span>
          </div>
          {waypoint && (
            <div className="city-waypoint" role="status">
              <span><strong>Waypoint: {waypoint.name}</strong>{tick.toGo !== undefined && <small>{Math.round(tick.toGo)} m by road</small>}</span>
              <button type="button" onClick={clearWay}>Clear waypoint</button>
            </div>
          )}
          {brief.to && (
            <div className={`city-goal${left !== undefined && left < 10 ? ' hurry' : ''}`}>
              <svg viewBox="-12 -12 24 24" aria-hidden style={{ transform: `rotate(${tick.bearing ?? 0}rad)` }}><path d="M0 -9 L7 8 L0 4 L-7 8 Z" /></svg>
              <span><strong>{brief.to.name}</strong><small>{Math.round(tick.toGo ?? 0)} m</small></span>
              {left !== undefined && <b>{left >= 0 ? minutes(left) : `${minutes(-left)} late`}</b>}
            </div>
          )}
          {mapOn && <div className="city-map-wrap">
          <svg className="city-map" viewBox={`${view.x} ${view.z} ${view.span} ${view.span}`} aria-label={`Map of ${district}, north up`}>
            <title>Map of {district}, north up</title>
            <rect x={view.x} y={view.z} width={view.span} height={view.span} rx="26" className="ground" />
            {!streetMap && plan.greens.map((g) => <rect key={g.kind} x={g.x - g.w / 2} y={g.z - g.d / 2} width={g.w} height={g.d} className="green" />)}
            {streetMap ? <RealRoads map={streetMap} version={streetMap.version} /> : plan.roads.map((r, i) => (r.along === 'x' ? <line key={i} x1={r.x - r.length / 2} x2={r.x + r.length / 2} y1={r.z} y2={r.z} /> : <line key={i} x1={r.x} x2={r.x} y1={r.z - r.length / 2} y2={r.z + r.length / 2} />))}
            {!brief.to && (streetMap ? streetMap.doors.map((p) => <circle key={p.id} cx={p.x} cy={p.z} r="6" className={brief.shut[p.id] ? 'gone' : p.kind === 'home' ? 'home' : 'door'} />) : plan.places.map((p) => <circle key={p.id} cx={p.door.x} cy={p.door.z} r="6" className={brief.shut[p.id] ? 'gone' : p.kind === 'home' ? 'home' : 'door'} />))}
            {!brief.to && !streetMap && brief.neighbours.map((n) => <circle key={n.npcId} cx={n.at.x} cy={n.at.z} r="4.5" className="known" />)}
            {tick.way && <polyline className="way" points={tick.way.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(' ')} />}
            {streetMap?.fuelStations().map((s) => <rect key={s.id} x={s.x - 6} y={s.z - 6} width="12" height="12" rx="2" className="pump" />)}
            {brief.to && <circle cx={(streetMap?.target ?? brief.to.spot).x} cy={(streetMap?.target ?? brief.to.spot).z} r="10" className="goal" />}
            {waypoint && <circle cx={waypoint.x} cy={waypoint.z} r="10" className="goal" />}
            {tick.car && !tick.driving && <rect x={tick.car.x - 5} y={tick.car.z - 5} width="10" height="10" rx="2" className="mine" />}
            <g transform={`translate(${tick.x} ${tick.z}) rotate(${(tick.angle * 180) / Math.PI})`}><path d="M13 0 L-8 8 L-4 0 L-8 -8 Z" className="me" /></g>
          </svg>
          </div>}
          <span className="city-compass" aria-hidden><i>▲</i>N</span>
          {wheels && (
            <div className="city-speed">
              {engine && (
                <svg viewBox="-60 -60 120 96" className="city-revs" aria-hidden>
                  <path d={arc(0, 1)} className="ring" />
                  <path d={arc(0.88, 1)} className="red" />
                  {engine.revs > 0.01 && <path d={arc(0, Math.min(1, engine.revs))} className="now" />}
                </svg>
              )}
              <b>{Math.round(tick.speed * (metric ? 3.6 : 2.237))}</b><small>{metric ? 'km/h' : 'mph'}</small>
              {engine && <span className="city-gear">{engine.gear < 0 ? 'R' : engine.gear === 0 ? 'N' : engine.gears === 1 ? 'D' : engine.gear}</span>}
              {engine?.handbrake && <i className="city-hand">Handbrake</i>}
            </div>
          )}
          {engine && !still && (engine.stalled || engine.crunch || (box === 'clutch' && engine.gear === 0)) && <p className="city-tip" role="status">{engine.stalled ? 'Stalled. Hold Shift and press W to start it again.' : engine.crunch ? 'Hold Shift first, then change gear.' : 'Hold Shift, press R for first gear, then W and let Shift go.'}</p>}
          {tick.car?.near && !tick.nearPerson && !said && !still && <button type="button" className="city-door" onClick={() => city.current?.use()}><kbd>E</kbd><span><strong>{bike ? 'Get on and ride' : 'Get in and drive'}</strong><small>{bike ? `Your ${carModel(brief.ride?.model).name}` : 'Your car'}</small></span></button>}
          {tick.driving && brief.car && tick.speed < 2.5 && !said && !still && <button type="button" className="city-door quiet" onClick={() => city.current?.use()}><kbd>E</kbd><span><small>{bike ? 'Get off' : 'Get out'}</small></span></button>}
          {(place || tick.nearPerson) && !(tick.car?.near && !tick.nearPerson) && !said && !still && (
            <button type="button" className="city-door" onClick={() => city.current?.use()}>
              <kbd>E</kbd>
              <span><strong>{person?.title ?? prompt!.title}</strong><small>{person?.note ?? prompt!.note}</small></span>
            </button>
          )}
          {said && <div className="city-said" key={said.key} role="status">{said.who && <strong>{said.who}</strong>}<p>{said.text}</p></div>}
          {station && game && !still && onChange && <div className="city-fuel"><strong>{station.name}</strong><FuelPump game={game} station={{ id: station.id, city: brief.plan.city, district: station.district, name: station.name, kind: 'fuel_station', position: { x: station.x, z: station.z }, ...(station.openFromYear === undefined ? {} : { openFromYear: station.openFromYear }), ...(station.closedAfterYear === undefined ? {} : { closedAfterYear: station.closedAfterYear }) }} playerPosition={{ x: tick.x, z: tick.z }} onChange={onChange} /></div>}
          {streetMap && <p className="city-credit">Map data © OpenStreetMap contributors</p>}
          <div className="city-keys">{engine ? `WASD to drive. Space for the handbrake.${box === 'automatic' ? '' : box === 'manual' ? ' R up a gear, Q down.' : ' Shift is the clutch, R up, Q down.'}` : wheels ? 'Arrows or WASD to ride. Space to stop.' : 'Arrows or WASD to walk. Shift to hurry. Drag to look round.'} <button type="button" onClick={() => setChartOpen(true)}>M: map</button><button type="button" onClick={() => setMapOn((x) => !x)}>V: {mapOn ? 'hide mini-map' : 'show mini-map'}</button><button type="button" onClick={() => setStopped(true)}>Esc: pause</button>{phone && <button type="button" onClick={takeOut}>P: phone</button>}</div>
        </>
      )}
      {phoneOut && !stopped && phone?.(() => setPhoneOut(false))}
      {chartOpen && !stopped && tick && <StreetMap brief={brief} tick={tick} district={plan.district} {...(streetMap ? { streetMap } : {})} {...(waypoint ? { waypoint } : {})} onSetWaypoint={setWay} onClearWaypoint={clearWay} onClose={() => setChartOpen(false)} />}
      {stopped && (
        <div className="city-pause" data-nav-scope>
          <h2>{title}</h2>
          <button data-nav data-autofocus type="button" autoFocus onClick={() => setStopped(false)}>Carry on</button>
          {(brief.car || brief.mode === 'car' || brief.mode === 'moped') && (
            <div className="city-box" role="group" aria-label="Gearbox">
              {GEARBOXES.map((g) => <button key={g.id} data-nav type="button" aria-pressed={g.id === box} onClick={() => pickBox(g.id)}>{g.label}</button>)}
              <p>{GEARBOXES.find((g) => g.id === box)!.line}</p>
            </div>
          )}
          {brief.seconds && <button data-nav type="button" onClick={() => setSlow((x) => !x)}>{slow ? 'Usual time' : 'Give me half as long again'}</button>}
          <button data-nav type="button" onClick={() => finish(false, brief.kind === 'journey')}>{leave ?? (brief.kind === 'stroll' ? 'Go home' : brief.seconds ? 'Leave it to chance' : 'Skip the way home')}</button>
        </div>
      )}
    </div>,
    document.body,
  );
}
