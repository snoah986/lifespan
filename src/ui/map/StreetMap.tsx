import { useEffect, useRef, useState } from 'react';
import { AmbientLight, Color, DirectionalLight, Fog, Group, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
import type { City } from '../../world/historyTypes';
import type { SceneBrief } from '../../contracts/city';
import { yearOfDay } from '../../engine/calendar';
import { squaresOf } from '../../render/city3d/map/squares';
import { Streamer } from '../../render/city3d/map/stream';
import { addLandmarks } from '../../render/city3d/map/landmarks';
import { streetLook } from '../../render/city3d/map/mood';
import { surfaces } from '../../render/city3d/map/surface';
import { middleOf } from '../../world/map/sectors';

/** A bundled, flyable 3D view of the local London streets. It never calls a map service at runtime. */
export function StreetMap({ city, district, day }: { city: City; district: string; day: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('Loading local map data…');
  const [problem, setProblem] = useState<string>();
  const year = yearOfDay(day);

  useEffect(() => {
    const el = host.current;
    const start = middleOf(district);
    if (!el || !start) { setProblem('There is no street map for this area yet.'); return; }

    let gone = false, frame = 0, last = performance.now(), lastStatus = 0, turn = Math.PI, pitch = -0.42;
    let pointer: { x: number; y: number } | undefined;
    const keys = new Set<string>();
    const me = { x: start.x, z: start.z, y: 8 };
    const brief = { plan: { city }, year, weather: 'clear', hour: 15, season: 'summer', wear: 0.2 } as SceneBrief;
    const look = streetLook(brief);
    let renderer: WebGLRenderer | undefined;
    let map: Streamer | undefined;
    let material: ReturnType<typeof surfaces> | undefined;
    let landmarks: ReturnType<typeof addLandmarks> = [];
    let scene: Scene | undefined;
    const camera = new PerspectiveCamera(58, 1, 0.25, 700);

    try {
      renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
      renderer.outputColorSpace = SRGBColorSpace;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
      renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
      renderer.domElement.tabIndex = 0;
      el.appendChild(renderer.domElement);
      scene = new Scene();
      scene.background = new Color(look.horizon);
      scene.fog = new Fog(look.horizon, 120, look.fogFar);
      scene.add(new AmbientLight(look.shade, 1.7));
      const sun = new DirectionalLight(look.sun, look.sunPower);
      sun.position.set(...look.sunFrom);
      scene.add(sun);
      material = surfaces(look.wet);
      map = new Streamer(look, year, squaresOf(city), material.material);
      scene.add(map.group);
      const landmarkGroup = new Group();
      scene.add(landmarkGroup);
      landmarks = addLandmarks(landmarkGroup, city, year);

      const resize = (): void => {
        if (!renderer) return;
        const width = Math.max(1, el.clientWidth), height = Math.max(1, el.clientHeight);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      };
      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(el);
      resize();

      const onDown = (event: KeyboardEvent): void => {
        if (document.activeElement !== renderer?.domElement) return;
        if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
          event.preventDefault();
          keys.add(event.code);
        }
      };
      const onUp = (event: KeyboardEvent): void => { keys.delete(event.code); };
      const onBlur = (): void => keys.clear();
      const onPointerDown = (event: PointerEvent): void => {
        renderer?.domElement.focus();
        pointer = { x: event.clientX, y: event.clientY };
        renderer?.domElement.setPointerCapture(event.pointerId);
      };
      const onPointerMove = (event: PointerEvent): void => {
        if (!pointer) return;
        turn -= (event.clientX - pointer.x) * 0.006;
        pitch = Math.max(-1.15, Math.min(0.12, pitch + (event.clientY - pointer.y) * 0.004));
        pointer = { x: event.clientX, y: event.clientY };
      };
      const onPointerUp = (): void => { pointer = undefined; };
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('keydown', onDown, true);
      window.addEventListener('keyup', onUp, true);
      window.addEventListener('blur', onBlur);

      const animate = (now: number): void => {
        if (gone || !renderer || !scene || !map) return;
        frame = requestAnimationFrame(animate);
        const dt = Math.min(0.04, Math.max(0.001, (now - last) / 1000));
        last = now;
        const fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
        const speed = (fast ? 24 : 8) * dt;
        const forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
        const side = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
        turn += side * dt * 1.55;
        me.x += Math.sin(turn) * forward * speed;
        me.z -= Math.cos(turn) * forward * speed;
        me.y = Math.max(1.7, Math.min(48, me.y + (Number(keys.has('KeyE')) - Number(keys.has('KeyQ'))) * speed));
        map.at(me.x, me.z);
        camera.position.set(me.x, me.y, me.z);
        camera.rotation.order = 'YXZ';
        camera.rotation.set(pitch, -turn, 0);
        renderer.render(scene, camera);
        if (now - lastStatus > 500) {
          lastStatus = now;
          const cost = map.cost();
          setStatus(map.loadedAt(me.x, me.z)
            ? `${district} · ${year} · ${cost.squares} map squares nearby`
            : `Loading streets near ${district}… ${cost.squares} squares found`);
        }
      };
      map.at(me.x, me.z);
      frame = requestAnimationFrame(animate);

      return () => {
        gone = true;
        cancelAnimationFrame(frame);
        resizeObserver.disconnect();
        window.removeEventListener('keydown', onDown, true);
        window.removeEventListener('keyup', onUp, true);
        window.removeEventListener('blur', onBlur);
        renderer?.domElement.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        map?.dispose();
        material?.dispose();
        for (const landmark of landmarks) {
          scene?.remove(landmark);
          landmark.geometry.dispose();
          (landmark.material as { dispose: () => void }).dispose();
        }
        renderer?.dispose();
        renderer?.forceContextLoss();
        renderer?.domElement.remove();
      };
    } catch {
      setProblem('3D streets could not start on this device. The map data is still saved with the game.');
    }
  }, [city, district, year]);

  return <div className="map-3d-view" ref={host} role="application" aria-label={`${district} 3D street map`} tabIndex={0}>
    <div className="map-3d-status" role="status">{problem ?? status}</div>
    <div className="map-3d-controls">WASD move · Shift faster · Q / E lower or rise · click the map then move</div>
  </div>;
}
