/**
 * The playable street: a close third-person view of one district, on foot, on a bicycle or in a car. It is given a brief
 * and hands back what happened. It decides nothing about money, people or work.
 */
import {
  NoToneMapping, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PointLight, Points, PointsMaterial, Quaternion, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer, type Material,
} from 'three';
import type { SceneBrief, SceneNeighbour } from '../../contracts/city';
import { bicycleShape, carShape } from './car';
import { styleOf } from './look';
import { VEHICLES, VEHICLE_KINDS } from './vehicles';
import { Crowd, Figure, HAIR, SKINS } from './person';
import { steady } from './shapes';
import { buildStreet, sideOf, type Solid } from './street';

export interface SceneTick {
  seconds: number;
  /** Miles an hour in Britain and America, kilometres in Germany: the page decides. Metres a second here. */
  speed: number;
  x: number; z: number; angle: number;
  /** Metres to the target, and the way to it from where the camera looks (radians, 0 = straight on). */
  toGo?: number; bearing?: number;
  road: string;
  nearPlace?: string;
  nearPerson?: SceneNeighbour;
  /** Behind the wheel now. */
  driving: boolean;
  /** Your own car, when there is one at the kerb, and whether it is close enough to get into. */
  car?: { x: number; z: number; near: boolean };
  bumps: number;
  frameMs: number;
}
export interface SceneEvents {
  onTick: (t: SceneTick) => void;
  /** Walked up to a door and used it. */
  onPlace?: (placeId: string) => void;
  onPerson?: (n: SceneNeighbour) => void;
  /** Tried the door of a car they may not drive. */
  onLocked?: (why: string) => void;
  onArrive?: (r: { seconds: number; bumps: number }) => void;
}
export interface CityScene {
  destroy: () => void;
  pause: (on: boolean) => void;
  /** Buttons on the page, for a pad or a finger. */
  use: () => void;
  put: (x: number, z: number, angle: number) => void;
  bumps: () => number;
  seconds: () => number;
  /** Moves everything on without drawing it, for checks that drive the whole way. */
  run: (seconds: number) => { x: number; z: number; angle: number; v: number; ended: boolean };
}

const clamp = (n: number, a: number, b: number): number => Math.max(a, Math.min(b, n));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

interface Driver { x: number; z: number; angle: number; v: number; pace: number; pts: [number, number][]; at: number; dir: [number, number]; node: [number, number]; stuck: number }

