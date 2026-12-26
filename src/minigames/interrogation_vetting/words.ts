/**
 * The Room — everything anybody says. Questions are eight words or fewer and answers three, because they are read
 * while a heart is going. Every topic has the same three answers twice over: once when it is first asked, and once,
 * in different words, when it comes back.
 */
import { byCity } from '../../world/countries';
import type { City } from '../../world/historyTypes';
import type { IconId } from './icons';
import type { VenueId } from './skins';

export interface Answer { readonly id: string; readonly icon: IconId; readonly say: string; readonly again: string }
export interface Topic {
  readonly id: string;
  readonly ask: readonly string[];
  readonly recall: readonly string[];
  /** The third is the one you would rather not own up to. */
  readonly answers: readonly [Answer, Answer, Answer];
}
const a = (id: string, icon: IconId, say: string, again: string): Answer => ({ id, icon, say, again });
const topic = (id: string, ask: string[], recall: string[], x: Answer, y: Answer, z: Answer): Topic => ({ id, ask, recall, answers: [x, y, z] });

/** Pleasantries. Nobody is only being pleasant. */
export function smallTalk(city: City): Topic[] {
  const ride = byCity(city, { london: a('ride', 'bus', 'On the bus', 'Bus stops outside'), new_york: a('ride', 'train', 'The subway', 'Station’s right there'), berlin: a('ride', 'tram', 'By tram', 'Tram stops outside') });
  const film = byCity(city, { london: 'The pictures', new_york: 'The movies', berlin: 'The cinema' });
  const game = byCity(city, { london: 'The match', new_york: 'The ball game', berlin: 'The football' });
  return [
    topic('travel', ['Find us all right? How’d you come?', 'Filthy morning. How did you get here?'], ['Dry shoes. How did you come, again?', 'It was pouring. You came how?'], ride, a('walk', 'shoe', 'I walked', 'I wiped them'), a('cab', 'cab', 'Took a cab', 'Cab, door to door')),
    topic('tea', ['Something hot? How do you take it?', 'Tea’s coming. How d’you like it?'], ['I forget. How do you take it?', 'Whose cup is this? Yours is…?'], a('milk', 'milk', 'Just milk', 'The milky one'), a('black', 'cup', 'Black', 'The black one'), a('sugar', 'sugar', 'Three sugars', 'The sweet one')),
    topic('weekend', ['Nice weekend? Do anything?', 'What did you do with Saturday?'], ['Saturday. What was it, again?', 'Enjoy yourself on Saturday, did you?'], a('film', 'cinema', film, 'Good film, thanks'), a('chores', 'broom', 'Swept the stairs', 'My stairs shine'), a('game', 'ball', game, 'We lost')),
    topic('pet', ['Hairs on your sleeve. Cat or dog?', 'Is that a cat hair?'], ['Who’s feeding it while you’re here?', 'What’s its name, your little friend?'], a('cat', 'cat', 'The cat’s', 'Cats manage'), a('dog', 'dog', 'The dog’s', 'He’s next door'), a('coat', 'coat', 'It’s the coat', 'Feeding what?')),
    topic('food', ['You’ve eaten, I hope?', 'What did you have for breakfast?'], ['Breakfast. Remind me?', 'Hungry yet? After that breakfast?'], a('egg', 'egg', 'Boiled egg', 'An egg lasts'), a('toast', 'toast', 'Some toast', 'It was toast'), a('nil', 'plate', 'Not a crumb', 'What breakfast?')),
    topic('family', ['Big family, have you?', 'Any brothers? Sisters?'], ['And who’s the clever one at home?', 'Who gets the house, then?'], a('sister', 'sister', 'One sister', 'My sister'), a('brothers', 'brothers', 'Two brothers', 'The boys do'), a('only', 'solo', 'Just me', 'Me, by default')),
  ];
}

