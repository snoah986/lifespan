/**
 * Procedural street art. Everything is drawn from primitives with thick ink outlines — no image
 * assets. Functions are pure given (graphics, context, plan data) and are safe to call from the
 * renderer's rebuild and per-frame passes.
 */
import type { Graphics } from 'pixi.js';
import type { StreetLocationKind, StreetViewProps } from '../../contracts/render';
import type { SceneLayout } from './layout';
import type { ResolvedPalette } from './palette';
import type { PlacedBuilding, PlacedStreet } from './plan';

export interface DrawContext {
  readonly palette: ResolvedPalette;
  readonly layout: SceneLayout;
  readonly props: StreetViewProps;
  readonly scale: number;
}

export function createDrawContext(
  palette: ResolvedPalette,
  layout: SceneLayout,
  props: StreetViewProps,
): DrawContext {
  return { palette, layout, props, scale: layout.scale };
}

const SIGN_INK = 0xf3ecd8;

function inkWidth(ctx: DrawContext, base = 3): number {
  return base * ctx.scale;
}

/* -------------------------------------------------------------------- sky */

export function drawSky(g: Graphics, ctx: DrawContext): void {
  const { palette: th, layout } = ctx;
  const bands = 6;
  for (let i = 0; i < bands; i += 1) {
    const t = i / (bands - 1);
    const color = mixToward(th.sky, th.skyLow, t);
    g.rect(0, (layout.height * i) / bands, layout.width, layout.height / bands + 1).fill({ color });
  }

  if (th.weather === 'clear' || th.weather === 'overcast') {
    const cx = layout.width * 0.78;
    const cy = layout.height * 0.16;
    const r = layout.height * 0.055;
    g.circle(cx, cy, r * 1.7).fill({ color: th.sun, alpha: th.weather === 'clear' ? 0.18 : 0.08 });
    g.circle(cx, cy, r).fill({ color: th.sun, alpha: th.weather === 'clear' ? 0.95 : 0.4 });
    g.circle(cx, cy, r).stroke({ width: inkWidth(ctx, 2), color: th.sun, alpha: 0.8 });
  }

  // Distant haze at the horizon.
  g.rect(0, layout.horizonY - layout.height * 0.04, layout.width, layout.height * 0.08).fill({
    color: th.skyLow,
    alpha: 0.55,
  });
}

function mixToward(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const gg = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (gg << 8) | bl;
}

/** Distant London rooftops, chimneys, a gasometer and a spire. Parallaxed by the renderer. */
export function drawFarSkyline(
  g: Graphics,
  ctx: DrawContext,
  street: PlacedStreet,
  skylineSeed: number,
): void {
  const { palette: th, layout } = ctx;
  const span = Math.max(layout.width * 2.2, street.worldWidth * 0.75);
  const base = layout.horizonY + layout.height * 0.015;
  const unit = layout.height * 0.035;
  let seed = skylineSeed | 0;
  const next = (): number => {
    seed = (seed * 1664525 + 1013904223) | 0;
    return ((seed >>> 8) & 0xffff) / 0xffff;
  };

  for (let x = -layout.width * 0.1; x < span; x += unit * (1.4 + next() * 1.6)) {
    const height = unit * (1.4 + next() * 4.2);
    const width = unit * (1.6 + next() * 2.4);
    g.rect(x, base - height, width, height).fill({
      color: next() > 0.5 ? th.farBuilding : th.farBuildingAlt,
      alpha: 0.9,
    });
    // Roof line and chimney.
    g.rect(x, base - height, width, Math.max(2, unit * 0.12)).fill({ color: th.roofDark, alpha: 0.5 });
    if (next() > 0.55) {
      g.rect(x + width * 0.68, base - height - unit * 0.7, width * 0.14, unit * 0.7).fill({
        color: th.farBuildingAlt,
      });
    }
  }

  // Gasometer.
  const gx = span * 0.42;
  g.rect(gx, base - unit * 4.4, unit * 5.2, unit * 4.4).fill({ color: th.farBuildingAlt, alpha: 0.85 });
  g.ellipse(gx + unit * 2.6, base - unit * 4.4, unit * 2.6, unit * 0.6).fill({
    color: th.farBuilding,
    alpha: 0.9,
  });
  for (let i = 1; i < 4; i += 1) {
    g.rect(gx, base - unit * 4.4 + (unit * 4.4 * i) / 4, unit * 5.2, Math.max(1, unit * 0.1)).fill({
      color: th.farBuilding,
      alpha: 0.5,
    });
  }

  // Church spire.
  const sx = span * 0.78;
  g.poly([
    sx,
    base,
    sx + unit * 1.1,
    base - unit * 6.4,
    sx + unit * 2.2,
    base,
  ]).fill({ color: th.farBuilding, alpha: 0.95 });
  g.rect(sx + unit * 0.55, base - unit * 2.6, unit * 1.1, unit * 2.6).fill({
    color: th.farBuildingAlt,
    alpha: 0.95,
  });
}

/* ------------------------------------------------------------------- road */

