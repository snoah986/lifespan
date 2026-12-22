/** Small shared pieces of the Fame, Social, phone and shop pages. Presentation only. */
import { useState } from 'react';
import type { Game } from '../../engine/game';
import type { GameState, Npc } from '../../engine/state';
import { fullName } from '../../engine/sim';
import { runPhoneShopAction, type PublicActionKind } from '../../systems/phoneSocialShop';

export const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
/** A following in words; nobody yet is said, not counted. */
export const following = (n: number): string => (n > 0 ? count(n, 'follower') : 'nobody following yet');
export const personName = (s: GameState, id: string): string => (s.npcs[id] ? fullName(s.npcs[id]!) : 'An account you don’t know');

/** "your mum", "an old friend": who somebody is to the player, in a word or two. */
export function whoTheyAre(n: Npc): string {
  if (n.relation) return { mother: 'your mother', father: 'your father', sibling: 'your sibling', child: 'your child', grandparent: 'your grandparent' }[n.relation as string] ?? 'family';
  if (n.bond === 'spouse' || n.bond === 'partner') return 'your partner';
  if (n.bond === 'ex_partner') return 'your ex';
  if (n.isBoss) return 'your boss';
  if (n.bond === 'friend') return 'a friend';
  if (n.occupation === 'journalist' || n.occupation === 'brand manager') return n.occupation;
  return n.context === 'work' ? 'from work' : n.context === 'school' ? 'from school' : 'someone you know';
}

/** Run a page action and keep the sentence it came back with. */
export function useAct(game: Game, onChange: () => void) {
  const [note, setNote] = useState('');
  const locked = game.blocked || game.state.ended ? 'Answer the card in front of you first.' : undefined;
  const act = (kind: PublicActionKind, inputs: Record<string, string | number | boolean> = {}) => {
    if (locked) { setNote(locked); return; }
    setNote(runPhoneShopAction(game.sim, kind, inputs).outcome?.text ?? '');
    onChange();
  };
  return { note, act, locked };
}

export function Note({ text }: { text: string }) {
  return text ? <p className="fl-note" role="status">{text}</p> : null;
}

/** A button whose reason for being closed is written beside it, not hidden in a tooltip. */
export function Do({ label, reason, onClick, primary, small, off }: { label: string; /** Closed, with the reason written once for the whole row. */ off?: boolean; reason?: string; onClick: () => void; primary?: boolean; small?: string }) {
  return (
    <span className="fl-do">
      <button data-nav type="button" className={primary ? 'primary' : undefined} disabled={off || Boolean(reason)} onClick={onClick}>{label}</button>
      {(reason ?? small) && <small className={reason ? 'fl-why' : 'fl-small'}>{reason ?? small}</small>}
    </span>
  );
}