const FILE: Readonly<Record<'police' | 'vetting' | 'intel' | 'board' | 'parole', readonly Topic[]>> = {
  police: [
    topic('who', ['Who were you with?', 'On your own, were you?'], ['Two cups on the table. Whose?', 'Who bought the second coffee?'], a('alone', 'solo', 'On my own', 'Both were mine'), a('brother', 'brothers', 'My brother', 'My brother’s'), a('lady', 'lady', 'A lady friend', 'Hers')),
    topic('where', ['Nine o’clock Tuesday. Where were you?', 'Where were you Tuesday night?'], ['It rained at nine. Did you get wet?', 'Tuesday night. Say it once more?'], a('pub', 'pint', 'In the bar', 'Only inside'), a('home', 'house', 'At home', 'Not indoors'), a('river', 'river', 'By the river', 'To the skin')),
    topic('carry', ['What was in your hand?', 'You were carrying something. What?'], ['It was heavy, wasn’t it?', 'And where is it now?'], a('parcel', 'parcel', 'A parcel', 'I posted it'), a('brolly', 'umbrella', 'An umbrella', 'Behind the door'), a('case', 'suitcase', 'A suitcase', 'Under the bed')),
    topic('when', ['What time did you get in?', 'When did you go to bed?'], ['The last bus was at ten. So?', 'The neighbour heard your door. When?'], a('nine', 'clock9', 'About nine', 'I’d beaten it'), a('ten', 'clock10', 'Ten sharp', 'I was on it'), a('midnight', 'clock12', 'Gone midnight', 'So I walked')),
    topic('money', ['Where did the money come from?', 'Quite a roll of notes. From where?'], ['And who’d vouch for that money?', 'Tell me about the money again.'], a('wages', 'wages', 'Overtime', 'My foreman'), a('aunt', 'letter', 'From my aunt', 'She wrote to me'), a('horse', 'horse', 'A horse', 'The bookmaker')),
    topic('cut', ['How did you cut your hand?', 'Nasty, that hand. What did it?'], ['Does it still hurt? What was it?', 'The doctor asked how. You said…?'], a('tin', 'tin', 'Opening a tin', 'Peaches, in syrup'), a('cat', 'cat', 'The cat', 'She was sorry'), a('glass', 'glass', 'Broken window', 'It was the glass')),
  ],
  vetting: [
    topic('holiday', ['Where was your last holiday?', 'You took a fortnight off. Where?'], ['Lovely tan. From where, again?', 'Who stamped your passport?'], a('hills', 'mountain', 'The mountains', 'Nobody up there'), a('beach', 'beach', 'The seaside', 'It’s only sand'), a('abroad', 'train', 'A night train', 'A man in furs')),
    topic('letters', ['Who writes to you every month?', 'Whose handwriting is this?'], ['Another envelope came. From…?', 'What do they write about?'], a('aunt', 'aunt', 'My aunt', 'Her hip'), a('bank', 'wages', 'The bank', 'My overdraft'), a('friend', 'chess', 'A chess friend', 'Knight to c3')),
    topic('debts', ['Do you owe anybody money?', 'Any debts we should know about?'], ['Who do you pay every Friday?', 'If they called it in, who calls?'], a('none', 'purse', 'Not a penny', 'Nobody at all'), a('tailor', 'scissors', 'My tailor', 'He threatens hems'), a('horse', 'horse', 'A bookmaker', 'A man called Vic')),
    topic('drink', ['What do you drink? Honestly.', 'And after work you have…?'], ['The office party. What was in the glass?', 'Your round. What’s yours?'], a('water', 'cup', 'Coffee, mostly', 'Same, black'), a('beer', 'pint', 'A beer', 'Just the half'), a('whisky', 'bottle', 'Whisky', 'The good malt')),
    topic('friend', ['Who’s your oldest friend?', 'Who knows you best?'], ['Who would we ring about you?', 'Who taught you to keep quiet?'], a('sister', 'sister', 'My sister', 'She’d say yes'), a('teacher', 'book', 'An old teacher', 'He’s in the book'), a('painter', 'paint', 'A painter', 'Try the café')),
    topic('society', ['Join anything at college?', 'Which club took your Thursdays?'], ['Thursdays. Remind me?', 'Still pay your subscription, do you?'], a('choir', 'note', 'The choir', 'I sing for free'), a('chess', 'chess', 'Chess', 'Pawns only'), a('march', 'flag', 'The marching sort', 'My feet gave out')),
  ],
  intel: [
    topic('notice', ['What did you notice in the lobby?', 'Who was waiting downstairs?'], ['The lobby again. What was there?', 'Describe the lobby in one word.'], a('plant', 'plant', 'A dead plant', 'Unwatered'), a('man', 'paper', 'A man reading', 'Upside down'), a('clock', 'clock9', 'I missed it', 'Nothing, sir')),
    topic('told', ['Who knows you’re here today?', 'Who did you tell?'], ['So who’ll ask how it went?', 'And tonight, who gets told?'], a('nobody', 'solo', 'Nobody', 'Not a soul'), a('mother', 'aunt', 'My mother', 'She thinks dentist'), a('pub', 'pint', 'The whole bar', 'Everyone, frankly')),
    topic('tongue', ['Which language do you dream in?', 'Any languages?'], ['Say something in it, then.', 'Where did you pick that up?'], a('french', 'bottle', 'French', 'Un peu'), a('russian', 'chess', 'Russian', 'Nichevo'), a('none', 'cup', 'English, loudly', 'I’ll shout it')),
    topic('keys', ['Ever lost anything important?', 'What have you left on a train?'], ['The lost property office rang. About?', 'And did you get it back?'], a('brolly', 'umbrella', 'An umbrella', 'Gone for good'), a('never', 'key', 'Never', 'Nothing to find'), a('papers', 'suitcase', 'Some papers', 'A nun had them')),
    topic('tailed', ['You were followed here. By whom?', 'Anyone behind you this morning?'], ['The one behind you. Describe them.', 'You’re sure who it was?'], a('cab', 'cab', 'A grey cab', 'Four wheels'), a('lady', 'lady', 'A blue hat', 'She had a hat'), a('none', 'shoe', 'I saw nobody', 'Who?')),
    topic('why', ['Why do you want this?', 'Why us?'], ['Give me the reason once more.', 'Sleep on it. Same reason?'], a('duty', 'flag', 'To serve', 'It’s still duty'), a('puzzle', 'book', 'I like puzzles', 'Crosswords, sir'), a('bored', 'plate', 'I was bored', 'I still am')),
  ],
  board: [
    topic('why', ['Why do you want a commission?', 'Why should we have you?'], ['Your reason again, for the Major?', 'And in one word, your reason?'], a('family', 'medal', 'Family trade', 'My grandfather'), a('sea', 'ship', 'To see places', 'Anywhere, sir'), a('pay', 'wages', 'The pay', 'Regular meals')),
    topic('led', ['What have you ever led?', 'Ever been in charge of anything?'], ['And did they follow you?', 'How many of them were there?'], a('team', 'ball', 'A football team', 'Eleven of them'), a('choir', 'note', 'A choir', 'Off a cliff'), a('queue', 'bus', 'A bus queue', 'For two stops')),
    topic('fear', ['What frightens you?', 'Everybody’s afraid of something. You?'], ['How do you cope with it?', 'And if one was in here now?'], a('height', 'ladder', 'Ladders', 'I look up'), a('spider', 'spider', 'Spiders', 'Newspaper, sir'), a('mother', 'aunt', 'My mother', 'I telephone her')),
    topic('river', ['Six men, one plank. What first?', 'A river, no bridge. What do you do?'], ['And the river, how did you cross?', 'Same river, at night. Same plan?'], a('ask', 'brothers', 'Ask the men', 'They’d know, sir'), a('swim', 'river', 'I swim first', 'Wetly, sir'), a('wait', 'clock12', 'Wait for orders', 'Still waiting, sir')),
    topic('mile', ['How far can you run?', 'Keep fit, do you? How?'], ['And how were you afterwards?', 'You’ll show us that outside?'], a('ten', 'shoe', 'Ten miles', 'Pink, sir'), a('bike', 'bike', 'I cycle', 'With clips on'), a('bus', 'bus', 'For a bus', 'I missed it')),
    topic('mistake', ['Your worst mistake?', 'What did you last get wrong?'], ['And what did it cost?', 'Who cleared up after you?'], a('window', 'glass', 'I broke something', 'One window'), a('late', 'clock10', 'I was late', 'Only an hour'), a('none', 'solo', 'None, sir', 'Nothing, ever')),
  ],
  parole: [
    topic('meet', ['Who’ll be at the gate?', 'Who’s meeting you that morning?'], ['The bus or a lift, from the gate?', 'And who has your door key?'], a('mum', 'aunt', 'My mother', 'Mum’s got it'), a('sister', 'sister', 'My sister', 'She’ll drive me'), a('nobody', 'gate', 'Nobody', 'I’ll walk')),
    topic('bed', ['Where will you sleep?', 'What address do we write down?'], ['Whose rules, where you’re living?', 'Is it quiet there, at night?'], a('hostel', 'bed', 'The hostel', 'Lights off, ten'), a('sister', 'house', 'My sister’s', 'She has twins'), a('sofa', 'sofa', 'A mate’s sofa', 'Not once')),
    topic('work', ['And work? What’s lined up?', 'Who’s going to employ you?'], ['What time would you start?', 'Will they write to us?'], a('garage', 'spanner', 'A garage', 'Eight, overalls on'), a('bakery', 'toast', 'A bakery', 'Four, in flour'), a('none', 'plate', 'Nothing yet', 'When they’ll have me')),
    topic('friday', ['Friday night. Where are you?', 'What do you do with a Friday?'], ['And if an old friend rings, Friday?', 'So Fridays. Tell me again?'], a('fish', 'fish', 'Fishing', 'I’m on the bank'), a('choir', 'note', 'The choir', 'I’m singing'), a('pub', 'pint', 'I’d be tempted', 'It’d be hard')),
    topic('letters', ['Who’s been writing to you?', 'You had a letter. From?'], ['Did you write back?', 'What did the letter want?'], a('mum', 'letter', 'My mother', 'Every Sunday'), a('teacher', 'book', 'My teacher', 'He marks them'), a('mate', 'brothers', 'An old mate', 'I burned it')),
    topic('day', ['What do you remember of that day?', 'Tell us about the worst day.'], ['And at night, what comes back?', 'What do you think of, now?'], a('noise', 'glass', 'The noise', 'I hear it'), a('rain', 'umbrella', 'The rain', 'It still rains'), a('face', 'solo', 'Their face', 'I see them')),
  ],
};
export const fileTopics = (venue: VenueId): readonly Topic[] => FILE[venue as keyof typeof FILE] ?? FILE.police;