export function drawRoad(g: Graphics, ctx: DrawContext, spanWidth?: number): void {
  const { palette: th, layout } = ctx;
  const s = ctx.scale;
  const span = Math.max(layout.width, spanWidth ?? layout.width);

  // Pavement.
  g.rect(0, layout.pavementY, span, layout.roadY - layout.pavementY).fill({
    color: th.pavement,
  });
  // Paving joints.
  for (let x = 0; x < span; x += 46 * s) {
    g.rect(x, layout.pavementY, Math.max(1, 1.2 * s), layout.roadY - layout.pavementY).fill({
      color: th.kerb,
      alpha: 0.55,
    });
  }
  // Kerb.
  g.rect(0, layout.roadY - 3 * s, span, 3.4 * s).fill({ color: th.kerb });
  g.rect(0, layout.roadY - 3 * s, span, 1.4 * s).fill({ color: th.ink, alpha: 0.35 });

  // Road.
  g.rect(0, layout.roadY, span, layout.height - layout.roadY).fill({ color: th.road });
  g.rect(0, layout.roadY, span, 2 * s).fill({ color: th.ink, alpha: 0.5 });

  // Centre dashes.
  const laneY = layout.roadY + (layout.height - layout.roadY) * 0.42;
  for (let x = 20 * s; x < span; x += 120 * s) {
    g.rect(x, laneY, 54 * s, 4 * s).fill({ color: th.roadLine, alpha: 0.7 });
  }

  // Double yellow line by the kerb (London).
  const yellow = 0xd8b13a;
  g.rect(0, layout.roadY + 10 * s, span, 2.4 * s).fill({ color: yellow, alpha: 0.55 });
  g.rect(0, layout.roadY + 15 * s, span, 2.4 * s).fill({ color: yellow, alpha: 0.55 });

  // Drain covers.
  for (let x = 160 * s; x < span; x += 420 * s) {
    g.rect(x, layout.roadY + 6 * s, 26 * s, 8 * s).fill({ color: th.kerb }).stroke({
      width: 1.5 * s,
      color: th.ink,
      alpha: 0.6,
    });
  }

  // Weather / season dressing on the ground.
  if (th.weather === 'rain') {
    for (let i = 0; i < 7; i += 1) {
      const px = ((i * 311) % Math.max(1, Math.floor(span))) + 20 * s;
      const py = layout.roadY + (layout.height - layout.roadY) * (0.12 + ((i * 37) % 60) / 100);
      g.ellipse(px, py, 40 * s, 7 * s).fill({ color: th.rain, alpha: 0.28 });
      g.ellipse(px, py, 26 * s, 3.5 * s).fill({ color: 0xffffff, alpha: 0.12 });
    }
  }
  if (th.weather === 'snow') {
    g.rect(0, layout.roadY, span, layout.height - layout.roadY).fill({
      color: th.snow,
      alpha: 0.18,
    });
    g.rect(0, layout.pavementY, span, layout.roadY - layout.pavementY).fill({
      color: th.snow,
      alpha: 0.42,
    });
  }
  if (th.season === 'autumn') {
    for (let i = 0; i < 26; i += 1) {
      const px = ((i * 173) % Math.max(1, Math.floor(span))) + 12 * s;
      const py = layout.pavementY + ((i * 53) % Math.max(1, Math.floor((layout.roadY - layout.pavementY) * 10))) / 10;
      g.ellipse(px, py, 4 * s, 2 * s).fill({ color: th.foliage, alpha: 0.7 });
    }
  }
}

/* --------------------------------------------------------------- buildings */

export function drawBuilding(g: Graphics, ctx: DrawContext, building: PlacedBuilding): void {
  switch (building.style) {
    case 'shop':
      drawShop(g, ctx, building);
      break;
    case 'school':
      drawSchool(g, ctx, building);
      break;
    case 'park':
      drawPark(g, ctx, building);
      break;
    case 'busStop':
      drawBusStop(g, ctx, building);
      break;
    default:
      drawTerrace(g, ctx, building);
      break;
  }
}

