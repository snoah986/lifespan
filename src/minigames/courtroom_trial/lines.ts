/** What everyone else says. Short, because nobody in court is allowed to finish. */
import type { City } from '../../world/historyTypes';
import { byCity } from '../../world/countries';
import type { CourtSkin } from './skins';

type Room = CourtSkin['room'];
/** Questions from the other side that put the answer in the witness's mouth. */
const LEADING: Readonly<Record<Room, readonly string[]>> = {
  crown: ['You were merely confused, weren’t you?', 'And you are an honest person, yes?', 'You’re quite certain, aren’t you?', 'It was a slip of the tongue, wasn’t it?', 'You had nothing to gain, did you?'],
  tribunal: ['You did all you could, didn’t you?', 'It could happen to anyone, couldn’t it?', 'You were simply tired, weren’t you?', 'You’ve always been careful, haven’t you?', 'Somebody else’s mistake, wasn’t it?'],
  prison: [], appeal: [],
};
const OPEN: readonly string[] = ['What happened next?', 'Where were you standing?', 'How long did it last?', 'Who else was there?', 'What could you hear?'];
const KIND: readonly string[] = ['Take your time.', 'There’s water, if you’d like.', 'Thank you. That was plain.', 'Go on.', 'We’re listening.'];
export const leading = (room: Room, k: number): string => { const l = LEADING[room]; return l[k % l.length] ?? 'You agree, don’t you?'; };
export const open = (k: number): string => OPEN[k % OPEN.length]!;
export const kind = (k: number): string => KIND[k % KIND.length]!;

export type JudgeSays = 'sustained' | 'overruled' | 'early' | 'sit' | 'quiet' | 'move_on' | 'refused' | 'awake';
export function judgeSays(what: JudgeSays, city: City, room: Room, k: number): string {
  switch (what) {
    case 'sustained': return byCity(city, { london: ['Quite right. Rephrase.', 'Don’t lead, please.'], new_york: ['Sustained.', 'Sustained. Try again, counselor.'], berlin: ['Allowed. Ask it properly.', 'That question falls.'] })[k % 2]!;
    case 'overruled': return byCity(city, { london: ['Overruled. Do sit down.', 'I see nothing wrong with it.'], new_york: ['Overruled.', 'Overruled, counselor. Sit.'], berlin: ['Rejected.', 'The question stands.'] })[k % 2]!;
    case 'early': return 'Nobody has asked anything yet.';
    case 'sit': return room === 'prison' ? 'We’ll leave that there.' : byCity(city, { london: 'Sit down.', new_york: 'Sit down, counselor.', berlin: 'You will sit down.' });
    case 'quiet': return ['Is this going anywhere?', 'We heard it the first time.'][k % 2]!;
    case 'move_on': return 'We must move on.';
    case 'refused': return ['That is not what this shows.', 'I beg your pardon?'][k % 2]!;
    case 'awake': return 'Hm? Yes. Quite awake.';
  }
}
export const wrongExhibit = (noun: string, k: number): string => [`It is certainly ${noun}.`, `Yes. That’s ${noun}.`, `${noun[0]!.toUpperCase()}${noun.slice(1)}. And?`][k % 3]!;
export const wrongSpot = (k: number): string => ['And what is wrong with that?', 'That’s just the paper.', 'I see nothing there.'][k % 3]!;
export const bored = (k: number): string => ['As I said.', 'I’ve told you.', 'Yes. That’s right.'][k % 3]!;
export const snapped = (k: number): string => ['That’s enough!', 'You weren’t there!', 'What do you want from me?'][k % 3]!;
export const steady = 'I’d think that too.';
