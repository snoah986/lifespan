import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadContentDir } from '../content/loader';
import { dayFromYmd, yearOfDay } from '../engine/calendar';
import { createLifeState, type CreationOptions } from '../engine/creation';
import { Game } from '../engine/game';
import { buildChronicle } from '../engine/chronicle';
import { pounds } from '../engine/money';
import { log } from '../engine/events';
import { fameIncome } from '../paths/fame';
import { FAME_AREAS, type SocialAccount } from '../contracts/fame';
import { FAME_TAGS, fameLayer, fameLayerMonthly, feedFame, isKnown, myHeadlines, outletById, outletsNow, publicLife, ruleFor } from './fameLayer';
import { answerScandal, liveScandals, pressMonthly } from './pressLayer';
import { runPhoneShopAction } from './phoneSocialShop';
import { accountOn, answerDm, badgeState, decideBadge, joinReason, makePost, mayWrite, moments, postReason, socialMonthly } from './socialLife';
import { platformById, platformsNow, rulesFor } from './platformRules';
import { answerDeal, dealKindsNow, makeOffer, moneyMonthly } from './publicMoney';
import { allGoods, deviceById, goodsMonthly, phoneReason, priceNow, shopsNow } from './goods';
import { publicMonthly } from './publicMonth';
import { fameRecord } from './fameLegacy';

const content = loadContentDir('content');
function life(year: number, age = 28, city: CreationOptions['city'] = 'london', seed = 'pub'): Game {
  const s = createLifeState(`${seed}-${year}-${age}-${city}`, { year: Math.max(1945, Math.min(2010, year - age)), city }, content);
  s.day = dayFromYmd(year, 6, 1);
  s.player.birthDay = dayFromYmd(year - age, 3, 1);
  if (age >= 18) s.player.education.stage = 'finished';
  s.queue = [];
  const g = Game.start(s, content);
  g.state.queue = [];
  g.state.player.money = { currency: s.player.money.currency, units: pounds(20_000).units };
  return g;
}
function famous(g: Game, national = 70): void {
  const l = fameLayer(g.sim);
  Object.assign(l.reach, { street: 90, city: 85, national, international: 10 });
  publicLife(g.sim).knownDay = g.state.day;
  Object.assign(publicLife(g.sim).peak, l.reach);
}
function online(g: Game, app = 'loop'): SocialAccount {
  expect(runPhoneShopAction(g.sim, 'buy_phone', { model: 'smartphone' }).outcome?.ok).toBe(true);
  expect(runPhoneShopAction(g.sim, 'join_social', { platform: app }).outcome?.ok).toBe(true);
  return accountOn(g.sim, app)!;
}
const month = (g: Game) => { g.state.day += 30; };