export function mountCity(host: HTMLElement, brief: SceneBrief, events: SceneEvents, opts: { calm?: boolean } = {}): CityScene {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'width:100%;height:100%;display:block;outline:none;touch-action:none';
  host.appendChild(canvas);

  const scene = new Scene();
  const street = buildStreet(brief);
  const { look, solids, edge } = street;
  scene.add(street.group);
  scene.fog = new Fog(look.horizon, look.fogFar * 0.28, look.fogFar);
  scene.background = new Color(look.horizon);
  // Sky: a dome that goes from the horizon up.
  const dome = new SphereGeometry(420, 20, 12);
  const dc = new Float32Array(dome.getAttribute('position').count * 3);
  const [hz, sk, mix] = [new Color(look.horizon), new Color(look.sky), new Color()];
  for (let i = 0; i < dc.length / 3; i++) { mix.copy(hz).lerp(sk, clamp(dome.getAttribute('position').getY(i) / 170, 0, 1)); dc.set([mix.r, mix.g, mix.b], i * 3); }
  dome.setAttribute('color', new BufferAttribute(dc, 3));
  const sky = new Mesh(dome, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false, depthWrite: false }));
  scene.add(sky);

  scene.add(new HemisphereLight(look.shade, look.ground, look.fillPower));
  const sun = new DirectionalLight(look.sun, look.sunPower);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 10, far: 220 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  const lamps = look.lamps ? [0, 1, 2, 3].map(() => { const l = new PointLight('#ffce85', 34, 24, 1.6); scene.add(l); return l; }) : [];

  const roll = steady(brief.plan.buildings[0]!.seed ^ 0x51f15e);
  const owned: { dispose: () => void }[] = [];
  const mats = new Map<string, Material>();
  const matFor = (c: string): Material => { let m = mats.get(c); if (!m) mats.set(c, (m = new MeshLambertMaterial({ vertexColors: true, color: c }))); return m; };
  const shared = new MeshLambertMaterial({ vertexColors: true });
  owned.push(shared);

  const plan = brief.plan;
  const xs = plan.roads.filter((r) => r.along === 'z').map((r) => r.x).sort((a, b) => a - b);
  const zs = plan.roads.filter((r) => r.along === 'x').map((r) => r.z).sort((a, b) => a - b);
  const rw = plan.roadWidth;
  const keep = sideOf(plan.city);
  const lane = (dir: [number, number]): [number, number] => [-dir[1] * keep * (rw / 4), dir[0] * keep * (rw / 4)];

  // ---- Traffic
  const drivers: Driver[] = [];
  const nodeAt = ([i, j]: [number, number]): [number, number] => [xs[i]!, zs[j]!];
  const inside = ([i, j]: [number, number]): boolean => i >= 0 && j >= 0 && i < xs.length && j < zs.length;
  const legFrom = (d: Driver): void => {
    // From this junction, along a road, then round the corner into the next.
    const a = nodeAt(d.node);
    const next: [number, number] = [d.node[0] + d.dir[0], d.node[1] + d.dir[1]];
    const b = nodeAt(next);
    const o = lane(d.dir);
    const ways = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]).filter((w) => (w[0] !== -d.dir[0] || w[1] !== -d.dir[1]) && inside([next[0] + w[0], next[1] + w[1]]));
    const turn = ways[Math.floor(roll() * ways.length)]!;
    const n = lane(turn);
    const back = rw / 2 + 1.5;
    const p0: [number, number] = [b[0] - d.dir[0] * back + o[0], b[1] - d.dir[1] * back + o[1]];
    const p2: [number, number] = [b[0] + turn[0] * back + n[0], b[1] + turn[1] * back + n[1]];
    const straight = turn[0] === d.dir[0];
    const pc: [number, number] = straight ? [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2] : [d.dir[0] ? p2[0] : p0[0], d.dir[0] ? p0[1] : p2[1]];
    const start: [number, number] = d.pts.length ? d.pts.at(-1)! : [a[0] + d.dir[0] * back + o[0], a[1] + d.dir[1] * back + o[1]];
    const curve = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((t): [number, number] => [(1 - t) ** 2 * p0[0] + 2 * t * (1 - t) * pc[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * t * (1 - t) * pc[1] + t * t * p2[1]]);
    d.pts = [start, p0, ...curve];
    d.at = 1;
    d.node = next;
    d.dir = turn;
  };
  const busy = Math.round(5 + brief.traffic * 11);
  for (let i = 0; i < busy; i++) {
    const node: [number, number] = [Math.floor(roll() * xs.length), Math.floor(roll() * zs.length)];
    const ways = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]).filter((w) => inside([node[0] + w[0], node[1] + w[1]]));
    const d: Driver = { x: 0, z: 0, angle: 0, v: 6, pace: 7 + roll() * 3.5, pts: [], at: 1, dir: ways[Math.floor(roll() * ways.length)]!, node, stuck: 0 };
    legFrom(d);
    const along = roll() * 0.8;
    d.x = d.pts[0]![0] + (d.pts[1]![0] - d.pts[0]![0]) * along;
    d.z = d.pts[0]![1] + (d.pts[1]![1] - d.pts[0]![1]) * along;
    if (Math.hypot(d.x - brief.from.x, d.z - brief.from.z) < 16 || drivers.some((o) => Math.hypot(o.x - d.x, o.z - d.z) < 8)) continue;
    d.angle = Math.atan2(d.pts[1]![1] - d.z, d.pts[1]![0] - d.x);
    drivers.push(d);
  }
  // Parked cars: at the kerb, clear of junctions, doors and the start.
  const parked: { x: number; z: number; angle: number }[] = [];
  for (const z of zs) for (let x = xs[0]! + 14; x < xs.at(-1)! - 12; x += 6.2) {
    if (roll() > (brief.year < 1960 ? 0.08 : brief.year < 1985 ? 0.2 : 0.3)) continue;
    if (xs.some((r) => Math.abs(r - x) < 11)) continue;
    const s = roll() < 0.5 ? 1 : -1;
    const pz = z + s * (rw / 2 - 0.35);
    if ([brief.from, ...(brief.to ? [brief.to.spot] : [])].some((p) => Math.hypot(p.x - x, p.z - pz) < 9)) continue;
    parked.push({ x, z: pz, angle: s * keep > 0 ? 0 : Math.PI });
    solids.push({ x0: x - 2.05, x1: x + 2.05, z0: pz - 0.85, z1: pz + 0.85 });
  }
  const fleet = (van: boolean, count: number): InstancedMesh | undefined => {
    if (!count) return undefined;
    const g = carShape(brief.year, van);
    const m = new InstancedMesh(g, shared, count);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    const c = new Color();
    for (let i = 0; i < count; i++) m.setColorAt(i, c.set(look.cars[Math.floor(roll() * look.cars.length)]!));
    scene.add(m);
    owned.push(g);
    return m;
  };
  const vans = drivers.filter((_, i) => i % 5 === 4);
  // One in five is at work: a bus, a taxi, the bin lorry. Which ones changes from street to street, never within a scene.
  const first = Math.floor(roll() * VEHICLE_KINDS.length);
  const working = drivers.filter((_, i) => i % 5 === 1).map((d, i) => {
    const g = VEHICLES[VEHICLE_KINDS[(first + i) % VEHICLE_KINDS.length]!]({ year: brief.year, style: styleOf(plan.city) });
    const m = new Mesh(g, matFor('#ffffff'));
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    owned.push(g);
    return { d, m };
  });
  const cars = drivers.filter((_, i) => i % 5 !== 4 && i % 5 !== 1);
  const carMesh = fleet(false, cars.length + parked.length);
  const vanMesh = fleet(true, vans.length);
  const M = new Matrix4();
  const Q = new Quaternion();
  const Y = new Vector3(0, 1, 0);
  const ONE = new Vector3(1, 1, 1);
  const V = new Vector3();
  const seat = (mesh: InstancedMesh | undefined, i: number, x: number, z: number, angle: number): void => { mesh?.setMatrixAt(i, M.compose(V.set(x, 0.02, z), Q.setFromAxisAngle(Y, -angle), ONE)); };
  parked.forEach((p, i) => seat(carMesh, cars.length + i, p.x, p.z, p.angle));

  // ---- People on the pavement: round and round their own block, each at their own speed.
  const people = Array.from({ length: Math.round(10 + brief.crowds * 34) }, () => {
    const i = Math.floor(roll() * (xs.length - 1));
    const j = Math.floor(roll() * (zs.length - 1));
    const pad = rw / 2 + 1.1 + roll() * 1.5;
    return { r: { x0: xs[i]! + pad, x1: xs[i + 1]! - pad, z0: zs[j]! + pad, z1: zs[j + 1]! - pad }, t: roll() * 1000, v: (1 + roll() * 0.6) * (roll() < 0.5 ? 1 : -1), height: 0.9 + roll() * 0.18, swing: roll() * 6, out: 0 };
  });
  const crowd = new Crowd(people.length, shared, look.coats, roll);
  for (const m of crowd.meshes) scene.add(m);
  const round = (r: Solid, t: number): { x: number; z: number; angle: number } => {
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const p = 2 * (w + d);
    let u = ((t % p) + p) % p;
    if (u < w) return { x: r.x0 + u, z: r.z0, angle: 0 };
    if ((u -= w) < d) return { x: r.x1, z: r.z0 + u, angle: Math.PI / 2 };
    if ((u -= d) < w) return { x: r.x1 - u, z: r.z1, angle: Math.PI };
    return { x: r.x0, z: r.z1 - (u - w), angle: -Math.PI / 2 };
  };

  // ---- People who are in this life, standing where they would be.
  const known = brief.neighbours.map((n) => {
    const r = steady([...n.npcId].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7));
    const f = new Figure(matFor, { coat: look.coats[Math.floor(r() * look.coats.length)]!, skin: SKINS[Math.floor(r() * SKINS.length)]!, hair: n.age > 62 ? '#c9c9c6' : HAIR[Math.floor(r() * 4)]!, legs: '#3a3f4a', long: n.longHair });
    f.group.position.set(n.at.x, 0.14, n.at.z);
    f.group.scale.setScalar(n.age < 14 ? 0.72 : 1);
    scene.add(f.group);
    return { n, f, idle: r() * 6 };
  });

  // ---- The player
  let drives = brief.mode === 'car' || brief.mode === 'moped';
  const rides = brief.mode === 'bicycle';
  let wheels = drives || rides;
  const me = new Group();
  const figure = new Figure(matFor, { coat: '#d9a52b', skin: '#dca67f', hair: '#3a2a20', legs: '#2f3b52', long: brief.me.longHair });
  figure.group.scale.setScalar(brief.me.age < 6 ? 0.58 : brief.me.age < 10 ? 0.7 : brief.me.age < 14 ? 0.84 : 1);
  let beacons: PointLight | undefined;
  if (drives && brief.vehicle) {
    const g = VEHICLES[brief.vehicle]({ year: brief.year, style: styleOf(plan.city) }); const m = new Mesh(g, matFor('#ffffff')); m.castShadow = true; me.add(m); owned.push(g);
    beacons = new PointLight('#4d7dff', 0, 30, 1.4); beacons.position.set(0, 3.4, 0); me.add(beacons);
    if (look.lamps) { const l = new PointLight('#fff0c8', 40, 24, 1.5); l.position.set(6, 1.2, 0); me.add(l); }
  }
  else if (drives) { const g = carShape(brief.year); const m = new Mesh(g, matFor(brief.marks > 6 ? '#b98a35' : '#e0a92e')); m.castShadow = true; me.add(m); owned.push(g); if (look.lamps) { const l = new PointLight('#fff0c8', 40, 24, 1.5); l.position.set(5, 1, 0); me.add(l); } }
  else if (rides) { const g = bicycleShape(); const m = new Mesh(g, matFor('#c9503f')); m.castShadow = true; me.add(m); owned.push(g); figure.group.position.set(-0.24, 0.12, 0); me.add(figure.group); }
  else me.add(figure.group);
  scene.add(me);
  const p = { x: brief.from.x, z: brief.from.z, angle: 0, v: 0, steer: 0, swing: 0 };
  if (wheels) {
    // Start in the lane, not on the pavement, pointing along the road towards the target.
    const byX = zs.reduce((a, z) => (Math.abs(z - p.z) < Math.abs(a - p.z) ? z : a), zs[0]!);
    const east = (brief.to?.spot.x ?? 0) >= p.x;
    p.angle = east ? 0 : Math.PI;
    p.z = byX + lane([east ? 1 : -1, 0])[1];
    p.x = clamp(p.x, xs[0]! + 2, xs.at(-1)! - 2);
  } // Out of the door, looking down the longer end of the street, or the way they have to go.
  else p.angle = (brief.to ? brief.to.spot.x > p.x : p.x < (xs[0]! + xs.at(-1)!) / 2) ? 0 : Math.PI;

  // ---- Their own car, at the kerb outside
  const own = !wheels && brief.car ? { x: 0, z: 0, angle: 0, body: new Group() } : undefined;
  if (own) {
    const roadZ = zs.reduce((a, z) => (Math.abs(z - p.z) < Math.abs(a - p.z) ? z : a), zs[0]!);
    const s = p.z >= roadZ ? 1 : -1;
    const spot = [5, -5, 8, -8].map((o) => p.x + o).find((x) => x > xs[0]! + 9 && x < xs.at(-1)! - 9 && xs.every((r) => Math.abs(r - x) > 8)) ?? p.x + 5;
    Object.assign(own, { x: spot, z: roadZ + s * (rw / 2 - 0.5), angle: s * keep > 0 ? 0 : Math.PI });
    const g = carShape(brief.year);
    const m = new Mesh(g, matFor(brief.car!.marks > 6 ? '#b98a35' : '#e0a92e'));
    m.castShadow = true;
    own.body.add(m);
    owned.push(g);
    if (look.lamps) { const l = new PointLight('#fff0c8', 0, 24, 1.5); l.position.set(5, 1, 0); own.body.add(l); }
    scene.add(own.body);
  }
  const headlamps = (on: boolean): void => own?.body.children.forEach((c) => { if (c instanceof PointLight) c.intensity = on ? 40 : 0; });
  const byCar = (): boolean => Boolean(own) && !drives && Math.hypot(own!.x - p.x, own!.z - p.z) < 3.4;
  const getIn = (): void => { Object.assign(p, { x: own!.x, z: own!.z, angle: own!.angle, v: 0, steer: 0 }); drives = wheels = true; me.visible = false; cam.angle = p.angle; orbit = 0; camera.fov = 58; camera.updateProjectionMatrix(); headlamps(true); };
  const getOut = (): void => {
    // Out on whichever side has room, the kerb if there is a choice.
    Object.assign(own!, { x: p.x, z: p.z, angle: p.angle });
    const sides = [1, -1].map((d) => ({ x: p.x - Math.sin(p.angle) * 1.7 * d, z: p.z + Math.cos(p.angle) * 1.7 * d }));
    const free = sides.filter((q) => !blockedAt(q.x, q.z, 0.34));
    const kerb = (q: { x: number; z: number }): number => Math.min(...xs.map((x) => Math.abs(x - q.x)), ...zs.map((z) => Math.abs(z - q.z)));
    Object.assign(p, (free.length ? free : sides).sort((a, b) => kerb(b) - kerb(a))[0], { v: 0, steer: 0, swing: 0 });
    drives = wheels = false; me.visible = true; me.rotation.x = 0; orbit = 0; camera.fov = 54; camera.updateProjectionMatrix(); headlamps(false);
  };

  // ---- Where to go
  const beacon = brief.to ? new Mesh(new CylinderGeometry(2.2, 2.2, 26, 24, 1, true), new MeshBasicMaterial({ color: '#ffcf5c', transparent: true, opacity: 0.34, side: DoubleSide, depthWrite: false, fog: false })) : undefined;
  if (beacon && brief.to) { beacon.position.set(brief.to.spot.x, 13, brief.to.spot.z); scene.add(beacon); owned.push(beacon.geometry, beacon.material as Material); }

  // ---- Weather
  let drops: LineSegments | Points | undefined;
  const falling = brief.weather === 'rain' || brief.weather === 'snow';
  if (falling) {
    const n = 900;
    const rain = brief.weather === 'rain';
    const a = new Float32Array(n * (rain ? 6 : 3));
    for (let i = 0; i < n; i++) { const [x, y, z] = [(roll() - 0.5) * 56, roll() * 24, (roll() - 0.5) * 56]; if (rain) a.set([x, y, z, x + 0.05, y + 0.75, z], i * 6); else a.set([x, y, z], i * 3); }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(a, 3));
    drops = rain ? new LineSegments(g, new LineBasicMaterial({ color: '#dbe6ee', transparent: true, opacity: 0.38 })) : new Points(g, new PointsMaterial({ color: '#ffffff', size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0.9 }));
    drops.frustumCulled = false;
    scene.add(drops);
    owned.push(g, drops.material as Material);
  }

  // ---- Input
  const keys = new Set<string>();
  let useNow = false;
  let orbit = 0;
  const down = (e: KeyboardEvent): void => {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT' || paused) return;
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd', 'e', 'enter', 'shift'].includes(k)) { e.preventDefault(); e.stopPropagation(); }
    if ((k === 'e' || k === 'enter') && !e.repeat) useNow = true;
    keys.add(k);
  };
  const up = (e: KeyboardEvent): void => { keys.delete(e.key.toLowerCase()); };
  const blur = (): void => keys.clear();
  // In the capture phase, so the menus behind do not hear the arrows too.
  window.addEventListener('keydown', down, true);
  window.addEventListener('keyup', up, true);
  window.addEventListener('blur', blur);
  const drag = (e: PointerEvent): void => { if (e.buttons) orbit = clamp(orbit - e.movementX * 0.006, -2.6, 2.6); };
  canvas.addEventListener('pointermove', drag);
  let padUse = true;

  const camera = new PerspectiveCamera(wheels ? 58 : 54, 1, 0.3, 700);
  const cam = { x: 0, y: 5, z: 0, angle: p.angle, back: 0 };
  let quality = Math.min(window.devicePixelRatio || 1, 1.6);
  const size = (): void => { const w = Math.max(1, host.clientWidth); const h = Math.max(1, host.clientHeight); renderer.setPixelRatio(quality); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  const watcher = new ResizeObserver(size);
  watcher.observe(host);
  size();

  let bumps = 0;
  let clock = 0;
  let sore = 0;
  let ended = false;
  let paused = false;
  let frame = 16;
  let frames = 0;
  let told = 0;

  const blockedAt = (x: number, z: number, r: number): Solid | undefined => solids.find((s) => x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r);
  /** Slide out of a wall the short way. Returns how square the hit was. */
  const slide = (r: number, ox: number, oz: number): boolean => {
    let hit = false;
    for (let k = 0; k < 3; k++) {
      const s = blockedAt(p.x + ox, p.z + oz, r);
      if (!s) break;
      hit = true;
      const [l, q, t, b] = [p.x + ox - (s.x0 - r), s.x1 + r - (p.x + ox), p.z + oz - (s.z0 - r), s.z1 + r - (p.z + oz)];
      const least = Math.min(l, q, t, b);
      if (least === l) p.x -= l; else if (least === q) p.x += q; else if (least === t) p.z -= t; else p.z += b;
    }
    return hit;
  };
  const onRoad = (): boolean => xs.some((x) => Math.abs(x - p.x) < rw / 2) || zs.some((z) => Math.abs(z - p.z) < rw / 2);

  const step = (dt: number): void => {
    clock += dt;
    sore = Math.max(0, sore - dt);
    const pad = navigator.getGamepads?.().find((g) => g?.connected);
    const dead = (v: number | undefined): number => (Math.abs(v ?? 0) < 0.18 ? 0 : v!);
    const held = (...k: string[]): number => (k.some((x) => keys.has(x)) ? 1 : 0);
    const go = clamp(held('w', 'arrowup') - held('s', 'arrowdown') + (pad?.buttons[7]?.value ?? 0) - (pad?.buttons[6]?.value ?? 0) - (wheels ? 0 : dead(pad?.axes[1])), -1, 1);
    const side = clamp(held('d', 'arrowright') - held('a', 'arrowleft') + dead(pad?.axes[0]), -1, 1);
    const pressed = pad?.buttons[0]?.pressed === true;
    if (pressed && !padUse) useNow = true;
    padUse = pressed;
    if (dead(pad?.axes[2])) orbit = clamp(orbit + pad!.axes[2]! * dt * 2.4, -2.6, 2.6);
    else if (go || side) orbit *= Math.max(0, 1 - dt * 2.2);

    if (wheels) {
      const top = (drives ? 17 : 8.5) * (onRoad() ? 1 : 0.45);
      const slip = look.snow ? 0.6 : look.wet ? 0.82 : 1;
      const stop = held(' ');
      if (go > 0) p.v += (p.v < 0 ? 16 : (drives ? 7.5 : 4) * (1 - p.v / top)) * go * dt;
      else if (go < 0) p.v += (p.v > 0.4 ? -15 * slip : drives ? -4 : -2) * dt;
      else p.v -= Math.sign(p.v) * Math.min(Math.abs(p.v), 2.4 * dt);
      if (stop) p.v -= Math.sign(p.v) * Math.min(Math.abs(p.v), 20 * slip * dt);
      p.v = clamp(p.v, drives ? -5 : -1.5, top + 0.01 > p.v ? 99 : Math.max(top, p.v - 14 * dt));
      p.steer += (side - p.steer) * Math.min(1, dt * 7);
      p.angle += p.steer * clamp(p.v / 5, -1, 1) * (2.15 - Math.min(1, Math.abs(p.v) / 20) * 0.95) * slip * dt;
      p.x += Math.cos(p.angle) * p.v * dt;
      p.z += Math.sin(p.angle) * p.v * dt;
      const before = Math.abs(p.v);
      let hit = false;
      for (const o of drives ? [-1.25, 0, 1.25] : [0]) hit = slide(drives ? 0.86 : 0.4, Math.cos(p.angle) * o, Math.sin(p.angle) * o) || hit;
      for (const d of drivers) {
        const [dx, dz] = [p.x - d.x, p.z - d.z];
        const near = Math.hypot(dx, dz);
        const reach = drives ? 2.7 : 1.9;
        if (near < reach && near > 0.01) { p.x += (dx / near) * (reach - near); p.z += (dz / near) * (reach - near); d.v = 0; hit = true; }
      }
      if (hit) { if (before > 3.2 && sore <= 0) { bumps++; sore = 1.2; p.v *= -0.25; } else p.v *= Math.max(0, 1 - dt * 5); }
      p.swing += p.v * dt * 1.6;
    } else {
      // On foot you go where you push, as the camera sees it.
      const want = Math.min(1, Math.hypot(go, side));
      const pace = (held('shift') || pad?.buttons[1]?.pressed ? 5.6 : 4.2) * want;
      if (want > 0.1) { const heading = cam.angle + Math.atan2(side, go); p.angle += wrap(heading - p.angle) * Math.min(1, dt * 9); }
      p.v += (pace - p.v) * Math.min(1, dt * 9);
      p.x += Math.cos(p.angle) * p.v * dt;
      p.z += Math.sin(p.angle) * p.v * dt;
      slide(0.34, 0, 0);
      if (own) { const [f, w] = [(p.x - own.x) * Math.cos(own.angle) + (p.z - own.z) * Math.sin(own.angle), -(p.x - own.x) * Math.sin(own.angle) + (p.z - own.z) * Math.cos(own.angle)]; if (Math.abs(f) < 2.4 && Math.abs(w) < 1.25) { const push = Math.sign(w || 1) * 1.25 - w; p.x -= Math.sin(own.angle) * push; p.z += Math.cos(own.angle) * push; } }
      for (const d of drivers) { const near = Math.hypot(p.x - d.x, p.z - d.z); if (near < 1.6 && near > 0.01) { p.x += ((p.x - d.x) / near) * (1.6 - near); p.z += ((p.z - d.z) / near) * (1.6 - near); } }
      p.swing += p.v * dt * 2.5;
    }
    // The view turns with the world, not with the drawing: on foot it decides which way forward is.
    cam.angle += wrap(p.angle - cam.angle) * Math.min(1, dt * (wheels ? 3.1 : p.v > 0.5 ? 1.15 : 0));
    p.x = clamp(p.x, edge.x0, edge.x1);
    p.z = clamp(p.z, edge.z0, edge.z1);

    // Everybody else on the road stops for what is in front of them.
    for (const d of drivers) {
      const aim = d.pts[d.at]!;
      const [dx, dz] = [aim[0] - d.x, aim[1] - d.z];
      const near = Math.hypot(dx, dz);
      const fx = Math.cos(d.angle);
      const fz = Math.sin(d.angle);
      const ahead = (x: number, z: number, width: number, reach: number): boolean => { const f = (x - d.x) * fx + (z - d.z) * fz; return f > 0.5 && f < reach && Math.abs((x - d.x) * -fz + (z - d.z) * fx) < width; };
      const reach = 4.6 + d.v * 0.9;
      const held2 = ahead(p.x, p.z, wheels ? 1.7 : 1.3, reach) || (own && !drives && d.stuck < 4 && ahead(own.x, own.z, 1.3, reach)) || (d.stuck < 4 && drivers.some((o) => o !== d && ahead(o.x, o.z, 1.6, reach)));
      d.stuck = held2 ? d.stuck + dt : d.stuck > 4 ? d.stuck + dt * 0.5 : 0;
      if (d.stuck > 6) d.stuck = 0;
      const want = held2 ? 0 : d.at > 1 ? Math.min(d.pace, 5) : near < 14 ? Math.min(d.pace, 4.5 + near * 0.3) : d.pace;
      d.v += clamp(want - d.v, -13 * dt, 4.5 * dt);
      d.angle += wrap(Math.atan2(dz, dx) - d.angle) * Math.min(1, dt * 7);
      if (near < 0.9) { if (++d.at >= d.pts.length) legFrom(d); }
      else { d.x += (dx / near) * d.v * dt; d.z += (dz / near) * d.v * dt; }
    }
    for (const w of people) {
      const at = round(w.r, w.t);
      // They see a car on the pavement coming, and step out of its way: nobody is ever hit.
      const near = wheels ? Math.hypot(at.x - p.x, at.z - p.z) : 99;
      w.out += ((near < 5 ? 1.7 : 0) - w.out) * Math.min(1, dt * 6);
      w.t += w.v * dt;
      w.swing += Math.abs(w.v) * dt * 3.2;
    }

    const reach = drives ? 9 : rides ? 6 : 4.5;
    if (brief.to && !ended && Math.hypot(brief.to.spot.x - p.x, brief.to.spot.z - p.z) < reach) { ended = true; events.onArrive?.({ seconds: clock, bumps }); }
  };

  const nearest = (): { placeId?: string; person?: SceneNeighbour } => {
    if (wheels) return {};
    const who = known.find((k) => Math.hypot(k.n.at.x - p.x, k.n.at.z - p.z) < 2.3);
    if (who) return { person: who.n };
    const door = plan.places.filter((q) => Math.hypot(q.door.x - p.x, q.door.z - p.z) < 3.4).sort((a, b) => Math.hypot(a.door.x - p.x, a.door.z - p.z) - Math.hypot(b.door.x - p.x, b.door.z - p.z))[0];
    return door ? { placeId: door.id } : {};
  };

  const draw = (dt: number): void => {
    me.position.set(p.x, wheels ? 0.02 : onRoad() ? 0.01 : 0.14, p.z);
    me.rotation.y = -p.angle;
    if (rides) { me.rotation.x = p.steer * 0.16 * clamp(p.v / 6, 0, 1); figure.ride(p.swing); } else if (!drives) figure.swing(p.swing, 0.72 * clamp(p.v / 3, 0, 1));
    if (own) { if (drives) Object.assign(own, { x: p.x, z: p.z, angle: p.angle }); own.body.position.set(own.x, 0.02, own.z); own.body.rotation.set(drives ? p.steer * 0.03 * clamp(p.v / 10, 0, 1) : 0, -own.angle, 0); }
    else if (drives) me.rotation.x = p.steer * 0.03 * clamp(p.v / 10, 0, 1);
    cars.forEach((d, i) => seat(carMesh, i, d.x, d.z, d.angle));
    vans.forEach((d, i) => seat(vanMesh, i, d.x, d.z, d.angle));
    for (const { d, m } of working) { m.position.set(d.x, 0.02, d.z); m.rotation.y = -d.angle; }
    if (carMesh) carMesh.instanceMatrix.needsUpdate = true;
    if (vanMesh) vanMesh.instanceMatrix.needsUpdate = true;
    people.forEach((w, i) => { const a = round(w.r, w.t); const angle = a.angle + (w.v < 0 ? Math.PI : 0); crowd.place(i, { x: a.x + Math.sin(a.angle) * -w.out, z: a.z + Math.cos(a.angle) * w.out, angle, swing: w.swing, height: w.height }); });
    crowd.done();
    for (const k of known) { const [dx, dz] = [p.x - k.n.at.x, p.z - k.n.at.z]; const close = Math.hypot(dx, dz) < 9; k.f.group.rotation.y += wrap((close ? -Math.atan2(dz, dx) : 0) - k.f.group.rotation.y) * Math.min(1, dt * 4); k.f.swing(clock * 1.4 + k.idle, close ? 0.12 : 0.04); }
    if (beacon) { (beacon.material as MeshBasicMaterial).opacity = opts.calm ? 0.3 : 0.27 + Math.sin(clock * 3) * 0.08; }

    // Camera: behind, a little above, and never inside a house.
    const a = cam.angle + orbit;
    if (beacons) beacons.intensity = opts.calm ? 14 : 26 * Math.max(0, Math.sin(clock * 9));
    const far = brief.vehicle ? (brief.vehicle === 'police' ? 9.4 : 12.5) + Math.abs(p.v) * 0.13 : drives ? 8.6 + Math.abs(p.v) * 0.13 : rides ? 6.2 : 5.1;
    let clear = far;
    for (let d = 1.2; d <= far; d += 0.35) { const s = blockedAt(p.x - Math.cos(a) * d, p.z - Math.sin(a) * d, 0.35); if (s && s.z1 - s.z0 > 5) { clear = Math.max(1.6, d - 0.45); break; } }
    cam.back += (clear - cam.back) * Math.min(1, dt * (clear < cam.back ? 14 : 3));
    const high = (brief.vehicle && brief.vehicle !== 'police' ? 5.2 : drives ? 3.7 : rides ? 3 : 2.75) + (far - cam.back) * 0.16;
    camera.position.set(p.x - Math.cos(a) * cam.back, high, p.z - Math.sin(a) * cam.back);
    const ahead = Math.min(4, cam.back * 0.8);
    camera.lookAt(p.x + Math.cos(a) * ahead, drives ? 1.3 : 1.45, p.z + Math.sin(a) * ahead);
    sky.position.set(p.x, 0, p.z);
    const [sx, sz] = [Math.round(p.x / 4) * 4, Math.round(p.z / 4) * 4];
    sun.position.set(sx + look.sunFrom[0], look.sunFrom[1], sz + look.sunFrom[2]);
    sun.target.position.set(sx, 0, sz);
    if (lamps.length) [...street.lampSpots].sort((u, v) => Math.hypot(u.x - p.x, u.z - p.z) - Math.hypot(v.x - p.x, v.z - p.z)).slice(0, lamps.length).forEach((s, i) => lamps[i]!.position.set(s.x, 4.6, s.z));
    if (drops) { const pos = drops.geometry.getAttribute('position') as BufferAttribute; const rain = brief.weather === 'rain'; const n = pos.count; const fall = dt * (rain ? 24 : 2.6); for (let i = 0; i < n; i += rain ? 2 : 1) { let y = pos.getY(i) - fall; if (y < 0) y += 24; pos.setY(i, y); if (rain) pos.setY(i + 1, y + 0.75); } pos.needsUpdate = true; drops.position.set(camera.position.x, 0, camera.position.z); }
    renderer.render(scene, camera);
  };

  let last = 0;
  let raf = 0;
  const loop = (t: number): void => {
    raf = requestAnimationFrame(loop);
    const real = last ? t - last : 16;
    last = t;
    const dt = Math.min(0.05, real / 1000);
    if (!paused && !ended) step(dt);
    draw(dt);
    const near = nearest();
    if (useNow && !paused) { if (own && drives) { if (Math.abs(p.v) < 2.5) getOut(); } else if (byCar() && !near.person) { if (brief.car!.locked) events.onLocked?.(brief.car!.locked); else getIn(); } else if (near.person) events.onPerson?.(near.person); else if (near.placeId) events.onPlace?.(near.placeId); }
    useNow = false;
    // Drop detail before dropping frames: 20 ms is the budget.
    frame += (real - frame) * 0.05;
    if (++frames % 50 === 0) { const was = quality; if (frame > 20 && quality > 0.6) quality = Math.max(0.6, quality - 0.15); else if (frame < 13 && quality < Math.min(window.devicePixelRatio || 1, 1.6)) quality += 0.1; if (quality !== was) size(); }
    if (t - told > 90) {
      told = t;
      const road = [...plan.roads].sort((a, b) => Math.abs((a.along === 'x' ? a.z - p.z : a.x - p.x)) - Math.abs((b.along === 'x' ? b.z - p.z : b.x - p.x)))[0]!;
      const to = brief.to?.spot;
      events.onTick({ seconds: clock, speed: Math.abs(p.v), x: p.x, z: p.z, angle: p.angle, road: road.name, driving: drives, ...(own ? { car: { x: own.x, z: own.z, near: byCar() } } : {}), bumps, frameMs: frame, ...(to ? { toGo: Math.hypot(to.x - p.x, to.z - p.z), bearing: wrap(Math.atan2(to.z - p.z, to.x - p.x) - cam.angle - orbit) } : {}), ...(near.placeId ? { nearPlace: near.placeId } : {}), ...(near.person ? { nearPerson: near.person } : {}) });
    }
  };
  raf = requestAnimationFrame(loop);

  return {
    pause: (on) => { paused = on; if (on) keys.clear(); },
    use: () => { useNow = true; },
    put: (x, z, angle) => { Object.assign(p, { x, z, angle, v: 0 }); cam.angle = angle; cam.back = 0; },
    bumps: () => bumps,
    seconds: () => clock,
    run: (s) => { for (let t = 0; t < s && !ended; t += 1 / 60) step(1 / 60); return { x: p.x, z: p.z, angle: p.angle, v: p.v, ended }; },
    destroy: () => {
      cancelAnimationFrame(raf);
      watcher.disconnect();
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', blur);
      street.dispose();
      for (const o of owned) o.dispose();
      for (const m of mats.values()) m.dispose();
      scene.traverse((o) => { if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose(); });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
