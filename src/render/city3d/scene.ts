/**
 * The playable street: a close third-person view of one district, on foot, on a bicycle or in a car. It is given a brief
 * and hands back what happened. It decides nothing about money, people or work.
 */
import {
  NoToneMapping, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PointLight, Points, PointsMaterial, Quaternion, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer, type Material,
} from 'three';
import type { SceneBrief, SceneNeighbour } from '../../contracts/city';
import { WORKING, carModel, isTwoWheeled, paintHex, type CarBody, type DriveSpec } from '../../data/cars';
import { startEngine, type EngineSound } from '../../audio/engineSound';
import { bodyShape, sizeOf, sprayed } from './bodies';
import { bicycleShape, carShape, coatPaint } from './car';
import { drive, knock, newCar, shift, type Gearbox } from './drive';
import { Traffic, type Driver, type Thing } from './traffic';
import { styleOf } from './look';
import { VEHICLES, VEHICLE_KINDS } from './vehicles';
import { Crowd, Figure, HAIR, SKINS } from './person';
import { blend, box, melt, steady, tube } from './shapes';
import { buildStreet, sideOf, type Solid } from './street';
import { Streamer } from './map/stream';
import { squaresOf } from './map/squares';
import { surfaces } from './map/surface';
import { liveDressing } from './map/dressing';
import type { LiveMap } from './map/live';
import { setMood, streetLook } from './map/mood';
import { RoadTraffic, type RoadDriver } from './map/roadTraffic';
import { Walkers } from './map/walkers';
import { addLandmarks } from './map/landmarks';
import { patchAt } from '../../world/map/sectors';

export interface SceneTick {
  seconds: number;
  /** Miles an hour in Britain and America, kilometres in Germany: the page decides. Metres a second here. */
  speed: number;
  x: number; z: number; angle: number;
  /** Metres to the target, and the way to it from where the camera looks (radians, 0 = straight on). */
  toGo?: number; bearing?: number;
  road: string;
  /** The London district the player is standing in right now; changes as they cross a boundary. */
  district?: string;
  nearPlace?: string;
  nearPerson?: SceneNeighbour;
  nearFuelStation?: string;
  /** By road, on the real map: the line to follow to where they are going. */
  way?: { x: number; z: number }[];
  /** Behind the wheel now. */
  driving: boolean;
  /** The engine and gearbox, when there is one. */
  engine?: { gear: number; gears: number; revs: number; redline: number; stalled: boolean; handbrake: boolean; clutch: boolean; crunch: boolean; electric: boolean };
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
  gearbox: (box: Gearbox) => void;
  bumps: () => number;
  seconds: () => number;
  /** Metres driven, and whether every street in sight has arrived. */
  metres: () => number;
  ready: () => boolean;
  /** Moves everything on without drawing it, for checks that drive the whole way. */
  run: (seconds: number) => { x: number; z: number; angle: number; v: number; ended: boolean };
  /** Sets or clears a street waypoint: the beacon, the road line and the arrow follow it. */
  setGoal: (goal?: { x: number; z: number }) => void;
}