describe('the fame layer', () => {
  it('has a rule for every tag it offers and a headline rule only for real tags', () => {
    const g = life(2000);
    for (const tag of FAME_TAGS) expect(ruleFor(g.sim, tag), tag).toBeDefined();
    const names = [...readFileSync('content/grammar/headlines_life.yaml', 'utf8').matchAll(/headline_([a-z_]+)/g)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThan(10);
    for (const n of new Set(names)) expect((FAME_TAGS as readonly string[]).some((t) => n === t || n.startsWith(`${t}_`)) || n === 'life', n).toBe(true);
  });

  it('prints nothing when nothing has happened', () => {
    const g = life(1965);
    famous(g);
    for (let i = 0; i < 12; i++) { month(g); fameLayerMonthly(g.sim); }
    expect(myHeadlines(g.sim)).toHaveLength(0);
  });

  it('turns one real event into one story, in outlets that exist that year and country', () => {
    for (const [year, city] of [[1950, 'london'], [1965, 'new_york'], [1985, 'berlin'], [2015, 'london']] as const) {
      const g = life(year, 28, city);
      famous(g);
      expect(feedFame(g.sim, { tag: 'award', title: 'An award', about: 'a1' })?.coverage.length).toBeGreaterThan(0);
      expect(feedFame(g.sim, { tag: 'award', title: 'An award', about: 'a1' })).toBeUndefined();
      const now = new Set(outletsNow(g.sim).map((o) => o.id));
      for (const x of myHeadlines(g.sim)) for (const c of x.coverage) {
        expect(now.has(c.outletId)).toBe(true);
        expect(c.headline).not.toMatch(/[{}]|undefined/);
      }
    }
  });

  it('respects caps, never lowers by a cap, and fades when not fed', () => {
    const g = life(1990);
    feedFame(g.sim, { tag: 'local_talent', title: 'x', about: 'x', scale: 50, caps: { city: 12, national: 0 } });
    expect(fameLayer(g.sim).reach.city).toBeLessThanOrEqual(12);
    expect(fameLayer(g.sim).reach.national).toBe(0);
    famous(g);
    feedFame(g.sim, { tag: 'local_talent', title: 'y', about: 'y', caps: { city: 12 } });
    expect(fameLayer(g.sim).reach.city).toBeGreaterThanOrEqual(85);
    for (let i = 0; i < 120; i++) { month(g); fameLayerMonthly(g.sim); }
    expect(fameLayer(g.sim).reach.national).toBeLessThan(15);
    expect(fameLayer(g.sim).reach.national).toBeGreaterThan(5);
  });

  it('keeps children’s trouble out of the papers', () => {
    const g = life(1998, 14);
    famous(g);
    const story = feedFame(g.sim, { tag: 'charged', title: 'Charged', about: 'c' });
    expect(story?.coverage).toEqual([]);
  });

  it('still hears the older football and fame-path changes', () => {
    const g = life(1996, 25);
    g.state.player.paths.fame.active = true;
    famous(g);
    fameLayerMonthly(g.sim);
    const before = fameLayer(g.sim).opinion.general;
    g.state.player.paths.fame.reputation = (g.state.player.paths.fame.reputation ?? 50) + 25;
    fameLayerMonthly(g.sim);
    expect(fameLayer(g.sim).opinion.general).toBeGreaterThan(before + 5);
  });
});

describe('scandals', () => {
  it('break from a real story, move through stages, and end', () => {
    const g = life(1995);
    famous(g);
    feedFame(g.sim, { tag: 'scandal', title: 'A row about a book', about: 'row1' });
    pressMonthly(g.sim);
    expect(liveScandals(g.sim)).toHaveLength(1);
    const x = liveScandals(g.sim)[0]!;
    expect(x.aboutId).toBe('row1');
    expect(answerScandal(g.sim, x.id, 'ride').ok).toBe(true);
    expect(answerScandal(g.sim, x.id, 'deny').ok).toBe(false);
    for (let i = 0; i < 48 && x.stage !== 'gone'; i++) { month(g); fameLayerMonthly(g.sim); pressMonthly(g.sim); }
    expect(x.stage).toBe('gone');
  });

  it('cannot deny a court record', () => {
    const g = life(1995);
    famous(g);
    feedFame(g.sim, { tag: 'convicted', title: 'Convicted of fraud', about: 'case1' });
    pressMonthly(g.sim);
    expect(answerScandal(g.sim, liveScandals(g.sim)[0]!.id, 'deny').ok).toBe(false);
  });
});

describe('deals', () => {
  it('pay real money by the month and only exist in media that exist', () => {
    const early = life(1950);
    famous(early);
    expect(dealKindsNow(early.sim)).not.toContain('tv_advert');
    expect(dealKindsNow(early.sim)).not.toContain('sponsored_posts');
    const g = life(1990);
    expect(makeOffer(g.sim, 'x')).toBeUndefined();
    famous(g);
    const deal = makeOffer(g.sim, 'x', 'tv_advert')!;
    const before = g.state.player.money.units;
    expect(answerDeal(g.sim, deal.id, true).ok).toBe(true);
    for (let i = 0; i < deal.months; i++) { month(g); moneyMonthly(g.sim); }
    expect(deal.status).toBe('done');
    expect(Number(g.state.player.money.units - before)).toBeGreaterThan(Number(deal.pay.units) * 0.95);
  });

  it('are never offered to a child', () => {
    const g = life(2015, 15);
    famous(g);
    expect(makeOffer(g.sim, 'x')).toBeUndefined();
  });

  it('end when a clean brand meets a scandal', () => {
    const g = life(1995);
    famous(g);
    publicLife(g.sim).deals.push({ id: 'd', kind: 'ambassador', brand: 'Brand', clean: true, pay: pounds(1000), months: 12, paidMonths: 0, offeredDay: g.state.day, answerBy: g.state.day, status: 'running' });
    feedFame(g.sim, { tag: 'convicted', title: 'Convicted', about: 'case' });
    for (let i = 0; i < 12 && publicLife(g.sim).deals[0]!.status === 'running'; i++) { pressMonthly(g.sim); month(g); }
    expect(publicLife(g.sim).deals[0]!.status).toBe('dropped');
    expect(publicLife(g.sim).deals[0]!.dropReason).toBeTruthy();
  });
});

describe('the apps', () => {
  it('arrive and fade by year', () => {
    expect(platformsNow(life(1970).sim)).toHaveLength(0);
    expect(platformsNow(life(2006).sim).map((p) => p.id)).toContain('my_corner');
    expect(platformsNow(life(2006).sim).map((p) => p.id)).not.toContain('ditto');
    expect(platformsNow(life(2022).sim).map((p) => p.id)).toContain('ditto');
    expect(platformsNow(life(2022).sim).map((p) => p.id)).not.toContain('my_corner');
  });

  it('keep separate followings, posts and rules', () => {
    const g = life(2016);
    online(g, 'loop');
    expect(runPhoneShopAction(g.sim, 'join_social', { platform: 'chirper' }).outcome?.ok).toBe(true);
    runPhoneShopAction(g.sim, 'post_social', { platform: 'chirper', tone: 'cryptic', about: 'day' });
    expect(accountOn(g.sim, 'chirper')!.posts).toHaveLength(1);
    expect(accountOn(g.sim, 'loop')!.posts).toHaveLength(0);
    expect(postReason(g.sim, accountOn(g.sim, 'chirper'))).toBeTruthy();
    expect(postReason(g.sim, accountOn(g.sim, 'loop'))).toBeUndefined();
  });

  it('turn away children under the age rule', () => {
    const g = life(2016, 12);
    runPhoneShopAction(g.sim, 'buy_phone', { model: 'smartphone' });
    for (const p of platformsNow(g.sim)) expect(joinReason(g.sim, p)).toContain(`${rulesFor(p.id).minAge}`);
  });

  it('let you post about things that happened, and only those', () => {
    const g = life(2016);
    online(g);
    g.state.log = [];
    expect(moments(g.sim)).toHaveLength(0);
    log(g.sim, { kind: 'milestone', title: 'New job', text: 'Started work as a baker.', significance: 3 });
    expect(moments(g.sim)[0]!.what).toBe('Started work as a baker');
    const r = makePost(g.sim, { platformId: 'loop', tone: 'grateful', aboutId: moments(g.sim)[0]!.id });
    expect(r.ok).toBe(true);
    const post = accountOn(g.sim, 'loop')!.posts[0]!;
    expect(post.aboutId).toBe(moments(g.sim)[0]!.id);
    expect(post.caption).not.toMatch(/[{}]|undefined/);
    for (const c of post.comments) if (c.npcId) expect(g.state.npcs[c.npcId]).toBeDefined();
  });

  it('refuse the badge with a reason, make you wait, then give it when the facts changed', () => {
    const g = life(2019);
    const a = online(g, 'loop');
    makePost(g.sim, { platformId: 'loop', tone: 'humble' });
    expect(runPhoneShopAction(g.sim, 'apply_badge', { platform: 'loop' }).outcome?.ok).toBe(true);
    expect(runPhoneShopAction(g.sim, 'apply_badge', { platform: 'loop' }).outcome?.ok).toBe(false);
    const first = publicLife(g.sim).applications[0]!;
    g.state.day = first.dueDay;
    expect(decideBadge(g.sim, first.id).ok).toBe(false);
    expect(first.status).toBe('refused');
    expect(first.reason!.length).toBeGreaterThan(10);
    expect(badgeState(g.sim, a).reason).toContain('ask again');
    g.state.day = first.retryDay! + 1;
    famous(g, 90);
    a.followers = 500_000;
    for (let i = 0; i < 8; i++) feedFame(g.sim, { tag: 'award', title: `Prize ${i}`, about: `p${i}` });
    makePost(g.sim, { platformId: 'loop', tone: 'humble' });
    expect(badgeState(g.sim, a).reason).toBeUndefined();
    runPhoneShopAction(g.sim, 'apply_badge', { platform: 'loop' });
    const second = publicLife(g.sim).applications[1]!;
    g.state.day = second.dueDay;
    expect(decideBadge(g.sim, second.id).ok).toBe(true);
    expect(a.verified).toBe(true);
  });

  it('decide a badge by themselves when the day comes', () => {
    const g = life(2019);
    online(g, 'loop');
    makePost(g.sim, { platformId: 'loop', tone: 'humble' });
    runPhoneShopAction(g.sim, 'apply_badge', { platform: 'loop' });
    const again = Game.load(g.save(), content);
    for (let i = 0; i < 400 && again.state.publicLife!.applications[0]!.status === 'waiting' && !again.state.ended; i++) {
      const card = again.currentCard;
      if (card) { if (card.choices.length && !card.outcome) again.choose((card.choices.find((c) => !c.disabled) ?? card.choices[0]!).id); again.acknowledge(); } else again.advance();
    }
    expect(again.state.publicLife!.applications[0]!.status).toBe('refused');
  });

  it('never let an unrelated adult and a child write to each other', () => {
    const g = life(2016, 15);
    online(g);
    const stranger = Object.values(g.state.npcs).find((n) => !n.relation) ?? Object.values(g.state.npcs)[0]!;
    delete stranger.relation;
    stranger.birthDay = g.state.day - 40 * 365;
    expect(mayWrite(g.sim, stranger)).toBe(false);
    for (let i = 0; i < 24; i++) {
      month(g);
      g.state.player.birthDay += 30;
      makePost(g.sim, { platformId: 'loop', tone: 'humble' });
      socialMonthly(g.sim);
    }
    const dms = g.state.social!.dms;
    expect(dms.length).toBeGreaterThan(0);
    for (const d of dms) {
      const t = publicLife(g.sim).dms[d.id]!;
      expect(['chat', 'collab', 'scam']).toContain(t.kind);
      if (t.kind === 'scam') { expect(t.status).toBe('blocked'); expect(t.amount).toBeUndefined(); }
      else expect(mayWrite(g.sim, g.state.npcs[d.npcId]!)).toBe(true);
    }
  });

  it('lend real money and may get it back', () => {
    const g = life(2016);
    online(g);
    const npc = Object.values(g.state.npcs)[0]!;
    const amount = pounds(200);
    g.state.social!.dms.push({ id: 'dm_1_1', day: g.state.day, platformId: 'loop', npcId: npc.id, text: 'x', fromPlayer: false, read: false });
    publicLife(g.sim).dms.dm_1_1 = { kind: 'loan', status: 'open', amount };
    const before = g.state.player.money.units;
    const r = answerDm(g.sim, 'dm_1_1', 'lend');
    expect(before - g.state.player.money.units).toBe(amount.units);
    expect(r.followUps?.[0]?.request.kind).toBe('loan_due');
  });

  it('close when they fade, and say so', () => {
    const g = life(2008);
    g.state.phone = { deviceId: 'smartphone', boughtDay: g.state.day, condition: 100, notifications: [] };
    runPhoneShopAction(g.sim, 'join_social', { platform: 'my_corner' });
    const p = platformById(g.sim, 'my_corner')!;
    g.state.day = dayFromYmd(p.fadeYear!, 2, 1);
    socialMonthly(g.sim);
    expect(accountOn(g.sim, 'my_corner')).toBeUndefined();
    expect(g.state.log.some((l) => l.eventId === 'social_app_closed')).toBe(true);
  });
});

describe('phones and shops', () => {
  it('sell no furniture or homes, and something in every country and era', () => {
    expect(allGoods(life(2000).sim).some((g) => g.kind === 'furniture')).toBe(false);
    for (const city of ['london', 'new_york', 'berlin'] as const) for (const year of [1950, 1975, 2000, 2024]) {
      const g = life(year, 28, city);
      expect(shopsNow(g.sim).length, `${city} ${year}`).toBeGreaterThan(0);
    }
  });

  it('bill a contract every month and cut off after three missed', () => {
    const g = life(2016);
    const d = deviceById(g.sim, 'smartphone')!;
    expect(phoneReason(g.sim, d, priceNow(g.sim, d.price), true)).toBeUndefined();
    runPhoneShopAction(g.sim, 'buy_phone', { model: 'smartphone', contract: true });
    const before = g.state.player.money.units;
    goodsMonthly(g.sim);
    expect(g.state.player.money.units).toBeLessThan(before);
    g.state.player.money = { ...g.state.player.money, units: 0n };
    for (let i = 0; i < 3; i++) goodsMonthly(g.sim);
    expect(g.state.phone).toBeUndefined();
    expect(g.state.publicLife?.contract).toBeUndefined();
  });

  it('wear a phone out', () => {
    const g = life(2016);
    runPhoneShopAction(g.sim, 'buy_phone', { model: 'smartphone' });
    for (let i = 0; i < 200 && g.state.phone; i++) { month(g); goodsMonthly(g.sim); }
    expect(g.state.phone).toBeUndefined();
  });
});

describe('saves', () => {
  it('load an old save without any of this', () => {
    const g = life(1999);
    const s = g.state;
    delete s.fameLayer; delete s.publicLife; delete s.social; delete s.press; delete s.phone; delete s.shop; delete s.inventory;
    const back = Game.load(g.save(), content);
    expect(() => publicMonthly(back.sim)).not.toThrow();
    expect(isKnown(back.sim)).toBe(false);
  });

  it('continue identically after save and load', () => {
    const run = (reload: boolean) => {
      let g = life(2018, 30, 'london', 'det');
      online(g, 'chirper');
      famous(g);
      feedFame(g.sim, { tag: 'scandal', title: 'A row', about: 'r' });
      for (let i = 0; i < 18; i++) {
        month(g);
        makePost(g.sim, { platformId: 'chirper', tone: i % 2 ? 'cryptic' : 'humble' });
        publicMonthly(g.sim);
        if (reload && i === 8) g = Game.load(g.save(), content);
      }
      const { fameLayer: f, publicLife: p, social, press } = g.state;
      return JSON.stringify({ f, p, social, press }, (_k, v) => (typeof v === 'bigint' ? `${v}n` : v));
    };
    expect(run(true)).toBe(run(false));
  });

  it('leave a true record behind', () => {
    const g = life(1970);
    expect(fameRecord(g.state)).toEqual([]);
    famous(g);
    const story = feedFame(g.sim, { tag: 'award', title: 'A prize', about: 'p' })!;
    const text = buildChronicle(g.state).sections.find((x) => x.heading === 'In the public eye')!.paragraphs.join(' ');
    expect(text).toContain(story.coverage[0]!.headline);
    expect(text).toContain(String(yearOfDay(g.state.day)));
    for (const a of FAME_AREAS) expect(publicLife(g.sim).peak[a]).toBeGreaterThanOrEqual(0);
    expect(fameIncome(g.sim)).toBeUndefined();
  });
});

describe('a story on the day of the monthly read', () => {
  it('still becomes a scandal next month', () => {
    const g = life(1995);
    famous(g);
    pressMonthly(g.sim);
    feedFame(g.sim, { tag: 'scandal', title: 'Later the same day', about: 'same-day' });
    month(g);
    pressMonthly(g.sim);
    expect(liveScandals(g.sim).map((x) => x.aboutId)).toContain('same-day');
  });
});
