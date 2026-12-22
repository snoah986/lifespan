/** Sound settings (B-S-01): mute toggle and volume, shared by both Settings screens. */
import { useAudioSettings } from './audio';

export function AudioSettings() {
  const [s, set] = useAudioSettings();
  return (
    <section className="sound-settings">
      <h2>Sound</h2>
      <p className="meta">Short cues for cards, choices, results and warnings, plus a quiet music bed that changes with the era. Every sound is made in code.</p>
      <label className="toggle">
        <input data-nav type="checkbox" checked={s.muted} onChange={(e) => set({ ...s, muted: e.target.checked })} />
        Mute all sound
      </label>
      <label className="toggle sound-volume">
        <span>Volume</span>
        <input
          data-nav
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(s.volume * 100)}
          disabled={s.muted}
          onChange={(e) => set({ ...s, volume: Number(e.target.value) / 100 })}
        />
        <span>{Math.round(s.volume * 100)}%</span>
      </label>
    </section>
  );
}