function drawTerrace(g: Graphics, ctx: DrawContext, b: PlacedBuilding): void {
  const { palette: th, layout } = ctx;
  const s = ctx.scale;
  const base = layout.buildingBaseY;
  const top = base - b.height;
  const { x, width: w, height: h } = b;
  const wall = b.wallVariant === 1 ? th.wallAlt : th.wall;
  const doorColors = [th.door, th.accent, th.trim];
  const doorColor = doorColors[b.doorVariant % doorColors.length] ?? th.door;
  const condition = b.condition;
  const grime = (1 - condition) * 0.2;

  // Front garden wall and railings.
  const gardenH = layout.pavementY - base;
  g.rect(x + w * 0.03, base, w * 0.94, Math.max(6, gardenH)).fill({ color: th.brick, alpha: 0.9 });
  g.rect(x + w * 0.03, base, w * 0.94, Math.max(2, 2.4 * s)).fill({ color: th.mortar, alpha: 0.7 });
  for (let rx = x + w * 0.06; rx < x + w * 0.94; rx += 7 * s) {
    g.rect(rx, base - 13 * s, Math.max(1, 1.4 * s), 13 * s).fill({ color: th.ink, alpha: 0.65 });
  }
  g.rect(x + w * 0.06, base - 15 * s, w * 0.88, 2 * s).fill({ color: th.ink, alpha: 0.65 });

  // Body.
  g.rect(x, top, w, h).fill({ color: wall }).stroke({ width: inkWidth(ctx, 3.2), color: th.ink });

  // Brick courses.
  const course = Math.max(6, h * 0.035);
  for (let cy = top + course; cy < base - 2; cy += course) {
    g.rect(x + 1.5 * s, cy, w - 3 * s, Math.max(0.8, 1.1 * s)).fill({
      color: th.mortar,
      alpha: 0.4,
    });
  }

  if (grime > 0.02) g.rect(x, top, w, h).fill({ color: 0x241a12, alpha: grime });

  // Roof.
  const roofH = Math.max(16, h * 0.17);
  g.poly([x - 6 * s, top, x + w / 2, top - roofH, x + w + 6 * s, top])
    .fill({ color: th.roof })
    .stroke({ width: inkWidth(ctx, 3.4), color: th.ink });
  g.moveTo(x + w * 0.18, top - roofH * 0.55)
    .lineTo(x + w * 0.82, top - roofH * 0.55)
    .stroke({ width: 2 * s, color: th.roofDark, alpha: 0.7 });

  // Chimney.
  if (b.hasChimney) {
    const cw = w * 0.13;
    const ch = h * 0.15;
    const cx = x + w * 0.68;
    g.rect(cx, top - roofH - ch * 0.35, cw, ch)
      .fill({ color: th.brick })
      .stroke({ width: inkWidth(ctx, 2.4), color: th.ink });
    g.rect(cx - 2 * s, top - roofH - ch * 0.35, cw + 4 * s, ch * 0.13).fill({
      color: th.roofDark,
    });
    for (let p = 0; p < 2; p += 1) {
      g.rect(cx + cw * 0.18 + p * cw * 0.36, top - roofH - ch * 0.54, cw * 0.18, ch * 0.2).fill({
        color: th.brick,
      });
    }
    if (th.season === 'winter') {
      g.circle(cx + cw * 0.7, top - roofH - ch * 0.9, 5 * s).fill({ color: 0xffffff, alpha: 0.16 });
    }
  }

  // Solar panels (2020s+).
  if (b.hasSolar && th.props.solarPanels) {
    for (let p = 0; p < 2; p += 1) {
      g.poly([
        x + w * (0.2 + p * 0.24),
        top - roofH * 0.28,
        x + w * (0.4 + p * 0.24),
        top - roofH * 0.62,
        x + w * (0.44 + p * 0.24),
        top - roofH * 0.62,
        x + w * (0.24 + p * 0.24),
        top - roofH * 0.28,
      ]).fill({ color: 0x1f3a4a }).stroke({ width: 1.4 * s, color: th.ink });
    }
  }

  // Aerial / satellite dish.
  if (b.hasAerial && th.props.aerials) {
    const ax = x + w * 0.3;
    g.moveTo(ax, top - roofH * 0.3)
      .lineTo(ax, top - roofH * 1.9)
      .stroke({ width: 1.6 * s, color: th.ink });
    for (let k = 0; k < 3; k += 1) {
      g.moveTo(ax - 10 * s, top - roofH * (1.2 + k * 0.22))
        .lineTo(ax + 10 * s, top - roofH * (1.2 + k * 0.22))
        .stroke({ width: 1.2 * s, color: th.ink });
    }
  }
  if (b.hasDish && th.props.satelliteDish) {
    g.ellipse(x + w * 0.2, top + h * 0.16, 11 * s, 8 * s)
      .fill({ color: th.wallAlt })
      .stroke({ width: 1.6 * s, color: th.ink });
  }

  // Windows: two upstairs, one downstairs beside the door.
  const winW = w * 0.25;
  const winH = h * 0.17;
  const upperY = top + h * 0.16;
  const groundY = top + h * 0.58;

  const drawWindow = (
    wx: number,
    wy: number,
    ww: number,
    wh: number,
    fancy: boolean,
  ): void => {
    const curtained = b.neighbour?.curtains === 'closed';
    g.rect(wx, wy, ww, wh).fill({ color: th.windowDark }).stroke({
      width: inkWidth(ctx, 2.4),
      color: th.ink,
    });
    if (curtained) {
      g.rect(wx + 2 * s, wy + 2 * s, ww - 4 * s, wh - 4 * s).fill({ color: th.wallAlt });
      g.rect(wx + ww * 0.47, wy + 2 * s, 1.8 * s, wh - 4 * s).fill({ color: th.mortar, alpha: 0.8 });
    } else {
      g.rect(wx + 2 * s, wy + 2 * s, ww - 4 * s, wh * 0.46).fill({ color: th.window });
      if ((b.seed + Math.round(wx)) % 3 === 0) {
        g.rect(wx + 3 * s, wy + wh * 0.54, ww * 0.4, wh * 0.36).fill({
          color: th.windowLit,
          alpha: 0.85,
        });
      }
    }
    // Glazing bars.
    g.rect(wx + ww / 2 - 0.9 * s, wy, 1.8 * s, wh).fill({ color: th.ink, alpha: 0.8 });
    g.rect(wx, wy + wh / 2 - 0.9 * s, ww, 1.8 * s).fill({ color: th.ink, alpha: 0.8 });
    // Sill.
    g.rect(wx - 3 * s, wy + wh, ww + 6 * s, 4 * s).fill({ color: th.trim }).stroke({
      width: 1.6 * s,
      color: th.ink,
    });
    if (fancy && condition < 0.45) {
      // Boarded over.
      g.rect(wx, wy, ww, wh).fill({ color: th.mortar, alpha: 0.92 }).stroke({
        width: 2 * s,
        color: th.ink,
      });
      g.moveTo(wx, wy + wh).lineTo(wx + ww, wy).stroke({ width: 4 * s, color: th.brick });
      g.moveTo(wx, wy).lineTo(wx + ww, wy + wh).stroke({ width: 4 * s, color: th.brick });
    }
  };

  drawWindow(x + w * 0.12, upperY, winW, winH, false);
  drawWindow(x + w * 0.62, upperY, winW, winH, false);
  drawWindow(x + w * 0.56, groundY, winW * 0.9, winH, true);

  // Door.
  const doorW = w * 0.17;
  const doorH = h * 0.33;
  const dx = x + w * 0.16;
  const dy = base - doorH;
  g.roundRect(dx, dy, doorW, doorH, 2 * s)
    .fill({ color: doorColor })
    .stroke({ width: inkWidth(ctx, 2.6), color: th.ink });
  g.rect(dx + doorW * 0.18, dy + doorH * 0.5, doorW * 0.64, doorH * 0.36).fill({
    color: th.ink,
    alpha: 0.18,
  });
  g.circle(dx + doorW * 0.78, dy + doorH * 0.55, 2.2 * s).fill({ color: th.accent });
  // Fanlight.
  g.circle(dx + doorW / 2, dy - doorW * 0.16, doorW * 0.34).fill({
    color: th.windowLit,
    alpha: 0.7,
  }).stroke({ width: inkWidth(ctx, 2), color: th.ink });
  // Step.
  g.rect(dx - 4 * s, base - 3 * s, doorW + 8 * s, 6 * s).fill({ color: th.kerb }).stroke({
    width: 1.6 * s,
    color: th.ink,
  });

  // Neighbour cue: waving from the doorway.
  if (b.neighbour?.waving && b.neighbour.curtains === 'open') {
    const px = x + w * 0.52;
    const py = base - h * 0.12;
    g.circle(px, py - 22 * s, 6 * s).fill({ color: th.skinColors[0] }).stroke({
      width: 1.6 * s,
      color: th.ink,
    });
    g.rect(px - 7 * s, py - 16 * s, 14 * s, 22 * s).fill({ color: th.coatColors[0] }).stroke({
      width: 1.6 * s,
      color: th.ink,
    });
    g.moveTo(px + 6 * s, py - 14 * s)
      .lineTo(px + 16 * s, py - 30 * s)
      .stroke({ width: 3 * s, color: th.ink });
    g.circle(px + 17 * s, py - 31 * s, 2.6 * s).fill({ color: th.skinColors[0] });
  }

  // House number plate.
  g.rect(dx + doorW * 0.3, dy + doorH * 0.1, doorW * 0.4, doorH * 0.1).fill({
    color: SIGN_INK,
    alpha: 0.9,
  });

  // Condition: weeds, rubbish, broken gate.
  if (condition < 0.55) {
    for (let i = 0; i < 4; i += 1) {
      const wx = x + w * (0.12 + i * 0.2);
      g.moveTo(wx, layout.pavementY)
        .lineTo(wx + 3 * s, layout.pavementY - 10 * s)
        .stroke({ width: 1.6 * s, color: th.foliageDark });
    }
    g.ellipse(x + w * 0.78, layout.pavementY - 6 * s, 9 * s, 6 * s)
      .fill({ color: th.roofDark })
      .stroke({ width: 1.6 * s, color: th.ink });
  }
  if (condition < 0.35) {
    g.rect(x + w * 0.08, base - 12 * s, 2 * s, 12 * s).fill({ color: th.ink, alpha: 0.8 });
    g.moveTo(x + w * 0.08, base - 12 * s)
      .lineTo(x + w * 0.24, base - 4 * s)
      .stroke({ width: 2 * s, color: th.ink });
  }

  // Wealth cues: planters and clean paint.
  if (b.condition > 0.75) {
    g.rect(x + w * 0.38, base - 10 * s, 18 * s, 10 * s).fill({ color: th.awning }).stroke({
      width: 1.6 * s,
      color: th.ink,
    });
    for (let i = 0; i < 3; i += 1) {
      g.circle(x + w * 0.4 + i * 6 * s, base - 12 * s, 3 * s).fill({ color: th.foliage });
    }
  }

  if (th.weather === 'snow') {
    g.poly([x - 6 * s, top, x + w / 2, top - roofH, x + w + 6 * s, top]).fill({
      color: th.snow,
      alpha: 0.55,
    });
    g.rect(x + w * 0.03, base - 2 * s, w * 0.94, 3 * s).fill({ color: th.snow, alpha: 0.7 });
  }
}

