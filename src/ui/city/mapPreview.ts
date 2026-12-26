/**
 * Walk the baked map: `npm run dev`, then `/city/map.html?at=51.5575,-0.2820&year=2020&look=180`. W/S move, A/D turn,
 * Shift is quicker, Q/E go up and down. Only a way to look at the squares; the game's own street is render/city3d/scene.ts.
 */
import { Color, DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { SceneBrief } from '../../contracts/city';
import { lookFor } from '../../render/city3d/look';
import { addLandmarks } from '../../render/city3d/map/landmarks';
import { squaresOf } from '../../render/city3d/map/squares';
import { Streamer } from '../../render/city3d/map/stream';
import { toMetres } from '../../world/map/chunk';

const q = new URLSearchParams(location.search); const year = Number(q.get('year') ?? 2020);
const [lat, lon] = (q.get('at') ?? '51.5575,-0.2820').split(',').map(Number) as [number, number];
const me = { ...toMetres('london', lat, lon), y: Number(q.get('up') ?? 1.7), turn: (Number(q.get('look') ?? 180) * Math.PI) / 180, tilt: (Number(q.get('tilt') ?? 0) * Math.PI) / 180 };
const look = lookFor({ plan: { city: 'london' }, year, weather: 'clear', hour: Number(q.get('hour') ?? 12), season: 'summer', wear: 0.2 } as SceneBrief);
const r = new WebGLRenderer({ antialias: true }); r.shadowMap.enabled = true; r.setSize(innerWidth, innerHeight); document.body.append(r.domElement);
const scene = new Scene(); scene.background = new Color(look.horizon); scene.fog = new Fog(look.horizon, look.fogFar * 0.4, look.fogFar + me.y);
scene.add(new HemisphereLight(look.shade, look.ground, look.fillPower)); const sun = new DirectionalLight(look.sun, look.sunPower); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, far: 260 }); sun.shadow.normalBias = 0.08; scene.add(sun, sun.target);
const map = new Streamer(look, year, squaresOf('london')); scene.add(map.group); addLandmarks(scene as never, 'london', year);
const cam = new PerspectiveCamera(58, innerWidth / innerHeight, 0.3, 6000); cam.rotation.order = 'YXZ';
const keys = new Set<string>(); addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('resize', () => { r.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });
let last = performance.now(); let slowest = 0;
const frame = (now: number): void => {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; const on = (k: string): number => (keys.has(k) ? 1 : 0); const v = (on('ShiftLeft') ? 26 : 9) * dt;
  me.turn += (on('KeyD') - on('KeyA')) * dt * 1.6; const go = (on('KeyW') - on('KeyS')) * v; me.x += Math.sin(me.turn) * go; me.z -= Math.cos(me.turn) * go; me.y = Math.max(1.7, me.y + (on('KeyE') - on('KeyQ')) * v);
  const t = performance.now(); map.at(me.x, me.z); slowest = Math.max(slowest, performance.now() - t);
  cam.position.set(me.x, me.y, me.z); cam.rotation.set(me.tilt, -me.turn, 0); sun.target.position.set(me.x, 0, me.z); sun.position.set(me.x + look.sunFrom[0], look.sunFrom[1], me.z + look.sunFrom[2]); r.render(scene, cam);
  const c = map.cost(); document.getElementById('top')!.textContent = `${year} · ${c.squares} squares · ${c.megabytes.toFixed(1)} MB · ${Math.round(r.info.render.triangles / 1000)}k triangles · ${r.info.render.calls} draws · slowest square ${Math.round(slowest)} ms`;
  if (map.settled(me.x, me.z)) document.body.dataset.ready = '1'; requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
