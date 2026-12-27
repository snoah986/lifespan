/** People: a coat, a head, two arms and two legs that swing. Drawn facing +x, feet on the ground. */
import { Color, Euler, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { ball, box, melt, tube } from './shapes';

export const SKINS = ['#f0c8a6', '#dca67f', '#b77c56', '#8a5a3e', '#5f3d2c'];
export const HAIR = ['#2a211d', '#4b3324', '#8a5f35', '#c9a15a', '#8d8d8d', '#1c1a1c'];

const parts = {
  // Deeper than wide would look like a skittle: a chest is broad and flat.
  // Shoulders, a waist, a hem below it, and an opening down the front.
  coat: () => melt([
    tube(0.198, 0.15, 0.4, 0, 1.19, 0, '#ffffff', 14).scale(0.66, 1, 1), ball(0.2, 0, 1.385, 0, '#ffffff', 0.36).scale(0.64, 1, 1.02), tube(0.15, 0.178, 0.24, 0, 0.87, 0, '#f2f2f2', 14).scale(0.72, 1, 1),
    tube(0.182, 0.182, 0.025, 0, 0.75, 0, '#c4c4c4', 14).scale(0.72, 1, 1), box(0.012, 0.56, 0.018, 0.124, 1.06, 0, '#a8a8a8'), tube(0.07, 0.095, 0.06, 0, 1.45, 0, '#d2d2d2', 10),
  ]),
  head: () => melt([ball(0.112, 0.008, 1.635, 0, '#ffffff', 1.2), ball(0.075, 0.03, 1.56, 0, '#fafafa', 0.8), tube(0.048, 0.056, 0.12, 0, 1.48, 0, '#e8e8e8'), ball(0.02, 0.122, 1.625, 0, '#f0f0f0'), ...[-1, 1].flatMap((s) => [ball(0.014, 0.106, 1.655, s * 0.042, '#2c2623'), ball(0.022, 0, 1.63, s * 0.11, '#ececec')]), box(0.012, 0.01, 0.045, 0.108, 1.575, 0, '#a86a5c')]),
  hair: () => melt([ball(0.124, -0.008, 1.705, 0, '#ffffff', 0.86), ball(0.1, -0.05, 1.62, 0, '#eeeeee', 1.1)]),
  leg: () => melt([tube(0.082, 0.062, 0.4, 0, -0.2, 0, '#ffffff', 10), tube(0.062, 0.052, 0.36, 0, -0.57, 0, '#f0f0f0', 10), ball(0.072, 0.05, -0.765, 0, '#3a3634', 0.55).scale(1.35, 1, 0.8)]),
  arm: () => melt([tube(0.054, 0.045, 0.28, 0, -0.14, 0, '#ffffff', 9), tube(0.045, 0.038, 0.25, 0.012, -0.39, 0, '#f4f4f4', 9), ball(0.058, 0, 0, 0, '#ffffff')]),
  hand: () => melt([ball(0.04, 0.014, -0.555, 0, '#ffffff', 1.35).scale(1, 1, 0.75)]),
};

export interface Pose { x: number; z: number; angle: number; swing: number; height: number }
const HIP = 0.82;
const SHOULDER = 1.36;
const WIDE = 0.218;

/** Many people in nine draw calls. */
export class Crowd {
  readonly meshes: InstancedMesh[];
  private readonly m = new Matrix4();
  private readonly base = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler();
  constructor(readonly size: number, material: Material, coats: string[], roll: () => number) {
    const make = (g: BufferGeometry) => { const mesh = new InstancedMesh(g, material, size); mesh.castShadow = true; mesh.frustumCulled = false; return mesh; };
    const [coat, head, hair, legA, legB, armA, armB] = [parts.coat(), parts.head(), parts.hair(), parts.leg(), parts.leg(), parts.arm(), parts.arm()].map(make) as [InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh];
    const [handA, handB] = [make(parts.hand()), make(parts.hand())];
    this.meshes = [coat, head, hair, legA, legB, armA, armB, handA, handB];
    const c = new Color();
    const of = (list: string[]) => list[Math.floor(roll() * list.length)]!;
    for (let i = 0; i < size; i++) {
      const top = of(coats);
      coat.setColorAt(i, c.set(top));
      for (const a of [armA, armB]) a.setColorAt(i, c.set(top));
      const skin = of(SKINS);
      for (const m of [head, handA, handB]) m.setColorAt(i, c.set(skin));
      hair.setColorAt(i, c.set(of(HAIR)));
      const legs = of(['#33363d', '#4a4238', '#2c3a52', '#57504a']);
      for (const l of [legA, legB]) l.setColorAt(i, c.set(legs));
    }
  }
  private limb(mesh: InstancedMesh, i: number, y: number, z: number, swing: number): void {
    this.q.setFromEuler(this.e.set(0, 0, swing));
    this.m.compose(new Vector3(0, y, z), this.q, new Vector3(1, 1, 1)).premultiply(this.base);
    mesh.setMatrixAt(i, this.m);
  }
  place(i: number, p: Pose): void {
    this.q.setFromEuler(this.e.set(0, -p.angle, 0));
    this.base.compose(new Vector3(p.x, 0.14 + Math.abs(Math.sin(p.swing)) * 0.03, p.z), this.q, new Vector3(p.height, p.height, p.height));
    const [coat, head, hair, legA, legB, armA, armB, handA, handB] = this.meshes as [InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh];
    for (const m of [coat, head, hair]) m.setMatrixAt(i, this.base);
    const s = Math.sin(p.swing) * 0.62;
    this.limb(legA, i, HIP, 0.095, s); this.limb(legB, i, HIP, -0.095, -s);
    for (const m of [armA, handA]) this.limb(m, i, SHOULDER, WIDE, -s * 0.8);
    for (const m of [armB, handB]) this.limb(m, i, SHOULDER, -WIDE, s * 0.8);
  }
  done(): void { for (const m of this.meshes) m.instanceMatrix.needsUpdate = true; }
}

/** One person who can be moved about on their own: the player, and anybody they know. */
export class Figure {
  readonly group = new Group();
  private readonly limbs: Mesh[];
  constructor(material: (c: string) => Material, look: { coat: string; skin: string; hair: string; legs: string; long?: boolean }) {
    const mesh = (g: BufferGeometry, c: string) => { const m = new Mesh(g, material(c)); m.castShadow = true; return m; };
    this.group.add(mesh(parts.coat(), look.coat), mesh(parts.head(), look.skin), mesh(parts.hair(), look.hair));
    if (look.long) this.group.add(mesh(melt([ball(0.105, -0.07, 1.54, 0, '#ffffff', 1.5)]), look.hair));
    this.limbs = [mesh(parts.leg(), look.legs), mesh(parts.leg(), look.legs), mesh(parts.arm(), look.coat), mesh(parts.arm(), look.coat)];
    for (const a of this.limbs.slice(2)) a.add(mesh(parts.hand(), look.skin));
    [[HIP, 0.095], [HIP, -0.095], [SHOULDER, WIDE], [SHOULDER, -WIDE]].forEach(([y, z], i) => this.limbs[i]!.position.set(0, y!, z!));
    this.group.add(...this.limbs);
  }
  swing(t: number, reach = 0.7): void {
    const s = Math.sin(t) * reach;
    [s, -s, -s * 0.8, s * 0.8].forEach((a, i) => { this.limbs[i]!.rotation.z = a; });
  }
  ride(t: number): void { this.limbs[0]!.rotation.z = 0.7 + Math.sin(t) * 0.45; this.limbs[1]!.rotation.z = 0.7 - Math.sin(t) * 0.45; this.limbs[2]!.rotation.z = this.limbs[3]!.rotation.z = 1; }
}