function drawShop(g: Graphics, ctx: DrawContext, b: PlacedBuilding): void {
  const { palette: th, layout } = ctx;
  const s = ctx.scale;
  const base = layout.buildingBaseY;
  const top = base - b.height;
  const { x, width: w, height: h } = b;
  const condition = b.condition;

  // Body.
  g.rect(x, top, w, h).fill({ color: th.wallAlt }).stroke({ width: inkWidth(ctx, 3.2), color: th.ink });

  // Parapet roof.
  g.rect(x - 4 * s, top - 10 * s, w + 8 * s, 12 * s)
    .fill({ color: th.roof })
    .stroke({ width: inkWidth(ctx, 2.8), color: th.ink });

  // Upper windows.
  for (let i = 0; i < 3; i += 1) {
    const ww = w * 0.2;
    const wx = x + w * 0.1 + i * w * 0.28;
    g.rect(wx, top + h * 0.12, ww, h * 0.2)
      .fill({ color: th.window })
      .stroke({ width: inkWidth(ctx, 2.2), color: th.ink });
    g.rect(wx + ww / 2 - 0.8 * s, top + h * 0.12, 1.6 * s, h * 0.2).fill({ color: th.ink });
  }

  // Fascia sign with abstract lettering.
  const fasciaY = top + h * 0.42;
  const fasciaH = h * 0.16;
  g.rect(x, fasciaY, w, fasciaH)
    .fill({ color: th.sign })
    .stroke({ width: inkWidth(ctx, 2.6), color: th.ink });
  const letters = 4 + (b.seed % 4);
  const step = w / (letters + 1.6);
  for (let i = 0; i < letters; i += 1) {
    g.roundRect(x + step * (0.8 + i), fasciaY + fasciaH * 0.26, step * 0.55, fasciaH * 0.46, 2 * s).fill({
      color: SIGN_INK,
      alpha: 0.92,
    });
  }

  // Awning.
  const awnY = fasciaY + fasciaH;
  const awnH = h * 0.11;
  if (b.awningVariant !== 2) {
    const stripes = 8;
    const stripeW = w / stripes;
    for (let i = 0; i < stripes; i += 1) {
      g.rect(x + i * stripeW, awnY, stripeW, awnH).fill({
        color: i % 2 === 0 ? th.awning : SIGN_INK,
      });
    }
    g.rect(x, awnY, w, awnH).stroke({ width: inkWidth(ctx, 2.4), color: th.ink });
    for (let i = 0; i < stripes; i += 1) {
      g.poly([
        x + i * stripeW,
        awnY + awnH,
        x + (i + 1) * stripeW,
        awnY + awnH,
        x + (i + 0.5) * stripeW,
        awnY + awnH * 1.5,
      ]).fill({ color: i % 2 === 0 ? th.awning : SIGN_INK });
    }
  }

  // Shop window.
  const glassY = awnY + awnH * (b.awningVariant === 2 ? 0.1 : 0.55);
  const glassH = base - glassY - h * 0.06;
  g.rect(x + w * 0.06, glassY, w * 0.66, glassH)
    .fill({ color: th.window })
    .stroke({ width: inkWidth(ctx, 2.8), color: th.ink });
  // Goods silhouettes.
  for (let i = 0; i < 5; i += 1) {
    const gx = x + w * 0.1 + i * w * 0.12;
    g.rect(gx, glassY + glassH * 0.5, w * 0.05, glassH * 0.36).fill({ color: th.brick, alpha: 0.75 });
    g.circle(gx + w * 0.025, glassY + glassH * 0.44, w * 0.03).fill({ color: th.accent, alpha: 0.8 });
  }
  g.rect(x + w * 0.06, glassY + glassH * 0.72, w * 0.66, glassH * 0.18).fill({
    color: th.wallAlt,
    alpha: 0.8,
  });

  if (condition < 0.4) {
    // Boarded / shuttered.
    g.rect(x + w * 0.06, glassY, w * 0.66, glassH).fill({ color: th.mortar, alpha: 0.92 });
    for (let i = 0; i < 3; i += 1) {
      g.rect(x + w * 0.06, glassY + glassH * (0.2 + i * 0.25), w * 0.66, 4 * s).fill({
        color: th.brick,
      });
    }
    g.moveTo(x + w * 0.12, glassY + glassH * 0.5)
      .lineTo(x + w * 0.34, glassY + glassH * 0.2)
      .stroke({ width: 3 * s, color: th.accent, alpha: 0.8 });
    g.moveTo(x + w * 0.12, glassY + glassH * 0.2)
      .lineTo(x + w * 0.34, glassY + glassH * 0.5)
      .stroke({ width: 3 * s, color: th.accent, alpha: 0.8 });
  }

  // Door.
  g.rect(x + w * 0.78, base - h * 0.3, w * 0.16, h * 0.3)
    .fill({ color: th.door })
    .stroke({ width: inkWidth(ctx, 2.4), color: th.ink });
  g.circle(x + w * 0.88, base - h * 0.15, 2 * s).fill({ color: th.accent });

  // Crates outside.
  for (let i = 0; i < 3; i += 1) {
    const cx = x + w * 0.08 + i * w * 0.07;
    g.rect(cx, base - 12 * s, w * 0.06, 12 * s).fill({ color: th.brick }).stroke({
      width: 1.6 * s,
      color: th.ink,
    });
    g.circle(cx + w * 0.03, base - 14 * s, 3.4 * s).fill({ color: th.foliage });
  }

  if (th.weather === 'snow') {
    g.rect(x, fasciaY + fasciaH, w, 3 * s).fill({ color: th.snow, alpha: 0.8 });
  }
}

