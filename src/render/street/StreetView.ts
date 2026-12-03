/**
 * Street view v1 — PixiJS renderer for a `StreetScene` (DESIGN.md §7.2). Bold flat shapes with thick outlines, era
 * palettes, seasons and weather; light ambient motion (clouds, chimney smoke, rain/snow/leaves, the odd passing car)
 * and a gentle parallax that follows the pointer.
 *
 * Cosmetic randomness comes from its own seeded stream — never Math.random(), never the game's streams.
 */
import 'pixi.js/unsafe-eval'; // the page CSP forbids eval; this swaps Pixi's generated code for static paths
import { Application, Container, Graphics } from 'pixi.js';
import { createRng, type RandomStream } from '../../engine/rng';
import {
  GROUND_Y,
  HOUSE_W,
  KERB_Y,
  SCENE_H,
  SCENE_W,
  WALL_TOP,
  type CarSpec,
  type CarStyle,
  type HouseSpec,
  type SkylineSpec,
  type StreetScene,
} from './layout';
import { INK, darken, lighten, mix } from './palette';

const OUT = 3; // outline width in scene units

type G = Graphics;

function box(g: G, x: number, y: number, w: number, h: number, fill: number, line = OUT, alpha = 1): void {
  g.rect(x, y, w, h).fill({ color: fill, alpha });
  if (line > 0) g.stroke({ width: line, color: INK, alignment: 0.5 });
}

function poly(g: G, pts: number[], fill: number, line = OUT, alpha = 1): void {
  g.poly(pts).fill({ color: fill, alpha });
  if (line > 0) g.stroke({ width: line, color: INK, join: 'round' });
}

function circle(g: G, x: number, y: number, r: number, fill: number, line = OUT, alpha = 1): void {
  g.circle(x, y, r).fill({ color: fill, alpha });
  if (line > 0) g.stroke({ width: line, color: INK });
}

// ---------------------------------------------------------------------------------------------------------------------
// Static layers

function drawSky(g: G, scene: StreetScene): void {
  const bands = 14;
  for (let i = 0; i < bands; i++) {
    const y0 = (i / bands) * GROUND_Y;
    g.rect(-200, y0, SCENE_W + 400, GROUND_Y / bands + 1).fill(mix(scene.look.skyTop, scene.look.skyBottom, i / (bands - 1)));
  }
}

function drawSkyline(g: G, scene: StreetScene): void {
  const colour = mix(0x6d7480, scene.look.skyBottom, 0.45);
  const base = WALL_TOP + 20;
  for (const s of scene.skyline) drawLandmark(g, s, base, colour);
}

function drawLandmark(g: G, s: SkylineSpec, base: number, c: number): void {
  const { x, width: w, height: h } = s;
  switch (s.kind) {
    case 'spire':
      g.rect(x - w / 2, base - h * 0.5, w, h * 0.5).fill(c);
      g.poly([x - w / 2, base - h * 0.5, x, base - h, x + w / 2, base - h * 0.5]).fill(c);
      break;
    case 'dome':
      g.rect(x - w / 2, base - h * 0.45, w, h * 0.45).fill(c);
      g.ellipse(x, base - h * 0.45, w * 0.34, h * 0.36).fill(c);
      g.rect(x - 5, base - h * 0.95, 10, h * 0.2).fill(c);
      g.circle(x, base - h * 0.97, 5).fill(c);
      break;
    case 'gasholder':
      g.rect(x - w / 2, base - h, w, h).fill({ color: c, alpha: 0.7 });
      for (let i = 0; i <= 5; i++) g.rect(x - w / 2 + (i * w) / 5 - 2, base - h - 10, 4, h + 10).fill(c);
      break;
    case 'chimney':
      g.rect(x - w / 2, base - h, w, h).fill(c);
      break;
    case 'tower_block':
      g.rect(x - w / 2, base - h, w, h).fill(c);
      for (let y = base - h + 10; y < base - 8; y += 12) g.rect(x - w / 2 + 6, y, w - 12, 3).fill(lighten(c, 0.25));
      break;
    case 'pyramid_tower':
      g.rect(x - w / 2, base - h, w, h).fill(c);
      g.poly([x - w / 2, base - h, x, base - h - 26, x + w / 2, base - h]).fill(c);
      break;
    case 'gherkin':
      g.ellipse(x, base - h / 2, w / 2, h / 2).fill(c);
      break;
    case 'shard':
      g.poly([x - w / 2, base, x - 3, base - h, x + 5, base - h * 0.9, x + w / 2, base]).fill(c);
      break;
    case 'crane':
      g.rect(x - 3, base - h, 6, h).fill(c);
      g.rect(x - w * 0.3, base - h, w, 5).fill(c);
      g.rect(x + w * 0.5, base - h + 5, 2, 40).fill(c);
      break;
    case 'office':
      g.rect(x - w / 2, base - h, w, h).fill(c);
      break;
  }
}

