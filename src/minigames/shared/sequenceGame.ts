import { gradeForScore, autoResolveScore, capAutoResolve, type MinigameInput, type MinigameModule, type MinigameResult, type MinigameArchetype } from '../types';
import type { VisibleAttributeId } from '../../engine/attributes';

export function makeSequenceGame(id: string, archetype: MinigameArchetype, attributes: readonly VisibleAttributeId[], prompt: string, actions: readonly string[]): MinigameModule<HTMLElement> {
  const result = (input: MinigameInput, score: number, autoResolved: boolean, durationMs: number): MinigameResult => ({
    sessionId: input.sessionId, archetype, score, grade: gradeForScore(score), completed: true, autoResolved, durationMs,
    attributeGains: {}, masteryGain: autoResolved ? 0.1 : 0.25, metrics: { rounds: 8, accuracy: score }, incidents: [],
  });
  return {
    id, archetype,
    autoResolve(input, rng) { return capAutoResolve(input, autoResolveScore(input, attributes, rng), { masteryGain: 0.1, metrics: { rounds: 8 } }); },
    mount(host, input, callbacks) {
      const started = performance.now(); let hits = 0, rounds = 0, ended = false, paused = false, visible = false, selected = 0;
      let target = 0, hideTimer: ReturnType<typeof setTimeout> | undefined;
      host.innerHTML = `<section class="sequence-game"><p>${prompt}</p><p class="meta">Remember the item, then select it when the prompt changes.</p><h2></h2><p class="sequence-score">Correct: 0 / 8</p><div class="sequence-actions"></div></section>`;
      const buttons = host.querySelector('.sequence-actions')!;
      const paintSelection = () => buttons.querySelectorAll('button').forEach((b, i) => b.classList.toggle('active', i === selected));
      const choose = (i: number) => {
        if (ended || paused || visible) return;
        if (i === target) hits++;
        rounds++;
        host.querySelector('.sequence-score')!.textContent = `Correct: ${hits} / ${rounds}`;
        if (rounds >= 8) { ended = true; callbacks.onFinish(result(input, hits / rounds, false, Math.round(performance.now() - started))); }
        else showTarget();
      };
      const showTarget = () => {
        target = callbacks.rng.int(0, actions.length - 1); visible = true;
        host.querySelector('h2')!.textContent = actions[target]!;
        scheduleHide();
      };
      const scheduleHide = () => { hideTimer = setTimeout(() => { if (!ended) { visible = false; host.querySelector('h2')!.textContent = 'Which item was it?'; } }, 650); };
      actions.forEach((label, i) => { const b = document.createElement('button'); b.textContent = label; b.addEventListener('click', () => choose(i)); buttons.appendChild(b); });
      paintSelection(); showTarget();
      return {
        handleAction(action, pressed) { if (pressed && action === 'confirm') choose(selected); else if (pressed && action === 'left') { selected = (selected + actions.length - 1) % actions.length; paintSelection(); } else if (pressed && action === 'right') { selected = (selected + 1) % actions.length; paintSelection(); } },
        handlePointer() {}, resize() {}, pause() { paused = true; if (hideTimer) clearTimeout(hideTimer); }, resume() { paused = false; if (visible) scheduleHide(); }, destroy() { ended = true; if (hideTimer) clearTimeout(hideTimer); host.replaceChildren(); },
      };
    },
  };
}
