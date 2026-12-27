/**
 * Map mode (docs/UI_DESIGN.md): the city as provinces you can zoom into. Scroll or pinch to zoom, drag to pan, click a
 * district to fly to it and open its card. Layers answer a life's questions: where to live, where your people are,
 * what you own, where it is rough, how you get about. Moving house happens from here.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Game } from '../../engine/game';
import { moveHome } from '../../systems/housing';
import { Portrait } from '../frame/Portrait';
import { subjectOf } from '../frame/YouPanel';
import { useProfiles } from '../frame/Profiles';
import type { PageId } from '../frame/sections';
import { LAYERS, cityMap, classAreaLabel, districtGrid, type District, type LayerId } from './cityMap';
import { cityName } from '../../world/countries';
import { byCity } from '../../world/countries';
import { hasStreets, isOpen, wayThrough } from '../../world/map/sectors';
import { middleOf } from '../../world/map/sectors';
import { cityOf } from '../../systems/city/state';
import { taxiToRealDistrict } from '../../systems/city/journey';
import { StreetMap } from './StreetMap';

const RAMP: Record<LayerId, [string, string]> = {
  live: ['#1f3a2c', '#c9e08a'],
  people: ['#2a2230', '#e8798f'],
  business: ['#22281f', '#5cc08a'],
  danger: ['#262326', '#e0554f'],
  services: ['#1c2536', '#6b8ef0'],
};

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function ramp(layer: LayerId, t: number): [number, number, number] {
  const [a, b] = RAMP[layer].map(hex) as [[number, number, number], [number, number, number]];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const GRID_W = 720;

export function MapMode({ game, onChange, onPage }: { game: Game; onChange: () => void; onPage: (p: PageId) => void }) {
  const s = game.state;
  const map = useMemo(() => cityMap(game), [game, s.day, s.player.neighbourhood, s.city]); // eslint-disable-line react-hooks/exhaustive-deps
  const gridH = Math.round(GRID_W / map.aspect);
  const grid = useMemo(() => districtGrid(map, GRID_W, gridH), [map, gridH]);
  const [layer, setLayer] = useState<LayerId>('live');
  const [selected, setSelected] = useState<string>(s.player.neighbourhood);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [note, setNote] = useState<string>();
  const [streetMap, setStreetMap] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | undefined>(undefined);
  const { openPerson } = useProfiles();

  // Paint the provinces: fill by layer value, darker border where the owner changes, a lift on the selected one.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    c.width = GRID_W;
    c.height = gridH;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(GRID_W, gridH);
    const sel = map.districts.findIndex((d) => d.name === selected);
    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < GRID_W; x++) {
        const i = y * GRID_W + x;
        const owner = grid[i]!;
        const o = i * 4;
        if (owner < 0) {
          img.data.set([16, 19, 23, 255], o);
          continue;
        }
        const border = (x > 0 && grid[i - 1] !== owner) || (y > 0 && grid[i - GRID_W] !== owner) || (x < GRID_W - 1 && grid[i + 1] !== owner) || (y < gridH - 1 && grid[i + GRID_W] !== owner);
        let [r, g, b] = ramp(layer, map.districts[owner]!.values[layer]);
        if (owner === sel) [r, g, b] = [r * 1.25 + 18, g * 1.25 + 18, b * 1.25 + 18];
        if (border) [r, g, b] = [r * 0.45, g * 0.45, b * 0.45];
        img.data.set([r, g, b, 255], o);
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [grid, gridH, layer, map, selected]);

  const zoomAt = (factor: number, cx: number, cy: number) =>
    setView((v) => {
      const scale = Math.max(1, Math.min(6, v.scale * factor));
      const k = scale / v.scale;
      return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  const flyTo = (d: District) => {
    const el = stage.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const scale = Math.max(view.scale, 2.4);
    setView({ scale, x: width / 2 - d.x * width * scale, y: height / 2 - d.y * height * scale });
  };
  const pick = (d: District) => {
    setSelected(d.name);
    setNote(undefined);
    flyTo(d);
  };
  const sel = map.districts.find((d) => d.name === selected) ?? map.districts[0]!;
  const isLondon = byCity(s.city, { london: true, new_york: false, berlin: false });
  const fromDistrict = cityOf(game.sim).realStreet?.district ?? s.player.neighbourhood;
  const crossings = isLondon ? wayThrough(fromDistrict, sel.name) : undefined;
  const routeOpen = crossings !== undefined && crossings.every(isOpen);
  const showPins = view.scale >= 1.6;

  return (
    <div className="map-mode">
      <aside className="map-layers" aria-label="Map layers">
        <p className="eyebrow">{cityName(s.city)}</p>
        <h2>The map</h2>
        {LAYERS.map((l) => (
          <button key={l.id} data-nav className={`map-layer${layer === l.id ? ' on' : ''}`} aria-pressed={layer === l.id} onClick={() => setLayer(l.id)}>
            <strong>{l.label}</strong>
            <small>{l.hint}</small>
          </button>
        ))}
        <div className="map-zoom">
          <button data-nav aria-label="Zoom in" onClick={() => zoomAt(1.4, (stage.current?.clientWidth ?? 0) / 2, (stage.current?.clientHeight ?? 0) / 2)}>+</button>
          <button data-nav aria-label="Zoom out" onClick={() => zoomAt(1 / 1.4, (stage.current?.clientWidth ?? 0) / 2, (stage.current?.clientHeight ?? 0) / 2)}>−</button>
          <button data-nav onClick={() => setView({ scale: 1, x: 0, y: 0 })}>Whole city</button>
          {isLondon && <button data-nav aria-pressed={streetMap} onClick={() => setStreetMap((v) => !v)}>{streetMap ? 'District map' : '3D streets'}</button>}
        </div>
      </aside>
      <div
        className="map-stage"
        ref={stage}
        style={{ aspectRatio: String(map.aspect) }}
        onWheel={(e) => {
          if (streetMap) return;
          const r = e.currentTarget.getBoundingClientRect();
          zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
        }}
        onPointerDown={(e) => {
          if (streetMap) return;
          drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
        }}
        onPointerMove={(e) => {
          if (streetMap) return;
          const d = drag.current;
          if (!d || e.buttons === 0) return;
          if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4) d.moved = true;
          if (d.moved) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
        }}
        onPointerUp={(e) => {
          if (streetMap) return;
          const d = drag.current;
          drag.current = undefined;
          if (d?.moved) return;
          // A click: which province is under the pointer?
          const r = e.currentTarget.getBoundingClientRect();
          const px = (e.clientX - r.left - view.x) / (r.width * view.scale);
          const py = (e.clientY - r.top - view.y) / (r.height * view.scale);
          const gx = Math.round(px * (GRID_W - 1));
          const gy = Math.round(py * (gridH - 1));
          const owner = gx >= 0 && gy >= 0 && gx < GRID_W && gy < gridH ? grid[gy * GRID_W + gx]! : -1;
          if (owner >= 0) pick(map.districts[owner]!);
        }}
      >
        {streetMap ? <StreetMap key={`${s.city}:${sel.name}:${s.day}`} city={s.city} district={sel.name} day={s.day} /> : <div className="map-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          <canvas ref={canvas} className="map-canvas" />
          <svg className="map-rivers" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden>
            {map.rivers.map((r, i) => (
              <polyline key={i} points={r.map((p) => `${(p.x * 1000).toFixed(1)},${(p.y * 1000).toFixed(1)}`).join(' ')} />
            ))}
          </svg>
          {map.districts.map((d) => (
            <button
              key={d.name}
              data-nav
              className={`map-label cls-${d.cls}${d.name === selected ? ' on' : ''}${d.home ? ' home' : ''}`}
              style={{ left: `${d.x * 100}%`, top: `${d.labelY * 100}%`, transform: `translate(-50%, -50%) scale(${1 / view.scale})` }}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={() => pick(d)}
            >
              {d.home && <span className="map-home" aria-label="Home">⌂</span>}
              {d.name}
              {showPins && (
                <span className="map-pins">
                  {layer === 'people' && d.people.length > 0 && <span className="map-pin pin-people">{d.people.length}</span>}
                  {layer === 'business' && d.holdings.length > 0 && <span className="map-pin pin-business">{d.holdings.length}</span>}
                  {layer === 'danger' && d.crewPin && <span className="map-pin pin-turf">{d.crewPin}</span>}
                  {d.seat && <span className="map-pin pin-seat">seat</span>}
                </span>
              )}
            </button>
          ))}
        </div>}
        {!streetMap && <p className="map-hint">Scroll to zoom · drag to move · click a district</p>}
        {isLondon && <p className="map-attribution">Map data © OpenStreetMap contributors</p>}
      </div>
      <aside className="map-card" key={sel.name}>
        <p className="eyebrow">{classAreaLabel(sel.cls)}{sel.home ? ' · your home' : ''}</p>
        <h2>{sel.name}</h2>
        <p className="meta map-class-note">Areas are classed by average household income: working-class, middle-class or upper-class.</p>
        <dl className="map-facts">
          {sel.words.map((w) => (
            <div key={w.label}>
              <dt>{w.label}</dt>
              <dd>{w.value}</dd>
            </div>
          ))}
        </dl>
        {layer === 'danger' && sel.streetLines.map((line) => <p className="map-flag bad" key={line}>{line}</p>)}
        {sel.seat && <p className="map-flag">The seat you are fighting for.</p>}
        {isLondon && <section className="map-street-trip">
          <h3>London streets</h3>
          {hasStreets(s.city, sel.name) ? <>
            <p>{sel.name} has real streets. {routeOpen && crossings?.length ? `Route: ${crossings.map((b) => `${b.road} · ${b.name}`).join(' → ')}.` : routeOpen ? 'It is in this sector.' : 'There is no open road from here yet.'}</p>
            <div className="map-trip-actions">
              <button data-nav type="button" disabled={!routeOpen} onClick={() => { if (!routeOpen) return; const text=taxiToRealDistrict(game.sim,sel.name);setNote(text);onChange(); }}>Taxi there</button>
              <button data-nav type="button" disabled={!routeOpen} onClick={() => { const c=cityOf(game.sim);const first=crossings?.[0];c.realStreet={district:fromDistrict,x:c.realStreet?.x??middleOf(fromDistrict)?.x??0,z:c.realStreet?.z??middleOf(fromDistrict)?.z??0,angle:c.realStreet?.angle??0,inCar:c.realStreet?.inCar??false,speed:0,sideSpeed:0,yaw:0,fuel:c.realStreet?.fuel??100,marks:s.player.assets?.vehicle?.marks??0,vehicleX:c.realStreet?.vehicleX??middleOf(fromDistrict)?.x??0,vehicleZ:c.realStreet?.vehicleZ??middleOf(fromDistrict)?.z??0,vehicleAngle:c.realStreet?.vehicleAngle??0,...(first?{waypointDistrict:sel.name,waypointBarrier:first.id}:{})};setNote(first?`Waypoint set for ${first.road} at ${first.name}.`:`Waypoint set for ${sel.name}.`);onChange(); }}>Set waypoint</button>
            </div>
          </> : <p>Real streets are not ready here yet. Taxi and waypoint controls will appear when they are.</p>}
        </section>}
        {sel.people.length > 0 && (
          <section>
            <h3>Your people here</h3>
            <div className="map-faces">
              {sel.people.slice(0, 12).map((id) => s.npcs[id] && <Portrait key={id} who={subjectOf(s.npcs[id]!, s.day)} size={44} onClick={() => openPerson(id)} />)}
            </div>
          </section>
        )}
        {sel.holdings.length > 0 && (
          <section>
            <h3>Yours here</h3>
            <ul className="map-holdings">
              {sel.holdings.map((h) => (
                <li key={h.id}>
                  <button data-nav className="link" onClick={() => onPage(h.kind === 'company' ? 'business' : 'property')}>
                    {h.label}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!sel.home && game.age >= 18 && (
          <button
            data-nav
            className="map-move"
            onClick={() => {
              const r = moveHome(game.sim, sel.name);
              setNote(r.message);
              if (r.ok) onChange();
            }}
          >
            Move here · {sel.rentText}
          </button>
        )}
        {note && <p className="map-note">{note}</p>}
      </aside>
    </div>
  );
}
