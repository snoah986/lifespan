import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { unreadActionInboxCount } from '../engine/actions';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import type { InboxEntry } from '../contracts/actions';
import { InboxPanel } from './InboxPanel';
import {
  buildInbox,
  importanceWord,
  placeLabel,
  type InboxItem,
} from './inboxModel';
import { SECTIONS } from './frame/sections';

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

describe('Inbox screen (B-WS-01)', () => {
  it('merges action results and letters, newest first, with letters as one kind', () => {
    const { game } = inboxGame();
    const items = buildInbox(game.state);
    expect(items.map((i) => i.id)).toContain('inbox-1');
    expect(items.map((i) => i.id)).toContain('mail-1');
    for (let i = 1; i < items.length; i++) expect(items[i - 1]!.day).toBeGreaterThanOrEqual(items[i]!.day);
    const letter = items.find((i) => i.id === 'mail-1')!;
    expect(letter).toMatchObject({ source: 'letter', group: 'letters', label: 'Bill', sender: 'HMRC', title: 'Your tax bill', read: false });
    const action = items.find((i) => i.id === 'inbox-1')!;
    expect(action).toMatchObject({ source: 'action', group: 'politics', label: 'Politics', importance: 5, importanceWord: 'Life-changing', tone: 'warning', read: false });
    expect(unreadActionInboxCount(game.sim)).toBe(1);
  });

  it('links people, places, incidents, cases, wars and businesses and skips missing ids', () => {
    const { game, npc } = inboxGame();
    const action = buildInbox(game.state).find((i) => i.id === 'inbox-1')!;
    expect(action.links.find((l) => l.kind === 'person')).toMatchObject({ id: npc.id, label: `${npc.firstName} ${npc.surname}`.trim() });
    expect(action.links.find((l) => l.kind === 'place' && l.id === 'london')).toMatchObject({ label: 'London', page: 'map' });
    expect(action.links.find((l) => l.kind === 'place' && l.id === 'falklands')).toMatchObject({ label: 'Falklands' });
    expect(action.links.find((l) => l.kind === 'incident')).toMatchObject({ id: 'inc-1', label: 'A bike was taken from outside the shop.' });
    expect(action.links.find((l) => l.kind === 'case')).toMatchObject({ id: 'case-1', label: 'Case: Theft of a bicycle', page: 'cases' });
    expect(action.links.find((l) => l.kind === 'war')).toMatchObject({ id: 'war-1', label: 'War: Argentina', page: 'war' });
    expect(action.links.find((l) => l.kind === 'business')).toMatchObject({ id: 'biz-1', label: 'Business: Northside Coffee', page: 'business' });
    expect(action.links.some((l) => l.id.startsWith('missing'))).toBe(false);
    expect(placeLabel('new_york')).toBe('New York');
    expect(placeLabel('')).toBe('somewhere');
  });

  it('renders the Inbox screen and wires the page, badge and engine read helpers', () => {
    const { game, npc } = inboxGame();
    const html = renderToStaticMarkup(createElement(InboxPanel, { game, onChange: () => {}, onPage: () => {} }));
    expect(html).toContain('War with Argentina');
    expect(html).toContain('Your tax bill');
    expect(html).toContain('To read');
    expect(html).toContain('War: Argentina');
    expect(html).toContain(npc.firstName);
    const feed = SECTIONS.find((s) => s.id === 'feed')!;
    expect(feed.pages.map((p) => p.id)).toContain('inbox');
    const play = readFileSync(join(__dirname, 'Play.tsx'), 'utf8');
    expect(play).toContain('inboxCount(game.sim)');
    expect(play).toContain('<InboxPanel');
    const panel = readFileSync(join(__dirname, 'InboxPanel.tsx'), 'utf8');
    expect(panel).toContain('markActionInboxRead(game.sim');
    expect(panel).toContain('markInboxRead(game.sim');
    const items: InboxItem[] = buildInbox(game.state);
    expect(items.every((i) => i.importanceWord.length > 0 && !/\d/.test(i.importanceWord))).toBe(true);
  });
});