function drawSchool(g: Graphics, ctx: DrawContext, b: PlacedBuilding): void {
  const { palette: th, layout } = ctx;
  const s = ctx.scale;
  const base = layout.buildingBaseY;
  const top = base - b.height;
  const { x, width: w, height: h } = b;

  // Playground wall behind the railings.
  g.rect(x + w * 0.02, base, w * 0.96, layout.pavementY - base).fill({ color: th.brick, alpha: 0.85 });

  g.rect(x, top, w, h).fill({ color: th.brick }).stroke({ width: inkWidth(ctx, 3.2), color: th.ink });
  // Brick courses.
  const course = Math.max(6, h * 0.028);
  for (let cy = top + course; cy < base; cy += course) {
    g.rect(x + 1.5 * s, cy, w - 3 * s, Math.max(0.8, 1 * s)).fill({ color: th.mortar, alpha: 0.32 });
  }

  // Stone band + parapet.
  g.rect(x, top, w, h * 0.06).fill({ color: th.wallAlt }).stroke({ width: inkWidth(ctx, 2.4), color: th.ink });
  g.rect(x, top + h * 0.5, w, h * 0.035).fill({ color: th.wallAlt, alpha: 0.9 });

  // Arched windows, three floors.
  const rows = 3;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      if (row === rows - 1 && col === 2) continue; // entrance
      const ww = w * 0.1;
      const wh = h * 0.16;
      const wx = x + w * 0.09 + col * w * 0.18;
      const wy = top + h * 0.14 + row * h * 0.26;
      g.rect(wx, wy + ww * 0.4, ww, wh).fill({ color: th.window }).stroke({
        width: inkWidth(ctx, 2),
        color: th.ink,
      });
      g.circle(wx + ww / 2, wy + ww * 0.4, ww / 2).fill({ color: th.window }).stroke({
        width: inkWidth(ctx, 2),
        color: th.ink,
      });
      g.rect(wx + ww / 2 - 0.8 * s, wy, 1.6 * s, wh + ww * 0.4).fill({ color: th.ink, alpha: 0.75 });
    }
  }

  // Entrance.
  const ex = x + w * 0.44;
  const ew = w * 0.14;
  const eh = h * 0.32;
  g.rect(ex, base - eh, ew, eh).fill({ color: th.door }).stroke({
    width: inkWidth(ctx, 2.6),
    color: th.ink,
  });
  g.poly([
    ex - w * 0.02,
    base - eh,
    ex + ew / 2,
    base - eh - h * 0.06,
    ex + ew + w * 0.02,
    base - eh,
  ]).fill({ color: th.wallAlt }).stroke({ width: inkWidth(ctx, 2.2), color: th.ink });
  // Steps.
  g.rect(ex - 6 * s, base - 4 * s, ew + 12 * s, 8 * s).fill({ color: th.kerb }).stroke({
    width: 1.6 * s,
    color: th.ink,
  });

  // Clock.
  g.circle(x + w * 0.5, top + h * 0.09, h * 0.035)
    .fill({ color: SIGN_INK })
    .stroke({ width: inkWidth(ctx, 2), color: th.ink });
  g.moveTo(x + w * 0.5, top + h * 0.09)
    .lineTo(x + w * 0.5, top + h * 0.065)
    .stroke({ width: 2 * s, color: th.ink });
  g.moveTo(x + w * 0.5, top + h * 0.09)
    .lineTo(x + w * 0.52, top + h * 0.095)
    .stroke({ width: 2 * s, color: th.ink });

  // Name board.
  g.rect(x + w * 0.36, top + h * 0.17, w * 0.28, h * 0.05)
    .fill({ color: th.sign })
    .stroke({ width: inkWidth(ctx, 2), color: th.ink });

  // Railings.
  const railY = layout.pavementY - 18 * s;
  for (let rx = x + w * 0.04; rx < x + w * 0.96; rx += 9 * s) {
    g.rect(rx, railY, Math.max(1, 1.6 * s), 18 * s).fill({ color: th.ink, alpha: 0.7 });
  }
  g.rect(x + w * 0.04, railY, w * 0.92, 2 * s).fill({ color: th.ink, alpha: 0.7 });
}

