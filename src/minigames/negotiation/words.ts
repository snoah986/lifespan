/** The Table — what gets said. Never more than a dozen words, and nothing the picture has not already told you. */
import type { CharacterId } from './core';
import type { PlaceId } from './skins';

export interface Lines { readonly open: readonly string[]; readonly shove: readonly string[]; readonly doubt: readonly string[]; readonly dare: readonly string[]; readonly good: readonly string[]; readonly eager: readonly string[]; readonly offended: readonly string[]; readonly twist: readonly string[]; readonly hand: readonly string[]; readonly gone: readonly string[] }
const VOICE: Readonly<Record<CharacterId, Omit<Lines, 'twist' | 'open'>>> = {
  talker: { shove: ['My brother-in-law says I give too much away.', 'I shouldn’t tell you this. I will, though.'], doubt: ['Name one other person who’d want it.'], dare: ['Well, you know where the door is. Lovely door.'], good: ['Did I say that out loud?', 'Oh, you’re good. My wife will say so.'], eager: ['Somebody’s in a hurry. I do love a hurry.'], offended: ['Now I’ve got nothing to say. That’s never happened.'], hand: ['Go on, then. Before I talk myself out of it.'], gone: ['I’ll tell people about this. At length.'] },
  stone: { shove: ['No.', 'That is the figure.'], doubt: ['Prove it.'], dare: ['Door’s there.'], good: ['Hm.'], eager: ['Hm. Keen.'], offended: ['Careful.'], hand: ['Done. If you are.'], gone: ['No.'] },
  friend: { shove: ['After everything I’ve done for you?', 'I’m only thinking of you, darling.'], doubt: ['You’d tell me if there was someone else.'], dare: ['You’d never walk out on me.'], good: ['You are a wicked thing. Oh, all right.'], eager: ['There’s no rush between friends, is there?'], offended: ['I’m not angry. I’m hurt.'], hand: ['Friends, then?'], gone: ['And I brought biscuits.'] },
  shouter: { shove: ['It’s DAYLIGHT ROBBERY!', 'I have NEVER been so insulted!'], doubt: ['Ha! And who ELSE is asking?'], dare: ['GO, then! GO!'], good: ['…Fair point.'], eager: ['HA! You want it more than I do!'], offended: ['Hands OFF!'], hand: ['Oh, blast you. Shake.'], gone: ['OUT! No, stay. I’M going!'] },
  pro: { shove: ['Let’s look at that from my side.', 'I was hoping you’d open there.'], doubt: ['And your alternative is?'], dare: ['Do take your time leaving.'], good: ['Nicely done.'], eager: ['Thank you. That told me a lot.'], offended: ['I think we both know that was clumsy.'], hand: ['I can live with that. Can you?'], gone: ['No hard feelings. No deal, either.'] },
  desperate: { shove: ['Please. I’ve told them at home it’s settled.', 'I can’t go lower. I can’t.'], doubt: ['There’s nobody else. Is there?'], dare: ['You wouldn’t just leave?'], good: ['Yes. Yes, all right. Yes.'], eager: ['Oh thank God.'], offended: ['Don’t. Please don’t.'], hand: ['Just say yes.'], gone: ['I’ll think of something. I’ll have to.'] },
};
const TWIST: Partial<Record<PlaceId, string>> = {
  office: 'I ought to mention: I’m seeing someone else at four.', transfer: 'Another club’s sent a car.', brand: 'There’s a younger face outside.', label: 'The other lot heard your record.', settlement: 'We’ve found a witness.', union: 'There’s a van at the gate. With new men in it.', embassy: 'The other delegation has arrived. Early.',
  study: 'Matron has a view on this.', campus: 'I have the police on the telephone.', startup: 'We’re also talking to the people downstairs.', appeal: 'Someone’s written in about you.', feud: 'My manager’s here. He’s brought a photographer.',
};
const OPEN: Partial<Record<PlaceId, string>> = {
  office: 'Shall we?', transfer: 'Nice boots. What do they cost?', brand: 'We love you. Up to a point.', label: 'It’s a good song. Is it a good price?', settlement: 'My client’s car would like a word.', union: 'Same money. More hours. Tea?', embassy: 'It’s only a small island.', study: 'So you want the field back.', campus: 'You are sitting on my carpet.', startup: 'You have until the coffee gets cold.', appeal: 'Tell me why I should open that door.', feud: 'I’m only here for the trophy.',
};
export const linesFor = (place: PlaceId, id: CharacterId): Lines => ({ ...VOICE[id], open: [OPEN[place] ?? 'Shall we?'], twist: [TWIST[place] ?? 'I ought to mention: there’s someone else.'] });

