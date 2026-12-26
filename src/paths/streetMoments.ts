/**
 * Small things that happen near a crew: at school, on the estate, at parties, inside, with mothers, with the people
 * paid and unpaid to help. Data and two short functions. Most are for people who were never in it, because most
 * people who live beside this never are.
 */
import { systemCard } from '../engine/events';
import { clamp, playerAge, write, type Sim } from '../engine/sim';
import type { Card, CardChoice } from '../engine/state';
import { byRegion } from '../world/countries';
import { crewsNear, isYoungStyle } from '../world/crews';
import { currentTie, pushArea } from '../world/streets';
import type { StreetState } from '../world/streetState';
import { takeWayOut, type WayOut } from './belonging';
import { exits } from './beef';
import { nudge } from './effects';
import { clearOf, homeArea, homeCell, mark, myCrew, parentOf, streetRoll, yearNow } from './streetCore';

type Fx = { stress?: number; happy?: number; health?: number; wary?: number; heat?: number; standing?: number; conduct?: number; tests?: number; mum?: number; calm?: number };
interface Answer { id: string; label: string; hint: string; text: string; fx?: Fx }
interface Moment {
  id: string;
  /** In a crew, not in one, or either. */
  who: 'in' | 'near' | 'any';
  ages: readonly [number, number];
  years?: readonly [number, number];
  inside?: true;
  school?: true;
  title: string;
  body: string;
  answers: readonly Answer[];
}

