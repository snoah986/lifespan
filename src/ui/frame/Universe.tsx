/**
 * Full-screen canvas for the start page and the descent. Draws at devicePixelRatio, so a 4K display gets 4K pixels.
 * Animates gently (twinkle, drift, a turning Earth) unless reduced motion is on.
 */
import { useEffect, useRef } from 'react';
import { CITY_COORDS, makeStars, paintCity, paintEarth, paintNebula, paintStars, type UniverseCity, type UniverseStage } from './universePaint';
import { motionReduced } from './uiSettings';

export interface UniverseProps {
  stage: UniverseStage;
  city?: UniverseCity;
  year?: number;
  /** Called each frame the Earth is drawn with the CSS-pixel position of each visible city marker. */
  onCityPositions?: (pos: Partial<Record<UniverseCity, { x: number; y: number }>>) => void;
}

export function Universe({ stage, city = 'london', year = 2026, onCityPositions }: UniverseProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const props = useRef({ stage, city, year, onCityPositions });
  props.current = { stage, city, year, onCityPositions };

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let nebula: HTMLCanvasElement | undefined;
    let stars = makeStars(1);
    const earthCanvas = document.createElement('canvas');
    const earthCtx = earthCanvas.getContext('2d')!;
    let earthLon = CITY_COORDS[props.current.city].lon + 60;
    let lastEarth = 0;
    let cityPos: Partial<Record<UniverseCity, { x: number; y: number }>> = {};
    const pointer = { x: 0, y: 0 };
    const reduced = motionReduced();

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      w = Math.round(canvas.clientWidth * dpr);
      h = Math.round(canvas.clientHeight * dpr);
      canvas.width = w;
      canvas.height = h;
      nebula = document.createElement('canvas');
      nebula.width = w;
      nebula.height = h;
      paintNebula(nebula.getContext('2d')!, w, h);
      stars = makeStars(canvas.clientWidth * canvas.clientHeight);
    };
    resize();
    window.addEventListener('resize', resize);
    const onMove = (e: PointerEvent) => {
      pointer.x = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onMove);

    const frame = (ms: number) => {
      const t = ms / 1000;
      const { stage: st, city: c, year: y } = props.current;
      if (st === 'city') {
        paintCity(ctx, w, h, c, y, dpr);
        // A few stars above the glow.
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, h * 0.45);
        ctx.clip();
        paintStars(ctx, stars.slice(0, 500), w, h, dpr, t, { x: 0, y: 0 });
        ctx.restore();
      } else {
        if (nebula) ctx.drawImage(nebula, 0, 0);
        const drift = reduced ? { x: 0, y: 0 } : { x: pointer.x + t * 0.02, y: pointer.y };
        paintStars(ctx, stars, w, h, dpr, reduced ? 0 : t, drift);
        if (st === 'earth') {
          const target = CITY_COORDS[c].lon;
          // Turn towards the chosen city, then keep turning slowly.
          const diff = ((target - earthLon + 540) % 360) - 180;
          earthLon += reduced ? diff : diff * 0.04 + 0.02;
          const size = 420;
          if (earthCanvas.width !== size) {
            earthCanvas.width = size;
            earthCanvas.height = size;
          }
          if (ms - lastEarth > 45 || reduced) {
            cityPos = paintEarth(earthCtx, size, earthLon, 25);
            lastEarth = ms;
          }
          const d = Math.min(w, h) * 0.62;
          const ex = w / 2 - d / 2;
          const ey = h / 2 - d / 2;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(earthCanvas, ex, ey, d, d);
          const k = d / size;
          const css: Partial<Record<UniverseCity, { x: number; y: number }>> = {};
          for (const [id, p] of Object.entries(cityPos) as [UniverseCity, { x: number; y: number }][]) {
            const sx = ex + p.x * k;
            const sy = ey + p.y * k;
            ctx.fillStyle = id === c ? 'rgba(255,214,140,1)' : 'rgba(255,214,140,0.55)';
            ctx.beginPath();
            ctx.arc(sx, sy, (id === c ? 5 : 3.5) * dpr * (1 + (reduced ? 0 : 0.25 * Math.sin(t * 3))), 0, Math.PI * 2);
            ctx.fill();
            css[id] = { x: sx / dpr, y: sy / dpr };
          }
          props.current.onCityPositions?.(css);
        }
      }
      if (!reduced || st === 'earth') raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
    };
    // Redraw loop reads the latest props through the ref; restart only when the stage family changes.
  }, [stage]);

  return <canvas ref={ref} className={`universe universe-${stage}`} aria-hidden />;
}