/** They say they have something. Look at the hands, not the words. */
const CLAIMS: Readonly<Record<keyof typeof FILE, readonly string[]>> = {
  police: ['We have a photograph.', 'Somebody saw you.', 'Your brother’s told us everything.', 'We found the ticket.', 'It’s all in here.', 'There’s a signature. Yours.', 'The landlord remembers you.', 'We’ve been to your room.'],
  vetting: ['We’ve read the letters.', 'Your bank was very helpful.', 'There’s a photograph.', 'A colleague came to see us.', 'It’s all in the file.', 'We know about the hotel.', 'Your neighbour keeps a diary.'],
  intel: ['We’ve had you watched.', 'Your tutor wrote to us.', 'We have the photograph.', 'We know who you telephoned.', 'It’s in your file.', 'The porter keeps a list.', 'We’ve met your friend.'],
  board: ['Your headmaster wrote to us.', 'We have your school report.', 'The sergeant saw you.', 'We know about the boat.', 'It’s in your papers.', 'We rang your last employer.'],
  parole: ['The wing has written to us.', 'There’s an entry in the book.', 'We know about the fight.', 'Somebody has written to us.', 'It’s all in the report.', 'We’ve seen the visitors’ list.'],
};
export const claimsFor = (venue: VenueId): readonly string[] => CLAIMS[venue as keyof typeof FILE] ?? CLAIMS.police;

