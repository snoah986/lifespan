/** One thing somebody decides to do, however they said it: from a menu, piece by piece, or in their own words. */
export const MANNERS = ['kindly', 'honestly', 'bluntly', 'jokingly', 'quietly', 'angrily'] as const;
export type Manner = (typeof MANNERS)[number];
export const MANNER_WORD: Record<Manner, string> = { kindly: 'Kindly', honestly: 'Honestly', bluntly: 'Straight out', jokingly: 'With a joke', quietly: 'On the quiet', angrily: 'Angrily' };

export type DeedId =
  | 'talk' | 'visit' | 'compliment' | 'apologise' | 'forgive' | 'argue' | 'insult' | 'gift' | 'lend' | 'borrow' | 'favour' | 'advice' | 'promise' | 'introduce'
  | 'confide' | 'lie' | 'dirt' | 'rumour' | 'warn' | 'threaten' | 'hit' | 'steal' | 'spy' | 'cut_off' | 'propose' | 'break_up' | 'evening' | 'dinner'
  | 'place' | 'rest' | 'exercise' | 'practise' | 'job' | 'quit' | 'raise' | 'stay_late' | 'cover' | 'give_away' | 'gig' | 'menu' | 'page';

/** What happens, to whom, how and when. Plain values, so it saves and replays. */
export interface Step {
  deed: DeedId;
  /** A person's id. */
  who?: string;
  /** Somebody else in it: who to introduce, who the rumour is about. */
  other?: string;
  /** A place, a job, an ability or a menu entry, by id. */
  what?: string;
  manner?: Manner;
  /** Money in the units of the save, as text. */
  amount?: string;
  /** Days from now; absent is now. */
  days?: number;
}

/** Something already on a menu somewhere that can also be asked for in words. */
export interface MenuEntry { id: string; label: string; hint: string; reason?: string; source: 'school' | 'path' }