function drawPark(g: Graphics, ctx: DrawContext, b: PlacedBuilding): void {
  const { palette: th, layout } = ctx;
  const s = ctx.scale;
  const base = layout.buildingBaseY;
  const { x, width: w } = b;

  // Grass.
  g.rect(x, base - 6 * s, w, layout.pavementY - base + 6 * s).fill({ color: th.grass });
  g.rect(x, base - 6 * s, w, 3 * s).fill({ color: th.foliageDark, alpha: 0.5 });

  // Path.
  g.ellipse(x + w * 0.5, layout.pavementY - 2 * s, w * 0.34, 7 * s).fill({
    color: th.kerb,
    alpha: 0.8,
  });

  // Railings.
  const railY = layout.pavementY - 22 * s;
  for (let rx = x + w * 0.03; rx < x + w * 0.97; rx += 8 * s) {
    g.rect(rx, railY, Math.max(1, 1.5 * s), 22 * s).fill({ color: th.ink, alpha: 0.7 });
  }
  g.rect(x + w * 0.03, railY, w * 0.94, 2 * s).fill({ color: th.ink, alpha: 0.7 });
  // Gate posts.
  for (const gx of [x + w * 0.42, x + w * 0.56]) {
    g.rect(gx, railY - 5 * s, 5 * s, 27 * s).fill({ color: th.ink }).stroke({
      width: 1.4 * s,
      color: th.ink,
    });
  }

  // Trees.
  const count = Math.max(1, b.treeCount);
  for (let i = 0; i < count; i += 1) {
    const tx = x + w * (0.18 + (i / Math.max(1, count)) * 0.62 + ((b.seed + i * 97) % 7) * 0.01);
    const size = layout.height * (0.13 + ((b.seed + i * 31) % 5) * 0.012);
    drawTree(g, ctx, tx, base - 4 * s, size, i);
  }

  // Bench.
  const bx = x + w * 0.72;
  const by = base - 8 * s;
  g.rect(bx, by, 34 * s, 4 * s).fill({ color: th.trunk }).stroke({ width: 1.6 * s, color: th.ink });
  g.rect(bx + 2 * s, by - 10 * s, 30 * s, 3 * s).fill({ color: th.trunk }).stroke({
    width: 1.4 * s,
    color: th.ink,
  });
  g.rect(bx + 4 * s, by, 2.4 * s, 8 * s).fill({ color: th.ink });
  g.rect(bx + 28 * s, by, 2.4 * s, 8 * s).fill({ color: th.ink });
}

function drawBusStop(g: Graphics, ctx: DrawContext, b: PlacedBuilding): void {
  const { palette: th, layout } = ctx;
  const s = ctx.scale;
  const base = layout.buildingBaseY;
  const { x, width: w } = b;

  // Shelter.
  const shelterX = x + w * 0.18;
  const shelterW = w * 0.62;
  const shelterH = layout.height * 0.115;
  g.rect(shelterX, base - shelterH, shelterW, shelterH * 0.86).fill({
    color: th.window,
    alpha: 0.45,
  }).stroke({ width: inkWidth(ctx, 2.2), color: th.ink });
  g.rect(shelterX - 4 * s, base - shelterH, shelterW + 8 * s, 5 * s).fill({ color: th.roof }).stroke({
    width: 1.8 * s,
    color: th.ink,
  });
  // Bench inside.
  g.rect(shelterX + 6 * s, base - shelterH * 0.36, shelterW * 0.6, 3.5 * s).fill({ color: th.trunk });

  // Pole and London bus stop flag.
  const px = x + w * 0.1;
  g.rect(px, base - layout.height * 0.16, 3.4 * s, layout.height * 0.16).fill({ color: th.ink });
  const signY = base - layout.height * 0.16;
  g.circle(px + 1.7 * s, signY, 15 * s).fill({ color: 0xc0392b }).stroke({
    width: inkWidth(ctx, 2.2),
    color: th.ink,
  });
  g.rect(px - 11 * s, signY - 3 * s, 25 * s, 6 * s).fill({ color: SIGN_INK });
  // Timetable.
  g.rect(px + 9 * s, signY + 18 * s, 12 * s, 20 * s).fill({ color: SIGN_INK }).stroke({
    width: 1.6 * s,
    color: th.ink,
  });

  // Litter bin.
  g.rect(x + w * 0.86, base - 20 * s, 11 * s, 20 * s).fill({ color: th.trim }).stroke({
    width: 1.6 * s,
    color: th.ink,
  });
}

