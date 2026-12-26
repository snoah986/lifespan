/** The noise a car makes, worked out as it goes: no recordings. Follows the engine speed, the pedal and the tyres. */
import { readAudioSettings } from './audio';

export interface EngineSound { set: (s: { revs: number; gas: number; skid: number; speed: number; on: boolean }) => void; stop: () => void }
export type EngineVoice = 'small' | 'big' | 'bike' | 'electric';

const VOICE: Record<EngineVoice, { low: number; high: number; loud: number; wave: OscillatorType }> = {
  small: { low: 26, high: 175, loud: 0.09, wave: 'sawtooth' }, big: { low: 22, high: 210, loud: 0.12, wave: 'sawtooth' }, bike: { low: 34, high: 330, loud: 0.09, wave: 'square' }, electric: { low: 60, high: 900, loud: 0.022, wave: 'sine' },
};

export function startEngine(voice: EngineVoice): EngineSound | undefined {
  const { muted, volume } = readAudioSettings();
  const Make = typeof window === 'undefined' ? undefined : window.AudioContext;
  if (muted || volume <= 0 || !Make) return undefined;
  try {
    const ctx = new Make();
    const v = VOICE[voice];
    const out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination);
    const muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 400; muffle.connect(out);
    // Two notes, one an octave down and a hair out of tune, so it beats like cylinders and not like an organ.
    const notes = [1, 0.503, 1.5].map((k, i) => { const o = ctx.createOscillator(); o.type = i === 2 ? 'triangle' : v.wave; const g = ctx.createGain(); g.gain.value = [0.6, 0.5, 0.22][i]!; o.connect(g); g.connect(muffle); o.start(); return { o, k }; });
    // Tyres and wind: the same hiss, filtered two ways. The numbers only have to sound like noise.
    const hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const data = hiss.getChannelData(0); let a = 12345;
    for (let i = 0; i < data.length; i++) { a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff; data[i] = (a / 0x3fffffff) - 1; }
    const wind = ctx.createBufferSource(); wind.buffer = hiss; wind.loop = true;
    const squeal = ctx.createBiquadFilter(); squeal.type = 'bandpass'; squeal.frequency.value = 1150; squeal.Q.value = 7;
    const rush = ctx.createBiquadFilter(); rush.type = 'lowpass'; rush.frequency.value = 380;
    const [sg, rg] = [ctx.createGain(), ctx.createGain()]; sg.gain.value = rg.gain.value = 0;
    wind.connect(squeal); squeal.connect(sg); sg.connect(ctx.destination); wind.connect(rush); rush.connect(rg); rg.connect(ctx.destination); wind.start();
    void ctx.resume().catch(() => undefined);
    return {
      set: ({ revs, gas, skid, speed, on }) => {
        const t = ctx.currentTime;
        const f = v.low + (v.high - v.low) * Math.min(1.1, revs);
        for (const n of notes) n.o.frequency.setTargetAtTime(f * n.k, t, 0.03);
        muffle.frequency.setTargetAtTime(260 + revs * 1500 + gas * 900, t, 0.05);
        out.gain.setTargetAtTime(on ? volume * v.loud * (0.55 + gas * 0.6 + revs * 0.35) * (voice === 'electric' ? Math.min(1, speed / 4) : 1) : 0, t, 0.06);
        sg.gain.setTargetAtTime(on && speed > 2 ? volume * 0.35 * Math.max(0, skid - 0.25) : 0, t, 0.05);
        rg.gain.setTargetAtTime(on ? volume * 0.07 * Math.min(1, (speed / 40) ** 1.5) : 0, t, 0.15);
      },
      stop: () => { void ctx.close().catch(() => undefined); },
    };
  } catch { return undefined; }
}
