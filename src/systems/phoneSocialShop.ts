/** Phone, social posting and everyday shop. All player actions resolve through the shared Fame action flow. */
import { yearOfDay } from '../engine/calendar';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import { log } from '../engine/events';
import type { ActionOutcome } from '../contracts/actions';
import { DEM, formatMoney, money, pounds, dollars, type Money } from '../engine/money';
import type { PhoneState, ShopState } from '../engine/state';
import type { SocialAccount, SocialComment, SocialState } from '../contracts/fame';
import { buyStatus, STATUS_ITEMS } from './lifestyle';

export interface PhoneModel { id: string; name: string; from: number; cost: number; reach: number; }
export interface ShopItem { id: string; name: string; category: 'clothes' | 'tech' | 'home' | 'status'; from: number; cost: number; boost: string; }
export interface SocialPlatform { id: string; name: string; from: number; }

export const PHONE_MODELS: readonly PhoneModel[] = [
  { id: 'home_handset', name: 'Home phone', from: 1945, cost: 55, reach: 1 },
  { id: 'pocket_beeper', name: 'Pocket pager', from: 1985, cost: 85, reach: 2 },
  { id: 'brick_mobile', name: 'First mobile', from: 1992, cost: 240, reach: 4 },
  { id: 'camera_mobile', name: 'Camera phone', from: 2002, cost: 360, reach: 10 },
  { id: 'smartphone', name: 'Smartphone', from: 2008, cost: 720, reach: 24 },
];
export const SOCIAL_PLATFORMS: readonly SocialPlatform[] = [
  { id: 'message_board', name: 'Message board', from: 1985 },
  { id: 'friend_circle', name: 'Friend Circle', from: 2004 },
  { id: 'chirper', name: 'Chirper', from: 2006 },
  { id: 'loop', name: 'Loop', from: 2010 },
  { id: 'viewtube', name: 'ViewTube', from: 2005 },
];
export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: 'good_coat', name: 'A good coat', category: 'clothes', from: 1945, cost: 45, boost: 'A little more respect at work and out.' },
  { id: 'radio', name: 'Portable radio', category: 'tech', from: 1945, cost: 35, boost: 'A small lift to happiness.' },
  { id: 'record_player', name: 'Record player', category: 'tech', from: 1950, cost: 90, boost: 'A small lift to happiness.' },
  { id: 'game_console', name: 'Game console', category: 'tech', from: 1972, cost: 220, boost: 'A small lift to happiness.' },
  { id: 'laptop', name: 'Home computer', category: 'tech', from: 1981, cost: 600, boost: 'Helps with study and creative work.' },
  { id: 'designer_jacket', name: 'Designer jacket', category: 'clothes', from: 1980, cost: 400, boost: 'A little more attention and confidence.' },
  { id: 'tablet', name: 'Tablet', category: 'tech', from: 2010, cost: 420, boost: 'Helps with study and creative work.' },
];

export const itemCost = (sim: Sim, amount: number): Money => sim.state.player.money.currency === 'USD' ? dollars(amount) : sim.state.player.money.currency === 'DEM' ? money('DEM', BigInt(amount) * DEM.MARK) : pounds(amount);
const cash = (sim: Sim, amount: Money) => formatMoney(amount, { date: sim.state.day });
export function availablePhones(sim: Sim): PhoneModel[] { const year = yearOfDay(sim.state.day); return PHONE_MODELS.filter((m) => m.from <= year); }
export function availableShopItems(sim: Sim): ShopItem[] { const year = yearOfDay(sim.state.day); return SHOP_ITEMS.filter((i) => i.from <= year); }
export function availablePlatforms(sim: Sim): SocialPlatform[] { const year = yearOfDay(sim.state.day); return SOCIAL_PLATFORMS.filter((p) => p.from <= year); }
export function phoneState(sim: Sim): PhoneState | undefined { return sim.state.phone; }
export function socialState(sim: Sim): SocialState | undefined { return sim.state.social; }
/** The player's main account on the shared social model (contracts/fame.ts): the first one not deleted or banned. */
export function socialAccount(sim: Sim): SocialAccount | undefined {
  return sim.state.social?.accounts.find((a) => a.status === 'active' || a.status === 'dark');
}
/** Crowd comments still waiting for a reply, oldest first. Replying removes the comment from its post. */
export function pendingComments(account: SocialAccount): { postId: string; comment: SocialComment }[] {
  return account.posts.filter((p) => !p.deleted).flatMap((p) => p.comments.filter((c) => !c.npcId).map((comment) => ({ postId: p.id, comment })));
}
const POST_CAPTION: Record<string, string> = { show_off: 'A win worth sharing', bold: 'A bold take', kind: 'Gave someone credit', honest: 'A normal day' };
export function hasInternetDevice(sim: Sim): boolean { return Boolean(sim.state.phone || sim.state.shop?.owned.includes('laptop') || sim.state.shop?.owned.includes('tablet')); }
export function shopState(sim: Sim): ShopState { return (sim.state.shop ??= { owned: [] }); }

