/** One real-looking person: a body, its clothes and hair on one skeleton. Drawn facing +x, feet on the ground, in metres. */
import { Bone, BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh, SphereGeometry, TorusGeometry, Uint16BufferAttribute, Vector3, type Material } from 'three';
import { jointAt, mould, type Body } from './body';
import { BONES, count, cut, normals, take, type Sheet } from './cloth';
import { bundle, dress } from './garments';
import { beardAt, coily, growFace, growHair, hairline, tashAt, type Ribbons } from './hair';
import { clothMaterial, eyeMaterial, hairMaterial, skinMaterial } from './skin';
import type { PersonSpec } from './spec';

const SCALE = 0.1;
const HEAD_BONE = 5;
/** How far the forearm rolls so that palms face the thighs. */
const PALM = 0.55;

/** Arrays the graphics card can take, with each point following the four bones that matter most to it. */
function skinned(s: Sheet, mask: (i: number) => [number, number, number, number], painted: boolean): BufferGeometry {
  const n = count(s); const g = new BufferGeometry(); const p = new Float32Array(n * 3); const idx = new Uint16Array(n * 4); const w = new Float32Array(n * 4); const m = new Float32Array(n * 4);
  for (let i = 0; i < n * 3; i++) p[i] = s.p[i]! * SCALE;
  for (let i = 0; i < n; i++) {
    const own: [number, number][] = []; for (let b = 0; b < BONES; b++) { const k = s.w[i * BONES + b]!; if (k > 0.004) own.push([k, b]); }
    own.sort((a, b) => b[0] - a[0]); const four = own.slice(0, 4); const sum = four.reduce((a, [k]) => a + k, 0) || 1; four.forEach(([k, b], j) => { idx[i * 4 + j] = b; w[i * 4 + j] = k / sum; });
    if (!four.length) w[i * 4] = 1;
    m.set(mask(i), i * 4);
  }
  g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('normal', new BufferAttribute(normals(s), 3)); g.setAttribute('rest', new BufferAttribute(Float32Array.from(s.rest), 3)); g.setAttribute('mask', new BufferAttribute(m, 4));
  if (painted) g.setAttribute('color', new BufferAttribute(Float32Array.from(s.tint), 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(idx, 4)); g.setAttribute('skinWeight', new BufferAttribute(w, 4)); g.setIndex(s.t);
  return g;
}
function hairs(r: Ribbons): BufferGeometry {
  const n = r.p.length / 3; const g = new BufferGeometry(); const idx = new Uint16Array(n * 4); const w = new Float32Array(n * 4); for (let i = 0; i < n; i++) { idx[i * 4] = HEAD_BONE; w[i * 4] = 1; }
  g.setAttribute('position', new BufferAttribute(Float32Array.from(r.p, (v) => v * SCALE), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(r.n), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(r.uv), 2)); g.setAttribute('dir', new BufferAttribute(Float32Array.from(r.dir), 3)); g.setAttribute('shade', new BufferAttribute(Float32Array.from(r.shade), 2));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(idx, 4)); g.setAttribute('skinWeight', new BufferAttribute(w, 4)); g.setIndex(r.t);
  return g;
}

export class Person {
  readonly group = new Group();
  /** From the ground to the eyes, in metres. */
  readonly eyes: number;
  readonly tall: number;
  triangles = 0;
  private readonly bones: Bone[];
  private readonly by: Record<string, Bone>;
  private readonly lines: Record<string, Vector3> = {};
  private readonly stand = new Group();
  private readonly hipY: number;
  /** From the ground to the hips, in metres. */
  readonly hips: number;
  private readonly owned: { dispose: () => void }[] = [];

