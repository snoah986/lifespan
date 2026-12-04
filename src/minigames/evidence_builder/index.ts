/**
 * Evidence Builder — module entry point.
 *
 * Implements MinigameModule<HTMLElement> with id "evidence_builder": a deduction board where the
 * player marks the evidence and links the two documents that cannot both be true. The host owns
 * the lifecycle; every input arrives through `handleAction` / `handlePointer`.
 */
import type {
  MinigameHandle,
  MinigameInput,
  MinigameModule,
  MinigameSessionCallbacks,
} from '../types';
import { EvidenceBuilderGame } from './game';
import { EVIDENCE_BUILDER_ID } from './logic';
import { autoResolve } from './autoResolve';

let active: EvidenceBuilderGame | null = null;

const evidenceBuilder: MinigameModule<HTMLElement> = {
  id: EVIDENCE_BUILDER_ID,
  archetype: 'evidence_builder',

  mount(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks): MinigameHandle {
    active?.destroy();
    const game = new EvidenceBuilderGame(host, input, callbacks);
    active = game;
    game.start();
    return game;
  },

  autoResolve,
};

export { EVIDENCE_BUILDER_ID };
export default evidenceBuilder;