export const CAUGHT: readonly string[] = ['That isn’t what you said.', 'You told me something else.', 'Let me read you your own words.', 'Earlier it was different.'];
export const CALLED: readonly string[] = ['Well. It’s… being typed.', 'It’s with a colleague.', 'We’ll come back to that.', 'That will be in the post.'];
export const OPENED: readonly string[] = ['There. Is that you?', 'Since you ask.', 'I’d hoped you wouldn’t.'];
export const SHIELD: readonly string[] = ['My client misspoke.', 'Let’s rephrase that.'];
export const COAT: Readonly<Record<keyof typeof FILE, readonly string[]>> = {
  police: ['Your coat. Oh, one last thing.', 'Mind the step. Just one thing.'], vetting: ['That’s everything. Oh, before you go.', 'Your pass, please. Oh, and…'],
  intel: ['We’ll write. Or we won’t. Oh…', 'The other door. Oh, one thing.'], board: ['That will be all. Oh, one thing.', 'Dismissed. No, wait.'], parole: ['Thank you. You may go. Oh…', 'We’ll write to you. One thing.'],
};
export const coatLines = (venue: VenueId): readonly string[] => COAT[venue as keyof typeof FILE] ?? COAT.police;

/** The respectable way of saying nothing. */
export function heldTongue(venue: VenueId, city: City, beside = false): { say: string; icon: IconId } {
  if (beside) return { icon: 'hush', say: venue === 'police' ? 'No comment' : 'A moment, please' };
  if (venue === 'police') return { icon: 'briefcase', say: byCity(city, { london: 'My solicitor, please', new_york: 'My lawyer, please', berlin: 'My lawyer, please' }) };
  if (venue === 'parole') return { icon: 'hush', say: 'I need a moment' };
  if (venue === 'board') return { icon: 'hush', say: 'I don’t know, sir' };
  return { icon: 'hush', say: 'I’d rather not' };
}
/** The last thing anybody says to you, by how it went. */
export const PARTING: Readonly<Record<keyof typeof FILE, Readonly<Record<'clear' | 'doubt' | 'caught', string>>>> = {
  police: { clear: 'Mind how you go.', doubt: 'Don’t leave town.', caught: 'Sit down again, would you?' },
  vetting: { clear: 'Welcome aboard. You were never here.', doubt: 'We may ring your aunt.', caught: 'Two answers. One question.' },
  intel: { clear: 'You’ll hear a knock.', doubt: 'We’ll be about.', caught: 'Two answers. One question.' },
  board: { clear: 'Get your hair cut, Lieutenant.', doubt: 'We’ll let you know.', caught: 'Which was it, eh?' },
  parole: { clear: 'Good luck to you.', doubt: 'Six months. We’ll look again.', caught: 'We heard two different answers.' },
};
export const partingFor = (venue: VenueId): Readonly<Record<'clear' | 'doubt' | 'caught', string>> => PARTING[venue as keyof typeof FILE] ?? PARTING.police;

