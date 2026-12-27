/**
 * London street view renderer (Milestone 1).
 *
 * Owns the Pixi Application, ticker, ResizeObserver and every display object, so destroy() frees
 * all of it. Static art is rebuilt only when the view-model changes or the host resizes; actors,
 * weather, camera and focus are per-frame.
 *
 * Procedural variation comes only from the injected seeded RandomStream (AGENTS.md invariant 2):
 * the street plan is built once from it, and every later derivation is seeded from a value drawn
 * from it. Resizing never consumes RNG or reshuffles the street.
 */
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Text } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import type {
  StreetLocation,
  StreetViewAction,
  StreetViewCallbacks,
  StreetViewHandle,
  StreetViewPointer,
  StreetViewProps,
} from '../../contracts/render';
import {
  buildingRect,
  cameraFor,
  focusNext as nextFocus,
  hitTest,
} from './focus';
import { clampCamera, computeSceneLayout, type SceneLayout } from './layout';
import { resolvePalette, type ResolvedPalette } from './palette';
import {
  createStreetPlan,
  findBuilding,
  placeStreetPlan,
  type PlacedBuilding,
  type PlacedStreet,
  type StreetPlan,
} from './plan';
import {
  createDrawContext,
  drawBuilding,
  drawCar,
  drawFarSkyline,
  drawHydrant,
  drawLampPost,
  drawPedestrian,
  drawPhoneBox,
  drawPostBox,
  drawRoad,
  drawSky,
  drawTree,
  drawWeather,
  drawWheelieBin,
  type DrawContext,
  type Flake,
} from './art';
import { makeRng } from './random';

const PARALLAX_FAR = 0.3;
const MAX_STEP_MS = 100;

interface Cloud {
  x: number;
  y: number;
  size: number;
  speed: number;
}

interface Walker {
  x: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
  height: number;
  outfit: number;
  skin: number;
}

interface Passer {
  x: number;
  dir: 1 | -1;
  speed: number;
  width: number;
  colorIndex: number;
}

function structureSignature(props: StreetViewProps): string {
  return props.locations
    .map((location) => `${location.id}:${location.kind}:${location.position}`)
    .join('|');
}

function propsSignature(props: StreetViewProps): string {
  const locations = props.locations
    .map((location) => `${location.id}:${location.kind}:${location.name}:${location.position}`)
    .join('|');
  const neighbours = props.neighbours
    .map((cue) => `${cue.locationId}:${cue.curtains}:${cue.waving ? 1 : 0}`)
    .join('|');
  return [
    props.era,
    props.season,
    props.weather,
    props.year,
    props.neighbourhood.city,
    props.neighbourhood.wealth.toFixed(3),
    props.neighbourhood.decay.toFixed(3),
    props.home.condition.toFixed(3),
    props.home.locationId,
    locations,
    neighbours,
    props.focusId ?? '',
  ].join('#');
}

export class StreetView implements StreetViewHandle {
  private readonly host: HTMLElement;
  private props: StreetViewProps;
  private readonly callbacks: StreetViewCallbacks;

  private app: Application | null = null;
  private layout: SceneLayout;
  private palette: ResolvedPalette;
  private plan: StreetPlan;
  private street: PlacedStreet;
  private ctx: DrawContext;

  private cameraX = 0;
  private targetCameraX = 0;
  private focusId: string | null = null;
  private hoverId: string | null = null;
  private elapsedMs = 0;

  private destroyed = false;
  private size = { width: 0, height: 0 };
  private signature = '';
  private locationsSignature = '';
  private observer: ResizeObserver | null = null;

  private readonly actorSeed: number;
  private clouds: Cloud[] = [];
  private walkers: Walker[] = [];
  private passers: Passer[] = [];
  private flakes: Flake[] = [];

  private readonly canvas: HTMLCanvasElement;
  private readonly skyLayer = new Graphics();
  private readonly cloudLayer = new Graphics();
  private readonly farLayer = new Graphics();
  private readonly world = new Container();
  private readonly streetLayer = new Graphics();
  private readonly buildingLayer = new Graphics();
  private readonly propLayer = new Graphics();
  private readonly highlightLayer = new Graphics();
  private readonly actorLayer = new Graphics();
  private readonly labelChip = new Graphics();
  private readonly labelText = new Text({
    text: '',
    style: {
      fontFamily: '"Arial Black", "Helvetica Neue", Impact, sans-serif',
      fontSize: 20,
      fontWeight: 'bold',
      fill: 0xf3ecd8,
      letterSpacing: 0.5,
    },
  });
  private readonly weatherLayer = new Graphics();

