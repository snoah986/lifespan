/** The few words people say when they think they heard something. */
import { byCity } from '../../world/countries';
import { TROPHY_NAME } from './goods';
import { dab } from './pen';
import type { WatcherKind } from './plan';

export type SayId = 'who' | 'oi' | 'nothing' | 'santa' | 'favour' | 'help' | 'thief' | 'calm' | 'please' | 'hero' | 'mate' | 'poorly' | 'thanks' | 'customer' | 'back' | 'purse';
const COMMON: Readonly<Record<SayId, readonly string[]>> = {
  who: ['Hello?', 'Is that you?', 'Who’s there?', 'Did you hear that?'], oi: ['Oi!', 'You there!', 'Stop right there!'], nothing: ['Pipes, probably.', 'Must be the cat.', 'I need a holiday.', 'This job…'], santa: ['Are you Father Christmas?'],
  favour: ['I saw nothing. We’re even.'], help: ['There’s a man in here!', 'Help! Somebody!'], thief: ['Excuse me!', 'Have you paid for that?', 'Stop, thief!'], calm: ['Nearly done.', 'Nobody’s hurt.', 'Easy now.', 'Look at the floor.'], please: ['Please…', 'I’ve got kids.', 'Oh God.', 'Take it. Just go.'], hero: ['I’ll have him…', 'Think you’re hard?'],
  mate: ['Come on, come on!', 'He’s looking at me!', 'I don’t like this!'], poorly: ['My chest…'], thanks: ['…Thank you.'], customer: ['Are you still op… oh.'], back: ['Is somebody there?', 'Hello?'], purse: ['My bag! Stop!', 'That’s my rent!'],
};
const BY_KIND: Partial<Record<WatcherKind, Partial<Record<SayId, readonly string[]>>>> = {
  sleeper: { who: ['Arthur, is that you?', 'Did you leave the tap on?', 'Cat? Is that you?'], oi: ['Get out of my house!'], nothing: ['It’s this house, settling.', 'Back to bed.'] },
  granny: { who: ['I’m not deaf, you know.'], nothing: ['Mice again.'], help: ['There’s a burglar in the hall!'] }, child: { nothing: ['Oh. He’s gone.'] },
  cleaner: { who: ['Mind my wet floor!'], nothing: ['Haunted, this place.'], help: ['Burglars!'] }, clerk: { who: ['Is that the auditor?'], nothing: ['Where was I. Carry the four.'], oi: ['I shall ring somebody!'] },
  screw: { who: ['Who’s out of bed?'], oi: ['Stand still, that man!'], nothing: ['Quiet night.'] }, police: { who: ['Evening. Who’s that?'], nothing: ['Only a fox.'] }, docker: { who: ['That you, Terry?'], nothing: ['Rats.'] }, boss: { who: ['Which one of you is that?'], oi: ['Thief! In MY place!'] }, guard: { nothing: ['Rats.', 'Pipes, probably.', 'Tea, I think.'] },
  assistant: { who: ['Can I help you?'], nothing: ['Just looking, I suppose.'] }, plain: { who: ['Funny…'], nothing: ['Could have sworn…'] },
};
const NEW_YORK: Partial<Record<SayId, readonly string[]>> = { santa: ['Are you Santa Claus?'], oi: ['Hey! You!', 'Hold it, pal!', 'Freeze!'], who: ['Who’s that?', 'That you, Frankie?', 'Somebody there?'], nothing: ['Steam pipes.', 'This building, I swear.', 'Forget it.'], favour: ['Didn’t see you. We’re square.'], thief: ['You gonna pay for that?', 'Hey! Stop!'] };
const BERLIN: Partial<Record<SayId, readonly string[]>> = { santa: ['Bist du der Weihnachtsmann?'], oi: ['Halt! Stehen bleiben!', 'He! Sie da!'], who: ['Hallo? Wer ist da?', 'Dieter, bist du das?'], nothing: ['Nur die Heizung.', 'Ach, die Katze.'], favour: ['Nichts gesehen. Wir sind quitt.'], thief: ['Haben Sie das bezahlt?', 'Haltet den Dieb!'] };

export function lineFor(id: SayId, kind: WatcherKind | undefined, city: string, seed: number): string {
  const local = byCity<Partial<Record<SayId, readonly string[]>>>(city as never, { london: {}, new_york: NEW_YORK, berlin: BERLIN });
  const pool = local[id] ?? (kind ? BY_KIND[kind]?.[id] : undefined) ?? COMMON[id]; return pool[Math.floor(dab(seed, 3) * pool.length)]!;
}
export const trophyLine = (id: string): string => TROPHY_NAME[id] ?? 'Worth nothing';
