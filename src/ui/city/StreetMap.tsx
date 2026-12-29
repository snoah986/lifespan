/** The full street map, opened with M over the paused street. Real baked tiles and loaded roads only; other patches are gaps. */
import { useMemo, useState, type KeyboardEvent } from 'react';
import type { SceneBrief } from '../../contracts/city';
import type { LiveMap } from '../../render/city3d/map/live';
import type { SceneTick } from '../../render/city3d/scene';
import { bakedKeys } from '../../render/city3d/map/squares';
import { accessFor, categoryOf, coverageInView, directoryFor, filterDirectory, MAP_HALF, PLACE_CATEGORIES, sortDirectory, tileSummary, viewCentre, type PlaceCategory } from './streetMapModel';

export interface StreetMapProps {
  brief: SceneBrief;
  tick: SceneTick;
  /** The district whose plan built this street: its doors and shops are the walkable ones. */
  district: string;
  streetMap?: LiveMap;
  waypoint?: { id: string; name: string; x: number; z: number };
  onSetWaypoint: (placeId: string) => void;
  onClearWaypoint: () => void;
  onClose: () => void;
}

const SHOW = 60;

/** Keep Tab inside the dialog while it is open. */
function trapFocus(e: KeyboardEvent<HTMLDivElement>): void {
  if (e.key !== 'Tab') return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')].filter((x) => x.offsetParent !== null);
  if (!items.length) return;
  const first = items[0]!, last = items.at(-1)!;
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

export function StreetMap({ brief, tick, district, streetMap, waypoint, onSetWaypoint, onClearWaypoint, onClose }: StreetMapProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<PlaceCategory>('all');
  const baked = useMemo(() => new Set(bakedKeys('london')), []);
  // The frame stays put near the middle of the district, then follows the player so the "you" marker never leaves it.
  const { x: vx, z: vz } = viewCentre(tick.x, tick.z);
  const tiles = useMemo(() => coverageInView(district, baked, { x: vx, z: vz }), [district, baked, vx, vz]);
  const summary = tileSummary(tiles);
  const entries = useMemo(() => sortDirectory(directoryFor(), district), [district]);
  const own = useMemo(() => entries.filter((e) => e.district === district), [entries, district]);
  const filtered = useMemo(() => filterDirectory(entries, query, category), [entries, query, category]);
  const shown = filtered.slice(0, SHOW);
  const liveDoors = useMemo(() => new Set((streetMap?.doors ?? []).map((d) => d.id)), [streetMap, streetMap?.version]);
  const roads = useMemo(() => streetMap?.roads() ?? [], [streetMap, streetMap?.version]);
  const roadLines = useMemo(() => roads.map((r, i) => <polyline key={i} points={r.points.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(' ')} style={{ strokeWidth: Math.max(5, r.width) }} />), [roads]);
  const journey = Boolean(brief.to);

  return (
    <div className="city-chart" role="dialog" aria-modal="true" aria-label={`City map of ${district}`} data-nav-scope onKeyDown={trapFocus}>
      <header className="city-chart-head">
        <div>
          <h2>City map</h2>
          <p>{district}, {brief.year}. The street behind this map is paused; closing it puts you back where you stood.</p>
        </div>
        <button data-nav type="button" onClick={onClose}>Close map <kbd>M</kbd></button>
      </header>
      <div className="city-chart-body">
        <div className="city-chart-map">
          <svg viewBox={`${vx - MAP_HALF} ${vz - MAP_HALF} ${MAP_HALF * 2} ${MAP_HALF * 2}`} role="img" aria-label={`Mapped streets around ${district}. Hatched squares have no real street data yet.`}>
            <defs>
              <pattern id="city-chart-hatch" width="30" height="30" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="30" className="hatch" />
              </pattern>
            </defs>
            <rect x={vx - MAP_HALF} y={vz - MAP_HALF} width={MAP_HALF * 2} height={MAP_HALF * 2} className="ground" />
            {tiles.map((t) => <rect key={t.key} x={t.x - 125} y={t.z - 125} width="250" height="250" className={`tile${t.mapped ? ' on' : ' off'}`} />)}
            {tiles.filter((t) => !t.mapped).map((t) => <rect key={`h-${t.key}`} x={t.x - 125} y={t.z - 125} width="250" height="250" fill="url(#city-chart-hatch)" className="tile-hatch" />)}
            {roadLines}
            {own.map(({ place }) => (
              <circle key={place.id} cx={place.door.x} cy={place.door.z} r={place.kind === 'home' ? 14 : 10} className={place.kind === 'home' ? 'home' : 'door'}>
                <title>{place.name}</title>
              </circle>
            ))}
            {waypoint && <circle cx={waypoint.x} cy={waypoint.z} r="16" className="goal" />}
            <g transform={`translate(${tick.x} ${tick.z}) rotate(${(tick.angle * 180) / Math.PI})`}><path d="M26 0 L-16 16 L-8 0 L-16 -16 Z" className="me" /></g>
          </svg>
          <p className="city-chart-legend">
            <span><i className="sw mapped" /> Real streets from baked tiles</span>
            <span><i className="sw unmapped" /> No street data yet</span>
            <span><i className="sw you" /> You, facing your way</span>
          </p>
          <p className="city-chart-tiles">{summary.mapped} of {summary.total} street tiles in view around {district} are baked. Unbaked squares are hatched, never drawn as streets.</p>
        </div>
        <aside className="city-chart-side">
          <label className="city-chart-search">
            <span>Search known places</span>
            <input data-nav autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, district or kind" />
          </label>
          <div className="city-chart-cats" role="group" aria-label="Filter places">
            {PLACE_CATEGORIES.map((c) => (
              <button key={c.id} data-nav type="button" className={category === c.id ? 'on' : ''} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.label}</button>
            ))}
          </div>
          {waypoint && (
            <div className="city-chart-way">
              <strong>Waypoint: {waypoint.name}</strong>
              <button data-nav type="button" onClick={onClearWaypoint}>Clear waypoint</button>
            </div>
          )}
          {journey && (
            <div className="city-chart-way">
              <strong>On your way to {brief.to!.name}</strong>
              <span>Waypoints are for a stroll.</span>
            </div>
          )}
          <p className="city-chart-count">{shown.length} of {filtered.length} known places{filtered.length > SHOW ? ` · first ${SHOW} shown, type to narrow` : ''}</p>
          <ul className="city-chart-list">
            {shown.map((entry) => {
              const access = accessFor(entry, district, liveDoors, brief.shut);
              const set = waypoint?.id === entry.place.id;
              return (
                <li key={entry.place.id} className={access.walkable ? 'ok' : 'no'}>
                  <div>
                    <strong>{entry.place.name}</strong>
                    <small>{entry.district} · {entry.place.kind.replace(/_/g, ' ')} · {categoryOf(entry.place.kind)}</small>
                    <em>{access.label}</em>
                  </div>
                  {access.walkable && !journey && <button data-nav type="button" aria-pressed={set} onClick={() => onSetWaypoint(entry.place.id)}>{set ? 'Waypoint set' : 'Set waypoint'}</button>}
                </li>
              );
            })}
          </ul>
          {!shown.length && <p className="city-chart-none">No known place matches that search.</p>}
          <p className="city-chart-note">Only places with a real door on this street can be waypoints. Places in other districts show why they have no action; this build has no travel booking from the map.</p>
        </aside>
      </div>
    </div>
  );
}
