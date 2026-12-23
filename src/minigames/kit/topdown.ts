/**
 * Kit top-down — the same people seen from above, plus walls, doors, light cones, line of sight
 * and collision. Pure geometry and canvas drawing; no DOM, no clock, no randomness.
 */
import { defaultLook, type PersonLook } from './people';
import { shadeColor, withAlpha, type KitPalette } from './palette';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export type WallKind = 'wall' | 'counter' | 'shelf' | 'door' | 'low' | 'glass';

export interface Wall {
  readonly id?: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly kind?: WallKind;
  /** Doors: 0 closed … 1 open. Ignored for other kinds. */
  readonly open?: number;
  /** Doors: true when the door sits in a horizontal wall (leaf swings up/down). */
  readonly horizontal?: boolean;
}

export interface TopdownPalette {
  readonly floor: string;
  readonly floorAlt: string;
  readonly wall: string;
  readonly wallTop: string;
  readonly wallEdge: string;
  readonly counter: string;
  readonly shelf: string;
  readonly door: string;
  readonly glass: string;
  readonly shadow: string;
}

export function topdownPalette(palette: KitPalette): TopdownPalette {
  return {
    floor: palette.ground,
    floorAlt: palette.groundAlt,
    wall: palette.wall,
    wallTop: palette.wallDark,
    wallEdge: palette.outline,
    counter: palette.wallTrim,
    shelf: palette.accentAlt,
    door: palette.warm,
    glass: withAlpha(palette.cool, 0.45),
    shadow: 'rgba(0,0,0,0.28)',
  };
}

export interface TopdownPersonOptions {
  x: number;
  y: number;
  /** Facing in radians; 0 = right (east), Math.PI/2 = down. */
  facing?: number;
  moving?: boolean;
  /** Walk cycle 0..1. */
  phase?: number;
  look?: PersonLook;
  /** Body radius in pixels; default 15. */
  radius?: number;
  alpha?: number;
  /** Draw a small alert ring and mark (e.g. guard who noticed something). */
  alert?: 'none' | 'curious' | 'sure';
  year?: number;
  lookSeed?: number;
}