/** {crew} the crew nearby, {mum} the parent, {place} the patch, {area} the district, {shop} {stairs} {police} by city. */
const MOMENTS: readonly Moment[] = [
  { id: 'gates', who: 'near', ages: [12, 16], school: true, title: 'At the gates', body: 'Two boys from {crew} are at the school gates at half past three, not waiting for anybody. A year nine is explaining something to them very fast. He sees you, and his face asks.', answers: [
    { id: 'go', label: 'Go and stand next to him', hint: 'Say the bus is here. There is no bus.', text: 'You say the bus is here. All four of you know there is no bus. He walks off beside you with his bag held in front of him, and tells you his name three streets later.', fx: { stress: 6, happy: 5, calm: 20 } },
    { id: 'staff', label: 'Fetch a teacher', hint: 'It takes four minutes to find one.', text: 'It takes four minutes. The boys have gone by then, but so has he, home, on the teacher’s insistence, in the teacher’s car.', fx: { calm: 30 } },
    { id: 'walk', label: 'Keep walking', hint: 'It is not about you.', text: 'It is not about you. He is off school on Monday, and on Tuesday.', fx: { happy: -4, wary: 6 } }] },
  { id: 'postcode', who: 'near', ages: [12, 19], title: 'Where are you from?', body: 'Nobody means it geographically. There are three of them at the bus stop in {place}, and one of them has a hood up in June. “Where you from?”', answers: [
    { id: 'nowhere', label: '“Nowhere. I’m going to my nan’s.”', hint: 'Everybody has a nan.', text: 'There is a pause. “Which nan?” says one of them, and another one laughs, and it goes out of the air like a tyre. You go to your nan’s, to be on the safe side.', fx: { wary: 8, stress: 4 } },
    { id: 'say', label: 'Tell them', hint: 'It is only a street. It is only ever a street.', text: 'It is the wrong street. You get a slap and lose a hat, and you are told, not unkindly, to go a different way next time. You go a different way for four years.', fx: { health: -3, stress: 8, wary: 14 } }] },
  { id: 'long_way', who: 'near', ages: [11, 18], title: 'The long way round', body: '{mum} has drawn you a map to school that does not go through {place}. It is twenty minutes longer. {mum} says it is for the exercise.', answers: [
    { id: 'long', label: 'Go the long way', hint: 'There is a park in it, to be fair.', text: 'You see a heron, once, on the long way. You never tell {mum} that you worked out what it was for.', fx: { happy: 2, wary: 5, mum: 4 } },
    { id: 'short', label: 'Go the way you always go', hint: 'You have lived here all your life.', text: 'Nothing happens. Nothing happens for two hundred days in a row, and {mum} stands at the window for every one of them.', fx: { mum: -3, stress: 2 } }] },
  { id: 'trainers', who: 'near', ages: [11, 15], school: true, title: 'New trainers', body: 'Your friend has new trainers. They cost more than {mum} makes in a week. He says his cousin got them for him. He does not have a cousin.', answers: [
    { id: 'ask', label: 'Ask him properly', hint: 'On your own, on the wall, with chips.', text: 'He tells you about half of it, and looks behind him while he does. You tell him he can stay at yours whenever. He stays at yours eleven times that winter. He finishes school.', fx: { happy: 6, calm: 25 } },
    { id: 'jealous', label: 'Say they are nice', hint: 'They are nice.', text: 'They are nice. By the summer he has a second phone and no time, and then a different school, and then nobody mentions him.', fx: { happy: -5 } }] },
  { id: 'assembly', who: 'any', ages: [12, 16], school: true, title: 'A man in a tracksuit', body: 'There is an assembly. A man in a tracksuit shows the hall a photograph of his son. Somebody at the back laughs. The man waits. He has obviously done this a great many times, and he is very good at waiting.', answers: [
    { id: 'listen', label: 'Listen', hint: 'He is only asking for fifteen minutes.', text: 'He says his son liked custard. That is the part you remember, twenty years on, in a supermarket.', fx: { wary: 10, calm: 10 } },
    { id: 'after', label: 'Speak to him afterwards', hint: 'He will be stacking the chairs.', text: 'You help him stack chairs. He asks what you like doing, and writes it down, and three weeks later a letter comes about a course. He had remembered your surname.', fx: { happy: 6, wary: 8, calm: 20 } }] },
  { id: 'railings', who: 'near', ages: [10, 60], title: 'Flowers on the railings', body: 'There are flowers on the railings in {place}. Football shirts, a birthday balloon, candles in jam jars. You did not know him. Everybody is telling each other they did not know him.', answers: [
    { id: 'stop', label: 'Stop for a minute', hint: 'Read one of the cards.', text: 'One of the cards is in a child’s handwriting and says see you at practice. A woman is straightening the shirts. She says thank you to you, for stopping. You had not done anything.', fx: { happy: -3, wary: 5 } },
    { id: 'help', label: 'Ask what they need', hint: 'It turns out to be a gazebo, and somebody to hold a list.', text: 'They need a gazebo, and a kettle, and somebody to hold a list. You hold the list until midnight. By the end of it you know the names of forty people you had been nodding to for years.', fx: { happy: 4, calm: 40 } }] },
  { id: 'tape', who: 'near', ages: [16, 80], title: 'Tape across the road', body: 'You cannot get home. There is tape across {place}, and an officer who looks nineteen, and a white tent. Your neighbours are standing about in slippers with the wrong coats on.', answers: [
    { id: 'saw', label: 'Tell them what you heard', hint: 'It was only a car, and a shout. And the time.', text: 'It was only a car, and a shout, and that the clock had just gone eleven. A detective comes back twice about the clock. You are told, much later, that it mattered.', fx: { stress: 9, happy: 3, calm: 30 } },
    { id: 'nothing', label: 'Say you heard nothing', hint: 'You have to live here.', text: 'You heard nothing. So did everybody. The young officer writes down nothing, eleven times, in the rain.', fx: { stress: 4, happy: -4 } }] },
  { id: 'hall', who: 'near', ages: [25, 80], title: 'The youth club', body: 'They are closing the youth club in {area}. There is a consultation, which is a table with a tablecloth. The woman who runs it has been there for nineteen years, and has brought her own biscuits to her own closure.', answers: [
    { id: 'fight', label: 'Help her fight it', hint: 'Letters, a petition, a councillor who hates being rung at home.', text: 'You ring the councillor at home. You ring him at home nine times. They find some money down the back of something. It is open on Tuesdays and Thursdays until you are old.', fx: { stress: 5, happy: 9, calm: 90 } },
    { id: 'sign', label: 'Sign the sheet', hint: 'Every little helps.', text: 'You sign. You are number thirty-one. It is flats now.', fx: { happy: -1, calm: -40 } }] },
  { id: 'door', who: 'near', ages: [20, 70], title: 'A boy on the landing', body: 'There is a boy sitting on your stairs at two in the morning in a school blazer. He says he is waiting for a friend. He has been waiting for a friend since Thursday.', answers: [
    { id: 'food', label: 'Bring him something to eat', hint: 'And sit on the step below.', text: 'He eats two platefuls without looking up. You sit on the step below, and do not ask. At four he says his mum’s number out loud, as if he were only checking that he still knew it. You ring it.', fx: { happy: 8, calm: 30 } },
    { id: 'ring', label: 'Ring somebody whose job it is', hint: 'They answer on the ninth ring.', text: 'They answer on the ninth ring. A tired man comes, with a car that has a blanket in it already.', fx: { happy: 4, calm: 25 } },
    { id: 'bed', label: 'Go to bed', hint: 'You have work.', text: 'He is not there in the morning. There is a school tie on the banister. You put it in a drawer, and do not know why.', fx: { happy: -6 } }] },
  { id: 'party_list', who: 'any', ages: [15, 24], title: 'Not on the list', body: 'It is somebody’s eighteenth, upstairs at a hall. At eleven, six people arrive who were not invited, and the music does not stop, but everybody’s shoulders do.', answers: [
    { id: 'leave', label: 'Get your friends and go', hint: 'Now. Coats can be fetched tomorrow.', text: 'You are at the end of the road when you hear it. You all stop, and then nobody says anything, and somebody starts counting who is here. Everybody is here.', fx: { stress: 8, wary: 14 } },
    { id: 'stay', label: 'Stay and see', hint: 'It is probably nothing.', text: 'There is a scuffle by the cake. A table goes over. The birthday girl’s aunt, who is five foot nothing, puts six people out of a fire door with a serving spoon. It is talked about for years.', fx: { stress: 5, happy: 3 } }] },
  { id: 'search', who: 'any', ages: [14, 30], title: 'Third time this month', body: '{police} stop you outside {shop}. It is the third time this month. You have your hands out before they ask, and one of them notices that, and has the grace to look at the pavement.', answers: [
    { id: 'polite', label: 'Get it over with', hint: 'Arms out. Yes. No. That’s my inhaler.', text: 'Yes. No. That’s my inhaler. You get a slip of paper with somebody else’s height on it. You have nine of them now, in a shoebox, because {mum} says to keep them.', fx: { stress: 5, happy: -4 } },
    { id: 'number', label: 'Ask for his number', hint: 'You are allowed to. You know you are allowed to.', text: 'You ask for his number, politely, and write it on your hand. {mum} writes a letter. {mum} writes excellent letters. Somebody comes round to apologise in a hat.', fx: { stress: 7, happy: 3, mum: 5 } }] },
  { id: 'cousin', who: 'near', ages: [13, 22], title: 'A lift home', body: 'A car slows down beside you. It is somebody’s cousin, with the window down. It is raining. He says get in, he is going your way. He has never once asked where you live.', answers: [
    { id: 'no', label: 'Say you like the rain', hint: 'You are going to be very wet.', text: 'You are very wet. He laughs, and says suit yourself, and drives next to you for a hundred yards to see if you mean it. You mean it.', fx: { wary: 9, health: -1 } },
    { id: 'yes', label: 'Get in', hint: 'It is only a lift.', text: 'It is only a lift. He drops you at your door. You had not told him which one it was.', fx: { stress: 9, wary: 6 } }] },
  { id: 'exam', who: 'in', ages: [15, 18], school: true, title: 'Two places at once', body: 'The exam is at nine. The phone goes at eight. It is just an hour, they say, just hold something, just stand somewhere. The hall doors shut at nine and they do not open again.', answers: [
    { id: 'exam', label: 'Turn the phone off', hint: 'Black pen. Clear pencil case.', text: 'You turn over the paper. It is about rivers. You know about rivers. For an hour and a half nobody on earth can reach you, and you are astonished by how quiet it is.', fx: { stress: -4, happy: 8, conduct: 8, tests: -1 } },
    { id: 'hold', label: 'Go and hold something', hint: 'There are resits.', text: 'You hold something. It is half past eleven before anybody comes for it. There are resits, but you have to be the sort of person who goes to them.', fx: { stress: 8, happy: -6, conduct: -10, tests: 1 } }] },
  { id: 'mum_drawer', who: 'in', ages: [13, 24], title: '{mum} has been in your room', body: '{mum} is sitting on your bed. On the blanket are the second phone, some money in a sock, and your swimming certificate, which must have been in the same drawer. {mum} is holding the swimming certificate.', answers: [
    { id: 'tell', label: 'Tell the truth', hint: 'All of it, or as much as you can get out.', text: 'You tell {mum}. It takes until it is dark. {mum} does not shout. {mum} asks who else’s mother knows, and gets up, and puts on a coat.', fx: { stress: -8, happy: 4, mum: 14, tests: -1, calm: 20 } },
    { id: 'lie', label: 'Say it is a friend’s', hint: 'It is always a friend’s.', text: 'You say it is a friend’s. {mum} says all right. {mum} leaves the certificate on the pillow.', fx: { stress: 7, mum: -10 } },
    { id: 'shout', label: 'Shout about privacy', hint: 'You are in the right about that, technically.', text: 'You are in the right, technically. {mum} moves the bolt on the front door that night from the inside to the outside, and then, an hour later, moves it back.', fx: { stress: 9, mum: -14, happy: -5 } }] },
  { id: 'mums', who: 'in', ages: [14, 40], title: 'Nine mothers', body: 'There are nine of them, in the car park in {place}, in good coats, on a Friday at eleven at night. They have a flask. They are not shouting at anybody. They are just standing exactly where you stand. {mum} is third from the left.', answers: [
    { id: 'home', label: 'Go home with {mum}', hint: 'Everybody is watching. Go anyway.', text: 'You walk across the car park. It takes about a year. {mum} gives you the lid of the flask. Behind you, one at a time, embarrassed, four others do the same.', fx: { happy: 7, mum: 16, tests: -2, calm: 60, standing: -6 } },
    { id: 'other', label: 'Stand somewhere else', hint: 'There are other car parks.', text: 'You stand somewhere else. On Saturday they are there too. There are eleven of them on Saturday.', fx: { stress: 6, mum: -4 } }] },
  { id: 'worker', who: 'in', ages: [13, 25], title: 'A woman with a van', body: 'She has been parked by {place} every Tuesday for a month. She has a football, a kettle and a terrible jacket. She has never asked you anything. Today she says: “If you could be anywhere at twenty-five, where?” And then waits, like somebody with nowhere to be.', answers: [
    { id: 'answer', label: 'Answer her', hint: 'You have never said it out loud.', text: 'You say it. It sounds stupid. She does not laugh. She says that she knows a man, and she does, it turns out: she knows a man about everything.', fx: { happy: 8, stress: -5, tests: -1, calm: 30 } },
    { id: 'joke', label: 'Say “rich”', hint: 'Everybody laughs.', text: 'Everybody laughs, and so does she. “Fair,” she says. She is there next Tuesday.', fx: { happy: 1 } }] },
  { id: 'younger', who: 'in', ages: [16, 32], title: 'He wants to be you', body: 'There is a boy of eleven who has started standing near you. He has your walk. He has got hold of a jacket like yours, two sizes too big. He asks if you need anything.', answers: [
    { id: 'send', label: 'Send him home', hint: 'Be horrible about it. It has to work.', text: 'You are horrible about it. You see his face go. He tells people for years afterwards what a pig you were. He is a plumber.', fx: { happy: 4, calm: 40 } },
    { id: 'use', label: 'Ask him to watch the stairs', hint: 'It is only watching.', text: 'It is only watching. He is so proud. He is still there at midnight, in the jacket, in the cold, because nobody told him he could stop.', fx: { happy: -5, standing: 3, tests: 1 } }] },
  { id: 'job', who: 'in', ages: [17, 35], title: 'A trial shift', body: 'Your aunt has got you a trial shift, six in the morning, in a kitchen. It pays for a week about what you can make on a Friday. There is an apron with somebody else’s name on it.', answers: [
    { id: 'go', label: 'Go', hint: 'Set two alarms.', text: 'You burn eleven things. The man shows you how to hold the knife, which he does not know is funny. At the end he says same time tomorrow, and you are so pleased that you have to go and stand in the yard.', fx: { happy: 9, stress: 3, tests: -1, heat: -4 } },
    { id: 'miss', label: 'Sleep through it', hint: 'There will be others.', text: 'There will be others. Your aunt does not say anything. She pays for the apron.', fx: { happy: -4 } }] },
  { id: 'funeral_suit', who: 'in', ages: [15, 35], title: 'The same suit', body: 'It is the third funeral you have worn this suit to. The sleeves are short now. The man in the shop on the corner sells you the same black tie, and does not take the money.', answers: [
    { id: 'stand', label: 'Stand with the family', hint: 'Not with the others.', text: 'You stand with the family. His little sister holds your sleeve through the whole of it, because it is the nearest one. You think about that sleeve for a very long time.', fx: { happy: -5, wary: 10, tests: -1 } },
    { id: 'others', label: 'Stand with the others', hint: 'Everybody has a T-shirt with his face on.', text: 'Everybody has a T-shirt with his face on. Somebody has already started talking about Saturday.', fx: { stress: 8, standing: 3 } }] },
  { id: 'court_gallery', who: 'in', ages: [16, 45], title: 'The public gallery', body: 'It is somebody else’s sentencing. He looks up for faces, and finds yours. The judge says a number. It takes everybody a second to do the sum of how old that makes him when it is over.', answers: [
    { id: 'write', label: 'Write to him', hint: 'Every month. About nothing.', text: 'You write about nothing: the weather, a dog, who has had a baby. He keeps all of them. He tells you so in eleven years’ time, in a café, holding a cup in both hands.', fx: { happy: 4, stress: 4 } },
    { id: 'go', label: 'Go before he sees your face', hint: 'He already has.', text: 'He already has.', fx: { happy: -5, stress: 5 } }] },
  { id: 'baby', who: 'in', ages: [18, 34], title: 'Somebody’s baby', body: 'One of yours has had a baby, and has brought her out to be looked at. Six people the police know by name stand in a ring in the cold, taking it in turns to hold her head properly.', answers: [
    { id: 'hold', label: 'Hold her', hint: 'She weighs nothing at all.', text: 'She weighs nothing. She gets hold of your finger, and does not let go of it, and nobody makes a joke. He is not out there next week, or the week after. You are glad. You are surprised by how glad.', fx: { happy: 7, tests: -1 } },
    { id: 'joke', label: 'Make a joke', hint: 'Somebody has to.', text: 'You make a joke, and it is a good one, and he laughs, and puts her back in the car very carefully, facing the right way.', fx: { happy: 2 } }] },
  { id: 'smoke', who: 'in', ages: [15, 30], years: [2008, 2050], title: 'Live', body: 'Somebody is filming, and it is live, and you are in the back of it. There are four hundred people watching. One of them types the name of the street you are on.', answers: [
    { id: 'move', label: 'Move everybody', hint: 'Now, not in a minute.', text: 'You get everybody inside. Four minutes later a car goes past, slowly, with its lights off, and then goes past again. Somebody says it was probably nothing. Nobody films anything for a week.', fx: { stress: 10, wary: 12 } },
    { id: 'wave', label: 'Wave', hint: 'Let them come.', text: 'You wave. It gets a lot of little hearts. Nobody comes. It is only later, in bed, that you start to feel your legs.', fx: { stress: 8, standing: 3, heat: 3 } }] },
  { id: 'inside_letter', who: 'in', ages: [15, 60], inside: true, title: 'A wing with a map', body: 'Somebody has a map in his head of who is on which landing, and from where. It is the same map as outside, but smaller, and with fewer places to stand. He tells you which queue is yours.', answers: [
    { id: 'queue', label: 'Stand in your queue', hint: 'It is only a queue.', text: 'You stand in your queue. The boy across the way, in the other one, is reading the same book as you. Neither of you can say so.', fx: { stress: 4, tests: 1 } },
    { id: 'class', label: 'Go to the class instead', hint: 'Bricklaying. Everybody is allowed to be bad at it.', text: 'It is bricklaying, and there are no queues in it. You build a wall with somebody you were supposed to have hurt, outside. It is not a good wall. You are both quite proud of it.', fx: { happy: 6, stress: -5, tests: -1 } }] },
  { id: 'inside_visit', who: 'in', ages: [15, 60], inside: true, title: 'Visiting', body: '{mum} has come on two buses, and been searched, and has put on lipstick. There is a table screwed to the floor. {mum} says you look well. Neither of you has ever lied so badly.', answers: [
    { id: 'sorry', label: 'Say sorry', hint: 'It is an hour. Do not waste it on the weather.', text: 'You say it. {mum} says, “I know,” and then, “I know you are,” and tells you what the neighbours’ cat did. You laugh so much that an officer looks over.', fx: { happy: 9, stress: -7, mum: 12 } },
    { id: 'fine', label: 'Say it is fine in here', hint: 'Food’s all right. Yeah. Fine.', text: 'You say the food is all right. {mum} says that is good. {mum} waves from the door until they make {mum} stop.', fx: { happy: 2, mum: 3 } }] },
  { id: 'boss_car', who: 'any', ages: [12, 20], title: 'He knows your name', body: 'The man everybody pretends not to look at is outside {shop}. He says your name, all of it, and asks after {mum}, and gives you a note and tells you to keep the change from nothing.', answers: [
    { id: 'back', label: 'Give it back', hint: 'With both hands. Politely.', text: 'You give it back, politely, and say {mum} would kill you. He laughs until he has to take his glasses off. “She would,” he says. He nods to you after that, and never offers again.', fx: { wary: 8, stress: 4, happy: 3 } },
    { id: 'keep', label: 'Keep it', hint: 'It is only money.', text: 'You keep it. You buy {mum} something. {mum} asks where you got it, and you hear how it sounds before you have finished saying it.', fx: { stress: 6, mum: -4 } }] },
  { id: 'new_flats', who: 'near', ages: [22, 75], years: [2000, 2060], title: 'A marketing suite', body: 'There is a marketing suite in {place} now. The brochure calls it a vibrant quarter. There is a photograph of the wall where they used to stand, with a cargo bike leaning on it.', answers: [
    { id: 'laugh', label: 'Take a brochure', hint: 'For the fridge.', text: 'You put it on the fridge. Everybody who comes round reads it aloud in the voice. The boys who used to stand there have been moved to a town none of them can spell.', fx: { happy: 4 } },
    { id: 'meeting', label: 'Go to the meeting', hint: 'Ask how many are for people who live here.', text: 'You ask how many are for people who live here. The young man in the good shoes says that is a great question. It is eleven. It was going to be four.', fx: { stress: 4, happy: 4, calm: 20 } }] },
];

