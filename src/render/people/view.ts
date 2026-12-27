/** One person on their own, close enough to see properly, to be turned round with the mouse, a stick or the arrow keys. */
import { CanvasTexture, CircleGeometry, Color, DirectionalLight, HemisphereLight, Mesh, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Scene, ShadowMaterial, SRGBColorSpace, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PortraitInput } from '../portrait';
import { loadBody } from './body';
import { Person } from './person';
import { specOf } from './spec';

export interface PersonView { closer: (face: boolean) => void; turn: (by: number) => void; destroy: () => void }

export async function mountPerson(host: HTMLElement, who: PortraitInput, opts: { calm?: boolean; face?: boolean; gone?: () => boolean } = {}): Promise<PersonView | undefined> {
  const body = await loadBody();
  if (opts.gone?.()) return undefined;
  const gl = new WebGLRenderer({ antialias: true });
  gl.outputColorSpace = SRGBColorSpace; gl.shadowMap.enabled = true; gl.shadowMap.type = PCFShadowMap; gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const canvas = gl.domElement; canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;cursor:grab'; host.appendChild(canvas);
  const scene = new Scene(); const room = new PMREMGenerator(gl); const walls = room.fromScene(new RoomEnvironment(), 0.04); scene.environment = walls.texture; scene.environmentIntensity = 0.32;
  // Hair is drawn a strand at a time and needs something solid behind it, so the backdrop is in the picture.
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; const f = g.createRadialGradient(128, 100, 10, 128, 100, 190); f.addColorStop(0, '#b9c1c6'); f.addColorStop(1, '#7b868e'); g.fillStyle = f; g.fillRect(0, 0, 256, 256);
  const wall = new CanvasTexture(c); wall.colorSpace = SRGBColorSpace; scene.background = wall;
  scene.add(new HemisphereLight('#dfe9f2', '#8a7a6c', 0.8));
  const sun = new DirectionalLight('#ffeedd', 2.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.006; sun.shadow.bias = -0.0004; scene.add(sun, sun.target);
  const rim = new DirectionalLight(new Color('#bcd3ff'), 0.9); rim.position.set(-2.5, 3, -3); scene.add(rim);
  const floor = new Mesh(new CircleGeometry(3, 40).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.3 })); floor.receiveShadow = true; scene.add(floor);
  const person = new Person(body, specOf(who), 1); scene.add(person.group);

  const cam = new PerspectiveCamera(20, 1, 0.05, 40);
  let near = opts.face === false ? 0 : 1; let want = near; let facing = -Math.PI / 2 + 0.38; let aim = facing; let clock = 0; let last = 0; let raf = 0;
  const look = (): void => {
    const k = near * near * (3 - 2 * near); const mix = (a: number, b: number): number => a + (b - a) * k;
    const high = mix(person.tall * 0.52, person.eyes - 0.035); const tan = Math.tan((cam.fov * Math.PI) / 360); const back = mix((person.tall * 0.58) / tan, 0.225 / tan) * Math.max(1, mix(0.62, 0.95) / cam.aspect);
    cam.position.set(0, high + mix(0.12, 0.02), back); cam.lookAt(0, high, 0);
    const wide = mix(1.15, 0.36); Object.assign(sun.shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide, near: 0.5, far: 9 }); sun.shadow.camera.updateProjectionMatrix(); sun.target.position.set(0, high, 0); sun.position.set(2.2, high + 2.4, 3.4);
  };
  const size = (): void => { const [w, h] = [host.clientWidth || 1, host.clientHeight || 1]; gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); look(); };
  const watch = new ResizeObserver(size); watch.observe(host); size();
  const draw = (t: number): void => {
    raf = requestAnimationFrame(draw); const dt = last ? Math.min(0.05, (t - last) / 1000) : 0; last = t; clock += dt;
    if (opts.calm) { near = want; facing = aim; } else { near += Math.sign(want - near) * Math.min(Math.abs(want - near), dt * 1.8); facing += (aim - facing) * Math.min(1, dt * 10); }
    person.group.rotation.y = facing; person.idle(clock, opts.calm ? 0 : 1); look(); gl.render(scene, cam);
  };
  raf = requestAnimationFrame(draw);

  let held: number | undefined;
  canvas.addEventListener('pointerdown', (e) => { held = e.clientX; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; });
  canvas.addEventListener('pointermove', (e) => { if (held === undefined) return; aim += (e.clientX - held) * 0.011; held = e.clientX; });
  const drop = (): void => { held = undefined; canvas.style.cursor = 'grab'; };
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  return {
    closer: (face) => { want = face ? 1 : 0; }, turn: (by) => { aim += by; },
    destroy: () => { cancelAnimationFrame(raf); watch.disconnect(); person.dispose(); floor.geometry.dispose(); floor.material.dispose(); walls.dispose(); wall.dispose(); room.dispose(); sun.shadow.map?.dispose(); gl.dispose(); gl.forceContextLoss(); canvas.remove(); },
  };
}
