import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import type { InboxEntry } from '../contracts/actions';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { buildFeed } from './frame/feedModel';
import { feedCount, needsAnswer, placeLabel, refLinks } from './inboxModel';

const content = loadContentDir('content');

function inboxGame() {
  const game = Game.start(createLifeState('inbox-screen', { year: 1985, city: 'london' }, content), content);
  const s = game.state;
  const npcId = Object.keys(s.npcs).find((id) => id !== s.player.id)!;
  const npc = s.npcs[npcId]!;
  const day = s.day;
  s.incidents = [
    {
      id: 'inc-1',
      day,
      actionId: 'act-1',
      kind: 'theft',
      place: { where: 'london' },
      offenderIds: [],
      victimIds: ['player'],
      witnessIds: [],
      evidence: [],
      severity: 2,
      summary: 'A bike was taken from outside the shop.',
      jurisdiction: 'police',
      status: 'reported',
    },
  ];
  s.courtCases = [
    {
      id: 'case-1',
      incidentId: 'inc-1',
      court: 'crown',
      charges: ['Theft of a bicycle'],
      defendantIds: ['player'],
      status: 'filed',
      filedDay: day,
    },
  ];
  s.world = { ...(s.world ?? {}), wars: [{ id: 'war-1', targetId: 'argentina', startedDay: day, weariness: 0, casualties: 0 }] };
  s.business = { companies: [{ id: 'biz-1', name: 'Northside Coffee' }] } as never;
  const entry: InboxEntry = {
    id: 'inbox-1',
    day: day + 2,
    actionId: 'act-1',
    system: 'politics',
    title: 'War with Argentina',
    text: 'Parliament backs the task force.',
    tone: 'warning',
    importance: 5,
    refs: {
      npcIds: [npcId, 'player', 'missing-npc'],
      places: ['london', 'falklands'],
      incidentIds: ['inc-1', 'missing-incident'],
      caseIds: ['case-1', 'missing-case'],
      warIds: ['war-1', 'missing-war'],
      businessIds: ['biz-1', 'missing-biz'],
    },
    read: false,
  };
  const oldEntry: InboxEntry = {
    id: 'inbox-2',
    day: day,
    actionId: 'act-2',
    system: 'law',
    title: 'Case listed',
    text: 'The hearing is set for next month.',
    tone: 'neutral',
    importance: 3,
    refs: { npcIds: [], places: [], incidentIds: [], caseIds: [], warIds: [], businessIds: [] },
    read: true,
  };
  s.actions = { pending: [], history: [], inbox: [oldEntry, entry] };
  s.inbox.push({ id: 'mail-1', day: day + 1, kind: 'bill', sender: 'HMRC', subject: 'Your tax bill', body: 'Please pay by the end of the month.', read: false });
  return { game, entry, oldEntry, npc, npcId };
}

describe('the feed holds the post and the results of what you did', () => {
  it('links places, incidents, cases, wars and businesses, and skips missing ids', () => {
    const { game, entry, npc } = inboxGame();
    const links = refLinks(game.state, entry.refs);
    expect(links.find((l) => l.kind === 'person')).toMatchObject({ id: npc.id, label: `${npc.firstName} ${npc.surname}`.trim() });
    expect(links.find((l) => l.kind === 'place' && l.id === 'london')).toMatchObject({ label: 'London', page: 'map' });
    expect(links.find((l) => l.kind === 'place' && l.id === 'falklands')).toMatchObject({ label: 'Falklands' });
    expect(links.find((l) => l.kind === 'incident')).toMatchObject({ id: 'inc-1', label: 'A bike was taken from outside the shop.' });
    expect(links.find((l) => l.kind === 'case')).toMatchObject({ id: 'case-1', label: 'Case: Theft of a bicycle', page: 'cases' });
    expect(links.find((l) => l.kind === 'war')).toMatchObject({ id: 'war-1', label: 'War: Argentina', page: 'war' });
    expect(links.find((l) => l.kind === 'business')).toMatchObject({ id: 'biz-1', label: 'Business: Northside Coffee', page: 'business' });
    expect(links.some((l) => l.id.startsWith('missing'))).toBe(false);
    expect(placeLabel('new_york')).toBe('New York');
    expect(placeLabel('')).toBe('somewhere');
  });

  it('shows an action result once: with its own log entry when there is one, by itself when there is not', () => {
    const { game, entry } = inboxGame();
    const alone = buildFeed(game.state, 200).filter((i) => i.title === entry.title);
    expect(alone.length).toBe(1);
    game.state.log.push({ day: entry.day, age: 5, kind: 'event', title: entry.title, text: entry.text, significance: 2 });
    const told = buildFeed(game.state, 200).filter((i) => i.title === entry.title);
    expect(told.length).toBe(1);
    expect(told[0]!.id).toMatch(/^log-/);
    expect(told[0]!.links!.map((l) => l.kind)).toContain('war');
  });

  it('counts unread post and nothing else twice; your own choices are not post', () => {
    const { game } = inboxGame();
    game.state.queue = [];
    const letters = game.state.inbox.filter((i) => !i.read && !/^Household account/.test(i.sender)).length;
    expect(letters).toBeGreaterThan(0);
    expect(feedCount(game.sim)).toBe(letters + needsAnswer(game.sim).filter((w) => w.page !== 'feed').length);
    game.state.inbox.push({ id: 'bill-1', day: game.state.day, kind: 'bill', sender: 'Household accounts', subject: 'Quarterly household account', body: 'Rent.', read: false });
    expect(feedCount(game.sim)).toBe(letters + needsAnswer(game.sim).filter((w) => w.page !== 'feed').length);
  });
});
