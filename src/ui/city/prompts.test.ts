import { describe, expect, it } from 'vitest';
import type { CityPlace } from '../../contracts/city';
import { personPrompt, placePrompt } from './prompts';

const place = (kind: CityPlace['kind'], name: string): CityPlace => ({ id: `london:x:${kind}`, kind, name, district: 'Brixton', door: { x: 0, z: 0 } });

describe('street interaction prompts', () => {
  it('names the action instead of a bare "Go in"', () => {
    expect(placePrompt(place('home', 'Home'), { hint: 'Go in' })).toEqual({ title: 'Enter your home', note: 'Home' });
    expect(placePrompt(place('shop', 'The Corner Shop'), { hint: 'Go in and shop' })).toEqual({ title: 'Go into The Corner Shop', note: 'The Corner Shop' });
    expect(placePrompt(place('pub', 'The Red Lion')).title).toBe('Go into The Red Lion');
    expect(placePrompt(place('school', 'St Mary’s School')).title).toBe('Go into school');
    expect(placePrompt(place('hospital', 'St Thomas’ Hospital')).title).toBe('Go inside St Thomas’ Hospital');
    expect(placePrompt(place('garage', 'Empire Way Motors')).title).toBe('Look at the cars and motorbikes');
  });

  it('keeps a useful door hint as the note, and says why a shut place cannot be used', () => {
    expect(placePrompt(place('work', 'The Office'), { hint: 'See how the job is going' }).note).toBe('See how the job is going');
    expect(placePrompt(place('shop', 'The Corner Shop'), { shut: 'closed until 9' }).note).toBe('Closed: closed until 9');
    expect(placePrompt(place('shop', 'The Corner Shop'), { hint: 'Go in', shut: 'boarded up' })).toEqual({ title: 'Go into The Corner Shop', note: 'Closed: boarded up' });
  });

  it('names the neighbour when talking to somebody', () => {
    expect(personPrompt('Maya')).toEqual({ title: 'Talk to Maya', note: 'Stop for a chat' });
  });
});
