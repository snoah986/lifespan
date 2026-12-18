/**
 * The universe behind the start page and the new-life descent (docs/UI_DESIGN.md): deep space, a turning Earth and a
 * city at night, drawn on a canvas at device resolution so it stays sharp on a 4K screen. Cosmetic only: every
 * "random" detail comes from a hash of fixed seeds, never from Math.random or a gameplay stream.
 */

export type UniverseStage = 'void' | 'stars' | 'earth' | 'city';
export type UniverseCity = 'london' | 'new_york';

/** Small deterministic PRNG (mulberry32) for cosmetic layout. */
export function cosmicRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Star {
  x: number; // 0–1
  y: number; // 0–1
  r: number; // radius in CSS px
  hue: number;
  phase: number;
  depth: number; // 0 far … 1 near (parallax)
}

/** Stars for a screen of `area` CSS px²; density stays constant across resolutions. */
export function makeStars(area: number, seed = 1947): Star[] {
  const rnd = cosmicRandom(seed);
  const count = Math.min(2600, Math.round(area / 900));
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    const big = rnd() < 0.03;
    stars.push({
      x: rnd(),
      y: rnd(),
      r: big ? 0.9 + rnd() * 1.4 : 0.25 + rnd() * 0.7,
      hue: rnd() < 0.2 ? 200 + rnd() * 30 : rnd() < 0.1 ? 30 + rnd() * 20 : 220,
      phase: rnd() * Math.PI * 2,
      depth: rnd(),
    });
  }
  return stars;
}

