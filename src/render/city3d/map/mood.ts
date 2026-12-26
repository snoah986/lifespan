/**
 * Light and air for the real streets: a sky with cloud in it, light that comes from that sky, a low sun with long shadows,
 * haze that swallows the far end of the road, and lamps that come on. Muted on purpose: London, not a toy box.
 */
import { ACESFilmicToneMapping, BackSide, Color, DirectionalLight, FogExp2, HemisphereLight, Mesh, PCFSoftShadowMap, PMREMGenerator, PointLight, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer } from 'three';
import type { SceneBrief } from '../../../contracts/city';
import { lookFor, type Look } from '../look';

type Weather = SceneBrief['weather'];
export interface Air { top: string; low: string; sun: string; power: number; fill: number; haze: number; cloud: number; exposure: number; from: [number, number, number]; night: boolean }

export function airFor(hour: number, weather: Weather): Air {
  const night = hour < 6 || hour >= 20.5; const low = !night && (hour < 9 || hour > 16.5); const dull = weather !== 'clear';
  const side = hour < 12 ? 1 : -1; const high = Math.max(0.16, Math.sin(((hour - 5) / 16) * Math.PI) * 0.8);
  if (night) return { top: '#070b18', low: dull ? '#2b2620' : '#262536', sun: '#8b9fce', power: 0.22, fill: 0.5, haze: dull ? 0.0046 : 0.003, cloud: dull ? 0.9 : 0.4, exposure: 1.15, from: [side * 60, 90, 40], night };
  if (dull) return { top: '#7d8890', low: '#b4babb', sun: '#dfe4e6', power: 0.5, fill: 0.95, haze: weather === 'rain' ? 0.0042 : weather === 'snow' ? 0.0055 : 0.0026, cloud: 1, exposure: 0.95, from: [side * 50, 90, 34], night };
  return { top: low ? '#4c6f94' : '#4a7fb0', low: low ? '#e0b48a' : '#c5cfd2', sun: low ? '#ffb877' : '#ffe6c4', power: low ? 3.1 : 2.9, fill: 0.55, haze: 0.0018, cloud: 0.55, exposure: 0.92, from: [side * 100 * (1 - high * 0.55), 110 * high, 46], night };
}

/** The shared look, with the colours pulled down to weathered brick, slate and worn tarmac. */
export function streetLook(brief: Parameters<typeof lookFor>[0]): Look {
  const l = lookFor(brief);
  return { ...l, road: l.snow ? l.road : '#4b4c4d', line: '#cfcabb', pavement: l.snow ? l.pavement : '#8d877c', kerb: l.snow ? l.kerb : '#a19b90', grass: l.snow ? l.grass : brief.season === 'summer' ? '#5f6f38' : '#5b6637', trunk: '#4b3c30',
    leaves: l.snow ? l.leaves : brief.season === 'summer' || brief.season === 'spring' ? ['#48602f', '#3d5529', '#566b35', '#364b27'] : l.leaves,
    walls: ['#a0604a', '#8d5443', '#b0835f', '#9a6a50', '#a89777', '#7f5247'], trims: ['#d6cfbf', '#c5bca9', '#e0dacb'], roofs: l.snow ? l.roofs : ['#4b4a4b', '#6a4a3d', '#5a4d45', '#444a50'] };
}

export interface Mood { air: Air; follow: (x: number, y: number, z: number, lampSpots: readonly { x: number; z: number }[]) => void; dispose: () => void }
export function setMood(r: WebGLRenderer, scene: Scene, hour: number, weather: Weather): Mood {
  const air = airFor(hour, weather);
  r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = air.exposure; r.shadowMap.enabled = true; r.shadowMap.type = PCFSoftShadowMap;
  const toSun = new Vector3(...air.from).normalize();
  const skyMat = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, toneMapped: true,
    uniforms: { top: { value: new Color(air.top) }, low: { value: new Color(air.low) }, sun: { value: new Color(air.sun) }, toSun: { value: toSun }, cloud: { value: air.cloud }, glow: { value: air.night ? 0.05 : weather === 'clear' ? 1 : 0.12 } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 top, low, sun, toSun; uniform float cloud, glow;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { vec3 v = normalize(d); float up = max(v.y, 0.0); vec3 c = mix(low, top, pow(clamp(up * 1.5, 0.0, 1.0), 0.6));
        float s = max(dot(v, toSun), 0.0); c += sun * glow * (pow(s, 7.0) * 0.28 + pow(s, 700.0) * 5.0);
        vec2 q = v.xz / (up + 0.16) * 1.7; float f = n(q) * 0.5 + n(q * 2.1 + 3.0) * 0.27 + n(q * 4.3) * 0.15 + n(q * 8.7) * 0.08;
        float k = smoothstep(0.62 - cloud * 0.32, 0.88 - cloud * 0.2, f) * smoothstep(0.02, 0.2, up); vec3 cl = mix(low, vec3(dot(low, vec3(0.33))) * 1.16, 0.6) + sun * glow * pow(s, 4.0) * 0.25;
        c = mix(c, cl * (1.12 - f * 0.4), k * 0.8); gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const ball = new SphereGeometry(4000, 32, 20); const sky = new Mesh(ball, skyMat); sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);
  scene.background = null; scene.fog = new FogExp2(air.low, air.haze);
  // The sky lights the shaded side of things and shows in the glass.
  const maker = new PMREMGenerator(r); const only = new Scene(); const small = new Mesh(new SphereGeometry(50, 32, 20), skyMat); only.add(small); const env: Texture = maker.fromScene(only, 0.02, 1, 100).texture; maker.dispose(); small.geometry.dispose();
  scene.environment = env; scene.environmentIntensity = air.fill * 1.5;
  scene.add(new HemisphereLight(air.low, '#5b5247', air.fill));
  const sun = new DirectionalLight(air.sun, air.power); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 5, far: 320 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.06; scene.add(sun, sun.target);
  const lamps = air.night ? Array.from({ length: 6 }, () => { const l = new PointLight('#ffb25e', 95, 32, 1.7); scene.add(l); return l; }) : [];
  return {
    air,
    follow: (x, y, z, spots) => {
      sky.position.set(x, y, z); const [sx, sz] = [Math.round(x / 4) * 4, Math.round(z / 4) * 4]; sun.target.position.set(sx, 0, sz); sun.position.copy(toSun).multiplyScalar(160).add(sun.target.position);
      if (lamps.length) { const near = [...spots].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)); lamps.forEach((l, i) => { const s = near[i]; l.visible = true; l.intensity = s ? 95 : 0; if (s) l.position.set(s.x, 5.6, s.z); }); }
    },
    dispose: () => { env.dispose(); ball.dispose(); skyMat.dispose(); sun.shadow.map?.dispose(); },
  };
}
