/** What people say. Short, once, and about the job. */
import { byCity } from '../../world/countries';
import type { CityKey } from '../kit';
import { dab } from './pen';
import type { LineId } from './sim';
import type { VenueId } from './venues';

type Said = readonly string[];
const UK: Readonly<Record<LineId, Said>> = {
  thanks: ['Ta, love.', 'Lovely, that.', 'You’re a marvel.', 'Smashing.', 'Just the job.'],
  short: ['Is that all I get?', 'Bit mean, that.', 'Where’s the rest?'],
  waited: ['At last!', 'I’ve aged a year.', 'Better late than never.'],
  forgive: ['No rush. I’ll wait.', 'You’re busy. I’ll sit tight.'],
  wrong: ['Not mine, sorry.', 'That isn’t for me.'],
  bow: ['Could you wrap it?', 'It’s a present…'],
  sad: ['Never mind…', 'Another day, then.'],
  sheepish: ['Just… airing it.', 'This? Resting it.'],
  party: ['We’ve a coach waiting!', 'Same again for all of us!'],
  matron: ['Nurses do not run!', 'This is not Epsom!'],
  copper: ['Evening. What’s that, then?', 'I’ll mind that for you.'],
  starIn: ['I am NOT coming out.', 'Flowers. And tea. Then we’ll see.'],
  starOut: ['Finally. Somebody with manners.'],
  mum: ['Don’t mind me, love!'],
  mumGoes: ['Five minutes, then.'],
  last: ['Is that the time?'],
};
const US: Partial<Record<LineId, Said>> = {
  thanks: ['Thanks, hon.', 'You’re a doll.', 'Beautiful.', 'Now that’s service.'],
  short: ['That’s it?', 'Kinda light, no?'],
  waited: ['Finally!', 'I grew a beard here.'],
  forgive: ['Take your time, kid.', 'You’re swamped. I’ll wait.'],
  wrong: ['Not mine, pal.', 'Wrong guy.'],
  bow: ['Can you gift-wrap that?', 'It’s a gift…'],
  sad: ['Forget it…', 'Maybe tomorrow.'],
  sheepish: ['I was gonna put it back.'],
  party: ['Bus leaves in ten!', 'Same for everybody!'],
  matron: ['Nurses do not run!', 'This is no racetrack!'],
  copper: ['Whatcha got there?', 'I’ll take that, pal.'],
  mum: ['Don’t mind me, honey!'],
};
const HERE: Partial<Record<VenueId, Partial<Record<LineId, Said>>>> = {
  ward: { thanks: ['Bless you, nurse.', 'You’re an angel.', 'That’s better.'], waited: ['Thought you’d gone home.'], short: ['Was that the full dose?'], sad: ['I’ll manage…'] },
  library: { thanks: ['Oh! NOW I get it.', 'You’ve saved my life.', 'So that’s the Tudors.'], waited: ['My brain’s gone.'], short: ['Isn’t it meant to fizz?'], sad: ['I’m going to fail…'], forgive: ['I’ll do the easy one first.'] },
  field: { thanks: ['Watch me, miss!', 'I’m going to win!', 'Brilliant!'], waited: ['We’ve nearly missed it!'], short: ['It’s a bit flat…'], sad: ['I’ll just watch…'], forgive: ['I’ll do my stretches.'] },
  backstage: { thanks: ['You’re a lifesaver.', 'See you out there!', 'Let’s go!'], waited: ['They’re chanting!'], short: ['Bit flat, that.'], sad: ['I’ll go on without it…'], forgive: ['One more warm-up, then.'] },
  studio: { thanks: ['Darling, thank you.', 'Perfect.'], short: ['Cold tea? Really?'], wrong: ['That’s not my prop.'] },
  corner: { thanks: ['Cheers, pal.', 'Never saw you.', 'Bargain.'], waited: ['I’ve got a bus to catch.'], short: ['Smells of petrol.'], sad: ['Forget it…'] },
};

export function lineFor(id: LineId, venue: VenueId, city: CityKey, seed: number): string {
  const said = HERE[venue]?.[id] ?? (byCity(city, { london: undefined, new_york: US[id], berlin: undefined })) ?? UK[id];
  let text = said[Math.floor(dab(seed, 13) * said.length)]!;
  if (byCity(city, { london: false, new_york: true, berlin: false })) text = text.replace('miss!', 'coach!').replace('petrol', 'gas').replace('the Tudors', 'the Civil War').replace('Epsom', 'Belmont');
  else if (byCity(city, { london: false, new_york: false, berlin: true })) text = text.replace('the Tudors', 'the Kaiser').replace('Epsom', 'a racetrack').replace('miss!', 'coach!');
  else if (venue === 'field') text = text.replace('miss!', 'coach!');
  return text;
}