const POLICE = { uk: 'Two officers', us: 'Two patrolmen', de: 'Two officers' };
const SHOP = { uk: 'the chicken shop', us: 'the deli', de: 'the kebab shop' };

function fill(sim: Sim, text: string): string {
  const crew = myCrew(sim) ?? crewsNear(sim, sim.state.player.neighbourhood).find(isYoungStyle) ?? crewsNear(sim, sim.state.player.neighbourhood)[0];
  const early = yearNow(sim) < 1980;
  const parent = parentOf(sim);
  const mum = parent ? (parent.relation === 'mother' ? 'your mother' : 'your father') : 'your aunt';
  const out = text
    .replaceAll('{crew}', crew ? crew.name : 'the corner')
    .replaceAll('{place}', homeCell(sim)?.label ?? sim.state.player.neighbourhood)
    .replaceAll('{area}', sim.state.player.neighbourhood)
    .replaceAll('{shop}', early ? byRegion(sim.state.region, { uk: 'the chip shop', us: 'the candy store', de: 'the corner bar' }) : byRegion(sim.state.region, SHOP))
    .replaceAll('{police}', byRegion(sim.state.region, POLICE))
    .replaceAll('{mum}', mum);
  // A pronoun after a full stop starts a sentence.
  return out.replace(/(^|[.?!] )(your (?:mother|father|aunt))/g, (_m, a: string, b: string) => a + b.replace(/^y/, 'Y'));
}

