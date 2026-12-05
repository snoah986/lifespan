/**
 * Public-life beats that react to the life rather than to a button: a documentary crew asking for access, a sponsor
 * adding a morality clause, a rival going after you, a cause that wants your face. They sit alongside the existing
 * scandal, paparazzi and sponsor cards (fame.ts) and trade reputation, privacy, heat, fans and money against each
 * other, so fame keeps moving after the first few clicks.
 *
 * Pure: rolls use the `events` stream.
 */
import { systemCard } from '../engine/events';
import { formatMoney, multiply } from '../engine/money';
import { addMoney, clamp, type Sim } from '../engine/sim';
import type { Card, Npc } from '../engine/state';
import { beatRoll, cooled, mark, week } from '../engine/depthState';

export function fameBeatCard(sim: Sim): Card | undefined {
  const s = sim.state;
  const f = s.player.paths.fame;
  if (!f.active || f.busy || f.rank < 1 || !cooled(sim, 'fame_beat', 120) || !beatRoll(sim, 'fame', 0.3)) return undefined;
  const card = (kind: string, title: string, body: string, choices: Card['choices']): Card => {
    mark(sim, 'fame_beat');
    const c = systemCard(sim, 'fame_beat', { title, body, category: 'path', interrupt: 'people', choices, significance: 3 });
    c.roles = { kind };
    return c;
  };
  const rival = f.rivalId ? s.npcs[f.rivalId] : undefined;
  if (rival && rival.deathDay === undefined && beatRoll(sim, 'fame_rival', 0.5)) {
    const c = card('beef', `${rival.firstName} ${rival.surname} goes after you`, 'A podcast, a long rant, your name in every clip.', [
      { id: 'clap_back', label: 'Clap back', hint: 'Three posts, one devastating.', tags: ['+Clout', '+Press heat', 'Rival grudge'] },
      { id: 'collab', label: 'Offer a collaboration', hint: 'Turn the beef into a single.', tags: ['+Fans', 'Rivalry cools'] },
      { id: 'rise_above', label: 'Rise above it', hint: 'Say nothing. Let the work answer.', tags: ['+Reputation', '-Clout'] },
    ]);
    c.roles.rival = rival.id;
    return c;
  }
  const sponsor = (f.contracts ?? []).some((x) => x.kind === 'sponsor' && x.until > s.day);
  if (sponsor && beatRoll(sim, 'fame_sponsor', 0.5)) {
    return card('morality', 'A morality clause', 'The sponsor’s lawyers want a new clause: one scandal and the deal is void.', [
      { id: 'sign_clause', label: 'Sign it', hint: 'Keep the money. Behave.', tags: ['Deal kept', 'Scandal ends it'] },
      { id: 'renegotiate', label: 'Push for more money', hint: 'If they want you clean, they can pay for it.', tags: ['Coin flip', '+Cash or deal lost'] },
      { id: 'walk', label: 'Walk away', hint: 'Nobody owns your behaviour.', tags: ['-Sponsor', '+Reputation'] },
    ]);
  }
  if (beatRoll(sim, 'fame_doc', 0.5)) {
    return card('documentary', 'A camera crew', 'A streaming service wants a year of your life on camera.', [
      { id: 'full_access', label: 'Full access', hint: 'Home, family, the bad days.', tags: ['++Fans', '+Press heat', '-Privacy'] },
      { id: 'controlled', label: 'Controlled access', hint: 'Final cut, and a fee.', tags: ['+Fans', '+Cash'] },
      { id: 'decline_doc', label: 'Decline', hint: 'Some things stay yours.', tags: ['-Press heat', 'Privacy'] },
    ]);
  }
  return card('cause', 'A cause wants your face', 'A campaign asks you to front it. It is a good cause, and a divisive one.', [
    { id: 'champion', label: 'Front the campaign', hint: 'Speeches, marches, interviews.', tags: ['+Reputation', 'Backlash risk'] },
    { id: 'donate', label: 'Write a cheque', hint: 'Quietly generous.', tags: ['-Cash', '+Reputation'] },
    { id: 'stay_out', label: 'Stay out of it', hint: 'You are an entertainer.', tags: ['Safe'] },
  ]);
}

export function resolveFameBeat(sim: Sim, card: Card, choiceId: string): string {
  const s = sim.state;
  const f = s.player.paths.fame;
  const rng = sim.rng.events;
  const rep = (n: number) => (f.reputation = clamp((f.reputation ?? 50) + n, 0, 100));
  const fans = (n: number) => (f.fanbase = clamp((f.fanbase ?? 0) + n, 0, 100));
  const clout = (n: number) => (f.clout = clamp((f.clout ?? 0) + n, 0, 100));
  const heat = (n: number) => (f.heat = clamp(f.heat + n, 0, 100));
  const rival: Npc | undefined = s.npcs[card.roles.rival ?? ''];
  const spouse = Object.values(s.npcs).find((n) => n.bond === 'spouse' && n.deathDay === undefined);
  switch (choiceId) {
    case 'clap_back':
      clout(6);
      heat(8);
      if (rival) rival.grudge = clamp(rival.grudge + 5, 0, 20);
      return 'Your reply does numbers. Theirs does more. This will run for months.';
    case 'collab':
      fans(5);
      if (rival) rival.relationship = clamp(rival.relationship + 20, -100, 100);
      return 'A single, a video, a handshake on stage. The fans of both of you are confused and delighted.';
    case 'rise_above':
      rep(2);
      clout(-2);
      return 'You say nothing. The clips fade by the weekend, and so do you, a little.';
    case 'sign_clause':
      s.player.flags.push('morality_clause');
      return 'You sign. The money keeps coming. Every night out now has a lawyer in it.';
    case 'renegotiate':
      if (rng.chance(0.5)) {
        addMoney(sim, multiply(week(sim), 15));
        return `They pay ${formatMoney(multiply(week(sim), 15), { date: s.day })} more to keep you. Clean is expensive.`;
      }
      f.contracts = (f.contracts ?? []).filter((x) => x.kind !== 'sponsor');
      return 'They call your bluff. The deal is gone by the end of the week.';
    case 'walk':
      f.contracts = (f.contracts ?? []).filter((x) => x.kind !== 'sponsor');
      rep(3);
      return 'You walk. The papers call it principled; your accountant calls it something else.';
    case 'full_access':
      fans(8);
      clout(4);
      heat(10);
      if (spouse) spouse.relationship = clamp(spouse.relationship - 5, -100, 100);
      return 'A year of cameras. The series is a hit; your family watches it with their hands over their faces.';
    case 'controlled':
      fans(3);
      addMoney(sim, multiply(week(sim), 10));
      return 'A tidy series with final cut. Critics call it a hagiography; viewers like it anyway.';
    case 'decline_doc':
      heat(-5);
      return 'You decline. They make one about your rival instead.';
    case 'champion':
      rep(5);
      if (rng.chance(0.4)) {
        heat(6);
        rep(-3);
        return 'You front it. Half the country loves you for it; the other half has a hashtag.';
      }
      return 'You front it. It is the best thing you have done in public.';
    case 'donate':
      addMoney(sim, multiply(week(sim), -5));
      rep(2);
      return 'A cheque, no photographs. Somebody finds out anyway, which is how it should be.';
    default:
      return 'You stay out of it.';
  }
}
