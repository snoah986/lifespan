/**
 * The daily pulse (2020–present): one small, deterministic line of modern life texture per day.
 *
 * Isolated by design: the roll is seeded from `${seed}:pulse:${day}` on the `pulse` stream, so reading the ticker can
 * never advance the events, karma or economy streams, and the same save always shows the same day's line. These are
 * flavour, not mechanics — the tagged content packs carry the actual choices.
 */
import { createRng } from '../engine/rng';
import type { Sim } from '../engine/sim';

export const PULSE_TAG = '#DAILY_PULSE';

export type PulseTone = 'good' | 'bad' | 'info' | 'neutral';

export interface PulseLine {
  id: string;
  tag: typeof PULSE_TAG;
  text: string;
  tone: PulseTone;
}

interface PulseTemplate {
  id: string;
  text: string;
  tone: PulseTone;
  /** Minimum age; childhood reads differently. */
  minAge?: number;
}

const TEMPLATES: readonly PulseTemplate[] = [
  { id: 'commute_delay', text: 'Signal failure on the morning line; the platform PA apologises to nobody in particular.', tone: 'bad' },
  { id: 'delivery_early', text: 'A parcel turns up a day early. Small, but it improves the whole afternoon.', tone: 'good' },
  { id: 'group_chat_lurk', text: 'The group chat has 214 unread messages. You contribute a single thumbs-up and close the app.', tone: 'neutral' },
  { id: 'coffee_price', text: 'The flat white is £4.20 now. You pay it anyway, and resent it for an hour.', tone: 'bad' },
  { id: 'gym_empty', text: 'The gym is empty at 6am. You get the good rack and a full hour of nobody talking.', tone: 'good' },
  { id: 'rent_reminder', text: 'A rent reminder lands with the cheery subject line “Just a nudge!”.', tone: 'bad' },
  { id: 'old_photo', text: 'A memory notification surfaces a photo from 2019. Everyone looks younger and less tired.', tone: 'info' },
  { id: 'busker', text: 'A busker is doing a very earnest acoustic cover outside the station. You give them a pound.', tone: 'good' },
  { id: 'calendar_gap', text: 'A meeting cancels itself. Forty-five minutes reappear in the day, unclaimed.', tone: 'good' },
  { id: 'phone_battery', text: 'Your phone dies at 14% and takes the afternoon’s plans with it.', tone: 'bad' },
  { id: 'neighbour_parcel', text: 'The neighbour takes in your delivery and leaves a note with three exclamation marks.', tone: 'good' },
  { id: 'market_flash', text: 'A red flash across the finance feed: rates, oil, and something about semiconductors.', tone: 'info' },
  { id: 'street_check', text: 'A patrol car slows beside you, then pulls away. Nothing happens. Your pulse did not get the memo.', tone: 'bad' },
  { id: 'lunch_deal', text: 'The place on the corner is doing two-for-one. You eat both, standing up.', tone: 'good' },
  { id: 'reply_all', text: 'Someone hits reply-all on a company-wide email. Ninety people experience it together.', tone: 'neutral' },
  { id: 'sleep_better', text: 'You get seven uninterrupted hours. The day feels like it has an extra gear.', tone: 'good' },
  { id: 'card_declined', text: 'The card declines on a £3.80 coffee. You switch cards and pretend it did not happen.', tone: 'bad' },
  { id: 'friend_text', text: 'A friend texts out of nowhere: “you free this week?” You are, mostly.', tone: 'good' },
  { id: 'headline_scroll', text: 'You scroll the news for ten minutes and come away with a vague sense of dread and no facts.', tone: 'bad' },
  { id: 'cash_tip', text: 'A regular slides you a tenner for something you did months ago and had forgotten.', tone: 'good' },
  { id: 'rain_walk', text: 'The rain starts exactly as you step outside. You walk anyway, and it is strangely good.', tone: 'neutral' },
  { id: 'usb_cable', text: 'You find the one working cable in the house. It goes back into the drawer immediately, in case.', tone: 'good' },
  { id: 'badge_photo', text: 'Security reissues your pass with a photo taken mid-blink. It is now your face at work.', tone: 'bad' },
  { id: 'silent_carriage', text: 'The quiet carriage respects the quiet carriage. A minor modern miracle.', tone: 'good' },
  { id: 'package_theft', text: 'A porch notification shows a delivery, then a stranger, then no delivery.', tone: 'bad' },
  { id: 'ai_draft', text: 'The AI assistant drafts your email perfectly, which is somehow worse than doing it yourself.', tone: 'info' },
  { id: 'park_run', text: 'Three laps of the park, no phone. The rest of the day sits differently.', tone: 'good' },
  { id: 'energy_bill', text: 'The energy bill arrives with a graph that trends the wrong way.', tone: 'bad' },
  { id: 'bus_philosophy', text: 'A stranger on the bus explains their whole theory of the universe. You nod at the right times.', tone: 'neutral' },
  { id: 'old_colleague', text: 'A former colleague likes your post. You have not spoken in four years and both know it.', tone: 'info' },
  { id: 'shift_swap', text: 'Someone offers to swap a shift. You say yes before you check which shift.', tone: 'neutral' },
  { id: 'tiny_win', text: 'You fix the thing yourself, first try, without watching a tutorial. You tell one person.', tone: 'good' },
  { id: 'crowded_train', text: 'The 08:12 is cancelled and the next one is a contact sport.', tone: 'bad' },
  { id: 'free_sample', text: 'A free sample, a loyalty stamp and a seat by the window. A modestly excellent morning.', tone: 'good' },
  { id: 'rent_inspection', text: 'The letting agent emails about an inspection. The flat is not inspection-ready.', tone: 'bad' },
  { id: 'quiet_news', text: 'For once the headlines are dull. Dull is underrated.', tone: 'good' },
];

/** One deterministic pulse line for the day. Safe to call on every render. */
export function dailyPulse(sim: Sim, day = sim.state.day): PulseLine {
  const rng = createRng(`${sim.state.seed}:pulse:${day}`, 'pulse');
  const age = Math.max(0, Math.floor((day - sim.state.player.birthDay) / 365.25));
  const pool = TEMPLATES.filter((t) => (t.minAge ?? 0) <= age);
  const pick = rng.pick(pool.length ? pool : TEMPLATES);
  return { id: pick.id, tag: PULSE_TAG, text: pick.text, tone: pick.tone };
}

/** The template catalogue, for tests and the content validator. */
export function pulseTemplates(): readonly PulseTemplate[] {
  return TEMPLATES;
}