export function tickMoments(sim: Sim, st: StreetState): Card | undefined {
  const s = sim.state;
  const age = playerAge(sim);
  const inside = s.player.paths.crime.busy === 'prison';
  if (s.queue.length || (s.player.paths.crime.busy && !inside)) return undefined;
  const tie = currentTie(st);
  const crews = crewsNear(sim, s.player.neighbourhood);
  if (!tie && !crews.length) return undefined;
  const rough = (homeArea(sim)?.violenceBp ?? 0) / 10_000;
  if (!clearOf(sim, st, 'moment', tie ? 150 : 540)) return undefined;
  const rng = streetRoll(sim, 'moment');
  if (!rng.chance(tie ? 0.16 : rough * (age < 25 ? 0.07 : 0.022))) return undefined;
  const y = yearNow(sim);
  const inSchool = ['primary', 'secondary', 'sixth_form'].includes(s.player.education.stage);
  const youngOnes = crews.some(isYoungStyle) || Boolean(tie);
  const list = MOMENTS.filter((m) => (m.who === 'any' || (m.who === 'in') === Boolean(tie)) && age >= m.ages[0] && age <= m.ages[1] && Boolean(m.inside) === inside && (!m.school || inSchool)
    && (!m.years || (y >= m.years[0] && y <= m.years[1])) && youngOnes && st.last[`moment:${m.id}`] === undefined);
  if (!list.length) return undefined;
  const m = rng.pick(list);
  mark(sim, st, 'moment');
  mark(sim, st, `moment:${m.id}`);
  const choices: CardChoice[] = m.answers.map((a) => ({ id: a.id, label: write(sim, fill(sim, a.label)), hint: write(sim, fill(sim, a.hint)) }));
  return systemCard(sim, `path_moment_${m.id}`, { title: write(sim, fill(sim, m.title)), body: write(sim, fill(sim, m.body)), choices: [...choices, ...(tie && !inside ? exits(sim, 1) : [])], category: 'path', interrupt: 'people' });
}

