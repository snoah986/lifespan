/**
 * Factory Conveyor — responsive layout, pure geometry.
 *
 * Everything is laid out from the host's CSS pixel size, so the same code covers
 * 1920×1080, 2560×1440, 2560×1600 and 3840×2160 without letterboxing.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ConveyorLayout {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly margin: number;
  readonly hud: Rect;
  readonly sign: Rect;
  readonly belt: Rect;
  readonly gate: Rect;
  readonly itemSize: number;
  readonly rejectButton: Rect;
  readonly passChute: Rect;
  readonly acceptButton: Rect;
  readonly timerBar: Rect;
  readonly fonts: {
    readonly tiny: number;
    readonly small: number;
    readonly body: number;
    readonly heading: number;
    readonly huge: number;
  };
}

function normalizeRect(rect: Rect): Rect {
  return {
    x: Math.round(rect.x * 100) / 100,
    y: Math.round(rect.y * 100) / 100,
    w: Math.round(rect.w * 100) / 100,
    h: Math.round(rect.h * 100) / 100,
  };
}

export function computeLayout(width: number, height: number): ConveyorLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1920);
  const h = Math.max(240, Number.isFinite(height) ? height : 1080);
  const scale = Math.min(w / 1920, h / 1080);
  const margin = Math.max(12, w * 0.035);

  const hudH = Math.max(64, h * 0.115);
  const hud = normalizeRect({ x: margin, y: h * 0.03, w: w - 2 * margin, h: hudH });

  const sign = normalizeRect({
    x: margin,
    y: h * 0.185,
    w: Math.min(w * 0.34, 520 * Math.max(1, scale)),
    h: Math.max(30, h * 0.055),
  });

  const beltH = Math.max(48, h * 0.175);
  const beltY = h * 0.5;
  const belt = normalizeRect({ x: margin, y: beltY, w: w - 2 * margin, h: beltH });

  const gateW = belt.w * 0.13;
  const gateH = beltH * 1.7;
  const gateCentreX = belt.x + belt.w * 0.66;
  const gate = normalizeRect({
    x: gateCentreX - gateW / 2,
    y: belt.y + beltH * 0.95 - gateH,
    w: gateW,
    h: gateH,
  });

  const buttonH = Math.max(56, h * 0.155);
  const buttonW = Math.min(w * 0.3, h * 0.6);
  const buttonsY = h - buttonH - h * 0.035;

  const rejectButton = normalizeRect({ x: margin, y: buttonsY, w: buttonW, h: buttonH });
  const acceptButton = normalizeRect({
    x: w - margin - buttonW,
    y: buttonsY,
    w: buttonW,
    h: buttonH,
  });

  const chuteWidth = Math.max(
    56,
    Math.min(w * 0.16, w - 2 * (margin + buttonW) - Math.max(16, w * 0.012)),
  );
  const passChute = normalizeRect({
    x: w / 2 - chuteWidth / 2,
    y: buttonsY + buttonH * 0.16,
    w: chuteWidth,
    h: buttonH * 0.68,
  });

  return {
    width: w,
    height: h,
    scale,
    margin,
    hud,
    sign,
    belt,
    gate,
    itemSize: beltH * 0.62,
    rejectButton,
    passChute,
    acceptButton,
    timerBar: normalizeRect({
      x: hud.x + hud.w * 0.36,
      y: hud.y + hud.h * 0.64,
      w: hud.w * 0.28,
      h: Math.max(8, hud.h * 0.14),
    }),
    fonts: {
      tiny: Math.max(10, Math.round(13 * scale)),
      small: Math.max(11, Math.round(17 * scale)),
      body: Math.max(12, Math.round(22 * scale)),
      heading: Math.max(15, Math.round(34 * scale)),
      huge: Math.max(20, Math.round(64 * scale)),
    },
  };
}