// ---------------------------------------------------------------------------------------------------------------------
// The press room

export type LineId = 'never' | 'sorry' | 'private';
export type PressVenue = 'sting' | 'feud' | 'junket';
export const pressVenue = (v: VenueId): PressVenue => (v === 'feud' || v === 'junket' ? v : 'sting');
export const LINES: readonly { id: LineId; icon: IconId; say: Readonly<Record<PressVenue, string>>; again: string }[] = [
  { id: 'never', icon: 'cross', say: { sting: 'It never happened', feud: 'I never said it', junket: 'We never quarrelled' }, again: 'Still never happened' },
  { id: 'sorry', icon: 'heart', say: { sting: 'I am sorry', feud: 'I apologise', junket: 'I behaved badly' }, again: 'Still sorry' },
  { id: 'private', icon: 'key', say: { sting: 'It is private', feud: 'That stays private', junket: 'That’s our business' }, again: 'Still private' },
];
const PRESS_ASK = ['Is it true about', 'What about', 'Any comment on', 'Who knew about', 'Are you sorry about', 'Why keep quiet about', 'When did you hear about', 'Tell us about'] as const;
const PRESS_OPENER: Readonly<Record<PressVenue, string>> = { sting: 'So. Did it happen?', feud: 'Did you say it?', junket: 'Did you two fall out?' };
const PRESS_THING: Readonly<Record<PressVenue, readonly string[]>> = {
  sting: ['the envelope', 'the yacht', 'Room Nine', 'the missing money', 'the photographs', 'the other phone call', 'the letter', 'the weekend away'],
  feud: ['the thrown drink', 'the second verse', 'the wedding', 'the dressing room door', 'the wig', 'the slap', 'the lawyers', 'the parrot'],
  junket: ['the love scene', 'the reviews', 'your accent', 'the sequel', 'the stunt horse', 'the director', 'the empty seats', 'the moustache'],
};
export const pressOpener = (v: PressVenue): string => PRESS_OPENER[v];
export const pressQuestions = (v: PressVenue): string[] => PRESS_ASK.flatMap((q) => PRESS_THING[v].map((t) => `${q} ${t}?`));
export const PAPER_CLAIMS: readonly string[] = ['I have it here in writing!', 'I’ve got the letter!', 'We’ve seen the bill!', 'It’s signed! Shall I read it?', 'We have a statement!'];
export const LAST_SHOUT: readonly string[] = ['One more! Which is it, then?', 'Before you go! Is that a yes?', 'Wait! Say that again?'];