export function resolveMoment(sim: Sim, card: Card, choice: string): string | undefined {
  const m = MOMENTS.find((x) => card.eventId === `path_moment_${x.id}`);
  if (!m) return undefined;
  if (choice.startsWith('exit:')) return takeWayOut(sim, choice.slice(5) as WayOut['id']);
  const a = m.answers.find((x) => x.id === choice);
  if (!a) return '';
  const st = sim.state.streets!;
  const p = sim.state.player;
  const f = a.fx ?? {};
  const text = fill(sim, a.text);
  if (f.stress) p.stress = clamp(p.stress + f.stress, 0, 100);
  if (f.happy) p.happiness = clamp(p.happiness + f.happy, 0, 100);
  if (f.health) p.health = clamp(p.health + f.health, 1, 100);
  if (f.wary) st.wary = clamp(st.wary + f.wary, 0, 100);
  if (f.conduct && p.schooling) p.schooling.conduct = clamp(p.schooling.conduct + f.conduct, 0, 100);
  if ((f.heat || f.standing) && p.paths.crime.active) nudge(p.paths.crime, { heat: f.heat, standing: f.standing });
  const tie = currentTie(st);
  if (f.tests && tie) tie.tests = Math.max(0, tie.tests + f.tests);
  const parent = parentOf(sim);
  if (f.mum && parent) parent.relationship = clamp(parent.relationship + f.mum, -100, 100);
  if (f.calm) pushArea(sim, p.neighbourhood, { violence: -f.calm, youth: Math.round(f.calm / 2) });
  return write(sim, text);
}
export const momentCount = MOMENTS.length;