function sashWindow(g: G, x: number, y: number, w: number, h: number, house: HouseSpec, lit: boolean): void {
  const frame = house.upvc ? 0xf6f6f4 : house.trim;
  const glass = lit ? 0xffd88a : 0x3d4b5a;
  box(g, x - 4, y - 4, w + 8, h + 8, darken(house.paint ?? house.brick, 0.15), 0); // reveal
  box(g, x, y, w, h, frame);
  g.rect(x + 4, y + 4, w - 8, h - 8).fill(glass);
  if (!lit) g.poly([x + 6, y + 6, x + w * 0.45, y + 6, x + 6, y + h * 0.4]).fill({ color: 0xffffff, alpha: 0.18 });
  if (house.netCurtains) g.rect(x + 4, y + h / 2, w - 8, h / 2 - 4).fill({ color: 0xf2efe6, alpha: 0.75 });
  if (!house.upvc) {
    g.rect(x, y + h / 2 - 2, w, 4).fill(frame);
    g.rect(x + w / 2 - 1.5, y, 3, h).fill(frame);
  }
  g.rect(x - 6, y + h, w + 12, 6).fill(lighten(house.trim, 0.1)).stroke({ width: 2, color: INK });
  if (house.condition < 0.3) {
    // A cracked pane.
    g.moveTo(x + w * 0.6, y + 6).lineTo(x + w * 0.75, y + h * 0.3).lineTo(x + w * 0.62, y + h * 0.45).stroke({ width: 2, color: 0xe8ecef });
  }
}