export const HOUSE = {
  seller: ['My mother died in this room. Happily.', 'I can’t. I’ve measured for the new curtains.', 'It’s worth more than that to me.'], buyer: ['Is that wall meant to be wet?', 'It’s smaller than the photograph.', 'We did see a nicer one.'], answered: ['Well. When you put it like that.', 'Oh. I hadn’t seen it that way.'],
  flaw: ['What’s that on the wall?'], stuck: ['Not a penny more! Not a penny less!'], came: ['Wait! Don’t go!'], twist: ['Hello? We’ve come about the house.'], eager: ['You’re awfully keen, aren’t you?'], hand: ['And that includes the shed?'], gone: ['We’ll leave it, thank you.'],
};
export const CLASS = {
  caught: ['Thank you, that’s quite far enough.', 'I’ll have that back at four.', 'And sit.'], joke: ['Why did the Romans build straight roads? No corners to hide round.', 'What’s black, white and read all over? Your report.'], ball: ['Well, I’ll just pop this back in the cupboard.'], nag: ['Settle down. Settle DOWN.', 'Now then. Now THEN.'], twist: { snow: ['SNOW!'], van: ['ICE CREAM!'], wasp: ['WASP!'] }, hand: ['Please may we have the ball?'], roar: ['…'], gone: ['Is it home time?'], start: ['Ten minutes’ peace. Then the ball. Do we have a bargain?'],
} as const;
export const SHOW = {
  theatre: { twist: ['Sorry! Am I next?'], hand: ['Thank you. We’ll… no. You’ll do.'], gone: ['Next!'], eager: ['Yes, we saw.'], doubt: ['Anything else?'], dare: ['We’ve really seen enough.'], wait: ['Wait. Come back.'] },
  gala: { twist: ['A little bird says there’s another charity upstairs.'], hand: ['Put me down for the roof.'], gone: ['Is there pudding?'], eager: ['We do know, dear. It’s on the menu.'], doubt: ['And who is it all for?'], dare: ['Is it nearly the raffle?'], wait: ['Oh, don’t stop there!'] },
  studio: { twist: ['We’re also seeing the one from the other channel.'], hand: ['Same time next week?'], gone: ['We’ll go with the dog.'], eager: ['You did that already.'], doubt: ['What else have you got?'], dare: ['I think we’re done here.'], wait: ['Hold on. Hold on.'] },
  board: { twist: ['There is another candidate. He has shot something.'], hand: ['Welcome aboard. Mind the step.'], gone: ['Thank you. Left at the lift.'], eager: ['One waits to be asked.'], doubt: ['Anything to add?'], dare: ['That will be all.'], wait: ['One moment. Sit.'] },
} as const;
export const BACK = {
  count: ['Count it with me. I like company.', 'All there. You can trust me.'], pause: ['…'], caught: ['Now how did that get in there?', 'Good eyes. Bad manners.'], fooled: ['Pleasure.', 'Lovely. Next.'], reach: ['Let’s just have a little hold of it.'], doubt: ['And who’ve you told about this?'], dare: ['Take it home, then. Long walk.'], came: ['Sit down. Sit down. I was joking.'], eager: ['Jumpy.', 'Nobody asked you.'], flinch: ['What are you looking at?'], twist: ['Nobody move. Nobody breathe.'], hand: ['Then we’re friends. Shake.'], gone: ['We never met.'],
} as const;