const clamp = (n: number, a: number, b: number): number => Math.max(a, Math.min(b, n));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export function mountCity(host: HTMLElement, brief: SceneBrief, events: SceneEvents, opts: { calm?: boolean; gearbox?: Gearbox; liveMap?: LiveMap } = {}): CityScene {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'width:100%;height:100%;display:block;outline:none;touch-action:none';
  host.appendChild(canvas);

  const scene = new Scene();
  const liveMap = opts.liveMap;
  // The real streets where there are some; everywhere else the drawn ones.
  const street = liveMap ? undefined : buildStreet(brief);
  const look = street?.look ?? streetLook(brief);
  const edge = street?.edge; const solids = street?.solids ?? [];
  /** How far the road itself stands above nothing. */
  const rise = liveMap ? 0.12 : 0;
  const mapSkin = liveMap && surfaces(look.wet);
  const streamed = liveMap && new Streamer(look, brief.year, squaresOf('london'), mapSkin!.material, [liveMap.start, liveMap.car, ...liveMap.fuelStations()].map((s) => ({ x: s.x + liveMap.center.x, z: s.z + liveMap.center.z })));
  if (street) scene.add(street.group);
  const mood = liveMap && setMood(renderer, scene, brief.hour, brief.weather);
  const dressing = liveMap && liveDressing(liveMap, look, brief.shut);
  if (liveMap && streamed) {
    const ground = new Group(); ground.position.set(-liveMap.center.x, 0, -liveMap.center.z); ground.add(streamed.group); addLandmarks(ground, 'london', brief.year); scene.add(ground, dressing!.group);
    streamed.at(liveMap.center.x + liveMap.start.x, liveMap.center.z + liveMap.start.z);
  }
  if (!mood) scene.fog = new Fog(look.horizon, look.fogFar * 0.28, look.fogFar);
  if (!mood) scene.background = new Color(look.horizon);
  // Sky: a dome that goes from the horizon up.
  const dome = new SphereGeometry(420, 20, 12);
  const dc = new Float32Array(dome.getAttribute('position').count * 3);
  const [hz, sk, mix] = [new Color(look.horizon), new Color(look.sky), new Color()];
  for (let i = 0; i < dc.length / 3; i++) { mix.copy(hz).lerp(sk, clamp(dome.getAttribute('position').getY(i) / 170, 0, 1)); dc.set([mix.r, mix.g, mix.b], i * 3); }
  dome.setAttribute('color', new BufferAttribute(dc, 3));
  const sky = new Mesh(dome, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false, depthWrite: false }));
  if (!mood) scene.add(sky);

  if (!mood) scene.add(new HemisphereLight(look.shade, look.ground, look.fillPower));
  const sun = new DirectionalLight(look.sun, look.sunPower);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 10, far: 220 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  if (!mood) scene.add(sun, sun.target);
  const lamps = look.lamps && !mood ? [0, 1, 2, 3].map(() => { const l = new PointLight('#ffce85', 34, 24, 1.6); scene.add(l); return l; }) : [];

  const roll = steady(brief.plan.buildings[0]!.seed ^ 0x51f15e);
  const owned: { dispose: () => void }[] = [];
  const mats = new Map<string, Material>();
  const matFor = (c: string): Material => { let m = mats.get(c); if (!m) mats.set(c, (m = new MeshLambertMaterial({ vertexColors: true, color: c }))); return m; };
  const shared = new MeshLambertMaterial({ vertexColors: true });
  /** What vehicles are finished in. */
  const gloss = liveMap ? coatPaint(true) : shared;
  owned.push(shared, gloss);

  const plan = brief.plan;
  const xs = liveMap ? [] : plan.roads.filter((r) => r.along === 'z').map((r) => r.x).sort((a, b) => a - b);
  const zs = liveMap ? [] : plan.roads.filter((r) => r.along === 'x').map((r) => r.z).sort((a, b) => a - b);
  const rw = plan.roadWidth;
  const keep = sideOf(plan.city);

  // ---- Traffic
  const traffic = new Traffic({ xs, zs, roadWidth: rw, keep, roll, count: liveMap ? 0 : Math.round(5 + brief.traffic * 11), lights: true, clear: [brief.from] });
  const realTraffic = liveMap && new RoadTraffic(liveMap, roll, Math.round(7 + brief.traffic * 14), liveMap.start);
  const drivers: RoadDriver[] = realTraffic?.drivers ?? traffic.drivers;
  const bumped = (d: RoadDriver, by: number): void => { if (realTraffic) realTraffic.hit(d, by); else traffic.hit(d as Driver, by); };
  const lane = (dir: [number, number]): [number, number] => traffic.lane(dir);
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
  // Each car's own colour goes on the bodywork, and leaves the glass, tyres and lamps alone.
  const coated = coatPaint(Boolean(liveMap));
  owned.push(coated);
  const spray = (g: BufferGeometry, count: number): InstancedMesh | undefined => {
    owned.push(g);
    if (!count) return undefined;
    const m = new InstancedMesh(g, coated, count);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    const c = new Color();
    for (let i = 0; i < count; i++) m.setColorAt(i, c.set(look.cars[Math.floor(roll() * look.cars.length)]!));
    scene.add(m);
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
  // A street has all sorts on it, once all sorts are made.
  const sorts: CarBody[] = brief.year < 1960 ? ['saloon'] : brief.year < 1992 ? ['saloon', 'hatch', 'saloon', 'estate'] : ['hatch', 'saloon', 'suv', 'hatch', 'estate', 'coupe'];
  const lot = sorts.filter((b, i) => sorts.indexOf(b) === i).map((body) => ({ mesh: undefined as InstancedMesh | undefined, body, moving: [] as RoadDriver[], still: [] as { x: number; z: number; angle: number }[] }));
  const lotOf = (): (typeof lot)[number] => { const b = sorts[Math.floor(roll() * sorts.length)]!; return lot.find((l) => l.body === b)!; };
  for (const d of cars) { const l = lotOf(); l.moving.push(d); d.half = sizeOf(l.body).half; }
  for (const q of parked) lotOf().still.push(q);
  for (const l of lot) l.mesh = spray(bodyShape(l.body, brief.year), l.moving.length + l.still.length);
  const vanMesh = spray(carShape(brief.year, true), vans.length);
  for (const w of working) w.d.half = 2.6;
  const M = new Matrix4();
  const Q = new Quaternion();
  const Y = new Vector3(0, 1, 0);
  const ONE = new Vector3(1, 1, 1);
  const V = new Vector3();
  const seat = (mesh: InstancedMesh | undefined, i: number, x: number, z: number, angle: number): void => { mesh?.setMatrixAt(i, M.compose(V.set(x, 0.02 + rise, z), Q.setFromAxisAngle(Y, -angle), ONE)); };
  for (const l of lot) l.still.forEach((q, i) => seat(l.mesh, l.moving.length + i, q.x, q.z, q.angle));

  // ---- Brake lamps and indicators, on everybody
  const bright = new MeshBasicMaterial({ color: '#ffffff' });
  const stops = new InstancedMesh(box(0.05, 0.12, 0.3, 0, 0, 0, '#ffffff'), bright, drivers.length * 2 + 2);
  const winks = new InstancedMesh(box(0.12, 0.12, 0.12, 0, 0, 0, '#ffffff'), new MeshBasicMaterial({ color: '#ffab2e' }), Math.max(1, drivers.length * 2));
  stops.frustumCulled = winks.frustumCulled = false;
  scene.add(stops, winks);
  owned.push(bright, winks.material as Material);
  const TINY = new Vector3(0.001, 0.001, 0.001);
  const [ON, OFF] = [new Color('#ff3a2a'), new Color('#7a1c18')];
  const lampAt = (m: InstancedMesh, i: number, at: { x: number; z: number; angle: number }, along: number, side: number, y: number, on = true): void => {
    const [fx, fz] = [Math.cos(at.angle), Math.sin(at.angle)];
    m.setMatrixAt(i, M.compose(V.set(at.x + fx * along - fz * side, y + rise, at.z + fz * along + fx * side), Q.setFromAxisAngle(Y, -at.angle), on ? ONE : TINY));
  };

  // ---- Traffic lights: one post for each way in, on the near side
  const posts = xs.flatMap((x, i) => zs.flatMap((z, j) => (traffic.lit([i, j]) ? ([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]).map((dir) => {
    const o = lane(dir).map((n) => (n / (rw / 4)) * (rw / 2 + 0.55)) as [number, number];
    return { node: [i, j] as [number, number], dir, x: x - dir[0] * (rw / 2 + 0.55) + o[0], z: z - dir[1] * (rw / 2 + 0.55) + o[1], angle: Math.atan2(dir[1], dir[0]) };
  }) : [])));
  const poles = new InstancedMesh(melt([tube(0.055, 0.07, 2.5, 0, 1.25, 0, '#4a4f55'), box(0.24, 0.86, 0.3, 0, 2.86, 0, '#1b1d20'), box(0.03, 0.96, 0.4, 0.13, 2.86, 0, '#1b1d20')]), shared, Math.max(1, posts.length));
  const lenses = new InstancedMesh(new SphereGeometry(0.095, 10, 8), new MeshBasicMaterial({ color: '#ffffff' }), Math.max(1, posts.length * 3));
  poles.castShadow = true; poles.frustumCulled = lenses.frustumCulled = false;
  if (posts.length) scene.add(poles, lenses);
  owned.push(lenses.material as Material);
  posts.forEach((q, i) => { seat(poles, i, q.x, q.z, q.angle); [3.12, 2.86, 2.6].forEach((y, k) => lampAt(lenses, i * 3 + k, q, -0.12, 0, y)); });
  const stopLines = posts.map((q) => { const o = lane(q.dir); const at = [xs[q.node[0]]! - q.dir[0] * (rw / 2 + 0.7) + o[0], zs[q.node[1]]! - q.dir[1] * (rw / 2 + 0.7) + o[1]] as const; return box(q.dir[0] ? 0.3 : rw / 2 - 0.3, 0.02, q.dir[0] ? rw / 2 - 0.3 : 0.3, at[0], 0.016, at[1], look.line); });
  if (stopLines.length) scene.add(new Mesh(melt(stopLines), shared));
  const SHINE = { red: new Color('#ff4030'), amber: new Color('#ffb02e'), green: new Color('#3ddc6b'), out: new Color('#26292c') };

  // ---- Rubber left on the road
  const MARKS = 360;
  const rubber = new InstancedMesh(box(0.42, 0.004, 0.17, 0, 0, 0, '#ffffff'), new MeshBasicMaterial({ color: '#17181a', transparent: true, opacity: 0.42, depthWrite: false }), MARKS);
  rubber.count = 0; rubber.frustumCulled = false;
  scene.add(rubber);
  owned.push(rubber.material as Material);
  let laid = 0; let since = 0;

  // ---- People on the pavement: round and round their own block, each at their own speed.
  const people = Array.from({ length: liveMap ? 0 : Math.round(10 + brief.crowds * 34) }, () => {
    const i = Math.floor(roll() * (xs.length - 1));
    const j = Math.floor(roll() * (zs.length - 1));
    const pad = rw / 2 + 1.1 + roll() * 1.5;
    return { r: { x0: xs[i]! + pad, x1: xs[i + 1]! - pad, z0: zs[j]! + pad, z1: zs[j + 1]! - pad }, t: roll() * 1000, v: (1 + roll() * 0.6) * (roll() < 0.5 ? 1 : -1), height: 0.9 + roll() * 0.18, swing: roll() * 6, out: 0 };
  });
  const walkers = liveMap && new Walkers(liveMap, roll, Math.round(12 + brief.crowds * 34), liveMap.start);
  const crowd = new Crowd(walkers?.people.length ?? people.length, shared, look.coats, roll);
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
  const known = brief.neighbours.map((who, i) => {
    const n = liveMap ? { ...who, at: liveMap.people[i] ?? liveMap.start } : who;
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
  const model = carModel(brief.ride?.model);
  const spec: DriveSpec = brief.vehicle ? WORKING[brief.vehicle] : model;
  const two = !brief.vehicle && isTwoWheeled(model.id);
  const size3 = brief.vehicle ? { half: { police: 2.1, ambulance: 2.45, fire: 2.65 }[brief.vehicle], wide: brief.vehicle === 'police' ? 0.86 : 1, seat: 0, back: brief.vehicle === 'police' ? 9.4 : 12.5 } : sizeOf(model.body);
  let box3: Gearbox = opts.gearbox ?? 'automatic';
  let engine: EngineSound | undefined;
  const startUp = (): void => { engine ??= startEngine(spec.electric ? 'electric' : two ? 'bike' : spec.power > 180 ? 'big' : 'small'); };
  const me = new Group();
  const figure = new Figure(matFor, { coat: '#d9a52b', skin: '#dca67f', hair: '#3a2a20', legs: '#2f3b52', long: brief.me.longHair });
  figure.group.scale.setScalar(brief.me.age < 6 ? 0.58 : brief.me.age < 10 ? 0.7 : brief.me.age < 14 ? 0.84 : 1);
  /** Its colour, and duller for every dent. */
  const coatOf = (marks: number): string => blend(paintHex(brief.ride?.paint), '#6d5a48', Math.min(0.45, marks * 0.03));
  let beacons: PointLight | undefined;
  if (drives && brief.vehicle) {
    const g = VEHICLES[brief.vehicle]({ year: brief.year, style: styleOf(plan.city) }); const m = new Mesh(g, matFor('#ffffff')); m.castShadow = true; me.add(m); owned.push(g);
    beacons = new PointLight('#4d7dff', 0, 30, 1.4); beacons.position.set(0, 3.4, 0); me.add(beacons);
    if (look.lamps) { const l = new PointLight('#fff0c8', 40, 24, 1.5); l.position.set(6, 1.2, 0); me.add(l); }
  }
  else if (drives) { const g = sprayed(bodyShape(model.body, brief.year), coatOf(brief.marks)); const m = new Mesh(g, gloss); m.castShadow = true; me.add(m); owned.push(g); if (two) { figure.group.position.set(-0.22, size3.seat, 0); figure.ride(0); me.add(figure.group); } if (look.lamps) { const l = new PointLight('#fff0c8', 40, 24, 1.5); l.position.set(5, 1, 0); me.add(l); } }
  else if (rides) { const g = bicycleShape(); const m = new Mesh(g, matFor('#c9503f')); m.castShadow = true; me.add(m); owned.push(g); figure.group.position.set(-0.24, 0.12, 0); me.add(figure.group); }
  else me.add(figure.group);
  scene.add(me);
  me.rotation.order = 'YXZ';
  const p = { ...newCar({ x: brief.from.x, z: brief.from.z, angle: 0 }), swing: 0 };
  if (liveMap) Object.assign(p, { x: liveMap.start.x, z: liveMap.start.z, angle: liveMap.start.angle });
  else if (wheels) {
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
  let rider: Figure | undefined;
  if (own) {
    if (liveMap) Object.assign(own, liveMap.car);
    else {
      const roadZ = zs.reduce((a, z) => (Math.abs(z - p.z) < Math.abs(a - p.z) ? z : a), zs[0]!);
      const s = p.z >= roadZ ? 1 : -1;
      const spot = [5, -5, 8, -8].map((o) => p.x + o).find((x) => x > xs[0]! + 9 && x < xs.at(-1)! - 9 && xs.every((r) => Math.abs(r - x) > 8)) ?? p.x + 5;
      Object.assign(own, { x: spot, z: roadZ + s * (rw / 2 - 0.5), angle: s * keep > 0 ? 0 : Math.PI });
    }
    own.body.rotation.order = 'YXZ';
    const g = sprayed(bodyShape(model.body, brief.year), coatOf(brief.car!.marks));
    const m = new Mesh(g, gloss);
    m.castShadow = true;
    own.body.add(m);
    owned.push(g);
    if (look.lamps) { const l = new PointLight('#fff0c8', 0, 24, 1.5); l.position.set(5, 1, 0); own.body.add(l); }
    if (two) { rider = new Figure(matFor, { coat: '#d9a52b', skin: '#dca67f', hair: '#3a2a20', legs: '#2f3b52', long: brief.me.longHair }); rider.group.position.set(-0.22, size3.seat, 0); rider.ride(0); rider.group.visible = false; own.body.add(rider.group); }
    scene.add(own.body);
  }
  const headlamps = (on: boolean): void => own?.body.children.forEach((c) => { if (c instanceof PointLight) c.intensity = on ? 40 : 0; });
  const byCar = (): boolean => Boolean(own) && !drives && Math.hypot(own!.x - p.x, own!.z - p.z) < 3.4;
  const getIn = (): void => { Object.assign(p, newCar({ x: own!.x, z: own!.z, angle: own!.angle }), { gear: box3 === 'clutch' ? 0 : 1 }); startUp(); if (rider) rider.group.visible = true; drives = wheels = true; me.visible = false; cam.angle = p.angle; orbit = 0; camera.fov = 58; camera.updateProjectionMatrix(); headlamps(true); };
  const getOut = (): void => {
    // Out on whichever side has room, the kerb if there is a choice.
    Object.assign(own!, { x: p.x, z: p.z, angle: p.angle });
    const sides = [1, -1].map((d) => ({ x: p.x - Math.sin(p.angle) * 1.7 * d, z: p.z + Math.cos(p.angle) * 1.7 * d }));
    const free = sides.filter((q) => !(liveMap ? liveMap.inWall(q.x, q.z, 0.34) : blockedAt(q.x, q.z, 0.34)));
    const kerb = (q: { x: number; z: number }): number => liveMap ? liveMap.nearRoad(q.x, q.z)?.off ?? Infinity : Math.min(...xs.map((x) => Math.abs(x - q.x)), ...zs.map((z) => Math.abs(z - q.z)));
    Object.assign(p, (free.length ? free : sides).sort((a, b) => kerb(b) - kerb(a))[0], { v: 0, steer: 0, slide: 0, spin: 0, swing: 0 });
    if (rider) rider.group.visible = false;
    engine?.set({ revs: 0, gas: 0, skid: 0, speed: 0, on: false });
    drives = wheels = false; me.visible = true; me.rotation.x = 0; orbit = 0; camera.fov = 54; camera.updateProjectionMatrix(); headlamps(false);
  };

  // ---- Where to go
  let goal = liveMap ? liveMap.target : brief.to?.spot;
  // Only the brief's own destination ends a journey. A map waypoint is just a guide.
  const destination = brief.to && goal ? { ...goal } : undefined;
  let beacon: Mesh | undefined = brief.to ? new Mesh(new CylinderGeometry(2.2, 2.2, 26, 24, 1, true), new MeshBasicMaterial({ color: '#ffcf5c', transparent: true, opacity: 0.34, side: DoubleSide, depthWrite: false, fog: false })) : undefined;
  if (beacon && goal) { beacon.position.set(goal.x, 13, goal.z); scene.add(beacon); owned.push(beacon.geometry, beacon.material as Material); }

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
  let crunched = -9;
  const clutchDown = (): boolean => keys.has('shift') || navigator.getGamepads?.().find((g) => g?.connected)?.buttons[2]?.pressed === true;
  const change = (to: number): void => { if (to <= spec.gears && shift(p, spec, box3, to, clutchDown()) === 'crunch') crunched = clock; };
  let gas = 0; let brake = 0; let hand = false; let padGear = 0;
  const down = (e: KeyboardEvent): void => {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT' || paused) return;
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd', 'e', 'enter', 'shift', 'q', 'r'].includes(k) || (drives && /^[0-8]$/.test(k))) { e.preventDefault(); e.stopPropagation(); }
    if ((k === 'e' || k === 'enter') && !e.repeat) useNow = true;
    if (drives && !e.repeat && box3 !== 'automatic') { if (k === 'r') change(p.gear + 1); else if (k === 'q') change(p.gear - 1); else if (/^[0-8]$/.test(k)) change(Number(k)); }
    keys.add(k);
  };
  const up = (e: KeyboardEvent): void => { keys.delete(e.key.toLowerCase()); };
  const blur = (): void => keys.clear();
  // In the capture phase, so the menus behind do not hear the arrows too.
  window.addEventListener('keydown', down, true);
  window.addEventListener('keyup', up, true);
  window.addEventListener('blur', blur);
  if (drives) { startUp(); if (box3 === 'clutch') p.gear = 0; }
  const drag = (e: PointerEvent): void => { if (e.buttons) orbit = clamp(orbit - e.movementX * 0.006, -2.6, 2.6); };
  canvas.addEventListener('pointermove', drag);
  let padUse = true;

  const camera = new PerspectiveCamera(wheels ? 58 : 54, 1, 0.3, liveMap ? 6000 : 700);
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
  /** Metres at the wheel, and the last spot with a street under it. */
  let metres = 0; let warned = -9; const safe = { x: p.x, z: p.z };

  const blockedAt = (x: number, z: number, r: number): Solid | undefined => solids.find((s) => x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r);
  /** Slide out of a wall the short way. Returns which way that was. */
  const slide = (r: number, ox: number, oz: number): [number, number] | undefined => {
    let hit: [number, number] | undefined;
    if (liveMap) {
      for (let k = 0; k < 3; k++) {
        const [x, z] = [p.x + ox, p.z + oz]; const parkedAt = streamed!.out(x + liveMap.center.x, z + liveMap.center.z, r);
        const o = liveMap.out(x, z, r) ?? (parkedAt && { ...parkedAt, x: parkedAt.x - liveMap.center.x, z: parkedAt.z - liveMap.center.z });
        if (!o) break;
        p.x += o.x - x; p.z += o.z - z; hit = [o.nx, o.nz];
      }
      return hit;
    }
    for (let k = 0; k < 3; k++) {
      const s = blockedAt(p.x + ox, p.z + oz, r);
      if (!s) break;
      const [l, q, t, b] = [p.x + ox - (s.x0 - r), s.x1 + r - (p.x + ox), p.z + oz - (s.z0 - r), s.z1 + r - (p.z + oz)];
      const least = Math.min(l, q, t, b);
      if (least === l) p.x -= l; else if (least === q) p.x += q; else if (least === t) p.z -= t; else p.z += b;
      hit = least === l ? [-1, 0] : least === q ? [1, 0] : least === t ? [0, -1] : [0, 1];
    }
    return hit;
  };
  const onRoad = (): boolean => liveMap ? liveMap.isOnRoad(p.x, p.z) : xs.some((x) => Math.abs(x - p.x) < rw / 2) || zs.some((z) => Math.abs(z - p.z) < rw / 2);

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

    if (drives) {
      const box2 = box3;
      hand = held(' ') === 1 || pad?.buttons[1]?.pressed === true;
      // A key is all or nothing; a foot is not.
      const [g1, b1] = [Math.max(held('w', 'arrowup'), pad?.buttons[7]?.value ?? 0), Math.max(held('s', 'arrowdown'), pad?.buttons[6]?.value ?? 0)];
      gas += clamp(g1 - gas, -9 * dt, 4.5 * dt);
      brake += clamp(b1 - brake, -12 * dt, 7 * dt);
      const press = box2 === 'automatic' ? 0 : (pad?.buttons[5]?.pressed ? 1 : 0) - (pad?.buttons[4]?.pressed ? 1 : 0);
      if (press && press !== padGear) change(p.gear + press);
      padGear = press;
      const pedal = { gas, brake, wheel: side, handbrake: hand, clutch: box2 === 'clutch' && clutchDown() };
      drive(p, spec, box2, pedal, { hold: look.snow ? 0.42 : look.wet ? 0.74 : 1, rough: !onRoad() }, dt);
      let into = 0;
      for (const o of [-1, 0, 1]) { const at = o * (size3.half - size3.wide); const n = slide(size3.wide, Math.cos(p.angle) * at, Math.sin(p.angle) * at); if (n) into = Math.max(into, knock(p, n[0], n[1])); }
      if (edge) {
        const [bx, bz] = [clamp(p.x, edge.x0, edge.x1) - p.x, clamp(p.z, edge.z0, edge.z1) - p.z];
        if (bx) knock(p, Math.sign(bx), 0);
        if (bz) knock(p, 0, Math.sign(bz));
      }
      for (const d of drivers) {
        if (Math.hypot(p.x - d.x, p.z - d.z) > 7) continue;
        const reach = size3.wide + 0.88;
        for (const o of [-1, 0, 1]) for (const q of [-1, 0, 1]) {
          const [ax, az] = [p.x + Math.cos(p.angle) * o * (size3.half - size3.wide), p.z + Math.sin(p.angle) * o * (size3.half - size3.wide)];
          const [dx, dz] = [ax - d.x - Math.cos(d.angle) * q * (d.half - 0.88), az - d.z - Math.sin(d.angle) * q * (d.half - 0.88)];
          const near = Math.hypot(dx, dz);
          if (near >= reach || near < 0.01) continue;
          p.x += (dx / near) * (reach - near); p.z += (dz / near) * (reach - near);
          const hard = knock(p, dx / near, dz / near);
          if (hard > 1.5) bumped(d, hard);
          into = Math.max(into, hard);
        }
      }
      // A scrape is one knock, a crash is three.
      if (into > 3.2 && sore <= 0) { bumps += into > 14 ? 3 : into > 8 ? 2 : 1; sore = 1.2; }
      since += Math.abs(p.v) * dt;
      if (p.skid > 0.45 && since > 0.34 && onRoad()) {
        since = 0;
        for (const s of two ? [0] : [-1, 1]) lampAt(rubber, laid++ % MARKS, { x: p.x, z: p.z, angle: p.angle + Math.atan2(p.slide, Math.max(1, Math.abs(p.v))) }, -size3.half * 0.62, s * (size3.wide - 0.12), 0.022);
        rubber.count = Math.min(MARKS, laid); rubber.instanceMatrix.needsUpdate = true;
      }
      engine?.set({ revs: p.revs, gas, skid: p.skid, speed: Math.abs(p.v), on: !p.stalled });
    } else if (wheels) {
      const top = 8.5 * (onRoad() ? 1 : 0.45);
      const slip = look.snow ? 0.6 : look.wet ? 0.82 : 1;
      if (go > 0) p.v += (p.v < 0 ? 16 : 4 * (1 - p.v / top)) * go * dt;
      else if (go < 0) p.v += (p.v > 0.4 ? -15 * slip : -2) * dt;
      else p.v -= Math.sign(p.v) * Math.min(Math.abs(p.v), 2.4 * dt);
      if (held(' ')) p.v -= Math.sign(p.v) * Math.min(Math.abs(p.v), 20 * slip * dt);
      p.v = clamp(p.v, -1.5, top + 0.01 > p.v ? 99 : Math.max(top, p.v - 14 * dt));
      p.steer += (side - p.steer) * Math.min(1, dt * 7);
      p.angle += p.steer * clamp(p.v / 5, -1, 1) * (2.15 - Math.min(1, Math.abs(p.v) / 20) * 0.95) * slip * dt;
      p.x += Math.cos(p.angle) * p.v * dt;
      p.z += Math.sin(p.angle) * p.v * dt;
      const before = Math.abs(p.v);
      let hit = Boolean(slide(0.4, 0, 0));
      for (const d of drivers) {
        const [dx, dz] = [p.x - d.x, p.z - d.z];
        const near = Math.hypot(dx, dz);
        if (near < 1.9 && near > 0.01) { p.x += (dx / near) * (1.9 - near); p.z += (dz / near) * (1.9 - near); bumped(d, 1); hit = true; }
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
    cam.angle += wrap(p.angle + (drives && p.v > 4 ? Math.atan2(p.slide, p.v) * 0.6 : 0) - cam.angle) * Math.min(1, dt * (drives ? 4.4 : wheels ? 3.1 : p.v > 0.5 ? 1.15 : 0));
    if (edge) { p.x = clamp(p.x, edge.x0, edge.x1); p.z = clamp(p.z, edge.z0, edge.z1); }
    else if (liveMap!.open(p.x, p.z)) Object.assign(safe, { x: p.x, z: p.z });
    else {
      // The last drawn street. Nothing is hurt by finding it.
      Object.assign(p, safe, { v: -p.v * 0.15, slide: 0, spin: 0 });
      if (clock - warned > 6) { warned = clock; events.onLocked?.('The road is closed past here. There is another way round, or there is home.'); }
    }
    if (drives) metres += Math.abs(p.v) * dt;

    // Everybody else on the road sees the player, on wheels or on foot, and the car left at the kerb.
    const things: Thing[] = [];
    if (wheels || onRoad()) things.push({ x: p.x, z: p.z, vx: Math.cos(p.angle) * p.v, vz: Math.sin(p.angle) * p.v, r: drives ? size3.wide : 0.4, ...(wheels ? {} : { person: true }) });
    if (own && !drives) things.push({ x: own.x, z: own.z, vx: 0, vz: 0, r: size3.wide - 0.35 });
    if (walkers) { walkers.step(dt, { x: p.x, z: p.z, vx: Math.cos(p.angle) * p.v, vz: Math.sin(p.angle) * p.v, car: wheels }); for (const w of walkers.people) if (w.crossing) things.push({ x: w.x, z: w.z, vx: 0, vz: 0, r: 0.4, person: true }); }
    realTraffic?.step(dt, things, p, brief.vehicle && drives ? things[0] : undefined);
    if (!realTraffic) traffic.step(dt, things, brief.vehicle && drives ? { x: p.x, z: p.z, vx: Math.cos(p.angle) * p.v, vz: Math.sin(p.angle) * p.v } : undefined);
    for (const w of people) {
      const at = round(w.r, w.t);
      // They look where a car is going, not just where it is, and get out of the way early: nobody is ever hit.
      let near = 99;
      if (wheels && Math.hypot(at.x - p.x, at.z - p.z) < 5 + Math.abs(p.v) * 1.3) for (const t of [0, 0.4, 0.8, 1.2]) near = Math.min(near, Math.hypot(at.x - p.x - Math.cos(p.angle) * p.v * t, at.z - p.z - Math.sin(p.angle) * p.v * t));
      const flee = near < 2.6;
      w.out += ((flee ? 2.4 : near < 4 && !onRoad() ? 1.2 : 0) - w.out) * Math.min(1, dt * (flee ? 8 : 2.5));
      w.t += w.v * dt * (flee ? 2.4 : 1);
      w.swing += Math.abs(w.v) * dt * 3.2;
    }

    const reach = drives ? 9 : rides ? 6 : 4.5;
    if (destination && !ended && Math.hypot(destination.x - p.x, destination.z - p.z) < reach + (liveMap && wheels ? 5 : 0)) { ended = true; events.onArrive?.({ seconds: clock, bumps }); }
  };

  const nearest = (): { placeId?: string; person?: SceneNeighbour } => {
    if (wheels) return {};
    const who = known.find((k) => Math.hypot(k.n.at.x - p.x, k.n.at.z - p.z) < 2.3);
    if (who) return { person: who.n };
    const doors = liveMap?.doors ?? plan.places.map((q) => ({ id: q.id, x: q.door.x, z: q.door.z, name: q.name, kind: q.kind }));
    const door = doors.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 3.4).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    return door ? { placeId: door.id } : {};
  };

  const draw = (dt: number): void => {
    me.position.set(p.x, liveMap ? liveMap.height(p.x, p.z) : wheels ? 0.02 : onRoad() ? 0.01 : 0.14, p.z);
    me.rotation.y = -p.angle;
    if (rides) { me.rotation.x = p.steer * 0.16 * clamp(p.v / 6, 0, 1); figure.ride(p.swing); } else if (!drives) figure.swing(p.swing, 0.72 * clamp(p.v / 3, 0, 1));
    // A car leans out of a corner and a bike leans into it; both dip their nose under the brakes.
    const lean = !drives ? 0 : two ? clamp(Math.atan((p.v * p.spin) / 9.8), -0.85, 0.85) : -p.pull * 0.055;
    const dip = drives ? p.push * (two ? 0.05 : 0.035) : 0;
    if (own) { if (drives) Object.assign(own, { x: p.x, z: p.z, angle: p.angle }); own.body.position.set(own.x, 0.02 + rise, own.z); own.body.rotation.set(two && !drives ? -0.16 : lean, -own.angle, dip); }
    else if (drives) { me.rotation.x = lean; me.rotation.z = dip; }
    for (const l of lot) { l.moving.forEach((d, i) => seat(l.mesh, i, d.x, d.z, d.angle)); if (l.mesh) l.mesh.instanceMatrix.needsUpdate = true; }
    const wink = Math.sin(clock * 9) > 0;
    drivers.forEach((d, i) => {
      for (const s of [0, 1]) { lampAt(stops, i * 2 + s, d, -d.half - 0.15, s ? 0.6 : -0.6, 0.8); stops.setColorAt(i * 2 + s, d.braking ? ON : OFF); }
      const blink = wink && (d.signal !== 0 || d.shaken > 0);
      for (const s of [0, 1]) lampAt(winks, i * 2 + s, d, s ? d.half : -d.half, (d.signal || 1) * 0.78, 0.7, blink);
    });
    const mine = drivers.length * 2;
    for (const s of [0, 1]) { lampAt(stops, mine + s, p, -size3.half - 0.17, (s ? 1 : -1) * (two ? 0.05 : size3.wide - 0.26), two ? 0.75 : 0.8, drives && !two && (brake > 0.05 || hand)); stops.setColorAt(mine + s, ON); }
    stops.instanceMatrix.needsUpdate = winks.instanceMatrix.needsUpdate = true;
    if (stops.instanceColor) stops.instanceColor.needsUpdate = true;
    posts.forEach((q, i) => { const l = traffic.light(q.node, q.dir); (['red', 'amber', 'green'] as const).forEach((c, k) => lenses.setColorAt(i * 3 + k, l === c ? SHINE[c] : SHINE.out)); });
    if (posts.length && lenses.instanceColor) lenses.instanceColor.needsUpdate = true;
    vans.forEach((d, i) => seat(vanMesh, i, d.x, d.z, d.angle));
    for (const { d, m } of working) { m.position.set(d.x, 0.02 + rise, d.z); m.rotation.y = -d.angle; }
    if (vanMesh) vanMesh.instanceMatrix.needsUpdate = true;
    people.forEach((w, i) => { const a = round(w.r, w.t); const angle = a.angle + (w.v < 0 ? Math.PI : 0); crowd.place(i, { x: a.x + Math.sin(a.angle) * -w.out, z: a.z + Math.cos(a.angle) * w.out, angle, swing: w.swing, height: w.height }); });
    // A passer-by who walks right in front of the lens steps out of the view for a moment, so nobody's head fills the screen.
    const [lensX, lensZ] = [p.x - Math.cos(cam.angle + orbit) * cam.back, p.z - Math.sin(cam.angle + orbit) * cam.back];
    walkers?.people.forEach((w, i) => crowd.place(i, { ...w, height: Math.hypot(w.x - lensX, w.z - lensZ) < 1.45 || Math.hypot(w.x - p.x, w.z - p.z) < 0.75 ? 0.0001 : w.height }));
    crowd.done();
    for (const k of known) { const [dx, dz] = [p.x - k.n.at.x, p.z - k.n.at.z]; const close = Math.hypot(dx, dz) < 9; k.f.group.rotation.y += wrap((close ? -Math.atan2(dz, dx) : 0) - k.f.group.rotation.y) * Math.min(1, dt * 4); k.f.swing(clock * 1.4 + k.idle, close ? 0.12 : 0.04); }
    if (beacon) { (beacon.material as MeshBasicMaterial).opacity = opts.calm ? 0.3 : 0.27 + Math.sin(clock * 3) * 0.08; }

    // Camera: behind, a little above, and never inside a house.
    const a = cam.angle + orbit;
    if (beacons) beacons.intensity = opts.calm ? 14 : 26 * Math.max(0, Math.sin(clock * 9));
    const far = drives ? size3.back + Math.min(4, Math.abs(p.v) * 0.12) : rides ? 6.2 : 5.1;
    let clear = far;
    for (let d = 1.2; d <= far; d += 0.35) { const [vx, vz] = [p.x - Math.cos(a) * d, p.z - Math.sin(a) * d]; const s = blockedAt(vx, vz, 0.35); if (liveMap ? liveMap.inWall(vx, vz, 0.35) : s && s.z1 - s.z0 > 5) { clear = Math.max(1.6, d - 0.45); break; } }
    cam.back += (clear - cam.back) * Math.min(1, dt * (clear < cam.back ? 14 : 3));
    const high = (brief.vehicle && brief.vehicle !== 'police' ? 5.2 : drives ? (two ? 2.9 : 3.7) : rides ? 3 : 2.75) + (far - cam.back) * 0.16;
    camera.position.set(p.x - Math.cos(a) * cam.back, high, p.z - Math.sin(a) * cam.back);
    const ahead = Math.min(4, cam.back * 0.8);
    camera.lookAt(p.x + Math.cos(a) * ahead, drives ? 1.3 : 1.45, p.z + Math.sin(a) * ahead);
    if (drives && !opts.calm) { const f = 58 + Math.min(14, Math.max(0, Math.abs(p.v) - 8) * 0.45); if (Math.abs(f - camera.fov) > 0.05) { camera.fov += (f - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); } }
    sky.position.set(p.x, 0, p.z);
    const [sx, sz] = [Math.round(p.x / 4) * 4, Math.round(p.z / 4) * 4];
    sun.position.set(sx + look.sunFrom[0], look.sunFrom[1], sz + look.sunFrom[2]);
    sun.target.position.set(sx, 0, sz);
    if (lamps.length) [...(street?.lampSpots ?? [])].sort((u, v) => Math.hypot(u.x - p.x, u.z - p.z) - Math.hypot(v.x - p.x, v.z - p.z)).slice(0, lamps.length).forEach((s, i) => lamps[i]!.position.set(s.x, 4.6, s.z));
    if (liveMap && streamed) {
      const [gx, gz] = [liveMap.center.x + p.x, liveMap.center.z + p.z]; streamed.at(gx, gz);
      mood!.follow(camera.position.x, camera.position.y, camera.position.z, look.lamps ? streamed.lamps().map((s) => ({ x: s.x - liveMap.center.x, z: s.z - liveMap.center.z })) : []);
    }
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
    // Nothing to paint while a page covers the street, and little while it stands still.
    if (host.clientWidth && (!paused || frames % 8 === 0)) draw(dt);
    const near = nearest();
    if (useNow && !paused) { if (own && drives) { if (Math.abs(p.v) < 2.5) getOut(); } else if (byCar() && !near.person) { if (brief.car!.locked) events.onLocked?.(brief.car!.locked); else getIn(); } else if (near.person) events.onPerson?.(near.person); else if (near.placeId) events.onPlace?.(near.placeId); }
    useNow = false;
    // Drop detail before dropping frames: 20 ms is the budget.
    frame += (real - frame) * 0.05;
    if (++frames % 50 === 0) { const was = quality; if (frame > 20 && quality > 0.6) quality = Math.max(0.6, quality - 0.15); else if (frame < 13 && quality < Math.min(window.devicePixelRatio || 1, 1.6)) quality += 0.1; if (quality !== was) size(); }
    if (t - told > 90) {
      told = t;
      const road = liveMap ? { name: liveMap.roadName(p.x, p.z) } : [...plan.roads].sort((a, b) => Math.abs((a.along === 'x' ? a.z - p.z : a.x - p.x)) - Math.abs((b.along === 'x' ? b.z - p.z : b.x - p.x)))[0]!;
      const way = goal && liveMap?.way(p.x, p.z);
      // The arrow points along the road, not through the houses.
      const next = way?.line.find((q) => Math.hypot(q.x - p.x, q.z - p.z) > 16) ?? goal; const to = goal;
      if (liveMap) { void liveMap.follow(p.x, p.z); dressing!.update(); }
      // At the pump, with the car there too, and stopped. A works van is filled by whoever owns it.
      const filling = drives ? !brief.vehicle && Math.abs(p.v) < 1 : own;
      const fuel = filling && liveMap?.fuelStations().find((s) => Math.hypot(s.x - p.x, s.z - p.z) <= 9 && (drives || Math.hypot(s.x - own!.x, s.z - own!.z) <= 14));
      const district = liveMap ? patchAt(liveMap.center.x + p.x, liveMap.center.z + p.z)?.district : brief.plan.district;
      events.onTick({ seconds: clock, speed: Math.abs(p.v), x: p.x, z: p.z, angle: p.angle, road: road.name, ...(district ? { district } : {}), driving: drives, ...(drives ? { engine: { gear: p.gear, gears: spec.gears, revs: p.revs, redline: spec.redline, stalled: p.stalled, handbrake: hand, clutch: box3 === 'clutch' && clutchDown(), crunch: clock - crunched < 1.6, electric: spec.electric === true } } : {}), ...(own ? { car: { x: own.x, z: own.z, near: byCar() } } : {}), ...(fuel ? { nearFuelStation: fuel.id } : {}), bumps, frameMs: frame, ...(to ? { toGo: way?.metres ?? Math.hypot(to.x - p.x, to.z - p.z), bearing: wrap(Math.atan2(next!.z - p.z, next!.x - p.x) - cam.angle - orbit), ...(way ? { way: way.line } : {}) } : {}), ...(near.placeId ? { nearPlace: near.placeId } : {}), ...(near.person ? { nearPerson: near.person } : {}) });
    }
  };
  raf = requestAnimationFrame(loop);

  return {
    pause: (on) => { paused = on; if (!on) padUse = true; if (on) { keys.clear(); engine?.set({ revs: 0, gas: 0, skid: 0, speed: 0, on: false }); } },
    gearbox: (b) => { box3 = b; if (b !== 'clutch' && p.gear === 0) p.gear = 1; p.stalled = false; },
    use: () => { useNow = true; },
    put: (x, z, angle) => { Object.assign(p, { x, z, angle, v: 0, slide: 0, spin: 0 }); cam.angle = angle; cam.back = 0; },
    setGoal: (next) => {
      // Clearing a waypoint on a journey goes back to the brief's own destination.
      goal = next ?? destination;
      if (liveMap) liveMap.setTarget(goal);
      if (goal && !beacon) {
        beacon = new Mesh(new CylinderGeometry(2.2, 2.2, 26, 24, 1, true), new MeshBasicMaterial({ color: '#ffcf5c', transparent: true, opacity: 0.34, side: DoubleSide, depthWrite: false, fog: false }));
        scene.add(beacon); owned.push(beacon.geometry, beacon.material as Material);
      }
      if (beacon) { beacon.visible = Boolean(goal); if (goal) beacon.position.set(goal.x, 13, goal.z); }
    },
    bumps: () => bumps,
    seconds: () => clock,
    metres: () => metres,
    ready: () => !streamed || streamed.settled(liveMap!.center.x + p.x, liveMap!.center.z + p.z),
    run: (s) => { for (let t = 0; t < s && !ended; t += 1 / 60) step(1 / 60); return { x: p.x, z: p.z, angle: p.angle, v: p.v, ended }; },
    destroy: () => {
      cancelAnimationFrame(raf);
      engine?.stop();
      watcher.disconnect();
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', blur);
      street?.dispose(); dressing?.dispose(); mood?.dispose();
      streamed?.dispose();
      mapSkin?.dispose();
      for (const o of owned) o.dispose();
      for (const m of mats.values()) m.dispose();
      scene.traverse((o) => { if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose(); });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