/** Draw one person from above: shoulders, swinging arms, head and hair, feet peeking out. */
export function drawTopdownPerson(ctx: CanvasRenderingContext2D, person: TopdownPersonOptions): void {
  const look = person.look ?? defaultLook(person.lookSeed ?? 1, { year: person.year ?? 1960 });
  const R = Math.max(6, person.radius ?? 15);
  const facing = person.facing ?? 0;
  const phase = person.phase ?? 0;
  const moving = person.moving !== false && person.moving !== undefined ? person.moving : (person.phase ?? 0) !== 0;
  const swing = moving ? Math.sin(phase * Math.PI * 2) * R * 0.36 : 0;
  const alpha = person.alpha ?? 1;
  const hair = look.hairColor;

  ctx.save();
  if (alpha < 1) ctx.globalAlpha = Math.max(0, alpha);
  ctx.translate(person.x, person.y);

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(R * 0.12, R * 0.16, R * 0.98, R * 0.86, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(facing);

  // feet (small ovals swinging along the facing axis)
  ctx.fillStyle = shadeColor(look.shoes, 0.95);
  ctx.beginPath();
  ctx.ellipse(swing, -R * 0.42, R * 0.26, R * 0.19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-swing, R * 0.42, R * 0.26, R * 0.19, 0, 0, Math.PI * 2);
  ctx.fill();

  // shoulders / torso (wide across the body, narrow front-back)
  ctx.fillStyle = look.top;
  ctx.beginPath();
  ctx.ellipse(-R * 0.05, 0, R * 0.7, R * 1.02, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = shadeColor(look.top, 0.62);
  ctx.lineWidth = Math.max(1, R * 0.07);
  ctx.stroke();

  // arms
  const armSkin = look.outfit === 'sport' || look.outfit === 'glam' ? look.skin : look.top;
  ctx.fillStyle = armSkin;
  ctx.beginPath();
  ctx.arc(-swing * 0.8 + R * 0.05, -R * 1.02, R * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(swing * 0.8 + R * 0.05, R * 1.02, R * 0.24, 0, Math.PI * 2);
  ctx.fill();
  if (armSkin === look.top) {
    ctx.fillStyle = look.skin;
    ctx.beginPath();
    ctx.arc(swing * 0.8 + R * 0.14, -R * 1.06, R * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-swing * 0.8 + R * 0.14, R * 1.06, R * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }

  // head
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.arc(R * 0.1, 0, R * 0.58, 0, Math.PI * 2);
  ctx.fill();

  // hair: covers the back and sides of the head, leaving the face peeking forward
  ctx.fillStyle = hair;
  if (look.hairStyle === 'bald') {
    ctx.beginPath();
    ctx.arc(R * 0.1, -R * 0.3, R * 0.2, 0, Math.PI * 2);
    ctx.arc(R * 0.1, R * 0.3, R * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (look.hairStyle === 'afro' || look.hairStyle === 'curly') {
    ctx.beginPath();
    ctx.arc(R * 0.02, 0, R * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = look.skin;
    ctx.beginPath();
    ctx.arc(R * 0.52, 0, R * 0.34, 0, Math.PI * 2);
    ctx.fill();
  } else if (look.hairStyle === 'long' || look.hairStyle === 'ponytail') {
    ctx.beginPath();
    ctx.ellipse(-R * 0.56, 0, R * 0.42, R * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(R * 0.02, 0, R * 0.62, Math.PI * 0.5, Math.PI * 1.5);
    ctx.closePath();
    ctx.fill();
  } else if (look.hairStyle === 'hat' || look.hairStyle === 'cap') {
    ctx.fillStyle = look.hairStyle === 'cap' ? look.accent : shadeColor(hair, 0.78);
    ctx.beginPath();
    ctx.arc(R * 0.06, 0, R * 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(R * 0.62, 0, R * 0.42, R * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // short, bun, mohawk: hair over the top/back half, face visible in front
    ctx.beginPath();
    ctx.arc(R * 0.06, 0, R * 0.6, Math.PI * 0.55, Math.PI * 1.45);
    ctx.closePath();
    ctx.fill();
    if (look.hairStyle === 'bun' || look.hairStyle === 'mohawk') {
      ctx.beginPath();
      ctx.arc(-R * 0.5, 0, R * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // nose tick (shows facing even with hair covered)
  ctx.fillStyle = shadeColor(look.skin, 0.82);
  ctx.beginPath();
  ctx.arc(R * 0.66, 0, R * 0.09, 0, Math.PI * 2);
  ctx.fill();

  // alert ring
  if (person.alert && person.alert !== 'none') {
    ctx.strokeStyle = person.alert === 'sure' ? '#e0482f' : '#e8b13c';
    ctx.lineWidth = Math.max(2, R * 0.14);
    ctx.setLineDash(person.alert === 'curious' ? [R * 0.35, R * 0.3] : []);
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ floors and walls */

/** Draw a tiled floor inside the rectangle (checker two-tone, subtle seams). */
export function drawTopdownFloor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: TopdownPalette,
  tile = 64,
): void {
  ctx.save();
  ctx.fillStyle = palette.floor;
  ctx.fillRect(x, y, w, h);
  const t = Math.max(16, tile);
  ctx.fillStyle = palette.floorAlt;
  for (let row = 0; row * t < h; row++) {
    for (let col = 0; col * t < w; col++) {
      if ((row + col) % 2 === 1) {
        const tx = x + col * t;
        const ty = y + row * t;
        ctx.fillRect(tx, ty, Math.min(t, x + w - tx), Math.min(t, y + h - ty));
      }
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let col = 0; col * t <= w; col++) {
    ctx.moveTo(x + col * t, y);
    ctx.lineTo(x + col * t, y + h);
  }
  for (let row = 0; row * t <= h; row++) {
    ctx.moveTo(x, y + row * t);
    ctx.lineTo(x + w, y + row * t);
  }
  ctx.stroke();
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** Draw one door leaf and its swing arc (door gap is left as floor). */
export function drawDoor(ctx: CanvasRenderingContext2D, door: Wall, palette?: TopdownPalette): void {
  const open = Math.max(0, Math.min(1, door.open ?? 0));
  const horizontal = door.horizontal ?? door.w >= door.h;
  const color = palette?.door ?? '#c9a35e';
  const leaf = horizontal ? door.w : door.h;
  const hingeX = horizontal ? door.x : door.x + (open > 0.5 ? door.w : 0);
  const hingeY = horizontal ? door.y + (open > 0.5 ? door.h : 0) : door.y;
  const closedAngle = horizontal ? 0 : Math.PI / 2;
  const swing = (horizontal ? 1 : -1) * open * (Math.PI / 2);
  const angle = closedAngle + swing;
  ctx.save();
  // frame posts
  ctx.fillStyle = shadeColor(color, 0.65);
  if (horizontal) {
    ctx.fillRect(door.x - 4, door.y, 6, door.h);
    ctx.fillRect(door.x + door.w - 2, door.y, 6, door.h);
  } else {
    ctx.fillRect(door.x, door.y - 4, door.w, 6);
    ctx.fillRect(door.x, door.y + door.h - 2, door.w, 6);
  }
  // leaf
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(4, Math.min(door.w, door.h) * 0.28);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hingeX, hingeY);
  ctx.lineTo(hingeX + Math.cos(angle) * leaf, hingeY + Math.sin(angle) * leaf);
  ctx.stroke();
  // swing arc
  ctx.strokeStyle = withAlpha(color, 0.35);
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(hingeX, hingeY, leaf * 0.92, Math.min(closedAngle, angle), Math.max(closedAngle, angle));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** Draw every wall, counter, shelf, low barrier, glass pane and door. */
export function drawWalls(ctx: CanvasRenderingContext2D, walls: readonly Wall[], palette?: TopdownPalette): void {
  const pal = palette ?? {
    floor: '#8d8672',
    floorAlt: '#7b7563',
    wall: '#9a7a58',
    wallTop: '#6e5338',
    wallEdge: '#2a2117',
    counter: '#c8b38e',
    shelf: '#d9a441',
    door: '#c9a35e',
    glass: 'rgba(95,127,140,0.45)',
    shadow: 'rgba(0,0,0,0.28)',
  };
  ctx.save();
  for (const wall of walls) {
    const kind = wall.kind ?? 'wall';
    if (kind === 'door') {
      drawDoor(ctx, wall, pal);
      continue;
    }
    const x = wall.x;
    const y = wall.y;
    const w = Math.max(0, wall.w);
    const h = Math.max(0, wall.h);
    if (w <= 0 || h <= 0) continue;
    // drop shadow
    ctx.fillStyle = pal.shadow;
    ctx.fillRect(x + 4, y + 5, w, h);
    if (kind === 'glass') {
      ctx.fillStyle = pal.glass;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      continue;
    }
    let fill = pal.wall;
    let top = pal.wallTop;
    if (kind === 'counter') {
      fill = pal.counter;
      top = shadeColor(pal.counter, 0.72);
    } else if (kind === 'shelf') {
      fill = pal.shelf;
      top = shadeColor(pal.shelf, 0.68);
    } else if (kind === 'low') {
      fill = pal.wall;
      top = pal.wallTop;
    }
    const alpha = kind === 'low' ? 0.72 : 1;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = top;
    ctx.fillRect(x, y, w, h);
    // top face inset (2.5D look)
    const inset = Math.min(7, w * 0.2, h * 0.2);
    ctx.fillStyle = fill;
    ctx.fillRect(x + inset, y + inset, Math.max(0, w - inset * 2), Math.max(0, h - inset * 2));
    ctx.strokeStyle = pal.wallEdge;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    if (kind === 'counter') {
      ctx.strokeStyle = shadeColor(pal.counter, 0.55);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 6, y + h * 0.5);
      ctx.lineTo(x + w - 6, y + h * 0.5);
      ctx.stroke();
    }
    if (kind === 'shelf') {
      ctx.fillStyle = shadeColor(pal.shelf, 0.72);
      const count = Math.max(1, Math.floor(w / 22));
      for (let i = 0; i < count; i++) {
        const bx = x + inset + ((w - inset * 2) / count) * (i + 0.5);
        ctx.fillRect(bx - 4, y + inset + 2, 8, Math.max(4, h - inset * 2 - 4));
      }
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ light cones */

export interface LightCone {
  readonly x: number;
  readonly y: number;
  /** Direction the light points, radians (0 = right). */
  readonly facing: number;
  /** Full spread angle in radians (e.g. Math.PI/3 for 60°). */
  readonly spread: number;
  /** Distance the light reaches in world units. */
  readonly range: number;
  readonly color?: string;
  readonly alpha?: number;
}

/** True when a point lies inside the cone (ignores walls). */
export function inLightCone(px: number, py: number, cone: LightCone): boolean {
  const dx = px - cone.x;
  const dy = py - cone.y;
  const dist = Math.hypot(dx, dy);
  if (dist > cone.range) return false;
  if (dist < 1e-6) return true;
  let delta = Math.atan2(dy, dx) - cone.facing;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return Math.abs(delta) <= cone.spread / 2;
}

/** Polygon points for a cone wedge (used for drawing and tests). */
export function conePolygon(cone: LightCone, segments = 10): Vec2[] {
  const pts: Vec2[] = [{ x: cone.x, y: cone.y }];
  const start = cone.facing - cone.spread / 2;
  for (let i = 0; i <= segments; i++) {
    const a = start + (cone.spread * i) / segments;
    pts.push({ x: cone.x + Math.cos(a) * cone.range, y: cone.y + Math.sin(a) * cone.range });
  }
  return pts;
}

/** Draw a soft torch/light wedge. Uses a radial gradient when the context supports it. */
export function drawLightCone(ctx: CanvasRenderingContext2D, cone: LightCone, occluders?: readonly Wall[]): void {
  const color = cone.color ?? '#ffe7a8';
  const alpha = cone.alpha ?? 0.26;
  const start = cone.facing - cone.spread / 2;
  const end = cone.facing + cone.spread / 2;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  let gradient: CanvasGradient | null = null;
  try {
    gradient = ctx.createRadialGradient(cone.x, cone.y, 4, cone.x, cone.y, Math.max(8, cone.range));
    gradient.addColorStop(0, withAlpha(color, Math.min(1, alpha * 1.8)));
    gradient.addColorStop(0.65, withAlpha(color, alpha));
    gradient.addColorStop(1, withAlpha(color, 0));
  } catch {
    gradient = null;
  }
  ctx.fillStyle = gradient ?? withAlpha(color, alpha);
  ctx.beginPath();
  ctx.moveTo(cone.x, cone.y);
  ctx.arc(cone.x, cone.y, Math.max(4, cone.range), start, end);
  ctx.closePath();
  ctx.fill();

  // occluder shadows: draw dark wedges behind walls between the cone and the wall (cheap cue)
  if (occluders && occluders.length > 0) {
    ctx.globalCompositeOperation = 'source-over';
    for (const wall of occluders) {
      if (!blocksSight(wall)) continue;
      const cx = wall.x + wall.w / 2;
      const cy = wall.y + wall.h / 2;
      const inCone = inLightCone(cx, cy, { ...cone, range: cone.range * 0.95 });
      if (!inCone) continue;
      // subtle dark wedge from the wall away from the light
      const ang = Math.atan2(cy - cone.y, cx - cone.x);
      const half = Math.atan2(Math.max(wall.w, wall.h) * 0.5, Math.max(1, Math.hypot(cx - cone.x, cy - cone.y)));
      ctx.fillStyle = 'rgba(4,6,10,0.18)';
      ctx.beginPath();
      ctx.moveTo(wall.x, wall.y);
      ctx.lineTo(wall.x + wall.w, wall.y);
      ctx.lineTo(wall.x + wall.w, wall.y + wall.h);
      ctx.lineTo(wall.x, wall.y + wall.h);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, cone.range * 0.85, ang - half + Math.PI, ang + half + Math.PI);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ collision and sight */

/** True when the wall stops a body from walking through it. */
export function blocksMovement(wall: Wall): boolean {
  const kind = wall.kind ?? 'wall';
  if (kind === 'door') return (wall.open ?? 0) < 0.5;
  return true;
}

/** True when the wall blocks light and line of sight. Glass and low barriers do not. */
export function blocksSight(wall: Wall): boolean {
  const kind = wall.kind ?? 'wall';
  if (kind === 'glass' || kind === 'low') return false;
  if (kind === 'door') return (wall.open ?? 0) < 0.5;
  return true;
}

/** Segment vs axis-aligned rectangle intersection (slab test). */
export function segmentIntersectsRect(ax: number, ay: number, bx: number, by: number, wall: Wall): boolean {
  const minX = Math.min(wall.x, wall.x + wall.w);
  const maxX = Math.max(wall.x, wall.x + wall.w);
  const minY = Math.min(wall.y, wall.y + wall.h);
  const maxY = Math.max(wall.y, wall.y + wall.h);
  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, ax - minX],
    [dx, maxX - ax],
    [-dy, ay - minY],
    [dy, maxY - ay],
  ] as const) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

/** True when a straight line between two points is blocked by a sight-blocking wall. */
export function segmentBlocked(from: Vec2, to: Vec2, walls: readonly Wall[], sightOnly = true): boolean {
  for (const wall of walls) {
    if (sightOnly ? !blocksSight(wall) : !blocksMovement(wall)) continue;
    if (segmentIntersectsRect(from.x, from.y, to.x, to.y, wall)) return true;
  }
  return false;
}

/** Line of sight between two points: true when no wall blocks it. */
export function hasLineOfSight(from: Vec2, to: Vec2, walls: readonly Wall[]): boolean {
  return !segmentBlocked(from, to, walls, true);
}

/** True when a point is inside a rectangle, grown by `pad`. */
export function insideRect(point: Vec2, wall: Wall, pad = 0): boolean {
  return (
    point.x >= wall.x - pad &&
    point.x <= wall.x + wall.w + pad &&
    point.y >= wall.y - pad &&
    point.y <= wall.y + wall.h + pad
  );
}

/** Point in a wall? (movement blockers only when `solidOnly` is true). */
export function pointInWall(point: Vec2, wall: Wall, solidOnly = false): boolean {
  if (solidOnly && !blocksMovement(wall)) return false;
  return insideRect(point, wall, 0);
}

export interface Bounds {
  readonly w: number;
  readonly h: number;
}

/** Push a circle out of every solid wall and keep it inside the optional bounds. */
export function collideCircle(pos: Vec2, radius: number, walls: readonly Wall[], bounds?: Bounds): Vec2 {
  let x = pos.x;
  let y = pos.y;
  const r = Math.max(0, radius);
  for (let pass = 0; pass < 2; pass++) {
    for (const wall of walls) {
      if (!blocksMovement(wall)) continue;
      const nearestX = Math.max(wall.x, Math.min(x, wall.x + wall.w));
      const nearestY = Math.max(wall.y, Math.min(y, wall.y + wall.h));
      let dx = x - nearestX;
      let dy = y - nearestY;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        x = nearestX + (dx / d) * r;
        y = nearestY + (dy / d) * r;
      } else {
        // centre is inside the rectangle: push out along the shallowest side
        const left = x - wall.x;
        const right = wall.x + wall.w - x;
        const top = y - wall.y;
        const bottom = wall.y + wall.h - y;
        const min = Math.min(left, right, top, bottom);
        if (min === left) x = wall.x - r;
        else if (min === right) x = wall.x + wall.w + r;
        else if (min === top) y = wall.y - r;
        else y = wall.y + wall.h + r;
      }
    }
  }
  if (bounds) {
    x = Math.max(r, Math.min(bounds.w - r, x));
    y = Math.max(r, Math.min(bounds.h - r, y));
  }
  return { x, y };
}

/** Move a circle by (dx, dy), sliding along walls instead of passing through them. */
export function moveWithCollision(
  pos: Vec2,
  dx: number,
  dy: number,
  radius: number,
  walls: readonly Wall[],
  bounds?: Bounds,
): Vec2 {
  // Move in small steps per axis so a fast move cannot tunnel through a thin wall.
  const dist = Math.hypot(dx, dy);
  const stepLen = Math.max(1, radius * 0.5);
  const steps = Math.min(64, Math.max(1, Math.ceil(dist / stepLen)));
  let cur: Vec2 = { x: pos.x, y: pos.y };
  for (let i = 0; i < steps; i++) {
    const xMove = collideCircle({ x: cur.x + dx / steps, y: cur.y }, radius, walls, bounds);
    cur = collideCircle({ x: xMove.x, y: xMove.y + dy / steps }, radius, walls, bounds);
  }
  return cur;
}

/** Shortest signed angle difference in radians, normalised to -π..π. */
export function angleDelta(from: number, to: number): number {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

/** Ease an angle towards a target at `rate` per second (no sudden turns). */
export function easeAngle(current: number, target: number, ratePerSec: number, dtSec: number): number {
  const delta = angleDelta(current, target);
  const k = 1 - Math.exp(-Math.max(0.001, ratePerSec) * Math.max(0, dtSec));
  return current + delta * k;
}

/** Distance between two points. */
export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
