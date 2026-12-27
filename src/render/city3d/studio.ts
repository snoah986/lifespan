/** Pictures of the cars for sale: the same shapes as in the street, on a plain floor. One canvas makes them all. */
import { CanvasTexture, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
import { carModel, isTwoWheeled, paintHex } from '../../data/cars';
import { bodyShape, sprayed } from './bodies';

const kept = new Map<string, string>();
let gl: WebGLRenderer | undefined;

/** A picture as a data address, or nothing when this computer cannot draw one. */
export function carPicture(id: string, paint: string | undefined, year: number, w = 640, h = 340): string | undefined {
  const key = `${id}:${paint}:${year}:${w}`;
  const had = kept.get(key);
  if (had) return had;
  try {
    gl ??= new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    gl.outputColorSpace = SRGBColorSpace;
    gl.setPixelRatio(1);
    gl.setSize(w, h, false);
    const scene = new Scene();
    scene.add(new HemisphereLight('#ffffff', '#8d8a86', 1.9));
    const key1 = new DirectionalLight('#fff4e2', 2.6); key1.position.set(3, 6, 5);
    const rim = new DirectionalLight('#cfe0ff', 1.3); rim.position.set(-5, 3, -4);
    scene.add(key1, rim);
    const model = carModel(id);
    const shape = sprayed(bodyShape(model.body, year), paintHex(paint));
    const coat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.12 });
    const car = new Group(); const body = new Mesh(shape, coat); car.add(body); car.rotation.y = -0.62;
    // A soft pool of shadow, drawn rather than worked out.
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; const f = g.createRadialGradient(64, 64, 6, 64, 64, 62); f.addColorStop(0, 'rgba(0,0,0,.6)'); f.addColorStop(0.55, 'rgba(0,0,0,.34)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    const two = isTwoWheeled(id);
    const pool = new CanvasTexture(c); const under = new Mesh(new PlaneGeometry(two ? 2.5 : 6.2, two ? 1.1 : 3), new MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false })); under.rotation.x = -Math.PI / 2; under.position.y = 0.004; car.add(under);
    scene.add(car);
    const cam = new PerspectiveCamera(24, w / h, 0.1, 60);
    shape.computeBoundingBox(); const tall = shape.boundingBox!.max.y; const long = shape.boundingBox!.max.x;
    const back = two ? 4.5 : 4.6 + long * 1.75;
    cam.position.set(0, tall * 0.5 + back * 0.17, back); cam.lookAt(0, tall * 0.45, 0);
    gl.render(scene, cam);
    const out = gl.domElement.toDataURL('image/png');
    shape.dispose(); coat.dispose(); pool.dispose(); under.geometry.dispose(); under.material.dispose();
    kept.set(key, out);
    return out;
  } catch { return undefined; }
}
/** The shop is shut: give the graphics card its canvas back. The pictures stay. */
export function closeStudio(): void { gl?.dispose(); gl?.forceContextLoss(); gl = undefined; if (kept.size > 160) kept.clear(); }
