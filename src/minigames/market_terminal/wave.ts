/**
 * Market Terminal — wave-riding session.
 *
 * The player holds to be in the market, releases to be out, doubles with alt, and switches
 * lines with up/down when flat. All prices are generated up front from the seeded stream.
 */
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema, gradeForScore, type Intensity, type MinigameInput, type MinigameResult } from '../types';
import { resolveMarketSkin, type MarketSkin } from './skins';
import { type InputState } from '../kit/input';

export const MARKET_WAVE_STEP_MS = 1000 / 120;

export type MarketWaveMode = 'trade' | 'memecoin' | 'board' | 'ipo' | 'buyout';

export interface MarketWave {
  readonly id: number;
  readonly line: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly peakMs: number;
  readonly crashMs: number;
  readonly basePrice: number;
  readonly amplitude: number;
  readonly shape: 'swell' | 'spike_drop' | 'fakeout' | 'cliff';
  readonly newsAtMs: number;
  readonly newsImpact: number;
  readonly newsHeadline: string;
  readonly crowdLean: number;
  readonly traderQuiet: boolean;
  crashHit: boolean;
}

export interface MarketWaveState {
  readonly skin: MarketSkin;
  readonly mode: MarketWaveMode;
  readonly lineCount: number;
  readonly sessionSeconds: number;
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly waves: readonly MarketWave[];
  elapsedMs: number;
  cash: number;
  readonly startCash: number;
  selectedLine: number;
  inMarket: boolean;
  entryPrice: number;
  entryCash: number;
  units: number;
  doubled: boolean;
  doubledThisWave: boolean;
  realizedPnl: number;
  feesPaid: number;
  entries: number;
  topExits: number;
  crashesHit: number;
  peakNetWorth: number;
  maxDrawdownPct: number;
  currentNews: string;
  newsVisibleAt: number;
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
  reason: 'timeout' | 'ruin' | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function resolveMarketMode(input: MinigameInput, skin: MarketSkin): MarketWaveMode {
  const raw = String(input.params?.pathAction ?? input.params?.deal ?? input.params?.mode ?? input.params?.marketMode ?? '').toLowerCase();
  if (raw.includes('board')) return 'board';
  if (raw.includes('ipo') || raw.includes('listing')) return 'ipo';
  if (raw.includes('buyout') || raw.includes('venture')) return 'buyout';
  if (skin.id === 'memecoin') return 'memecoin';
  return 'trade';
}

function lineCountFor(mode: MarketWaveMode): number {
  return mode === 'trade' || mode === 'memecoin' ? 2 : 3;
}

function shapePick(rng: RandomStream, mode: MarketWaveMode): MarketWave['shape'] {
  const roll = rng.next();
  if (mode === 'memecoin') {
    if (roll < 0.25) return 'swell';
    if (roll < 0.5) return 'spike_drop';
    if (roll < 0.75) return 'fakeout';
    return 'cliff';
  }
  if (roll < 0.4) return 'swell';
  if (roll < 0.65) return 'spike_drop';
  if (roll < 0.85) return 'fakeout';
  return 'cliff';
}

function headlineFor(skin: MarketSkin, rng: RandomStream): string {
  const template = rng.pick(skin.news);
  const asset = rng.pick(skin.assets);
  return template.headline.replace(/\{name\}/g, asset.name).replace(/\{symbol\}/g, asset.symbol);
}

export function createMarketWaveState(input: MinigameInput, skin: MarketSkin, rng: RandomStream): MarketWaveState {
  const difficulty = clamp(Number.isFinite(input.difficulty) ? input.difficulty : 0.5, 0, 1);
  const intensity: Intensity = ['minimal', 'standard', 'intense'].includes(input.intensity) ? input.intensity : 'standard';
  const sessionSeconds = Math.round(clamp(input.targetDurationSec, 20, 300));
  const mode = resolveMarketMode(input, skin);
  const lines = lineCountFor(mode);
  const waves: MarketWave[] = [];
  let id = 1;
  for (let line = 0; line < lines; line++) {
    let t = rng.next() * 900;
    const endMs = (sessionSeconds + 8) * 1000;
    while (t < endMs) {
      const duration = Math.round(3600 + rng.next() * 4200);
      const shape = shapePick(rng, mode);
      const peakProgress = shape === 'swell' ? 0.5 : shape === 'spike_drop' ? 0.34 : shape === 'fakeout' ? 0.78 : 0.82;
      const crashProgress = shape === 'spike_drop' ? 0.58 : shape === 'cliff' ? 0.9 : 1;
      const amplitude = (0.07 + difficulty * 0.05 + rng.next() * 0.07) * (mode === 'memecoin' ? 1.45 : 1);
      const newsAtMs = Math.round(t + duration * 0.18);
      waves.push({
        id: id++,
        line,
        startMs: Math.round(t),
        endMs: Math.round(t + duration),
        peakMs: Math.round(t + duration * peakProgress),
        crashMs: Math.round(t + duration * crashProgress),
        basePrice: 95 + line * 11 + rng.next() * 8,
        amplitude,
        shape,
        newsAtMs,
        newsImpact: rng.next() * 0.12 - 0.045,
        newsHeadline: headlineFor(skin, rng),
        crowdLean: rng.next() * 2 - 1,
        traderQuiet: rng.next() < 0.32,
        crashHit: false,
      });
      t += duration + 250 + Math.round(rng.next() * 900);
    }
  }
  waves.sort((a, b) => a.startMs - b.startMs || a.line - b.line);

  return {
    skin,
    mode,
    lineCount: lines,
    sessionSeconds,
    difficulty,
    intensity,
    waves,
    elapsedMs: 0,
    cash: skin.startingCash,
    startCash: skin.startingCash,
    selectedLine: 0,
    inMarket: false,
    entryPrice: 0,
    entryCash: 0,
    units: 0,
    doubled: false,
    doubledThisWave: false,
    realizedPnl: 0,
    feesPaid: 0,
    entries: 0,
    topExits: 0,
    crashesHit: 0,
    peakNetWorth: skin.startingCash,
    maxDrawdownPct: 0,
    currentNews: '',
    newsVisibleAt: 0,
    status: `${skin.role} online. ${mode.toUpperCase()} book. Hold to ride, release to step off.`,
    lastOutcome: 'neutral',
    finished: false,
    reason: null,
  };
}

export function wavePrice(wave: MarketWave | undefined, now: number): number {
  if (!wave) return 100;
  const p = clamp((now - wave.startMs) / Math.max(1, wave.endMs - wave.startMs), 0, 1);
  let shapeValue = 0;
  if (wave.shape === 'swell') shapeValue = Math.sin(Math.PI * p) * wave.amplitude;
  else if (wave.shape === 'spike_drop') {
    if (p < 0.34) shapeValue = (p / 0.34) * wave.amplitude * 1.25;
    else shapeValue = wave.amplitude * 1.25 * (1 - (p - 0.34) / 0.66) - wave.amplitude * 0.25;
  } else if (wave.shape === 'fakeout') {
    if (p < 0.4) shapeValue = (p / 0.4) * wave.amplitude * 0.7;
    else if (p < 0.6) shapeValue = wave.amplitude * 0.7 - ((p - 0.4) / 0.2) * wave.amplitude * 0.95;
    else shapeValue = -wave.amplitude * 0.25 + ((p - 0.6) / 0.4) * wave.amplitude * 1.15;
  } else {
    if (p < 0.8) shapeValue = (p / 0.8) * wave.amplitude * 0.9;
    else shapeValue = wave.amplitude * 0.9 - ((p - 0.8) / 0.2) * wave.amplitude * 2.35;
  }
  let newsBump = 0;
  if (now >= wave.newsAtMs + 500) newsBump = wave.newsImpact * (1 - p * 0.35);
  return Math.max(0.01, wave.basePrice * (1 + shapeValue + newsBump));
}

export function currentWave(state: MarketWaveState, line = state.selectedLine, now = state.elapsedMs): MarketWave | undefined {
  return state.waves.find((wave) => wave.line === line && wave.startMs <= now && now < wave.endMs);
}

export function selectedPrice(state: MarketWaveState): number {
  return wavePrice(currentWave(state, state.selectedLine), state.elapsedMs);
}

export function netWorthWave(state: MarketWaveState): number {
  const price = selectedPrice(state);
  return state.cash + state.units * price;
}

function feeFor(amount: number): number {
  return amount * 0.004;
}

export function stepMarketWave(state: MarketWaveState, input: InputState, dtMs: number): { finished: boolean; reason: MarketWaveState['reason'] } {
  if (state.finished) return { finished: true, reason: state.reason };
  const dt = clamp(Number.isFinite(dtMs) ? dtMs : 0, 0, 250);
  if (dt <= 0) return { finished: false, reason: null };

  const wantsIn = (input.held as any)('confirm') || input.pointer.down;
  const waveBefore = currentWave(state, state.selectedLine, state.elapsedMs);
  if (!state.inMarket && wantsIn) {
    const price = selectedPrice(state);
    const invested = state.cash * 0.78;
    if (invested >= 1 && price > 0) {
      const fee = feeFor(invested);
      state.entryCash = invested;
      state.entryPrice = price;
      state.units = invested / price;
      state.cash -= invested + fee;
      state.feesPaid += fee;
      state.entries += 1;
      state.doubled = false;
      state.doubledThisWave = false;
      state.inMarket = true;
      state.status = `In at ${price.toFixed(2)}. Hold the line.`;
      state.lastOutcome = 'neutral';
    }
  }

  if (state.inMarket && (input.wasPressed as any)('alt') && !state.doubledThisWave) {
    const price = selectedPrice(state);
    const extra = state.entryCash;
    const fee = feeFor(extra);
    if (state.cash >= extra + fee && price > 0) {
      state.units += extra / price;
      state.cash -= extra + fee;
      state.feesPaid += fee;
      state.doubled = true;
      state.doubledThisWave = true;
      state.status = 'Doubled up. Do not blink.';
      state.lastOutcome = 'good';
    }
  }

  if (!state.inMarket && ((input.wasPressed as any)('up') || (input.wasPressed as any)('down'))) {
    state.selectedLine = (input.wasPressed as any)('up')
      ? (state.selectedLine + state.lineCount - 1) % state.lineCount
      : (state.selectedLine + 1) % state.lineCount;
    state.status = `Switched to line ${state.selectedLine + 1}.`;
  }

  state.elapsedMs += dt;

  const wave = currentWave(state, state.selectedLine, state.elapsedMs);
  if (state.inMarket && wave && !wave.crashHit && state.elapsedMs >= wave.crashMs && state.elapsedMs < wave.crashMs + 1200) {
    wave.crashHit = true;
    state.crashesHit += 1;
    state.status = 'The floor dropped. Get out.';
    state.lastOutcome = 'bad';
  }

  if (wave && state.elapsedMs >= wave.newsAtMs + 500 && state.newsVisibleAt < wave.newsAtMs + 500) {
    state.currentNews = wave.newsHeadline;
    state.newsVisibleAt = wave.newsAtMs + 500;
  }
  if (state.newsVisibleAt > 0 && state.elapsedMs > state.newsVisibleAt + 4500) {
    state.currentNews = '';
  }

  if (state.inMarket && wantsIn === false) {
    const price = selectedPrice(state);
    const proceeds = state.units * price;
    const fee = feeFor(proceeds);
    state.cash += proceeds - fee;
    state.feesPaid += fee;
    state.realizedPnl += proceeds - state.entryCash * (state.doubled ? 2 : 1) - fee;
    // A good exit lands close to the crest; late exits give back the move.
    if (waveBefore && state.elapsedMs >= waveBefore.peakMs - 80 && state.elapsedMs <= waveBefore.peakMs + 210) {
      state.topExits += 1;
    }
    if (state.crashesHit > state.topExits) {
      // keep a simple crash exposure count already incremented
    }
    state.units = 0;
    state.inMarket = false;
    state.doubled = false;
    state.doubledThisWave = false;
    state.status = `Out at ${price.toFixed(2)}.`;
    state.lastOutcome = price >= state.entryPrice ? 'good' : 'bad';
  }

  const nw = netWorthWave(state);
  state.peakNetWorth = Math.max(state.peakNetWorth, nw);
  if (state.peakNetWorth > 0) {
    state.maxDrawdownPct = Math.max(state.maxDrawdownPct, ((state.peakNetWorth - nw) / state.peakNetWorth) * 100);
  }

  if (state.cash <= 0 && state.units <= 0) {
    state.finished = true;
    state.reason = 'ruin';
    state.status = 'Wiped out. The book is gone.';
    state.lastOutcome = 'bad';
    return { finished: true, reason: state.reason };
  }

  if (state.elapsedMs >= state.sessionSeconds * 1000) {
    if (state.inMarket) {
      const price = selectedPrice(state);
      const proceeds = state.units * price;
      const fee = feeFor(proceeds);
      state.cash += proceeds - fee;
      state.feesPaid += fee;
      state.realizedPnl += proceeds - state.entryCash * (state.doubled ? 2 : 1) - fee;
      state.units = 0;
      state.inMarket = false;
    }
    state.finished = true;
    state.reason = 'timeout';
    state.status = 'Closing bell. Step off with what you made.';
    return { finished: true, reason: state.reason };
  }

  return { finished: false, reason: null };
}

export function marketWaveScore(state: MarketWaveState): number {
  const returnPct = ((netWorthWave(state) - state.startCash) / Math.max(1, state.startCash)) * 100;
  const clampedReturn = clamp(returnPct, -50, 50);
  const moneyScore = clamp01((clampedReturn + 5) / 20);
  const readScore = state.entries > 0 ? clamp01(state.topExits / state.entries) : 0;
  const dropScore = clamp01(1 - state.maxDrawdownPct / 22);
  const controlBonus = state.doubled ? 0.03 : 0;
  // A quiet observer or a line-switcher cannot earn the loss-avoidance points without taking a position.
  const riskScore = state.entries > 0 ? dropScore : 0;
  return clamp01(0.55 * moneyScore + 0.25 * readScore + 0.2 * riskScore + (state.entries > 0 ? controlBonus : 0));
}

export function buildMarketWaveResult(state: MarketWaveState, input: MinigameInput, durationMs: number, autoResolved: boolean): MinigameResult {
  const score = round3(marketWaveScore(state));
  const returnPct = round2(((netWorthWave(state) - state.startCash) / Math.max(1, state.startCash)) * 100);
  const gains: Partial<Record<string, number>> = {};
  if (!autoResolved) {
    for (const attribute of state.skin.attributes) gains[attribute] = round3(0.05 + 0.3 * score);
  }
  return MinigameResultSchema.parse({
    sessionId: input.sessionId,
    archetype: input.archetype,
    score,
    grade: gradeForScore(score),
    completed: true,
    autoResolved,
    durationMs: Math.max(0, Math.round(durationMs)),
    attributeGains: gains as MinigameResult['attributeGains'],
    masteryGain: round3(clamp01(0.1 + 0.2 * score)),
    metrics: {
      returnPct,
      positionCount: state.entries,
      fees: round2(state.feesPaid),
      netWorth: round2(netWorthWave(state)),
      controlStake: state.doubled ? 1 : 0,
      rugPulls: state.crashesHit,
      lines: state.lineCount,
      topExits: state.topExits,
      maxDrawdownPct: round2(state.maxDrawdownPct),
      sessionSeconds: state.sessionSeconds,
    },
    incidents: state.crashesHit > 0 ? ['rug_pull'] : [],
  });
}

export function warningsMarketWave(state: MarketWaveState): Array<{ id: string; atMs: number; action?: 'confirm' | 'alt' | 'up' | 'down'; holdMs?: number }> {
  const wave = currentWave(state, state.selectedLine, state.elapsedMs);
  if (!wave || state.finished) return [];
  const warnings: Array<{ id: string; atMs: number; action?: 'confirm' | 'alt' | 'up' | 'down'; holdMs?: number; alternatives?: string[] }> = [];
  const entryAt = wave.startMs + 250;
  if (state.elapsedMs < entryAt + 1000 && !state.inMarket) {
    warnings.push({ id: `market-enter-${wave.id}`, atMs: entryAt, action: 'confirm', holdMs: Math.max(500, wave.peakMs - entryAt - 200) });
  }
  if (state.inMarket && !state.doubledThisWave && state.elapsedMs < wave.peakMs - 500) {
    warnings.push({ id: `market-double-${wave.id}`, atMs: wave.peakMs - 700, action: 'alt', holdMs: 80 });
  }
  if (state.inMarket && state.elapsedMs < wave.peakMs) {
    warnings.push({ id: `market-exit-${wave.id}`, atMs: wave.peakMs - 120, action: 'confirm', holdMs: 80 });
  }
  const nextLine = state.selectedLine === 0 ? 1 : 0;
  if (!state.inMarket && state.elapsedMs > wave.endMs - 300 && state.elapsedMs < wave.endMs + 200) {
    warnings.push({ id: `market-switch-${wave.id}`, atMs: wave.endMs - 100, action: nextLine > state.selectedLine ? 'down' : 'up', holdMs: 80 });
  }
  return warnings;
}
