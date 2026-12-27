/** People: a coat, a head, two arms and two legs that swing. Drawn facing +x, feet on the ground. */
import { Color, Euler, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { ball, melt, tube } from './shapes';

export const SKINS = ['#f0c8a6', '#dca67f', '#b77c56', '#8a5a3e', '#5f3d2c'];
export const HAIR = ['#2a211d', '#4b3324', '#8a5f35', '#c9a15a', '#8d8d8d', '#1c1a1c'];

const parts = {
  // Deeper than wide would look like a skittle: a chest is broad and flat.
  coat: () => melt([tube(0.2, 0.175, 0.56, 0, 1.12, 0, '#ffffff', 14).scale(0.68, 1, 1), ball(0.2, 0, 1.38, 0, '#ffffff', 0.42).scale(0.68, 1, 1), tube(0.176, 0.19, 0.14, 0, 0.8, 0, '#e9e9e9', 14).scale(0.72, 1, 1)]),
  head: () => melt([ball(0.122, 0.01, 1.62, 0, '#ffffff', 1.18), tube(0.052, 0.06, 0.12, 0, 1.47, 0, '#f0f0f0'), ball(0.024, 0.13, 1.61, 0, '#f4f4f4')]),
  hair: () => melt([ball(0.134, -0.022, 1.665, 0, '#ffffff', 0.98)]),
  leg: () => melt([tube(0.082, 0.062, 0.76, 0, -0.38, 0, '#ffffff', 10), ball(0.085, 0.045, -0.755, 0, '#4a4644', 0.62).scale(1.15, 1, 0.8)]),
  arm: () => melt([tube(0.056, 0.044, 0.5, 0, -0.25, 0, '#ffffff', 9), ball(0.058, 0, 0, 0, '#ffffff'), ball(0.05, 0, -0.53, 0, '#ffffff')]),
};

export interface Pose { x: number; z: number; angle: number; swing: number; height: number }
export const HIP = 0.82;
const SHOULDER = 1.36;

/** Many people in seven draw calls. */
export class Crowd {
  readonly meshes: InstancedMesh[];
  private readonly m = new Matrix4();
  private readonly base = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler();
  constructor(readonly size: number, material: Material, coats: string[], roll: () => number) {
    const make = (g: BufferGeometry) => { const mesh = new InstancedMesh(g, material, size); mesh.castShadow = true; mesh.frustumCulled = false; return mesh; };
    const [coat, head, hair, legA, legB, armA, armB] = [parts.coat(), parts.head(), parts.hair(), parts.leg(), parts.leg(), parts.arm(), parts.arm()].map(make) as [InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh];
    this.meshes = [coat, head, hair, legA, legB, armA, armB];
    const c = new Color();
    const of = (list: string[]) => list[Math.floor(roll() * list.length)]!;
    for (let i = 0; i < size; i++) {
      const top = of(coats);
      coat.setColorAt(i, c.set(top));
      for (const a of [armA, armB]) a.setColorAt(i, c.set(top));
      head.setColorAt(i, c.set(of(SKINS)));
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
    const [coat, head, hair, legA, legB, armA, armB] = this.meshes as [InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh, InstancedMesh];
    for (const m of [coat, head, hair]) m.setMatrixAt(i, this.base);
    const s = Math.sin(p.swing) * 0.62;
    this.limb(legA, i, HIP, 0.095, s); this.limb(legB, i, HIP, -0.095, -s);
    this.limb(armA, i, SHOULDER, 0.245, -s * 0.8); this.limb(armB, i, SHOULDER, -0.245, s * 0.8);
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
    [[HIP, 0.095], [HIP, -0.095], [SHOULDER, 0.245], [SHOULDER, -0.245]].forEach(([y, z], i) => this.limbs[i]!.position.set(0, y!, z!));
    this.group.add(...this.limbs);
  }
  swing(t: number, reach = 0.7): void {
    const s = Math.sin(t) * reach;
    [s, -s, -s * 0.8, s * 0.8].forEach((a, i) => { this.limbs[i]!.rotation.z = a; });
  }
  ride(t: number): void { this.limbs[0]!.rotation.z = 0.7 + Math.sin(t) * 0.45; this.limbs[1]!.rotation.z = 0.7 - Math.sin(t) * 0.45; this.limbs[2]!.rotation.z = this.limbs[3]!.rotation.z = 1; }
}