/** What you mean to say, a mouthful at a time. */
export const SPEECH: Readonly<Record<LineId, readonly (readonly string[])[]>> = {
  never: [['Let me', 'be clear:', 'I was', 'at home', 'all evening'], ['That story', 'is simply', 'not true,', 'I’m afraid'], ['There was', 'no meeting', 'and no', 'envelope'], ['Nobody', 'who was there', 'says so', 'because nobody', 'was there']],
  sorry: [['I should', 'have known', 'better, and', 'I do now'], ['We let', 'people down.', 'We will', 'put it right'], ['It was', 'wrong, and', 'I say so', 'plainly'], ['No excuses.', 'I’ll be', 'making it up', 'to them']],
  private: [['My family', 'deserves', 'a quiet', 'weekend'], ['That stays', 'behind our', 'own front', 'door'], ['I’d rather', 'talk about', 'the work,', 'thank you'], ['You’ll forgive', 'me if I', 'leave that', 'at home']],
};
/** What your mouth would like to add. The first list ruins anybody; the others ruin whoever took that line. */
export const JUICY: readonly string[] = ['that old fraud', 'you vultures', 'for cash', 'I was drunk', 'off the record', 'the idiot', 'I’d do it again', 'who cares'];
export const AGAINST: Readonly<Record<LineId, readonly string[]>> = {
  never: ['only the once', 'so very sorry', 'my mistake', 'never again'], sorry: ['it never happened', 'not my fault', 'all lies', 'I deny it'], private: ['since March', 'with Dominic', 'in Room Nine', 'twice, on Sunday'],
};
export const headlineFor = (words: string): string => `“${words.replace(/[,.:]$/, '')}”`;

// ---------------------------------------------------------------------------------------------------------------------
// The doorstep