function drawHouse(g: G, h: HouseSpec, scene: StreetScene, snow: boolean): void {
  const x = h.x;
  const w = HOUSE_W;
  const wallH = GROUND_Y - WALL_TOP;

  if (h.bombSite) {
    // Rubble, willowherb and a hoarding where a house used to be.
    poly(g, [x, GROUND_Y, x + 20, GROUND_Y - 40, x + 60, GROUND_Y - 55, x + 110, GROUND_Y - 30, x + w, GROUND_Y], 0x7d7268);
    if (scene.params.season === 'summer') for (let i = 0; i < 9; i++) g.circle(x + 18 + i * 14, GROUND_Y - 30 - ((i * 37) % 22), 3).fill(0xb04a8c);
    for (let i = 0; i < 6; i++) box(g, x + i * 25, GROUND_Y - 62, 25, 62, i % 2 ? 0x8a6a42 : 0x7a5c38, 2);
    box(g, x + 18, GROUND_Y - 54, 46, 30, 0xe9e2cc, 2);
    box(g, x + 82, GROUND_Y - 50, 40, 26, 0xc8462e, 2);
    return;
  }

  const wall = h.paint ?? h.brick;
  // Roof and parapet
  poly(g, [x - 2, WALL_TOP - 16, x + 10, WALL_TOP - 46, x + w - 10, WALL_TOP - 46, x + w + 2, WALL_TOP - 16], scene.palette.roof);
  if (snow) g.poly([x + 4, WALL_TOP - 40, x + w - 4, WALL_TOP - 40, x + w - 8, WALL_TOP - 30, x + 8, WALL_TOP - 30]).fill(0xf6f8f9);
  box(g, x, WALL_TOP, w, wallH, wall);
  if (!h.paint) {
    // A few mortar courses for texture.
    for (let i = 0; i < 7; i++) {
      const yy = WALL_TOP + 14 + ((i * 53 + h.index * 17) % (wallH - 30));
      const xx = x + 8 + ((i * 41 + h.index * 29) % (w - 40));
      g.rect(xx, yy, 22, 3).fill({ color: darken(wall, 0.25), alpha: 0.6 });
    }
  }
  box(g, x - 2, WALL_TOP - 16, w + 4, 16, h.paint ? lighten(wall, 0.1) : lighten(scene.palette.trim, 0.05));
  if (snow) g.rect(x - 2, WALL_TOP - 20, w + 4, 6).fill(0xf6f8f9);
  // Stucco ground floor
  if (h.style === 'stucco') {
    box(g, x, GROUND_Y - 112, w, 112, lighten(wall, 0.12));
    for (let yy = GROUND_Y - 100; yy < GROUND_Y; yy += 18) g.rect(x + 2, yy, w - 4, 2).fill({ color: darken(wall, 0.2), alpha: 0.5 });
  }
  // Grime streaks on neglected houses
  if (h.condition < 0.4) {
    for (let i = 0; i < 3; i++) g.rect(x + 20 + i * 45, WALL_TOP + 4, 7, 40 + i * 12).fill({ color: 0x2a2622, alpha: 0.18 });
  }

  // Upper floor: two sash windows
  const lit = h.isPlayer && (scene.params.season === 'winter' || scene.weather === 'fog' || scene.weather === 'rain');
  sashWindow(g, x + 24, WALL_TOP + 26, 40, 62, h, lit);
  sashWindow(g, x + 86, WALL_TOP + 26, 40, 62, h, lit);

  // Ground floor: door and front window
  const doorX = h.doorLeft ? x + 14 : x + w - 50;
  const winX = h.doorLeft ? x + 64 : x + 14;
  const doorCol = h.condition < 0.35 ? mix(h.door, 0x8a8a84, 0.45) : h.door;
  box(g, doorX - 5, GROUND_Y - 100, 46, 100, darken(wall, 0.2), 0);
  g.moveTo(doorX, GROUND_Y - 88).arc(doorX + 18, GROUND_Y - 88, 18, Math.PI, 0).fill(h.upvc ? 0xf6f6f4 : 0x3d4b5a).stroke({ width: 2, color: INK });
  box(g, doorX, GROUND_Y - 88, 36, 88, doorCol);
  if (!h.upvc) {
    g.rect(doorX + 6, GROUND_Y - 80, 10, 30).stroke({ width: 2, color: darken(doorCol, 0.35) });
    g.rect(doorX + 20, GROUND_Y - 80, 10, 30).stroke({ width: 2, color: darken(doorCol, 0.35) });
  } else g.rect(doorX + 8, GROUND_Y - 78, 20, 26).fill(0xbfd3df);
  circle(g, doorX + 28, GROUND_Y - 44, 2.5, 0xd8b84a, 1);
  if (h.style === 'bay') {
    poly(g, [winX - 6, GROUND_Y, winX - 6, GROUND_Y - 96, winX + 10, GROUND_Y - 104, winX + 62, GROUND_Y - 104, winX + 78, GROUND_Y - 96, winX + 78, GROUND_Y], lighten(h.trim, 0.02));
    for (const [wx, ww] of [[winX, 12], [winX + 16, 40], [winX + 60, 12]] as const) g.rect(wx, GROUND_Y - 92, ww, 58).fill(lit ? 0xffd88a : 0x3d4b5a);
    if (h.netCurtains) g.rect(winX + 16, GROUND_Y - 63, 40, 29).fill({ color: 0xf2efe6, alpha: 0.75 });
  } else {
    sashWindow(g, winX + 4, GROUND_Y - 94, 54, 64, h, lit);
  }
  if (h.style === 'stucco') {
    box(g, doorX - 10, GROUND_Y - 108, 8, 108, 0xf4f2ec, 2);
    box(g, doorX + 38, GROUND_Y - 108, 8, 108, 0xf4f2ec, 2);
    box(g, doorX - 14, GROUND_Y - 114, 64, 8, 0xf4f2ec, 2);
    // Railings
    for (let rx = x + 4; rx < x + w - 4; rx += 8) if (rx < doorX - 14 || rx > doorX + 50) g.rect(rx, GROUND_Y - 22, 2, 22).fill(INK);
  }
  box(g, doorX - 4, GROUND_Y - 4, 44, 6, 0xb8b2a6, 2); // front step

  // Chimney stack on the party wall (every other house), with pots and the odd TV aerial
  if (h.index % 2 === 0) {
    box(g, x - 16, WALL_TOP - 82, 32, 40, h.brick);
    for (const px of [-10, 2]) box(g, x + px, WALL_TOP - 94, 8, 12, 0xb5653a, 2);
    if (snow) g.rect(x - 16, WALL_TOP - 86, 32, 5).fill(0xf6f8f9);
  }
  if (h.aerial) {
    const ax = x + (h.index % 2 === 0 ? 6 : w - 20);
    g.rect(ax, WALL_TOP - 120, 2, 76).fill(INK);
    for (let i = 0; i < 4; i++) g.rect(ax - 12 + i * 3, WALL_TOP - 116 + i * 8, 26 - i * 6, 2).fill(INK);
  }
  if (h.dish) {
    g.ellipse(x + (h.doorLeft ? w - 22 : 22), WALL_TOP + 16, 11, 13).fill(0xe8e8e4).stroke({ width: 2, color: INK });
  }
  if (h.alarm) box(g, x + (h.doorLeft ? 72 : 62), WALL_TOP + 6, 16, 12, h.index % 3 ? 0xe0b42c : 0x2c5aa0, 2);
  if (h.basket) {
    circle(g, x + 75, WALL_TOP + 110, 12, 0x4f8a3c, 2);
    for (let i = 0; i < 5; i++) g.circle(x + 66 + i * 4.5, WALL_TOP + 104 + (i % 2) * 6, 2.5).fill(i % 2 ? 0xd84a6a : 0xf2e24a);
  }
  for (let b = 0; b < h.bins; b++) {
    const bx = (h.doorLeft ? x + w - 34 : x + 8) - b * 22;
    box(g, bx, GROUND_Y + 2, 20, 30, b === 0 ? 0x2f3a33 : 0x3a5a8a, 2);
    box(g, bx - 1, GROUND_Y - 2, 22, 5, darken(b === 0 ? 0x2f3a33 : 0x3a5a8a, 0.2), 2);
  }
  if (h.forSale) {
    g.rect(x + w - 30, WALL_TOP + 100, 3, 40).fill(INK);
    box(g, x + w - 52, WALL_TOP + 92, 46, 26, 0xf4f2ec, 2);
    g.rect(x + w - 50, WALL_TOP + 94, 42, 7).fill(0xc8462e);
  }
  if (h.scaffold) {
    for (let sx = x + 4; sx <= x + w; sx += 36) g.rect(sx, WALL_TOP - 20, 3, wallH + 20).fill(0x8a8f94);
    for (let sy = WALL_TOP; sy < GROUND_Y; sy += 46) g.rect(x, sy, w, 3).fill(0x8a8f94);
  }
  if (h.bike) {
    const bx = h.doorLeft ? x + 108 : x + 34;
    g.circle(bx, GROUND_Y + 18, 10).stroke({ width: 2.5, color: INK });
    g.circle(bx + 30, GROUND_Y + 18, 10).stroke({ width: 2.5, color: INK });
    g.poly([bx, GROUND_Y + 18, bx + 12, GROUND_Y + 2, bx + 26, GROUND_Y + 2, bx + 30, GROUND_Y + 18]).stroke({ width: 2.5, color: 0x2a6a8a });
  }
  if (h.isPlayer) g.rect(doorX - 2, GROUND_Y + 3, 40, 4).fill(0xc9a24a); // the doormat: home
}