/* ------------------------------------------------------------------ props */

export function drawTree(
  g: Graphics,
  ctx: DrawContext,
  x: number,
  baseY: number,
  size: number,
  variant: number,
): void {
  const { palette: th } = ctx;
  const s = ctx.scale;
  const trunkW = Math.max(4, size * 0.1);
  const trunkH = size * 0.55;
  g.rect(x - trunkW / 2, baseY - trunkH, trunkW, trunkH)
    .fill({ color: th.trunk })
    .stroke({ width: inkWidth(ctx, 2), color: th.ink });

  if (th.season === 'winter') {
    for (let i = 0; i < 4; i += 1) {
      const dir = i % 2 === 0 ? -1 : 1;
      g.moveTo(x, baseY - trunkH * (0.55 + i * 0.12))
        .lineTo(x + dir * size * (0.22 + i * 0.05), baseY - trunkH * (0.8 + i * 0.1))
        .stroke({ width: 2.2 * s, color: th.trunk });
    }
    return;
  }

  const canopyY = baseY - trunkH - size * 0.16;
  const palettes = [th.foliage, th.foliageDark];
  for (let i = 0; i < 3; i += 1) {
    const cx = x + (i - 1) * size * 0.2;
    const cy = canopyY - (i === 1 ? size * 0.12 : 0);
    const r = size * (i === 1 ? 0.3 : 0.24);
    g.circle(cx, cy, r).fill({ color: palettes[(variant + i) % 2] }).stroke({
      width: inkWidth(ctx, 2.2),
      color: th.ink,
    });
  }

  if (th.season === 'spring' && th.blossom) {
    for (let i = 0; i < 5; i += 1) {
      g.circle(x + (i - 2) * size * 0.12, canopyY - size * 0.16 + (i % 2) * size * 0.1, size * 0.04).fill({
        color: th.blossom,
      });
    }
  }
  if (th.weather === 'snow') {
    g.circle(x, canopyY - size * 0.26, size * 0.16).fill({ color: th.snow, alpha: 0.6 });
  }
}

export function drawLampPost(g: Graphics, ctx: DrawContext, x: number): void {
  const { palette: th, layout } = ctx;
  const s = ctx.scale;
  const base = layout.pavementY + (layout.roadY - layout.pavementY) * 0.4;
  const h = layout.height * 0.19;

  g.rect(x - 2.2 * s, base - h, 4.4 * s, h).fill({ color: th.ink });
  if (th.props.gasLamp) {
    g.poly([
      x - 9 * s,
      base - h,
      x + 9 * s,
      base - h,
      x + 6 * s,
      base - h - 18 * s,
      x - 6 * s,
      base - h - 18 * s,
    ]).fill({ color: th.trim }).stroke({ width: inkWidth(ctx, 2), color: th.ink });
    g.rect(x - 4 * s, base - h - 26 * s, 8 * s, 9 * s).fill({ color: th.windowLit, alpha: 0.85 }).stroke({
      width: 1.6 * s,
      color: th.ink,
    });
  } else {
    const arm = th.props.ledLamps ? 10 * s : 16 * s;
    g.moveTo(x, base - h)
      .lineTo(x + arm, base - h + 2 * s)
      .stroke({ width: 3 * s, color: th.ink });
    g.roundRect(x + arm - 7 * s, base - h + 1 * s, 16 * s, 5 * s)
      .fill({ color: th.props.ledLamps ? th.accent : th.trim })
      .stroke({ width: 1.6 * s, color: th.ink });
  }
}

export function drawPostBox(g: Graphics, ctx: DrawContext, x: number): void {
  const { palette: th, layout } = ctx;
  const s = ctx.scale;
  const base = layout.pavementY + (layout.roadY - layout.pavementY) * 0.5;
  const h = layout.height * 0.07;
  g.roundRect(x - 12 * s, base - h, 24 * s, h, 8 * s)
    .fill({ color: 0xb0332b })
    .stroke({ width: inkWidth(ctx, 2.2), color: th.ink });
  g.rect(x - 8 * s, base - h * 0.72, 16 * s, 3 * s).fill({ color: th.ink, alpha: 0.6 });
}