/** Paint the nebula once into an offscreen canvas (it does not move). */
export function paintNebula(ctx: CanvasRenderingContext2D, w: number, h: number, seed = 2026): void {
  const rnd = cosmicRandom(seed);
  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#04050b');
  base.addColorStop(0.55, '#070912');
  base.addColorStop(1, '#0a0711');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  const colours = ['88,60,170', '40,110,160', '170,60,110', '60,70,160', '30,140,150'];
  for (let i = 0; i < 9; i++) {
    const x = w * (0.1 + rnd() * 0.8);
    const y = h * (0.1 + rnd() * 0.8);
    const r = Math.max(w, h) * (0.18 + rnd() * 0.32);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = colours[i % colours.length]!;
    const a = 0.05 + rnd() * 0.08;
    g.addColorStop(0, `rgba(${c},${a})`);
    g.addColorStop(0.5, `rgba(${c},${a * 0.4})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  // A faint galactic band across the sky.
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.35);
  const band = ctx.createLinearGradient(0, -h * 0.25, 0, h * 0.25);
  band.addColorStop(0, 'rgba(160,170,220,0)');
  band.addColorStop(0.5, 'rgba(160,170,220,0.07)');
  band.addColorStop(1, 'rgba(160,170,220,0)');
  ctx.fillStyle = band;
  ctx.fillRect(-w, -h * 0.25, w * 2, h * 0.5);
  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';
}

export function paintStars(ctx: CanvasRenderingContext2D, stars: readonly Star[], w: number, h: number, scale: number, t: number, drift: { x: number; y: number }): void {
  for (const s of stars) {
    const twinkle = 0.55 + 0.45 * Math.sin(t * (0.6 + s.depth) + s.phase);
    const x = ((s.x * w + drift.x * s.depth * 40 * scale) % w + w) % w;
    const y = ((s.y * h + drift.y * s.depth * 40 * scale) % h + h) % h;
    const r = s.r * scale;
    ctx.globalAlpha = 0.35 + 0.65 * twinkle * (0.5 + s.depth / 2);
    ctx.fillStyle = `hsl(${s.hue} 70% 88%)`;
    if (r < 1.2) {
      ctx.fillRect(x, y, Math.max(1, r * 1.6), Math.max(1, r * 1.6));
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha *= 0.25;
      ctx.beginPath();
      ctx.arc(x, y, r * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------------------------------------------------
// Earth: a stylised land mask in longitude/latitude, projected onto a sphere at a modest resolution and scaled up.

/** Rough continents as ellipses in degrees: [lon, lat, half-width, half-height]. Enough to read as Earth. */
const CONTINENTS: readonly [number, number, number, number][] = [
  [-100, 45, 32, 18], [-85, 30, 14, 10], [-110, 60, 30, 10], [-75, 10, 8, 8], [-60, -15, 16, 22], [-68, -40, 7, 14],
  [15, 50, 18, 10], [-3, 54, 3, 4], [25, 60, 14, 6], [20, 5, 20, 25], [30, -20, 12, 14], [45, 25, 12, 8],
  [90, 50, 45, 16], [80, 22, 10, 10], [105, 30, 18, 12], [135, 35, 6, 8], [115, 0, 16, 6], [135, -25, 18, 11],
  [-42, 72, 14, 8], [170, 65, 14, 6],
];

export const CITY_COORDS: Record<UniverseCity, { lon: number; lat: number; label: string }> = {
  london: { lon: -0.1, lat: 51.5, label: 'London' },
  new_york: { lon: -74, lat: 40.7, label: 'New York' },
};

function hashNoise(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export function landAt(lon: number, lat: number): boolean {
  let v = 0;
  for (const [cx, cy, rx, ry] of CONTINENTS) {
    let dx = lon - cx;
    if (dx > 180) dx -= 360;
    if (dx < -180) dx += 360;
    const d = (dx / rx) ** 2 + ((lat - cy) / ry) ** 2;
    v = Math.max(v, 1 - d);
  }
  const wobble = (hashNoise(Math.floor(lon / 3), Math.floor(lat / 3)) - 0.5) * 0.5;
  return v + wobble > 0.15;
}

/**
 * Paint the planet into `ctx` (a square offscreen canvas of `size`), facing `centreLon`/`centreLat`, with the chosen
 * cities marked. Returns the screen position of each city (in that canvas) when it is on the visible face.
 */
export function paintEarth(ctx: CanvasRenderingContext2D, size: number, centreLon: number, centreLat: number): Partial<Record<UniverseCity, { x: number; y: number }>> {
  const img = ctx.createImageData(size, size);
  const r = size / 2;
  const lat0 = (centreLat * Math.PI) / 180;
  const sinLat0 = Math.sin(lat0);
  const cosLat0 = Math.cos(lat0);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px - r + 0.5) / r;
      const y = (r - py - 0.5) / r;
      const rho2 = x * x + y * y;
      const i = (py * size + px) * 4;
      if (rho2 > 1) {
        // Atmosphere halo just outside the limb.
        const edge = Math.sqrt(rho2) - 1;
        if (edge < 0.06) {
          const a = (1 - edge / 0.06) * 0.55;
          img.data[i] = 90;
          img.data[i + 1] = 160;
          img.data[i + 2] = 255;
          img.data[i + 3] = Math.round(a * 255);
        }
        continue;
      }
      const z = Math.sqrt(1 - rho2);
      // Inverse orthographic projection.
      const lat = Math.asin(z * sinLat0 + y * cosLat0);
      const lon = centreLon * (Math.PI / 180) + Math.atan2(x, z * cosLat0 - y * sinLat0);
      const lonDeg = ((((lon * 180) / Math.PI + 540) % 360) - 180);
      const latDeg = (lat * 180) / Math.PI;
      const land = landAt(lonDeg, latDeg);
      const ice = Math.abs(latDeg) > 70;
      // Light from the upper left; a soft terminator on the right.
      const light = Math.max(0.08, Math.min(1, 0.25 + 0.85 * (-0.55 * x + 0.45 * y + 0.7 * z)));
      let rC: number, gC: number, bC: number;
      if (ice) [rC, gC, bC] = [220, 230, 240];
      else if (land) {
        const n = hashNoise(Math.floor(lonDeg * 2), Math.floor(latDeg * 2));
        [rC, gC, bC] = Math.abs(latDeg) < 30 && n > 0.5 ? [150, 130, 80] : [52 + n * 30, 100 + n * 30, 60];
      } else [rC, gC, bC] = [14, 44, 92];
      const rim = Math.pow(1 - z, 3) * 0.6; // atmospheric scattering at the limb
      img.data[i] = Math.min(255, rC * light + 90 * rim);
      img.data[i + 1] = Math.min(255, gC * light + 150 * rim);
      img.data[i + 2] = Math.min(255, bC * light + 255 * rim);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const out: Partial<Record<UniverseCity, { x: number; y: number }>> = {};
  for (const id of Object.keys(CITY_COORDS) as UniverseCity[]) {
    const c = CITY_COORDS[id];
    const lat = (c.lat * Math.PI) / 180;
    const dLon = ((c.lon - centreLon) * Math.PI) / 180;
    const cosc = sinLat0 * Math.sin(lat) + cosLat0 * Math.cos(lat) * Math.cos(dLon);
    if (cosc <= 0.05) continue;
    const x = Math.cos(lat) * Math.sin(dLon);
    const y = cosLat0 * Math.sin(lat) - sinLat0 * Math.cos(lat) * Math.cos(dLon);
    out[id] = { x: r + x * r, y: r - y * r };
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// The city at night: layered skyline silhouettes with lit windows. New York stands taller; older eras stand lower.

export function paintCity(ctx: CanvasRenderingContext2D, w: number, h: number, city: UniverseCity, year: number, scale: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#04050b');
  sky.addColorStop(0.55, '#0b1024');
  sky.addColorStop(0.82, city === 'london' ? '#2a2036' : '#1d2440');
  sky.addColorStop(1, '#3a2a30');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w / 2, h * 1.05, 0, w / 2, h * 1.05, w * 0.7);
  glow.addColorStop(0, 'rgba(255,170,90,0.35)');
  glow.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const rnd = cosmicRandom(city === 'london' ? 51 : 40);
  const modern = Math.max(0, Math.min(1, (year - 1960) / 60));
  const layers = [
    { y: 0.78, maxH: city === 'new_york' ? 0.42 + modern * 0.12 : 0.16 + modern * 0.18, shade: '#0c0f1c', lit: 0.12 },
    { y: 0.86, maxH: city === 'new_york' ? 0.3 : 0.12, shade: '#080a14', lit: 0.2 },
    { y: 0.95, maxH: 0.1, shade: '#05060c', lit: 0.3 },
  ];
  for (const layer of layers) {
    let x = 0;
    const base = h * layer.y;
    while (x < w) {
      const bw = (24 + rnd() * 70) * scale;
      const bh = h * (0.03 + rnd() * layer.maxH);
      ctx.fillStyle = layer.shade;
      ctx.fillRect(x, base - bh, bw, h - base + bh);
      // Spires and domes for London's older skyline.
      if (city === 'london' && rnd() < 0.06) {
        ctx.beginPath();
        ctx.moveTo(x + bw * 0.5 - 4 * scale, base - bh);
        ctx.lineTo(x + bw * 0.5, base - bh - 40 * scale);
        ctx.lineTo(x + bw * 0.5 + 4 * scale, base - bh);
        ctx.fill();
      }
      const win = 5 * scale;
      for (let wy = base - bh + win * 2; wy < base - win; wy += win * 2.2) {
        for (let wx = x + win; wx < x + bw - win; wx += win * 2) {
          if (rnd() < layer.lit) {
            ctx.fillStyle = rnd() < 0.8 ? 'rgba(255,200,120,0.85)' : 'rgba(180,210,255,0.8)';
            ctx.fillRect(wx, wy, win, win * 1.2);
          }
        }
      }
      x += bw + rnd() * 6 * scale;
    }
  }
}