  constructor(host: HTMLElement, props: StreetViewProps, callbacks: StreetViewCallbacks) {
    this.host = host;
    this.props = props;
    this.callbacks = callbacks;

    const measured = this.measure();
    this.layout = computeSceneLayout(measured.width, measured.height);
    this.palette = resolvePalette(props.era, props.season, props.weather, props.neighbourhood.city);

    // The only two draws on the injected stream: the street's structure, then the actor seed.
    this.plan = createStreetPlan(props, callbacks.rng);
    this.actorSeed = Math.floor(callbacks.rng.next() * 0xffff_fffe);

    this.street = placeStreetPlan(this.plan, this.layout);
    this.ctx = createDrawContext(this.palette, this.layout, props);
    this.signature = propsSignature(props);
    this.locationsSignature = structureSignature(props);
    this.focusId = props.focusId && this.plan.focusOrder.includes(props.focusId) ? props.focusId : null;

    const start =
      this.buildingFor(this.focusId) ??
      this.street.buildings.find((building) => building.location.kind === 'home') ??
      null;
    this.cameraX = start ? cameraFor(start, this.street, this.layout) : 0;
    this.targetCameraX = this.cameraX;

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.renderer = 'streetView';
    this.canvas.style.display = 'block';
    this.canvas.style.touchAction = 'none';
    host.appendChild(this.canvas);

    this.buildActors();
  }

  /* --------------------------------------------------------------- lifecycle */