export function drawCar(
  g: Graphics,
  ctx: DrawContext,
  x: number,
  groundY: number,
  width: number,
  color: number,
  shape: 'rounded' | 'angular' | 'boxy' | 'modern',
  facing: 1 | -1,
): void {
  const { palette: th } = ctx;
  const s = ctx.scale;
  const h = width * 0.42;
  const top = groundY - h;

  const roofH = h * (shape === 'rounded' ? 0.46 : shape === 'modern' ? 0.42 : 0.4);
  const roofW = width * (shape === 'rounded' ? 0.52 : shape === 'modern' ? 0.58 : 0.56);
  const roofX = x + (width - roofW) / 2 - facing * width * 0.02;

  // Wheels.
  for (const wx of [x + width * 0.2, x + width * 0.78]) {
    g.circle(wx, groundY - h * 0.08, h * 0.22).fill({ color: th.ink });
    g.circle(wx, groundY - h * 0.08, h * 0.1).fill({ color: th.kerb });
  }

  // Body.
  if (shape === 'rounded') {
    g.roundRect(x, top + roofH * 0.5, width, h * 0.55, h * 0.24)
      .fill({ color })
      .stroke({ width: inkWidth(ctx, 2.6), color: th.ink });
    g.roundRect(roofX, top, roofW, roofH * 1.1, h * 0.2)
      .fill({ color })
      .stroke({ width: inkWidth(ctx, 2.6), color: th.ink });
  } else {
    g.rect(x, top + roofH * 0.55, width, h * 0.45)
      .fill({ color })
      .stroke({ width: inkWidth(ctx, 2.6), color: th.ink });
    g.poly([
      roofX,
      top + roofH * 0.6,
      roofX + roofW * 0.16,
      top,
      roofX + roofW * 0.84,
      top,
      roofX + roofW,
      top + roofH * 0.6,
    ]).fill({ color }).stroke({ width: inkWidth(ctx, 2.6), color: th.ink });
  }

  // Windows.
  const winY = top + roofH * 0.22;
  g.rect(roofX + roofW * 0.14, winY, roofW * 0.3, roofH * 0.4).fill({ color: th.window }).stroke({
    width: 1.4 * s,
    color: th.ink,
  });
  g.rect(roofX + roofW * 0.56, winY, roofW * 0.3, roofH * 0.4).fill({ color: th.window }).stroke({
    width: 1.4 * s,
    color: th.ink,
  });

  // Lights.
  const lightX = facing > 0 ? x + width - 3 * s : x + 1 * s;
  g.circle(lightX, top + h * 0.62, 2.8 * s).fill({ color: th.windowLit });
  // Bumpers.
  g.rect(x, top + h * 0.82, width, 3 * s).fill({ color: th.ink, alpha: 0.35 });
}

export function drawPedestrian(
  g: Graphics,
  ctx: DrawContext,
  x: number,
  groundY: number,
  height: number,
  phase: number,
  outfit: number,
  skin: number,
  umbrella: boolean,
): void {
  const { palette: th } = ctx;
  const s = ctx.scale;
  const coat = th.coatColors[outfit % th.coatColors.length] ?? th.coatColors[0] ?? th.trim;
  const skinColor = th.skinColors[skin % th.skinColors.length] ?? th.skinColors[0] ?? 0xd9b192;
  const legSwing = Math.sin(phase) * height * 0.14;
  const bodyTop = groundY - height * 0.78;

  // Legs.
  g.moveTo(x, groundY - height * 0.34)
    .lineTo(x + legSwing, groundY)
    .stroke({ width: Math.max(2, height * 0.09), color: th.ink });
  g.moveTo(x, groundY - height * 0.34)
    .lineTo(x - legSwing, groundY)
    .stroke({ width: Math.max(2, height * 0.09), color: th.ink });

  // Coat / dress.
  g.roundRect(x - height * 0.15, bodyTop, height * 0.3, height * 0.46, height * 0.08)
    .fill({ color: coat })
    .stroke({ width: 1.8 * s, color: th.ink });

  // Head and hair.
  const headR = height * 0.11;
  g.circle(x, bodyTop - headR * 0.7, headR).fill({ color: skinColor }).stroke({
    width: 1.6 * s,
    color: th.ink,
  });
  g.circle(x, bodyTop - headR, headR * 0.9).fill({ color: th.ink, alpha: 0.85 });

  if (umbrella) {
    g.moveTo(x, bodyTop).lineTo(x, bodyTop - height * 0.55).stroke({ width: 2 * s, color: th.ink });
    g.poly([
      x - height * 0.3,
      bodyTop - height * 0.5,
      x,
      bodyTop - height * 0.68,
      x + height * 0.3,
      bodyTop - height * 0.5,
    ]).fill({ color: th.ink, alpha: 0.9 });
  }

  // Ground shadow.
  g.ellipse(x, groundY, height * 0.12, height * 0.03).fill({ color: th.ink, alpha: 0.16 });
}

/* ---------------------------------------------------------------- weather */

export interface Flake {
  x: number;
  y: number;
  speed: number;
  drift: number;
  size: number;
}

export function drawWeather(
  g: Graphics,
  ctx: DrawContext,
  flakes: readonly Flake[],
  rainOffset: number,
): void {
  const { palette: th, layout } = ctx;
  if (th.weather === 'rain') {
    const s = ctx.scale;
    for (const flake of flakes) {
      g.moveTo(flake.x, flake.y)
        .lineTo(flake.x - 6 * s, flake.y + 22 * s)
        .stroke({ width: Math.max(1, flake.size * 0.5), color: th.rain, alpha: 0.55 });
    }
    // A couple of puddle ripples.
    for (let i = 0; i < 3; i += 1) {
      const rx = layout.width * (0.2 + i * 0.3);
      const ry = layout.roadY + (layout.height - layout.roadY) * (0.2 + i * 0.1);
      g.ellipse(rx, ry, 26 * s + Math.sin(rainOffset + i) * 5 * s, 4 * s).stroke({
        width: 1.4 * s,
        color: th.rain,
        alpha: 0.5,
      });
    }
    return;
  }
  if (th.weather === 'snow') {
    for (const flake of flakes) {
      g.circle(flake.x, flake.y, flake.size).fill({ color: th.snow, alpha: 0.9 });
    }
  }
}

/* ----------------------------------------------------------------- helpers */

export const LOCATION_LABELS: Readonly<Record<StreetLocationKind, string>> = {
  home: 'Home',
  neighbour: 'Neighbour',
  shop: 'Shop',
  school: 'School',
  bus_stop: 'Bus stop',
  park: 'Park',
};