function drawTree(g: G, x: number, size: number, scene: StreetScene): void {
  const trunk = 0x5a4a3a;
  const top = GROUND_Y - 150 * size;
  poly(g, [x - 6, KERB_Y - 6, x - 4, top + 40, x + 4, top + 40, x + 6, KERB_Y - 6], trunk);
  const foliage = scene.look.foliage;
  if (!foliage) {
    // Bare plane: a few branches.
    for (const [dx, dy] of [[-40, -30], [34, -40], [-20, -70], [22, -76], [0, -90]] as const) {
      g.moveTo(x, top + 50).lineTo(x + dx * size, top + 50 + dy * size * 0.6).stroke({ width: 4, color: trunk, cap: 'round' });
    }
    if (scene.look.ground) g.circle(x, top + 34, 10).fill(0xf6f8f9);
    return;
  }
  const blobs: [number, number, number][] = [[-30, 30, 34], [28, 26, 36], [0, 0, 42], [-12, 46, 30], [20, 52, 28]];
  blobs.forEach(([dx, dy, r], i) => circle(g, x + dx * size, top + dy * size, r * size, foliage[i % foliage.length]!, 3));
  if (scene.look.blossom) for (let i = 0; i < 16; i++) g.circle(x - 40 * size + ((i * 37) % 80) * size, top - 20 * size + ((i * 53) % 80) * size, 3).fill(0xf2b8c8);
}