export const NIGHT: Topic = topic('night', ['Where were you last night?', 'Out late, were we? Where?'], ['Then whose is the umbrella?', 'So who drove you home?'], a('home', 'bed', 'Early night', 'Mine. I slept'), a('play', 'cinema', 'At the theatre', 'The theatre’s'), a('friend', 'lady', 'With a friend', 'My friend’s'));
const SHOUT_A = ['Is it over with', 'Have you rung', 'What do you say to', 'Seen today’s paper,', 'Are you living with', 'Did you really hit', 'Is that a present from', 'Who is'] as const;
export const shouts = (names: readonly string[]): string[] => SHOUT_A.flatMap((s) => names.map((n) => (s.endsWith(',') ? `${s} ${n}’s in tears!` : `${s} ${n}?`)));
export const NAMES: Readonly<Record<City, readonly string[]>> = {
  london: ['Pamela', 'Dominic', 'Lady Crewe', 'the drummer', 'Rex', 'Imogen', 'the vicar', 'Mr Pike'],
  new_york: ['Dolores', 'Vinnie', 'the senator', 'the drummer', 'Rhonda', 'Chip', 'the chauffeur', 'Mr Glass'],
  berlin: ['Annelie', 'Jürgen', 'the baroness', 'the drummer', 'Uschi', 'Matthias', 'the conductor', 'Herr Pohl'],
};
export const RETORTS: Readonly<Record<City, readonly string[]>> = {
  london: ['Get a proper job!', 'Oh, drop dead!', 'He started it!', 'Vultures!', 'Ask your wife!'],
  new_york: ['Take a hike!', 'Get a real job!', 'He started it!', 'Vultures!', 'Ask your wife!'],
  berlin: ['Get a proper job!', 'Oh, get lost!', 'He started it!', 'Vultures!', 'Ask your wife!'],
};

// ---------------------------------------------------------------------------------------------------------------------
// The corridor

export interface Favour { readonly id: string; readonly icon: IconId; readonly name: string; readonly tags: RegExp }
export const FAVOURS: readonly Favour[] = [
  { id: 'hospital', icon: 'hospital', name: 'a hospital', tags: /health|hospital|clinic|care|nhs/ },
  { id: 'bridge', icon: 'bridge', name: 'a bridge', tags: /transport|road|rail|infra|procure|growth/ },
  { id: 'school', icon: 'school', name: 'a school', tags: /school|educat|teach|youth/ },
  { id: 'houses', icon: 'house', name: 'new houses', tags: /hous|rent|home|land/ },
  { id: 'chair', icon: 'chair', name: 'a committee chair', tags: /procedure|committee|union|recognition|vote/ },
  { id: 'police', icon: 'helmet', name: 'more police', tags: /crime|police|order|justice|security/ },
  { id: 'factory', icon: 'factory', name: 'a factory', tags: /econom|industr|jobs|business|trade|tax/ },
  { id: 'park', icon: 'plant', name: 'a park', tags: /environment|green|licens|evening|culture/ },
];
/** What is in play today: whatever the bill is about first, then the usual things people want. */
export function favoursFor(clauses: readonly string[], seed: number): Favour[] {
  const about = clauses.map((c) => FAVOURS.find((f) => f.tags.test(c.toLowerCase()))).filter((f): f is Favour => f !== undefined);
  const rest = FAVOURS.map((_, i) => FAVOURS[(i * 3 + seed) % FAVOURS.length]!);
  return [...new Set([...about, ...rest])].slice(0, 4);
}
const WANT = ['My voters want', 'I need', 'Nothing without', 'I was promised', 'Get me', 'It comes down to', 'My price is', 'They’ll lynch me without'] as const;
export const wantLine = (f: Favour, i: number): string => `${WANT[i % WANT.length]!} ${f.name}.`;
export const wantLines = (): string[] => FAVOURS.flatMap((f) => WANT.map((_, i) => wantLine(f, i)));
/** What they say when they would rather you noticed what is under their arm. */
export const COY: readonly string[] = ['For me it’s about principle.', 'I’m a simple person.', 'I couldn’t possibly say.', 'You know what I need.', 'I ask for nothing. Really.'];
export const REMIND: readonly string[] = ['Remind me. What did I get?', 'And mine was…?', 'What did we shake on?', 'Say it again. My one.'];
export const THREATS: readonly string[] = ['Then I’m voting against.', 'I’ll walk. I mean it.', 'Count me out.', 'You’ve lost me.', 'I’ll tell the press.'];