  async start(): Promise<void> {
    const measured = this.measure();
    const app = new Application();
    try {
      await app.init({
        canvas: this.canvas,
        width: measured.width,
        height: measured.height,
        antialias: true,
        autoDensity: true,
        background: this.palette.sky,
        resolution: Math.min(2, globalThis.devicePixelRatio || 1),
      });
    } catch (error) {
      console.error('[streetView] renderer failed to start', error);
      this.showFailure();
      return;
    }

    if (this.destroyed) {
      app.destroy({ removeView: true }, { children: true });
      return;
    }

    this.app = app;
    this.labelText.anchor.set(0.5);
    this.labelText.visible = false;
    this.labelChip.visible = false;

    this.world.addChild(
      this.streetLayer,
      this.buildingLayer,
      this.propLayer,
      this.highlightLayer,
      this.actorLayer,
      this.labelChip,
      this.labelText,
    );
    app.stage.addChild(this.skyLayer, this.cloudLayer, this.farLayer, this.world, this.weatherLayer);

    // A ResizeObserver may already have measured the laid-out host while init() was awaited;
    // keep that size rather than overwriting it with the pre-init measurement.
    const finalSize = this.size.width > 0 && this.size.height > 0 ? this.size : measured;
    this.size = finalSize;
    this.layout = computeSceneLayout(finalSize.width, finalSize.height);
    app.renderer.resize(finalSize.width, finalSize.height);
    // The constructor already planned the street from the injected stream; keep that plan.
    this.rebuild(false);
    // Pixi's ticker may have rendered once while its stage was still empty during init().
    // Draw the populated stage now so a fresh Play mount never depends on a later UI frame.
    app.render();

    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.resizeFromHost());
      this.observer.observe(this.host);
    }

    app.ticker.add(this.tick);

    // Layout can settle one frame after mount (fonts, the card above the street); measure once more.
    if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(() => this.resizeFromHost());
  }

  update(props: StreetViewProps): void {
    if (this.destroyed) return;
    this.props = props;
    const signature = propsSignature(props);
    if (signature === this.signature) return;
    this.signature = signature;

    const locationsSignature = structureSignature(props);
    const structureChanged = locationsSignature !== this.locationsSignature;
    this.locationsSignature = locationsSignature;

    this.rebuild(structureChanged);

    if (props.focusId && !this.focusId && this.plan.focusOrder.includes(props.focusId)) {
      this.setFocus(props.focusId, true);
    }
  }

  resize(width: number, height: number): void {
    if (this.destroyed) return;
    const w = Math.max(320, Math.round(Number.isFinite(width) ? width : 320));
    const h = Math.max(240, Math.round(Number.isFinite(height) ? height : 240));
    if (w === this.size.width && h === this.size.height) return;
    this.size = { width: w, height: h };
    this.layout = computeSceneLayout(w, h);
    this.app?.renderer.resize(w, h);
    this.rebuild(false);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.observer?.disconnect();
    this.observer = null;

    const app = this.app;
    this.app = null;
    if (app) {
      app.ticker.remove(this.tick);
      app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
    }

    this.clouds = [];
    this.walkers = [];
    this.passers = [];
    this.flakes = [];
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /* -------------------------------------------------------------------- focus */

  handleAction(action: StreetViewAction, pressed: boolean): void {
    if (this.destroyed || !pressed) return;
    switch (action) {
      case 'focus_next':
        this.cycleFocus('next');
        break;
      case 'focus_prev':
        this.cycleFocus('prev');
        break;
      case 'select':
        this.selectFocused();
        break;
      case 'pan_left':
        this.pan(-1);
        break;
      case 'pan_right':
        this.pan(1);
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: StreetViewPointer): void {
    if (this.destroyed) return;

    if (pointer.kind === 'move') {
      const hit = hitTest(this.street, this.layout, this.cameraX, pointer.x, pointer.y);
      const id = hit?.id ?? null;
      if (id !== this.hoverId) {
        this.hoverId = id;
        this.callbacks.onHoverLocation?.(hit);
      }
      return;
    }

    if (pointer.kind === 'down') {
      const hit = hitTest(this.street, this.layout, this.cameraX, pointer.x, pointer.y);
      if (!hit) return;
      this.setFocus(hit.id, true);
      this.callbacks.onSelectLocation?.(hit);
    }
  }

  private cycleFocus(direction: 'next' | 'prev'): void {
    const next = nextFocus(this.street, this.focusId, direction);
    if (next) this.setFocus(next.id, true);
  }

  private selectFocused(): void {
    const building = this.buildingFor(this.focusId);
    if (building) this.callbacks.onSelectLocation?.(building.location);
  }

  private pan(direction: number): void {
    this.targetCameraX = clampCamera(
      this.targetCameraX + direction * this.layout.width * 0.35,
      this.street.worldWidth,
      this.layout.width,
    );
  }

  private setFocus(id: string | null, recentre = false): void {
    if (this.focusId === id) {
      if (recentre) this.centreOn(id);
      return;
    }
    this.focusId = id;
    if (recentre) this.centreOn(id);
    this.callbacks.onFocusChange?.(this.buildingFor(id)?.location ?? null);
  }

  private centreOn(id: string | null): void {
    const building = this.buildingFor(id);
    if (!building) return;
    this.targetCameraX = cameraFor(building, this.street, this.layout);
  }

  private buildingFor(id: string | null): PlacedBuilding | null {
    return id ? findBuilding(this.street, id) : null;
  }

  /* ----------------------------------------------------------------- drawing */

  private rebuild(structureChanged: boolean): void {
    if (!this.app) return;

    this.palette = resolvePalette(this.props.era, this.props.season, this.props.weather, this.props.neighbourhood.city);
    this.ctx = createDrawContext(this.palette, this.layout, this.props);

    if (structureChanged) {
      this.plan = createStreetPlan(this.props, this.callbacks.rng);
      this.street = placeStreetPlan(this.plan, this.layout);
    } else {
      // Same locations, new pixels: placement is pure, so nothing reshuffles.
      this.street = placeStreetPlan(this.plan, this.layout);
    }

    if (this.focusId && !this.plan.focusOrder.includes(this.focusId)) {
      this.focusId = null;
      this.callbacks.onFocusChange?.(null);
    }

    this.drawStatic();
    this.labelText.scale.set(this.layout.scale);
    this.flakes = this.createFlakes();

    this.cameraX = clampCamera(this.cameraX, this.street.worldWidth, this.layout.width);
    this.targetCameraX = clampCamera(this.targetCameraX, this.street.worldWidth, this.layout.width);
    this.applyCamera();
    this.drawHighlight();
  }

  private drawStatic(): void {
    const { ctx, layout, street, palette } = this;
    const s = layout.scale;

    this.skyLayer.clear();
    this.farLayer.clear();
    this.streetLayer.clear();
    drawSky(this.skyLayer, ctx);
    drawFarSkyline(this.farLayer, ctx, street, this.plan.skylineSeed);
    drawRoad(this.streetLayer, ctx, street.worldWidth + layout.width);

    this.buildingLayer.clear();
    for (const building of street.buildings) drawBuilding(this.buildingLayer, ctx, building);

    this.propLayer.clear();

    // Street trees in a few front gardens.
    for (const building of street.buildings) {
      if (building.treeCount > 0 && building.style === 'terrace') {
        drawTree(
          this.propLayer,
          ctx,
          building.x + building.width * 0.9,
          layout.buildingBaseY,
          layout.height * 0.118,
          building.seed % 3,
        );
      }
    }

    // Lamp posts.
    for (let x = layout.slotWidth * 0.3; x < street.worldWidth; x += layout.slotWidth * 0.9) {
      drawLampPost(this.propLayer, ctx, x);
    }

    // Post box near the bus stop in the city's own livery.
    const busStop = street.buildings.find((building) => building.style === 'busStop');
    if (busStop) drawPostBox(this.propLayer, ctx, busStop.x + busStop.width * 0.92);

    // City street furniture: phone kiosks, hydrants and wheelie bins.
    const city = palette.city;
    if (palette.props.phoneBox) {
      for (let x = layout.slotWidth * 0.78; x < street.worldWidth; x += layout.slotWidth * 2.4) {
        drawPhoneBox(this.propLayer, ctx, x);
      }
    }
    switch (city) {
      case 'new_york': {
        for (let x = layout.slotWidth * 0.62; x < street.worldWidth; x += layout.slotWidth * 1.7) {
          drawHydrant(this.propLayer, ctx, x);
        }
        break;
      }
      default: {
      }
    }
    if (palette.props.wheelieBins) {
      street.buildings.forEach((building, index) => {
        if (building.style === 'park' || building.style === 'busStop') return;
        const binX = building.x + building.width * 0.07;
        drawWheelieBin(this.propLayer, ctx, binX, index);
        if (city === 'berlin') drawWheelieBin(this.propLayer, ctx, binX + 18 * s, index + 1);
      });
    }

    // Parked cars (era-shaped, deterministic colours from the building seeds).
    const carWidth = layout.height * 0.092;
    const carGround = layout.roadY + (layout.height - layout.roadY) * 0.3;
    street.buildings.forEach((building, index) => {
      if (building.style === 'park' || building.style === 'busStop') return;
      if (index % 2 === 0) return;
      const colours = palette.carColors;
      const colour = colours[building.seed % Math.max(1, colours.length)] ?? colours[0] ?? 0x888888;
      drawCar(
        this.propLayer,
        ctx,
        building.x + building.width * 0.2,
        carGround,
        carWidth,
        colour,
        palette.props.parkedCarShape,
        1,
      );
    });

    // Wealth cue: clean planters along the pavement.
    if (this.props.neighbourhood.wealth > 0.65) {
      for (let x = layout.slotWidth * 0.55; x < street.worldWidth; x += layout.slotWidth * 1.8) {
        this.propLayer
          .rect(x, layout.pavementY - 8 * s, 22 * s, 8 * s)
          .fill({ color: palette.brick })
          .stroke({ width: 1.6 * s, color: palette.ink });
        this.propLayer
          .circle(x + 11 * s, layout.pavementY - 11 * s, 5 * s)
          .fill({ color: palette.foliage });
      }
    }

    this.drawClouds();
  }

  private drawClouds(): void {
    const g = this.cloudLayer;
    const { palette } = this;
    g.clear();
    for (const cloud of this.clouds) {
      const r = cloud.size;
      g.circle(cloud.x, cloud.y, r * 0.55).fill({ color: palette.cloud, alpha: 0.9 });
      g.circle(cloud.x + r * 0.55, cloud.y + r * 0.08, r * 0.42).fill({
        color: palette.cloud,
        alpha: 0.9,
      });
      g.circle(cloud.x - r * 0.6, cloud.y + r * 0.12, r * 0.36).fill({
        color: palette.cloud,
        alpha: 0.9,
      });
      g.rect(cloud.x - r * 0.9, cloud.y + r * 0.2, r * 1.9, r * 0.34).fill({
        color: palette.cloud,
        alpha: 0.9,
      });
    }
  }

  private applyCamera(): void {
    this.world.x = -this.cameraX;
    this.farLayer.x = -this.cameraX * PARALLAX_FAR;
  }

  private drawHighlight(): void {
    const g = this.highlightLayer;
    g.clear();
    const id = this.focusId ?? this.hoverId;
    if (!id) return;
    const building = this.buildingFor(id);
    if (!building) return;

    const rect = buildingRect(building, this.layout);
    const isFocus = this.focusId === id;
    const pulse = 0.55 + 0.45 * Math.abs(Math.sin(this.elapsedMs / 520));
    const width = (isFocus ? 3.6 : 2.4) * this.layout.scale;
    g.roundRect(rect.x, rect.y, rect.width, rect.height, 10 * this.layout.scale).stroke({
      width,
      color: this.palette.accent,
      alpha: isFocus ? pulse : 0.45,
    });

    if (isFocus) {
      const tick = 16 * this.layout.scale;
      const corners: Array<[number, number, number, number]> = [
        [rect.x, rect.y, 1, 1],
        [rect.x + rect.width, rect.y, -1, 1],
        [rect.x, rect.y + rect.height, 1, -1],
        [rect.x + rect.width, rect.y + rect.height, -1, -1],
      ];
      for (const [cx, cy, dx, dy] of corners) {
        g.moveTo(cx, cy + dy * tick).lineTo(cx, cy).lineTo(cx + dx * tick, cy).stroke({
          width: width * 1.4,
          color: this.palette.accent,
        });
      }
    }
  }

  private updateLabel(): void {
    const id = this.focusId ?? this.hoverId;
    const building = this.buildingFor(id);
    if (!building) {
      this.labelText.visible = false;
      this.labelChip.visible = false;
      return;
    }

    this.labelText.text = building.location.name;
    const x = building.x + building.width / 2;
    const top = this.layout.buildingBaseY - Math.max(building.height, this.layout.height * 0.2);
    const y = top - 20 * this.layout.scale;
    this.labelText.position.set(x, y);
    this.labelText.visible = true;

    const padding = 9 * this.layout.scale;
    const w = this.labelText.width + padding * 2;
    const h = this.labelText.height + padding;
    this.labelChip.clear();
    this.labelChip
      .roundRect(x - w / 2, y - h / 2, w, h, 6 * this.layout.scale)
      .fill({ color: this.palette.sign, alpha: 0.96 })
      .stroke({ width: 2 * this.layout.scale, color: this.palette.accent });
    this.labelChip.visible = true;
  }

  /* ------------------------------------------------------------------ actors */

  private createFlakes(): Flake[] {
    if (this.palette.weather !== 'rain' && this.palette.weather !== 'snow') return [];
    const rng = makeRng(this.actorSeed ^ 0x9e37_79b9);
    const count = this.palette.weather === 'rain' ? 110 : 80;
    const heavy = this.palette.weather === 'rain';
    return Array.from({ length: count }, () => ({
      x: rng() * this.layout.width,
      y: rng() * this.layout.height,
      speed: heavy ? 620 + rng() * 360 : 40 + rng() * 55,
      drift: heavy ? -80 : -20 + rng() * 40,
      size: heavy ? 1.2 + rng() * 1.2 : 1.4 + rng() * 2.2,
    }));
  }

  private buildActors(): void {
    const rng = makeRng(this.actorSeed);
    const { width, height } = this.layout;
    const span = Math.max(1, this.street.worldWidth);

    this.clouds = Array.from({ length: 4 }, () => ({
      x: rng() * width,
      y: height * (0.05 + rng() * 0.13),
      size: 52 + rng() * 74,
      speed: 3 + rng() * 7,
    }));

    this.walkers = Array.from({ length: 5 }, () => ({
      x: rng() * span,
      dir: rng() > 0.5 ? 1 : -1,
      speed: 11 + rng() * 15,
      phase: rng() * Math.PI * 2,
      height: height * (0.05 + rng() * 0.012),
      outfit: Math.floor(rng() * 6),
      skin: Math.floor(rng() * 4),
    }));

    this.passers = Array.from({ length: 2 }, () => ({
      x: rng() * span,
      dir: rng() > 0.5 ? 1 : -1,
      speed: 70 + rng() * 90,
      width: height * (0.08 + rng() * 0.02),
      colorIndex: Math.floor(rng() * 6),
    }));
  }

  private updateActors(dt: number): void {
    const { layout } = this;
    const seconds = dt / 1000;

    for (const cloud of this.clouds) {
      cloud.x += cloud.speed * seconds;
      if (cloud.x - cloud.size > layout.width + 40) cloud.x = -cloud.size;
    }

    const worldEnd = this.street.worldWidth + 60;
    for (const walker of this.walkers) {
      walker.x += walker.dir * walker.speed * seconds;
      walker.phase += seconds * (4 + walker.speed * 0.25);
      if (walker.x > worldEnd) walker.x = -40;
      if (walker.x < -40) walker.x = worldEnd;
    }

    for (const passer of this.passers) {
      passer.x += passer.dir * passer.speed * seconds;
      if (passer.x > worldEnd + 120) passer.x = -120;
      if (passer.x < -120) passer.x = worldEnd + 120;
    }

    for (const flake of this.flakes) {
      flake.y += flake.speed * seconds;
      flake.x += flake.drift * seconds + Math.sin((this.elapsedMs + flake.y) / 900) * 6 * seconds;
      if (flake.y > layout.height + 10) {
        flake.y = -10;
      }
      if (flake.x < -10) flake.x = layout.width + 10;
      if (flake.x > layout.width + 10) flake.x = -10;
    }
  }

  private drawActors(): void {
    const g = this.actorLayer;
    const { ctx, layout, palette } = this;
    g.clear();

    const pavementGround = layout.pavementY + (layout.roadY - layout.pavementY) * 0.72;
    const umbrella = palette.weather === 'rain';
    for (const walker of this.walkers) {
      drawPedestrian(
        g,
        ctx,
        walker.x,
        pavementGround,
        walker.height,
        walker.phase + (walker.dir < 0 ? Math.PI : 0),
        walker.outfit,
        walker.skin,
        umbrella,
      );
    }

    const roadGround = layout.roadY + (layout.height - layout.roadY) * 0.44;
    for (const passer of this.passers) {
      const colours = palette.carColors;
      const colour =
        colours[passer.colorIndex % Math.max(1, colours.length)] ?? colours[0] ?? 0x888888;
      drawCar(
        g,
        ctx,
        passer.x,
        roadGround,
        passer.width,
        colour,
        palette.props.parkedCarShape,
        passer.dir,
      );
    }
  }

  /* ------------------------------------------------------------------- frame */

  private readonly tick = (ticker: Ticker): void => {
    if (this.destroyed) return;
    const dt = Math.max(0, Math.min(MAX_STEP_MS, ticker.deltaMS || 0));
    this.elapsedMs += dt;

    this.updateActors(dt);
    const ease = Math.min(1, dt / 130);
    this.cameraX += (this.targetCameraX - this.cameraX) * ease;
    if (Math.abs(this.targetCameraX - this.cameraX) < 0.4) this.cameraX = this.targetCameraX;
    this.applyCamera();

    this.drawClouds();
    this.drawActors();
    this.drawHighlight();
    this.updateLabel();
    this.weatherLayer.clear();
    drawWeather(this.weatherLayer, this.ctx, this.flakes, this.elapsedMs / 1000);
  };

  /* ---------------------------------------------------------------- helpers */

  private measure(): { width: number; height: number } {
    const rect = this.host.getBoundingClientRect();
    const width = Math.round(rect.width) || this.host.clientWidth || this.host.offsetWidth || 0;
    const height = Math.round(rect.height) || this.host.clientHeight || this.host.offsetHeight || 0;
    return { width: Math.max(320, width || 1280), height: Math.max(240, height || 720) };
  }

  private resizeFromHost(): void {
    if (this.destroyed) return;
    const measured = this.measure();
    this.resize(measured.width, measured.height);
  }

  private showFailure(): void {
    if (this.destroyed) return;
    const message = document.createElement('div');
    message.textContent = 'Street view: the PixiJS renderer could not start on this display.';
    message.style.color = '#e6eef5';
    message.style.background = '#2b3138';
    message.style.padding = '24px';
    message.style.fontFamily = 'Arial, sans-serif';
    this.host.appendChild(message);
  }
}