function drawLamp(g: G, x: number, scene: StreetScene): void {
  switch (scene.palette.lamp) {
    case 'gas':
      box(g, x - 3, KERB_Y - 150, 6, 146, 0x2a2c2e, 2);
      box(g, x - 14, KERB_Y - 166, 28, 6, 0x2a2c2e, 2);
      poly(g, [x - 10, KERB_Y - 160, x + 10, KERB_Y - 160, x + 8, KERB_Y - 186, x - 8, KERB_Y - 186], 0xf2e2a8, 2);
      poly(g, [x - 10, KERB_Y - 186, x + 10, KERB_Y - 186, x, KERB_Y - 198], 0x2a2c2e, 2);
      break;
    case 'concrete':
      box(g, x - 5, KERB_Y - 200, 10, 196, 0xb8b6b0, 2);
      g.moveTo(x, KERB_Y - 200).quadraticCurveTo(x, KERB_Y - 222, x + 26, KERB_Y - 222).stroke({ width: 7, color: 0xb8b6b0 });
      box(g, x + 22, KERB_Y - 228, 30, 10, 0x8a8a86, 2);
      break;
    case 'led':
      box(g, x - 3, KERB_Y - 200, 6, 196, 0x5d6268, 2);
      box(g, x - 3, KERB_Y - 204, 34, 6, 0x5d6268, 2);
      break;
  }
}

function drawCar(g: G, c: CarSpec, y: number): void {
  const body = c.colour;
  const L = 124;
  const x = c.x - L / 2;
  const glass = 0x3d4b5a;
  const shapes: Record<CarStyle, () => void> = {
    postwar: () => {
      poly(g, [x + 6, y - 20, x + 30, y - 46, x + 78, y - 46, x + 98, y - 22, x + L - 4, y - 18, x + L - 4, y - 4, x + 4, y - 4], body);
      poly(g, [x + 36, y - 40, x + 54, y - 40, x + 54, y - 24, x + 26, y - 24], glass, 2);
      poly(g, [x + 60, y - 40, x + 76, y - 40, x + 90, y - 24, x + 60, y - 24], glass, 2);
      g.ellipse(x + 26, y - 12, 22, 14).fill(darken(body, 0.15)).stroke({ width: 2, color: INK });
      g.ellipse(x + L - 28, y - 12, 22, 14).fill(darken(body, 0.15)).stroke({ width: 2, color: INK });
    },
    sixties: () => {
      g.roundRect(x + 14, y - 40, 96, 38, 12).fill(body).stroke({ width: OUT, color: INK });
      g.roundRect(x + 26, y - 56, 66, 22, 8).fill(lighten(body, 0.6)).stroke({ width: OUT, color: INK });
      box(g, x + 32, y - 52, 24, 14, glass, 2);
      box(g, x + 60, y - 52, 24, 14, glass, 2);
    },
    seventies: () => {
      poly(g, [x, y - 30, x + 30, y - 32, x + 46, y - 52, x + 92, y - 52, x + 108, y - 32, x + L, y - 28, x + L, y - 6, x, y - 6], body);
      poly(g, [x + 50, y - 48, x + 68, y - 48, x + 68, y - 34, x + 38, y - 34], glass, 2);
      poly(g, [x + 72, y - 48, x + 90, y - 48, x + 102, y - 34, x + 72, y - 34], glass, 2);
      box(g, x - 2, y - 12, 14, 6, 0xd8d8d4, 2);
      box(g, x + L - 12, y - 12, 14, 6, 0xd8d8d4, 2);
    },
    eighties: () => {
      poly(g, [x + 4, y - 30, x + 30, y - 32, x + 40, y - 56, x + 100, y - 56, x + L - 6, y - 30, x + L - 4, y - 6, x + 4, y - 6], body);
      box(g, x + 44, y - 52, 26, 18, glass, 2);
      box(g, x + 74, y - 52, 24, 18, glass, 2);
      g.rect(x + 4, y - 18, L - 8, 4).fill(0x2a2a2a);
    },
    nineties: () => {
      g.roundRect(x + 4, y - 36, L - 8, 32, 14).fill(body).stroke({ width: OUT, color: INK });
      g.roundRect(x + 30, y - 58, 66, 28, 14).fill(body).stroke({ width: OUT, color: INK });
      box(g, x + 38, y - 52, 24, 16, glass, 2);
      box(g, x + 66, y - 52, 22, 16, glass, 2);
    },
    modern: () => {
      g.roundRect(x + 2, y - 44, L - 4, 40, 10).fill(body).stroke({ width: OUT, color: INK });
      g.roundRect(x + 22, y - 68, 80, 30, 10).fill(body).stroke({ width: OUT, color: INK });
      box(g, x + 30, y - 62, 30, 18, glass, 2);
      box(g, x + 64, y - 62, 30, 18, glass, 2);
    },
  };
  shapes[c.style]();
  for (const wx of [x + 26, x + L - 28]) {
    circle(g, wx, y - 4, 12, 0x1d1d1f, 2);
    g.circle(wx, y - 4, 5).fill(0xb8bcc0);
  }
}