  /** `detail` 1 is for a face that fills the screen; 0.35 is plenty for a street. */
  constructor(body: Body, readonly spec: PersonSpec, detail = 1) {
    const shape = mould(body, spec.mix); const J = (b: string): Vector3 => new Vector3(...jointAt(body, shape, b)).multiplyScalar(SCALE);
    this.bones = body.bones.map((n) => { const b = new Bone(); b.name = n; return b; });
    this.by = Object.fromEntries(this.bones.map((b) => [b.name, b]));
    body.bones.forEach((n, i) => { const up = body.parents[i]!; const at = J(n); if (up >= 0) { this.bones[up]!.add(this.bones[i]!); at.sub(J(body.bones[up]!)); } this.bones[i]!.position.copy(at); });
    for (const [a, b] of [['upperarm', 'lowerarm'], ['lowerarm', 'hand'], ['hand', 'fingers'], ['thigh', 'calf'], ['calf', 'foot']] as const) for (const s of ['_l', '_r']) this.lines[a + s] = J(b + s).sub(J(a + s)).normalize();
    const inverse = body.bones.map((n) => { const j = J(n); return new Matrix4().makeTranslation(-j.x, -j.y, -j.z); });
    const skeleton = new Skeleton(this.bones, inverse); this.owned.push(skeleton);
    this.hipY = this.bones[0]!.position.y;
    const hang = (g: BufferGeometry, m: Material, shadow = true): SkinnedMesh => { const mesh = new SkinnedMesh(g, m); mesh.bind(skeleton, new Matrix4()); mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.frustumCulled = false; this.stand.add(mesh); this.owned.push(g, m); this.triangles += g.getIndex()!.count / 3; return mesh; };
    this.stand.add(this.bones[0]!);

    const clothes = dress(body, shape, spec, detail);
    const skin = skinMaterial(spec); const bald = spec.hair === 'wisps' ? 0.6 : 1;
    const lineAt = clothes.neckline; const neckZ = jointAt(body, shape, 'neck_01')[2];
    const bust0 = take(body, shape, body.part.bust); const bust = cut(bust0, (i) => bust0.p[i * 3 + 1]! - (bust0.p[i * 3 + 2]! > neckZ ? lineAt : lineAt + 0.5));
    const tash = spec.beard === 'moustache';
    hang(skinned(bust, (i) => [bust.extra[i]!, Math.max(0, hairline(bust.rest, i * 3, spec) * 4 * bald), beardAt(bust.rest, i * 3), tash ? tashAt(bust.rest, i * 3) : 0], false), skin);
    const bareTo = clothes.cuff; const [sh, wr] = [jointAt(body, shape, 'upperarm_l'), jointAt(body, shape, 'hand_l')]; const d = [wr[0] - sh[0], wr[1] - sh[1], wr[2] - sh[2]]; const d2 = d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2;
    const arms0 = take(body, shape, body.part.arms); const arms = cut(arms0, (i) => ((Math.abs(arms0.p[i * 3]!) - sh[0]) * d[0]! + (arms0.p[i * 3 + 1]! - sh[1]) * d[1]! + (arms0.p[i * 3 + 2]! - sh[2]) * d[2]!) / d2 - bareTo + 0.09);
    hang(skinned(arms, () => [0, 0, 0, 0], false), skin);
    if (clothes.bareLegs) { const legs = take(body, shape, body.part.legs); hang(skinned(legs, () => [0, 0, 0, 0], false), skin); }
    for (const p of bundle(clothes.pieces)) { const s = p.sheet; const skirt = spec.wear.bottom === 'skirt' || spec.wear.top === 'coat' ? 1 : 0; hang(skinned(s, (i) => { let a = 0; for (const b of [7, 8, 9, 10, 11, 16, 17, 18, 19, 20]) a += s.w[i * BONES + b]!; return [a, skirt, 0, 0]; }, true), clothMaterial(p.weave, p.colour, p.creases)); }

    // ---- Hair
    if (!(spec.hair === 'bald' && !coily(spec))) hang(hairs(growHair(body, shape, spec, detail)), hairMaterial(spec.hairColour, coily(spec) || spec.hair === 'curls'));
    const face = growFace(body, shape, spec, detail);
    if (face.brows.t.length) hang(hairs(face.brows), hairMaterial(spec.browColour, true), false);
    if (face.beard?.t.length) hang(hairs(face.beard), hairMaterial(spec.browColour, true), false);

    // ---- Eyes, and what goes in front of them
    const head = this.by.head!; const h = J('head'); const eyeAt: Vector3[] = []; let r = 0.0145; const half = body.part.eyes.length / 2;
    const iris = eyeMaterial(spec.eye, spec.age); this.owned.push(iris);
    for (const side of [0, 1]) {
      const lo = new Vector3(9, 9, 9); const hi = new Vector3(-9, -9, -9); const v = new Vector3();
      for (let i = side * half; i < (side + 1) * half; i++) { const o = body.part.eyes[i]! * 3; v.set(shape[o]!, shape[o + 1]!, shape[o + 2]!).multiplyScalar(SCALE); lo.min(v); hi.max(v); }
      const at = lo.clone().add(hi).multiplyScalar(0.5); r = (hi.x - lo.x + hi.y - lo.y) / 4; eyeAt.push(at);
      const g = new SphereGeometry(r * 0.985, detail > 0.6 ? 32 : 14, detail > 0.6 ? 24 : 10); const e = new Mesh(g, iris); e.position.copy(at).sub(h); e.rotation.y = -Math.sign(at.x) * 0.045; e.rotation.x = 0.02; e.receiveShadow = true; head.add(e); this.owned.push(g); this.triangles += g.getIndex()!.count / 3;
    }
    const lash0 = take(body, shape, body.part.lashes); const lash = new MeshStandardMaterial({ color: new Color(spec.browColour).multiplyScalar(0.35), roughness: 0.9, side: 2, transparent: true, opacity: spec.sex === 'female' ? 0.85 : 0.6, depthWrite: false });
    lash.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat tip = smoothstep(1.36,1.5,vRest.z); diffuseColor.a *= (1. - tip*.8) * mix(.25, 1., step(7.29, vRest.y));'); };
    lash.customProgramCacheKey = () => 'people-lash';
    hang(skinned(lash0, () => [0, 0, 0, 0], false), lash, false);
    if (spec.glasses) {
      const metal = new MeshStandardMaterial({ color: spec.glasses.colour, roughness: 0.3, metalness: 0.2 }); const glass = new MeshStandardMaterial({ color: '#dfe9ee', roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false }); this.owned.push(metal, glass);
      const z = Math.max(eyeAt[0]!.z, eyeAt[1]!.z) + r * 1.75; const x = Math.abs(eyeAt[0]!.x) * 1.06; const y = (eyeAt[0]!.y + eyeAt[1]!.y) / 2 - r * 0.2; const shp = spec.glasses.shape; const wide = r * (shp === 'round' ? 1.45 : 1.65); const tallness = shp === 'round' ? 1 : shp === 'square' ? 0.86 : 0.7;
      const part = (g: BufferGeometry, m: Material, px: number, py: number, pz: number, ry = 0): void => { const q = new Mesh(g, m); q.position.set(px, py, pz).sub(h); q.rotation.y = ry; q.castShadow = m === metal; head.add(q); this.owned.push(g); };
      const box = shp === 'square' || shp === 'rect' || shp === 'rectangle';
      for (const s of [-1, 1]) {
        const ring = new TorusGeometry(wide, r * 0.095, 8, 40); const q = ring.getAttribute('position'); for (let i = 0; i < q.count; i++) { let [a, b] = [q.getX(i), q.getY(i)]; if (box) { const l = Math.max(Math.abs(a), Math.abs(b)) / Math.hypot(a, b); const k = 1 / (l * 0.75 + 0.25 * 1); a *= k * 0.86; b *= k * 0.86; } q.setXY(i, a, b * tallness); } ring.computeVertexNormals();
        part(ring, metal, s * x, y, z - r * 0.12, s * 0.12);
        const temple = new BufferGeometry(); const [w2, h2] = [r * 0.06, r * 0.13]; const pts = [[s * (x + wide), y + r * 0.35, z - r * 0.3], [s * Math.max(x + wide + r * 0.35, 0.074), y + r * 0.35, z - r * 5.6]] as const; const pos: number[] = []; for (const [a, b, c] of pts) for (const [dx, dy] of [[-w2, -h2], [w2, -h2], [w2, h2], [-w2, h2]] as const) pos.push(a + dx, b + dy, c); temple.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); temple.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]); temple.computeVertexNormals(); part(temple, metal, 0, 0, 0);
      }
      const bridge = new TorusGeometry(Math.max(0.002, x - wide) * 1.05, r * 0.09, 6, 14, Math.PI); part(bridge.scale(1, 0.55, 1), metal, 0, y + r * 0.1, z);
    }
    if (spec.earrings) { const gold = new MeshStandardMaterial({ color: '#d9b45a', roughness: 0.25, metalness: 0.75 }); this.owned.push(gold); for (const s of [-1, 1]) { let [best, at] = [9, new Vector3()]; for (let i = 0; i < body.points; i++) { const [x, y] = [body.rest[i * 3]! * s, body.rest[i * 3 + 1]!]; if (x > 0.72 && y > 6.6 && y < best && body.bone[i * 4] === HEAD_BONE) { best = y; at = new Vector3(shape[i * 3]!, shape[i * 3 + 1]!, shape[i * 3 + 2]!).multiplyScalar(SCALE); } } const g = new SphereGeometry(0.0022, 8, 6); const q = new Mesh(g, gold); q.position.copy(at).sub(h).add(new Vector3(s * 0.001, 0.004, 0.001)); head.add(q); this.owned.push(g); } }

    let low = 9; for (const p of clothes.pieces) for (let i = 1; i < p.sheet.p.length; i += 3) low = Math.min(low, p.sheet.p[i]!);
    this.stand.position.y = -low * SCALE; let top = -9; for (let i = 0; i < body.points; i++) top = Math.max(top, shape[i * 3 + 1]!); this.tall = spec.tall; const k = spec.tall / ((top - low) * SCALE); this.eyes = (eyeAt[0]!.y - low * SCALE) * k; this.hips = (this.hipY - low * SCALE) * k;
    // The body faces +z and the street expects +x.
    const whole = new Group(); whole.scale.setScalar(k); whole.add(this.stand); this.group.add(whole); this.stand.rotation.y = Math.PI / 2;
    this.idle(0);
  }

  private readonly q = new Quaternion(); private readonly up = new Quaternion(); private readonly to = new Vector3(); private readonly from = new Vector3();
  /** Turns a bone so that it points along (x, y, z), whatever the ones above it are doing. */
  private aim(name: string, x: number, y: number, z: number, twist = 0): void {
    const b = this.by[name]!; const chain: Bone[] = []; for (let p = b.parent; p instanceof Bone; p = p.parent) chain.push(p);
    this.up.identity(); for (let i = chain.length - 1; i >= 0; i--) this.up.multiply(chain[i]!.quaternion);
    this.to.set(x, y, z).normalize().applyQuaternion(this.up.invert()); this.from.copy(this.lines[name]!); b.quaternion.setFromUnitVectors(this.from, this.to);
    if (twist) b.quaternion.multiply(this.q.setFromAxisAngle(this.from, twist));
  }
  private turn(name: string, x: number, y: number, z: number): void { this.by[name]!.rotation.set(x, y, z); }
  private relax(): void { for (const [s, k] of [['_l', 1], ['_r', -1]] as const) { this.turn(`fingers${s}`, 0.18, 0, -0.16 * k); this.turn(`curl${s}`, 0.25, 0, -0.3 * k); this.turn(`clavicle${s}`, 0, 0, -0.07 * k); } }

  /** Standing about, breathing. */
  idle(t: number, lively = 1): void {
    const br = Math.sin(t * 1.5) * lively; const sway = Math.sin(t * 0.55) * lively; const stoop = Math.max(0, (this.spec.age - 62) / 40);
    this.bones[0]!.position.y = this.hipY; this.turn('pelvis', 0, sway * 0.02, sway * 0.012); this.turn('spine_01', stoop * 0.1, 0, -sway * 0.01); this.turn('spine_02', stoop * 0.12 - br * 0.004, 0, 0); this.turn('spine_03', stoop * 0.14 - br * 0.01, 0, 0); this.turn('neck_01', stoop * 0.08 + br * 0.006, 0, 0); this.turn('head', -stoop * 0.38 + Math.sin(t * 0.37) * 0.02 * lively, Math.sin(t * 0.31) * 0.09 * lively, sway * 0.015);
    this.relax(); const out = 0.15 + (this.spec.mix.belly ?? 0) * 0.1;
    for (const [s, k] of [['_l', 1], ['_r', -1]] as const) { this.aim(`upperarm${s}`, k * out, -1, -0.04, -0.25 * k); this.aim(`lowerarm${s}`, k * 0.06, -1, 0.2, PALM * k); this.aim(`hand${s}`, 0, -1, 0.16); this.aim(`thigh${s}`, k * 0.05, -1, 0.01); this.aim(`calf${s}`, k * 0.03, -1, -0.03); this.turn(`foot${s}`, 0.02, k * 0.14, 0); }
  }
  /** `t` goes round once for two steps; `reach` is how far each leg goes, 0 for standing still. */
  walk(t: number, reach: number): void {
    if (reach < 0.03) { this.idle(t * 0.4); return; }
    const s = Math.sin(t); const c = Math.cos(t); const run = Math.max(0, reach - 0.6); const old = Math.max(0, (this.spec.age - 62) / 40);
    this.bones[0]!.position.y = this.hipY - Math.abs(s) * reach * 0.045; this.turn('pelvis', 0, s * reach * 0.14, 0); this.turn('spine_01', 0.03 + run * 0.12 + old * 0.1, -s * reach * 0.09, 0); this.turn('spine_02', 0.02 + old * 0.1, -s * reach * 0.09, 0); this.turn('spine_03', old * 0.12, -s * reach * 0.08, 0); this.turn('neck_01', 0, s * reach * 0.05, 0); this.turn('head', -0.04 - run * 0.1 - old * 0.3, s * reach * 0.06, 0); this.relax();
    for (const [side, k] of [['_l', 1], ['_r', -1]] as const) {
      const f = s * k * reach; const lift = Math.max(0, c * k) * reach; const back = Math.max(0, -f);
      this.aim(`thigh${side}`, k * 0.03, -1, f * 0.72 + lift * 0.2); this.aim(`calf${side}`, k * 0.02, -1, f * 0.62 - lift * 1.05 - back * 0.35); this.turn(`foot${side}`, back * 0.75 - Math.max(0, f) * 0.35 + lift * 0.15, k * 0.08, 0);
      const a = -f; this.aim(`upperarm${side}`, k * 0.15, -1, a * 0.62 - 0.05, -0.25 * k); this.aim(`lowerarm${side}`, k * 0.03, -1, a * 0.7 + 0.22 + run * 1.2 + Math.max(0, a) * 0.3, PALM * k); this.aim(`hand${side}`, 0, -1, a * 0.6 + 0.25 + run);
    }
  }
  /** Sat on something with handlebars; the feet go round. */
  ride(t: number): void {
    this.bones[0]!.position.y = this.hipY; this.turn('pelvis', 0.25, 0, 0); this.turn('spine_01', 0.2, 0, 0); this.turn('spine_02', 0.15, 0, 0); this.turn('spine_03', 0.1, 0, 0); this.turn('neck_01', -0.2, 0, 0); this.turn('head', -0.35, 0, 0); this.relax();
    for (const [side, k] of [['_l', 1], ['_r', -1]] as const) { const [u, v] = [Math.cos(t + (k > 0 ? 0 : Math.PI)), Math.sin(t + (k > 0 ? 0 : Math.PI))]; this.aim(`thigh${side}`, k * 0.08, -0.62 + v * 0.26, 0.8 + u * 0.1); this.aim(`calf${side}`, 0, -1, -0.12 + u * 0.36); this.turn(`foot${side}`, 0.1, 0, 0); this.aim(`upperarm${side}`, k * 0.14, -0.62, 0.78); this.aim(`lowerarm${side}`, k * -0.02, -0.42, 0.9); this.aim(`hand${side}`, 0, -0.5, 0.86); }
  }
  dispose(): void { for (const o of this.owned) o.dispose(); }
}