function handleAction(sim: Sim, kind: string, input: Record<string, string | number | boolean>): ActionOutcome {
  const s = sim.state;
  if (kind === 'buy_phone') {
    const model = PHONE_MODELS.find((m) => m.id === input.model && m.from <= yearOfDay(s.day));
    if (!model) return { ok: false, outcome: 'unavailable', text: 'That phone is not around yet.' };
    const cost = itemCost(sim, model.cost);
    if (s.player.money.units < cost.units) return { ok: false, outcome: 'short', text: `You need ${cash(sim, cost)} for it.` };
    addMoney(sim, { currency: cost.currency, units: -cost.units });
    s.phone = { deviceId: model.id, boughtDay: s.day, condition: 100, notifications: [] };
    log(sim, { kind: 'milestone', title: `Bought ${model.name}`, text: `${model.name} is yours.`, significance: 2, eventId: `phone_${model.id}` });
    return { ok: true, outcome: 'bought', text: `${model.name} is yours.`, inbox: { title: 'New phone', text: `${model.name} is ready to use.`, tone: 'good' as const, importance: 2 } };
  }
  if (kind === 'buy_item') {
    const item = SHOP_ITEMS.find((i) => i.id === input.item && i.from <= yearOfDay(s.day));
    if (!item) return { ok: false, outcome: 'unavailable', text: 'That item is not available yet.' };
    const owned = shopState(sim).owned;
    if (owned.includes(item.id)) return { ok: false, outcome: 'owned', text: 'You already own it.' };
    const cost = itemCost(sim, item.cost);
    if (s.player.money.units < cost.units) return { ok: false, outcome: 'short', text: `You need ${cash(sim, cost)} for it.` };
    addMoney(sim, { currency: cost.currency, units: -cost.units }); owned.push(item.id);
    if (item.category === 'clothes') s.player.attributes.appearance = clamp(s.player.attributes.appearance + 1, 1, 20);
    if (item.id === 'radio' || item.id === 'record_player' || item.id === 'game_console') s.player.happiness = clamp(s.player.happiness + 2, 0, 100);
    if (item.id === 'laptop' || item.id === 'tablet') s.player.attributes.intelligence = clamp(s.player.attributes.intelligence + 1, 1, 20);
    log(sim, { kind: 'milestone', title: `Bought ${item.name}`, text: item.boost, significance: 1, eventId: `shop_${item.id}` });
    return { ok: true, outcome: 'bought', text: `${item.name} is yours. ${item.boost}`, inbox: { title: 'Shop purchase', text: `${item.name} is yours. ${item.boost}`, tone: 'good' as const, importance: 1 } };
  }
  if (kind === 'buy_status') {
    const item = STATUS_ITEMS.find((entry) => entry.id === input.item);
    if (!item) return { ok: false, outcome: 'unavailable', text: 'That item is not in the shop.' };
    const text = buyStatus(sim, item.id);
    const ok = text.includes('is yours.');
    return { ok, outcome: ok ? 'bought' : 'not_bought', text, ...(ok ? { inbox: { title: 'Big purchase', text, tone: 'good' as const, importance: 2 } } : {}) };
  }
  if (kind === 'join_social') {
    const device = s.phone;
    const platform = SOCIAL_PLATFORMS.find((p) => p.id === input.platform && p.from <= yearOfDay(s.day));
    if (!hasInternetDevice(sim) || !platform) return { ok: false, outcome: 'locked', text: 'You need a phone or computer, and a platform from this era.' };
    if (playerAge(sim) < 13) return { ok: false, outcome: 'too_young', text: 'That account opens at 13.' };
    if (socialAccount(sim)) return { ok: false, outcome: 'joined', text: 'You already have an account.' };
    const base = s.player.firstName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const social = (s.social ??= { accounts: [], dms: [], trends: {} });
    social.accounts.push({ platformId: platform.id, handle: `${base}${yearOfDay(s.day) % 97}`, followers: 0, verified: false, status: 'active', posts: [], algorithm: 0, earnings: itemCost(sim, 0) });
    return { ok: true, outcome: 'joined', text: `Your ${platform.name} account is open.`, inbox: { title: 'Account ready', text: `Your ${platform.name} account is open.`, tone: 'good', importance: 1 } };
  }
  if (kind === 'post_social') {
    const account = socialAccount(sim);
    const tone = String(input.tone ?? 'honest');
    if (!account || account.status === 'dark') return { ok: false, outcome: 'offline', text: 'Your account is quiet. Bring it back online first.' };
    const style = tone === 'show_off' ? 8 : tone === 'kind' ? 5 : tone === 'bold' ? 10 : 6;
    const roll = sim.rng.events.int(0, 10);
    const gained = Math.max(0, style + roll - (tone === 'bold' ? 4 : 0));
    account.followers += gained;
    const count = account.posts.length + 1;
    const comment = tone === 'bold' ? 'That was a lot.' : tone === 'kind' ? 'Good on you.' : tone === 'show_off' ? 'Living the dream, then?' : 'Fair enough.';
    const postId = `post_${s.day}_${count}`;
    account.posts.push({
      id: postId, day: s.day, platformId: account.platformId, caption: POST_CAPTION[tone] ?? POST_CAPTION.honest!, kind: 'text', likes: gained, reach: gained, deleted: false,
      comments: [{ id: `${postId}_c1`, day: s.day, crowdHandle: 'a stranger', text: comment, tone: tone === 'bold' ? 'heat' : tone === 'neutral' ? 'neutral' : 'love', likes: 0 }],
    });
    s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) + (tone === 'kind' ? 2 : tone === 'bold' ? -2 : 1), 0, 100);
    if (s.player.paths.fame.active) s.player.paths.fame.fanbase = clamp((s.player.paths.fame.fanbase ?? 0) + gained, 0, 100);
    if (tone === 'bold') s.player.stress = clamp(s.player.stress + 1, 0, 100);
    const text = `Your post reached ${gained} new people. You now have ${account.followers} followers.`;
    log(sim, { kind: 'milestone', title: 'Posted online', text, significance: 1, eventId: `social_post_${yearOfDay(s.day)}_${count}` });
    const messageTone: 'warning' | 'good' = tone === 'bold' ? 'warning' : 'good';
    return { ok: true, outcome: 'posted', text, inbox: { title: 'Post update', text, tone: messageTone, importance: 1 } };
  }
  if (kind === 'reply_social') {
    const account = socialAccount(sim);
    const waiting = account && account.status !== 'dark' ? pendingComments(account)[0] : undefined;
    if (!account || !waiting) return { ok: false, outcome: 'nothing_to_reply_to', text: 'Nothing is waiting for a reply.' };
    const supportive = input.style === 'friendly';
    const post = account.posts.find((p) => p.id === waiting.postId)!;
    post.comments = post.comments.filter((c) => c.id !== waiting.comment.id);
    if (supportive) s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) + 1, 0, 100);
    else { s.player.paths.fame.reputation = clamp((s.player.paths.fame.reputation ?? 50) - 1, 0, 100); s.player.paths.fame.heat = clamp(s.player.paths.fame.heat + 2, 0, 100); }
    return { ok: true, outcome: supportive ? 'friendly_reply' : 'clapback', text: supportive ? 'You kept it friendly. People noticed.' : 'You fired back. The row may keep going.', inbox: { title: supportive ? 'Reply sent' : 'Clapback posted', text: supportive ? 'You kept it friendly. People noticed.' : 'You fired back. The row may keep going.', tone: supportive ? 'good' : 'warning', importance: 1 } };
  }
  if (kind === 'toggle_social') {
    const account = socialAccount(sim);
    if (!account) return { ok: false, outcome: 'offline', text: 'You do not have an account yet.' };
    account.status = account.status === 'dark' ? 'active' : 'dark';
    const dark = account.status === 'dark';
    return { ok: true, outcome: dark ? 'quiet' : 'online', text: dark ? 'You have gone quiet online.' : 'Your account is back online.' };
  }
  return { ok: false, outcome: 'unknown', text: 'That action is not available.' };
}

for (const kind of ['buy_phone', 'buy_item', 'buy_status', 'join_social', 'post_social', 'reply_social', 'toggle_social']) {
  registerActionHandler('fame', kind, (sim, request) => handleAction(sim, kind, request.inputs));
}

export function runPhoneShopAction(sim: Sim, kind: 'buy_phone' | 'buy_item' | 'buy_status' | 'join_social' | 'post_social' | 'reply_social' | 'toggle_social', inputs: Record<string, string | number | boolean> = {}) {
  return resolveAction(sim, { system: 'fame', kind, actor: { type: 'player' }, origin: 'player_choice', inputs, stream: 'events' });
}

export function ownedShopItemLabel(id: string): string { return SHOP_ITEMS.find((item) => item.id === id)?.name ?? id; }