function drawStreetFurniture(g: G, scene: StreetScene): void {
  // Pavement, kerb and road
  box(g, -200, GROUND_Y, SCENE_W + 400, KERB_Y - GROUND_Y, scene.look.ground ?? scene.palette.pavement, 0);
  for (let x = -200; x < SCENE_W + 200; x += 48) g.rect(x, GROUND_Y, 2, KERB_Y - GROUND_Y).fill({ color: INK, alpha: 0.18 });
  box(g, -200, KERB_Y, SCENE_W + 400, 8, 0xc8c4ba, 0);
  g.rect(-200, KERB_Y, SCENE_W + 400, 2).fill(INK);
  box(g, -200, KERB_Y + 8, SCENE_W + 400, SCENE_H - KERB_Y, scene.look.ground ? mix(scene.palette.road, 0xe8eaec, 0.5) : scene.palette.road, 0);
  if (scene.params.year >= 1960) for (const yy of [KERB_Y + 12, KERB_Y + 18]) g.rect(-200, yy, SCENE_W + 400, 3).fill(0xd8b62c);
  if (scene.postBox) {
    const x = scene.postBox;
    box(g, x - 13, GROUND_Y - 66, 26, 66, 0xc8281e);
    g.ellipse(x, GROUND_Y - 66, 15, 8).fill(0xc8281e).stroke({ width: OUT, color: INK });
    g.rect(x - 8, GROUND_Y - 50, 16, 3).fill(INK);
  }
  if (scene.phoneBox) {
    const x = scene.phoneBox;
    box(g, x - 20, GROUND_Y - 124, 40, 124, 0xc8281e);
    g.moveTo(x - 20, GROUND_Y - 124).arc(x, GROUND_Y - 124, 20, Math.PI, 0).fill(0xc8281e).stroke({ width: OUT, color: INK });
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) g.rect(x - 14 + c * 15, GROUND_Y - 108 + r * 18, 12, 14).fill(0x3d4b5a);
    box(g, x - 16, GROUND_Y - 120, 32, 8, 0xf4f2ec, 2);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The view

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export class StreetView {
  private readonly app = new Application();
  private readonly world = new Container();
  private readonly far = new Container();
  private readonly near = new Container();
  private readonly sky = new Graphics();
  private readonly clouds = new Graphics();
  private readonly skyline = new Graphics();
  private readonly street = new Graphics();
  private readonly fx = new Graphics();
  private readonly mover = new Graphics();
  private readonly fog = new Graphics();
  private scene: StreetScene | undefined;
  private rng: RandomStream = createRng('street', 'fx');
  private particles: Particle[] = [];
  private cloudX = 0;
  private time = 0;
  private car: { x: number; dir: 1 | -1; spec: CarSpec } | undefined;
  private parallax = 0;
  private parallaxTarget = 0;
  private hostW = 0;
  private hostH = 0;
  private destroyed = false;
  private ready = false;
  private drawnKey = '';

  private constructor(private readonly host: HTMLElement) {}

  /** Create and attach a view. Resolves once PixiJS has initialised. */
  static async create(host: HTMLElement): Promise<StreetView> {
    const view = new StreetView(host);
    await view.app.init({
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
      autoDensity: true,
      resizeTo: host,
      preference: 'webgl',
    });
    if (view.destroyed) {
      view.app.destroy(true, { children: true });
      return view;
    }
    view.ready = true;
    host.appendChild(view.app.canvas);
    view.app.canvas.style.display = 'block';
    view.far.addChild(view.sky, view.clouds, view.skyline);
    view.near.addChild(view.street, view.mover, view.fx);
    view.world.addChild(view.far, view.near, view.fog);
    view.app.stage.addChild(view.world);
    view.app.ticker.add((t) => view.tick(t.deltaMS));
    host.addEventListener('pointermove', view.onPointer);
    host.addEventListener('pointerleave', view.onLeave);
    if (view.scene) view.show(view.scene);
    return view;
  }

  private onPointer = (e: PointerEvent): void => {
    const r = this.host.getBoundingClientRect();
    this.parallaxTarget = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
  };

  private onLeave = (): void => {
    this.parallaxTarget = 0;
  };

  /** Show a scene. Cheap to call on every game refresh: redraws only when the scene's inputs changed. */
  show(scene: StreetScene): void {
    this.scene = scene;
    if (!this.ready) return;
    const p = scene.params;
    const key = `${p.seed}|${p.neighbourhood}|${p.socialClass}|${p.year}|${p.season}|${p.wealth}`;
    if (key === this.drawnKey) return;
    this.drawnKey = key;
    this.rng = createRng(p.seed, `fx:${p.year}:${p.season}`);
    this.sky.clear();
    drawSky(this.sky, scene);
    this.skyline.clear();
    drawSkyline(this.skyline, scene);
    this.street.clear();
    const snow = !!scene.look.ground;
    for (const h of scene.houses) drawHouse(this.street, h, scene, snow);
    drawStreetFurniture(this.street, scene);
    for (const t of scene.trees) drawTree(this.street, t.x, t.size, scene);
    for (const c of scene.cars) drawCar(this.street, c, KERB_Y + 44);
    for (const l of scene.lamps) drawLamp(this.street, l, scene);
    if (snow) for (const c of scene.cars) this.street.roundRect(c.x - 40, KERB_Y - 18 - (c.style === 'modern' ? 30 : 16), 80, 8, 4).fill(0xf6f8f9);
    this.fog.clear();
    if (scene.weather === 'fog') this.fog.rect(-400, 0, SCENE_W + 800, SCENE_H).fill({ color: scene.look.skyBottom, alpha: 0.42 });
    this.particles = [];
    this.car = undefined;
    this.layout();
  }

  private layout(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w === this.hostW && h === this.hostH) return;
    this.hostW = w;
    this.hostH = h;
    const scale = Math.max(w / SCENE_W, h / SCENE_H);
    this.world.scale.set(scale);
    this.world.y = h - SCENE_H * scale;
  }

  private tick(dtMs: number): void {
    const scene = this.scene;
    if (!scene || this.destroyed) return;
    this.layout();
    const dt = Math.min(100, dtMs) / 1000;
    this.time += dt;

    // Parallax: far layers drift less than near ones; the visible window is centred on the player's house.
    this.parallax += (this.parallaxTarget - this.parallax) * Math.min(1, dt * 3);
    const scale = this.world.scale.x;
    const visibleW = this.hostW / scale;
    const home = scene.houses[scene.playerIndex]!.x + HOUSE_W / 2;
    const slack = Math.max(0, (SCENE_W - visibleW) / 2);
    const centre = Math.max(visibleW / 2, Math.min(SCENE_W - visibleW / 2, home));
    const pan = centre - visibleW / 2 + this.parallax * slack * 0.6;
    this.near.x = -pan;
    this.far.x = -pan * 0.6;
    this.fog.x = -pan;

    // Clouds
    this.cloudX = (this.cloudX + dt * (scene.weather === 'rain' ? 14 : 6)) % (SCENE_W + 400);
    this.clouds.clear();
    const cloudCol = scene.weather === 'clear' ? 0xffffff : mix(0xd4d8dc, scene.look.skyTop, 0.3);
    const n = scene.weather === 'clear' ? 3 : 6;
    for (let i = 0; i < n; i++) {
      const cx = ((i * 337 + this.cloudX) % (SCENE_W + 400)) - 200;
      const cy = 30 + ((i * 47) % 60);
      for (const [dx, dy, r] of [[0, 0, 26], [24, -10, 30], [52, 0, 24], [26, 8, 22]] as const) this.clouds.circle(cx + dx, cy + dy, r).fill({ color: cloudCol, alpha: 0.85 });
    }

    // Weather particles, chimney smoke
    const fx = this.fx;
    fx.clear();
    const want = scene.weather === 'rain' ? 140 : scene.weather === 'snow' ? 110 : scene.params.season === 'autumn' ? 14 : 0;
    while (this.particles.length < want) {
      this.particles.push({ x: this.rng.next() * SCENE_W, y: this.rng.next() * SCENE_H - SCENE_H, vx: 0, vy: 0, r: 1 + this.rng.next() * 2 });
    }
    if (this.particles.length > want) this.particles.length = want;
    for (const p of this.particles) {
      if (scene.weather === 'rain') {
        p.y += dt * 520;
        p.x -= dt * 60;
        fx.moveTo(p.x, p.y).lineTo(p.x - 3, p.y + 12).stroke({ width: 1.5, color: 0xdfe8ef, alpha: 0.7 });
      } else if (scene.weather === 'snow') {
        p.y += dt * (30 + p.r * 14);
        p.x += Math.sin(this.time * 1.5 + p.r * 9) * dt * 18;
        fx.circle(p.x, p.y, p.r + 0.8).fill({ color: 0xffffff, alpha: 0.9 });
      } else {
        p.y += dt * 40;
        p.x += Math.sin(this.time * 2 + p.r * 7) * dt * 40 - dt * 15;
        fx.rect(p.x, p.y, 5, 3).fill(scene.look.foliage?.[Math.floor(p.r) % 3] ?? 0xc8762c);
      }
      if (p.y > SCENE_H) {
        p.y = -10;
        p.x = this.rng.next() * SCENE_W;
      }
    }
    for (const h of scene.houses) {
      if (!h.smoke || h.index % 2 !== 0) continue;
      for (let k = 0; k < 4; k++) {
        const age = (this.time * 0.35 + k / 4 + h.index * 0.13) % 1;
        fx.circle(h.x - 4 + age * 30, WALL_TOP - 96 - age * 70, 6 + age * 12).fill({ color: 0x8a8a88, alpha: 0.45 * (1 - age) });
      }
    }

    // The odd passing car, on the far side of the road
    this.mover.clear();
    if (!this.car && this.rng.chance(scene.traffic * dt)) {
      const dir: 1 | -1 = this.rng.chance(0.5) ? 1 : -1;
      this.car = { x: dir === 1 ? -150 : SCENE_W + 150, dir, spec: { x: 0, colour: this.rng.pick(scene.palette.carBodies), style: scene.carStyle, flip: dir === -1 } };
    }
    if (this.car) {
      this.car.x += this.car.dir * dt * 260;
      drawCar(this.mover, { ...this.car.spec, x: this.car.x }, SCENE_H - 4);
      if (this.car.x < -200 || this.car.x > SCENE_W + 200) this.car = undefined;
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.host.removeEventListener('pointermove', this.onPointer);
    this.host.removeEventListener('pointerleave', this.onLeave);
    if (this.ready) this.app.destroy(true, { children: true });
  }
}
