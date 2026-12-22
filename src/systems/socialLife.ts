/**
 * Social apps as real state (contracts/fame.ts SocialState): one account per app, each with its own following, crowd
 * and rules. Posts are about things that happened in this life; replies come from people the player knows, in their own
 * voice, and from a crowd that reacts to the fact in the post. Messages lead to real things: a friend found again, a
 * loan, an offer, an interview — or a scam, which is only ever blocked, reported or regretted.
 *
 * Under 18: each app's own minimum age applies; messages come only from family and people their own age; anything from a
 * stranger is stopped by the app. Nothing on any app is ever romantic.
 *
 * Rolls come from streams derived from the seed, never from a gameplay stream.
 */
import { log } from '../engine/events';
import { yearOfDay, type Day } from '../engine/calendar';
import { ageOf, addMoney, birthDayForAge, clamp, createNpc, fullName, isAlive, playerAge, type Sim } from '../engine/sim';
import { add, multiply, neg, zero } from '../engine/money';
import type { ActionOutcome } from '../contracts/actions';
import type { SocialAccount, SocialComment, SocialDm, SocialPost, SocialState } from '../contracts/fame';
import type { LogEntry, Npc } from '../engine/state';
import { fameLayer, feedFame, isKnown, outletById, pressCount, publicLife, sideRng, sideWrite } from './fameLayer';
import { giveInterview, interestedOutlets, interviewBlocker } from './pressLayer';
import { cashText, earnFromFame, makeOffer, weeksPay } from './publicMoney';
import { allPlatforms, badgeEra, crowdSize, hasFaded, platformById, platformsNow, rulesFor, TRENDS, type Platform, type PostTone } from './platformRules';
import type { DmThread, VerificationApplication } from './fameTypes';

export const STRANGER = 'stranger';
const DM_CAP = 60;
const POST_CAP = 60;

export function social(sim: Sim): SocialState {
  return (sim.state.social ??= { accounts: [], dms: [], trends: {} });
}

// ---------------------------------------------------------------------------------------------------------------------
// Getting on

/** What the player's own phone and computers can do. */
export function deviceAbilities(sim: Pick<Sim, 'state' | 'content'>): Set<string> {
  const s = sim.state;
  const out = new Set<string>();
  const phone = s.phone && (s.phone.condition > 0 ? sim.content.devices.flatMap((d) => d.devices).find((d) => d.id === s.phone!.deviceId) : undefined);
  for (const c of phone?.capabilities ?? []) out.add(c);
  const year = yearOfDay(s.day);
  // A home computer and a phone line: text boards from the mid-1980s, everything else once there is a web to be on.
  if (s.shop?.owned.includes('laptop')) { if (year >= 1985) out.add('internet'); if (year >= 2005) out.add('video'); }
  if (s.shop?.owned.includes('tablet')) for (const c of ['internet', 'apps', 'camera', 'video']) out.add(c);
  return out;
}

const NEED_WORDS: Record<string, string> = { internet: 'something that gets online', apps: 'a touchscreen phone or tablet', camera: 'a camera on your phone', video: 'a phone that can take video' };

export const accountOn = (sim: Pick<Sim, 'state'>, platformId: string): SocialAccount | undefined => sim.state.social?.accounts.find((a) => a.platformId === platformId && a.status !== 'deleted');
export const liveAccounts = (sim: Pick<Sim, 'state'>): SocialAccount[] => (sim.state.social?.accounts ?? []).filter((a) => a.status === 'active' || a.status === 'dark');

/** Why the player cannot open an account here today, in plain words. */
export function joinReason(sim: Sim, p: Platform): string | undefined {
  if (accountOn(sim, p.id)) return 'You are already on it.';
  const rules = rulesFor(p.id);
  const age = playerAge(sim);
  if (age < rules.minAge) return `You must be ${rules.minAge} to have an account. You are ${age}.`;
  if (rules.studentsUntil && yearOfDay(sim.state.day) <= rules.studentsUntil && sim.state.player.education.stage !== 'university') return `Students only until ${rules.studentsUntil + 1}: it wants a university address.`;
  const have = deviceAbilities(sim);
  const missing = p.needs.filter((n) => !have.has(n));
  if (missing.length) return `You need ${NEED_WORDS[missing.at(-1)!] ?? missing.at(-1)}.`;
  return undefined;
}

/** People the player really knows who would be on this app this year. */
export function peopleHere(sim: Sim, platformId: string): Npc[] {
  const s = sim.state;
  const p = platformById(sim, platformId);
  if (!p) return [];
  const year = yearOfDay(s.day);
  const oldest = p.kind === 'short_video' || p.id === 'blink' ? 45 : p.id === 'friend_circle' && year >= 2009 ? 90 : 60;
  return Object.values(s.npcs).filter((n) => {
    if (!isAlive(n)) return false;
    const age = ageOf(n, s.day);
    if (age < rulesFor(platformId).minAge || age > oldest) return false;
    // About half of the people you know bother with any one app; which half never changes.
    return sideRng(sim, `on:${platformId}:${n.id}`).chance(Math.min(0.75, 0.25 + (year - p.launchYear) * 0.08));
  });
}

const cleanHandle = (text: string) => text.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

export function join(sim: Sim, platformId: string): ActionOutcome {
  const p = platformsNow(sim).find((x) => x.id === platformId);
  if (!p) return { ok: false, outcome: 'locked', text: 'That app is not around this year.' };
  const reason = joinReason(sim, p);
  if (reason) return { ok: false, outcome: reason.startsWith('You must be') ? 'too_young' : 'locked', text: reason };
  const s = sim.state;
  const friends = peopleHere(sim, p.id).filter((n) => n.relationship > 0);
  const base = cleanHandle(s.player.firstName) || 'me';
  const handle = isKnown(sim) ? `${base}${cleanHandle(s.player.surname)}` : `${base}${sideRng(sim, `handle:${p.id}`).int(11, 99)}`;
  social(sim).accounts.push({ platformId: p.id, handle, followers: friends.length, verified: false, status: 'active', posts: [], algorithm: 0, earnings: zero(s.player.money.currency) });
  const who = friends.slice(0, 3).map((n) => n.firstName);
  const text = `You are on ${p.name} as @${handle}. ${who.length ? `${who.join(', ')}${friends.length > 3 ? ` and ${friends.length - 3} more people you know` : ''} ${friends.length === 1 ? 'is' : 'are'} already here.` : 'Nobody you know is here yet.'}`;
  return { ok: true, outcome: 'joined', text, inbox: { title: `${p.name} account`, text, tone: 'good', importance: 1 } };
}

export function setQuiet(sim: Sim, platformId: string): ActionOutcome {
  const a = accountOn(sim, platformId);
  if (!a || a.status === 'banned') return { ok: false, outcome: 'offline', text: 'You do not have an account there.' };
  a.status = a.status === 'dark' ? 'active' : 'dark';
  if (a.status === 'dark') { sim.state.player.stress = clamp(sim.state.player.stress - 2, 0, 100); return { ok: true, outcome: 'quiet', text: 'You log out and delete the icon. The first evening is long.' }; }
  return { ok: true, outcome: 'online', text: 'You are back. It took eleven seconds to remember the password.' };
}

export function closeAccount(sim: Sim, platformId: string): ActionOutcome {
  const a = accountOn(sim, platformId);
  if (!a) return { ok: false, outcome: 'offline', text: 'You do not have an account there.' };
  a.status = 'deleted';
  a.verified = false;
  return { ok: true, outcome: 'closed', text: 'Are you sure? it asks, four times. You are sure. The account is gone.' };
}

// ---------------------------------------------------------------------------------------------------------------------
// Things worth posting about

export type Theme = 'work' | 'sport' | 'politics' | 'family' | 'trouble' | 'day';
export interface Moment { id: string; day: Day; what: string; theme: Theme; weight: number }

const EVENT_THEME: [RegExp, Theme][] = [
  [/^(football_(joined|join|signed|transfer|pro)|school_(sport|scouted|scholarship))/, 'sport'],
  [/^(politics_(election|campaign|appointment|party_founded|resign)|royal_(coronation|marriage))/, 'politics'],
  [/^(married|divorced|partner_move_in|home_mortgaged|home_moved|home_evicted|home_repossessed)/, 'family'],
  [/^(fame_(hit|award|viral|charity|lane|deal_signed|interview_given)|studio_(start|release)|business_(founded|ipo)|venture_launch|law_(promotion|start)|promotion|school_(honours|music|trade|internship|gap_year)|military_promotion|memoir_|adult_education|career_raise$)/, 'work'],
  [/^(case_charged|crime_appeal|fraud_settled|fame_fallout|dismissed)/, 'trouble'],
];
const TITLE_THEME: Record<string, Theme> = { 'A child is born': 'family', 'New job': 'work', Retirement: 'work' };

function sayIt(sim: Sim, e: LogEntry): string {
  const after = e.title.includes(':') ? e.title.slice(e.title.indexOf(':') + 1).trim() : '';
  const id = e.eventId ?? '';
  const npc = e.npcIds?.[0] ? sim.state.npcs[e.npcIds[0]] : undefined;
  if (id === 'married') return npc ? `Married ${npc.firstName}` : 'Got married';
  if (e.title === 'A child is born') return npc ? `Say hello to ${npc.firstName}` : 'There’s a new one in the family';
  if (id === 'divorced' || id === 'partner_divorce') return 'Single again';
  if (e.title === 'New job') return e.text.replace(/\.$/, '');
  if (id === 'football_signed') return `Signed for ${sim.state.player.football?.club ?? after}`;
  if (id === 'football_transfer') return `Moved to ${after}`;
  if (id === 'politics_election') return e.title.replace(/^(\S.*?): /, '$1, ');
  if (id === 'fame_deal_signed') return e.title;
  if (id.startsWith('school_') && after) return `${e.title.split(':')[0]}, ${after.toLowerCase()}`;
  return e.title.replace(': ', ', ');
}

/** What the player could honestly post about: public things from the last three months, newest first. */
export function moments(sim: Sim): Moment[] {
  const s = sim.state;
  const out: Moment[] = [];
  for (let i = s.log.length - 1; i >= 0 && out.length < 8; i--) {
    const e = s.log[i]!;
    if (e.day < s.day - 92) break;
    const theme = TITLE_THEME[e.title] ?? (e.eventId ? EVENT_THEME.find(([re]) => re.test(e.eventId!))?.[1] : undefined);
    if (theme) out.push({ id: `log:${e.day}:${e.eventId ?? e.title}`, day: e.day, what: sayIt(sim, e), theme, weight: Math.max(1, Math.min(5, e.significance)) });
  }
  return out;
}

const ORDINARY: Moment = { id: 'day', day: 0, what: '', theme: 'day', weight: 1 };

// ---------------------------------------------------------------------------------------------------------------------
// Posting

/** Old button names (and older saves' habits) → tones. */
const OLD_TONES: Record<string, PostTone> = { show_off: 'flex', bold: 'cryptic', kind: 'grateful', honest: 'humble' };
export const toTone = (raw: unknown): PostTone => (raw === 'humble' || raw === 'flex' || raw === 'cryptic' || raw === 'grateful' ? raw : OLD_TONES[String(raw)] ?? 'humble');

/** How many people here would follow someone this well known, if they were good at it. */
export function possibleFollowing(sim: Sim, p: Platform): number {
  const r = fameLayer(sim).reach;
  const layer = fameLayer(sim);
  const liked = 0.75 + layer.opinion.online / 250 + layer.love / 400;
  const known = r.city * r.city * 4 + r.national * r.national * 120 + r.international * r.international * 900;
  return Math.round((known * crowdSize(sim, p) * (0.3 + rulesFor(p.id).discovery) * Math.max(0.3, liked)) + peopleHere(sim, p.id).length);
}

export function postReason(sim: Sim, account: SocialAccount | undefined): string | undefined {
  if (!account || account.status === 'deleted') return 'You are not on it.';
  if (account.status === 'dark') return 'You have gone quiet here. Come back online first.';
  if (account.status === 'banned') return 'This account is banned.';
  const p = platformById(sim, account.platformId);
  if (p && !p.needs.every((n) => deviceAbilities(sim).has(n))) return 'You have nothing to post it from.';
  if (account.posts.some((x) => x.day === sim.state.day)) return 'One post at a time. Let this one breathe.';
  return undefined;
}

const voiceOf = (n: Npc, bad: boolean): string => {
  if (n.nemesis || n.grudge >= 5 || n.relationship <= -15) return 'rival';
  if (bad && n.relationship >= 20) return 'worried';
  if (n.relation === 'mother' || n.relation === 'father') return 'parent';
  if (n.relation) return 'family';
  if (n.bond === 'spouse' || n.bond === 'partner') return 'partner';
  if (n.context === 'work') return 'work';
  return 'friend';
};

function commentsFor(sim: Sim, account: SocialAccount, post: { id: string; what: string; theme: Theme; tone: PostTone; reach: number }, warmth: number): SocialComment[] {
  const s = sim.state;
  const rng = sideRng(sim, `replies:${post.id}`);
  const rules = rulesFor(account.platformId);
  const slots = { what: post.what, fact: post.what, first: s.player.firstName, district: s.player.neighbourhood };
  const out: SocialComment[] = [];
  const crowdCount = post.reach < 12 ? 1 : post.reach < 300 ? 2 : post.reach < 20_000 ? 3 : 5;
  const used = new Set<string>();
  for (let i = 0; i < crowdCount; i++) {
    const x = rng.next();
    const tone: SocialComment['tone'] = x < warmth ? 'love' : x < warmth + (1 - warmth) * (1 - rules.bite) ? 'neutral' : 'heat';
    let text = '';
    for (let k = 0; k < 4 && (!text || used.has(text)); k++) text = sideWrite(sim, `{{@social_crowd_${tone}_${post.theme}}}`, `${post.id}:c${i}:${k}`, slots);
    if (!text || used.has(text)) continue;
    used.add(text);
    out.push({ id: `${post.id}_c${i + 1}`, day: s.day, crowdHandle: rng.pick(rules.handles).replace('{n}', String(rng.int(2, 99))), text, tone, likes: Math.round(post.reach * (0.002 + rng.next() * 0.02)) });
  }
  const here = peopleHere(sim, account.platformId).filter((n) => Math.abs(n.relationship) >= 15 || n.grudge >= 5 || n.relation || n.bond !== 'acquaintance');
  for (let i = 0; i < 2 && here.length; i++) {
    if (!rng.chance(0.65)) continue;
    const [n] = here.splice(rng.int(0, here.length - 1), 1);
    const voice = voiceOf(n!, post.theme === 'trouble' || (post.tone === 'cryptic' && warmth < 0.45));
    const text = sideWrite(sim, `{{@social_known_${voice}}}`, `${post.id}:n${n!.id}`, slots);
    if (!text || used.has(text)) continue;
    used.add(text);
    out.push({ id: `${post.id}_n${n!.id}`, day: s.day, npcId: n!.id, text, tone: voice === 'rival' ? 'heat' : voice === 'worried' ? 'neutral' : 'love', likes: rng.int(0, 6) });
  }
  return out;
}

export interface PostInput { platformId: string; tone: PostTone; aboutId?: string; trend?: string; dealId?: string; withNpc?: string; sorryFor?: string }

export function makePost(sim: Sim, input: PostInput): ActionOutcome {
  const s = sim.state;
  const account = accountOn(sim, input.platformId);
  const reason = postReason(sim, account);
  if (reason || !account) return { ok: false, outcome: 'offline', text: reason ?? 'You are not on it.' };
  const p = platformById(sim, account.platformId)!;
  const rules = rulesFor(p.id);
  const layer = fameLayer(sim);
  const id = `post_${p.id}_${s.day}`;
  const rng = sideRng(sim, id);
  const moment = moments(sim).find((m) => m.id === input.aboutId) ?? ORDINARY;
  const trend = input.trend ? TRENDS.find((t) => t.id === input.trend && social(sim).trends[t.id]) : undefined;
  const deal = input.dealId ? publicLife(sim).deals.find((d) => d.id === input.dealId && d.status === 'running' && d.platformId === p.id && (d.postsOwed ?? 0) > 0) : undefined;
  const friend = input.withNpc ? s.npcs[input.withNpc] : undefined;
  const template = input.sorryFor ? 'social_caption_sorry' : deal ? 'social_caption_advert' : friend ? 'social_caption_collab' : trend ? 'social_caption_trend' : moment.theme === 'day' ? `social_caption_day_${input.tone}` : `social_caption_${input.tone}`;
  const caption = sideWrite(sim, `{{@${template}}}`, id, { what: moment.what, district: s.player.neighbourhood, trend: trend?.label ?? '', brand: deal?.brand ?? '', npc: friend?.firstName ?? '' }) || moment.what;

  // How it lands: the app's own taste, the subject, who you are, and whether you have been overdoing it.
  const recent = account.posts.filter((x) => s.day - x.day < 28).length;
  const tired = Math.max(0, recent - rules.rhythm * 4) * 0.1;
  const a = s.player.attributes;
  const craft = ((a.creativity ?? 10) + (a.charisma ?? 10) - 20) / 40;
  const fit = rules.tones[input.tone] * (deal ? 0.6 : 1) * (friend ? 1.25 : 1) + (trend ? 0.35 * (social(sim).trends[trend.id]! / 100) : 0);
  const pull = clamp((0.35 + moment.weight * 0.12 + account.algorithm / 250 + craft * 0.35 - tired) * fit, 0.05, 2);
  const strangers = rules.discovery * crowdSize(sim, p) * (6 + possibleFollowing(sim, p) * 0.06) * pull * (0.5 + rng.next());
  let reach = Math.max(1, Math.round(account.followers * Math.min(1, 0.45 * pull + 0.1) * (0.7 + rng.next() * 0.6) + strangers));
  const viral = playerAge(sim) >= 16 && rng.chance(0.02 * rules.discovery * crowdSize(sim, p) * pull * (trend ? 2 : 1));
  if (viral) reach = Math.round(reach * 30 + 40_000 * crowdSize(sim, p) * (0.5 + rng.next() * 3));

  const warmth = clamp(0.55 + layer.love / 280 + layer.opinion.online / 320 - layer.heat / 260 + (rules.tones[input.tone] - 1) * 0.35 - (moment.theme === 'trouble' ? 0.2 : 0) - (moment.theme === 'politics' ? 0.12 : 0) - (deal ? 0.15 : 0) - rules.bite * 0.12, 0.08, 0.92);
  const comments = commentsFor(sim, account, { id, what: moment.what || 'This', theme: moment.theme, tone: input.tone, reach }, warmth);
  reach = Math.max(reach, comments.length);
  const heatCount = comments.filter((c) => c.tone === 'heat').length;
  const loveCount = comments.filter((c) => c.tone === 'love').length;
  const likes = Math.round(reach * (0.03 + warmth * 0.09));
  const gained = Math.round(reach * (0.012 + warmth * 0.03) * (viral ? 1.2 : 1) * Math.max(0.2, 1 - account.followers / Math.max(200, possibleFollowing(sim, p) * 4)) + (loveCount > heatCount ? rng.int(0, 3) : 0));
  account.followers = Math.max(0, account.followers + gained - Math.round(account.followers * (heatCount > loveCount ? 0.01 : 0)));
  account.algorithm = clamp(account.algorithm + Math.round((pull - 0.55) * 14) - (tired > 0 ? 6 : 0), -100, 100);
  const post: SocialPost = { id, day: s.day, platformId: p.id, ...(moment.theme === 'day' ? {} : { aboutId: moment.id }), caption, kind: rules.postAs, likes, reach, comments, deleted: false, ...(deal ? { brandDealId: deal.id } : {}) };
  account.posts.push(post);
  if (account.posts.length > POST_CAP) account.posts.splice(0, account.posts.length - POST_CAP);
  if (deal) deal.postsOwed = (deal.postsOwed ?? 1) - 1;
  publicLife(sim).last.post = s.day;

  s.player.happiness = clamp(s.player.happiness + (loveCount - heatCount >= 2 ? 1 : heatCount - loveCount >= 2 ? -1 : 0), 0, 100);
  if (heatCount >= 2) s.player.stress = clamp(s.player.stress + 1, 0, 100);
  layer.love = clamp(layer.love + (input.tone === 'grateful' ? 0.6 : input.tone === 'flex' ? -0.4 : 0.1), -100, 100);
  const lines = [`${reach.toLocaleString('en-GB')} ${reach === 1 ? 'person' : 'people'} saw it. ${gained > 0 ? `${gained.toLocaleString('en-GB')} started following you.` : 'Nobody new followed.'}`];
  if (viral) {
    feedFame(sim, { tag: 'viral_post', title: `A post that went everywhere: “${caption}”`, about: `viral:${id}`, scale: 0.6 + Math.min(1.6, reach / 200_000), slots: { post: caption } });
    lines.unshift('It gets away from you. By the evening strangers are reading it aloud to each other.');
    log(sim, { kind: 'milestone', title: `A post on ${p.name} goes everywhere`, text: `“${caption}” ${lines[1]}`, significance: 3, eventId: 'social_viral' });
  }
  if (account.followers >= 500 && heatCount >= 3 && !social(sim).pileOn) {
    social(sim).pileOn = { startedDay: s.day, aboutPostId: id, strength: 30 + rng.int(0, 30) };
    feedFame(sim, { tag: 'online_row', title: `A row about a post: “${caption}”`, about: `row:${id}`, slots: { post: caption } });
    lines.push('The replies have turned. People are arriving who have never heard of you, already angry.');
  }
  if (input.sorryFor) {
    const row = social(sim).pileOn;
    if (row?.aboutPostId === input.sorryFor) row.strength = Math.max(0, row.strength - 35);
    feedFame(sim, { tag: 'apology', title: 'An apology online', about: `sorry:${id}`, scale: 0.5, news: false });
  }
  const fined = clubNotices(sim, input.tone, reach);
  if (fined) lines.push(fined);
  const text = lines.join(' ');
  return { ok: true, outcome: viral ? 'viral' : 'posted', text, inbox: { title: `Your ${p.name} post`, text, tone: heatCount > loveCount ? 'warning' : 'good', importance: viral ? 3 : 1 } };
}

/** A professional club reads its players' posts. */
function clubNotices(sim: Sim, tone: PostTone, reach: number): string | undefined {
  const s = sim.state;
  const f = s.player.football;
  if (!f || f.tier !== 4 || f.stopped || (tone !== 'cryptic' && tone !== 'flex') || reach < 200) return undefined;
  if (!sideRng(sim, `fine:${s.day}`).chance(tone === 'cryptic' ? 0.35 : 0.15)) return undefined;
  const fine = weeksPay(sim, 1);
  addMoney(sim, neg(fine));
  f.trust = clamp((f.trust ?? 50) - 4, 0, 100);
  const text = `${f.club} fine you ${cashText(sim, fine)} for it. The manager reads the post out loud in the meeting, slowly.`;
  log(sim, { kind: 'event', title: 'Fined by the club', text, significance: 2, eventId: 'social_club_fine' });
  return text;
}

/** The loudest stranger under each post who has not been answered. */
export function waitingReplies(account: SocialAccount): { postId: string; comment: SocialComment }[] {
  return account.posts.filter((p) => !p.deleted).flatMap((p) => {
    const first = p.comments.find((c) => !c.npcId && !p.comments.some((r) => r.id === `${c.id}_re`));
    return first && !p.comments.some((r) => r.id.endsWith('_re')) ? [{ postId: p.id, comment: first }] : [];
  });
}

export function reply(sim: Sim, platformId: string, commentId: string, friendly: boolean): ActionOutcome {
  const account = accountOn(sim, platformId);
  const post = account?.posts.find((p) => !p.deleted && p.comments.some((c) => c.id === commentId));
  const comment = post?.comments.find((c) => c.id === commentId);
  if (!account || account.status !== 'active' || !post || !comment || post.comments.some((c) => c.id === `${commentId}_re`)) return { ok: false, outcome: 'nothing_to_reply_to', text: 'Nothing is waiting for a reply.' };
  const s = sim.state;
  const layer = fameLayer(sim);
  const npc = comment.npcId ? s.npcs[comment.npcId] : undefined;
  post.comments.push({ id: `${commentId}_re`, day: s.day, npcId: s.player.id, text: friendly ? (comment.tone === 'heat' ? 'Fair enough. Hope your day gets better.' : 'That means a lot. Thank you.') : (comment.tone === 'heat' ? 'And yet here you are, reading it.' : 'Nobody asked you.'), tone: friendly ? 'love' : 'heat', likes: Math.round(comment.likes * (friendly ? 0.8 : 2)) });
  if (npc) npc.relationship = clamp(npc.relationship + (friendly ? 2 : -5), -100, 100);
  if (friendly) {
    layer.love = clamp(layer.love + 0.6, -100, 100);
    account.algorithm = clamp(account.algorithm + 1, -100, 100);
    return { ok: true, outcome: 'friendly_reply', text: npc ? `${npc.firstName} likes your reply.` : 'You keep it friendly. A few people notice.', inbox: { title: 'Reply sent', text: 'You kept it friendly.', tone: 'good', importance: 1 } };
  }
  layer.love = clamp(layer.love - 0.8, -100, 100);
  layer.opinion.online = clamp(layer.opinion.online - 1, -100, 100);
  if (account.followers >= 1000) layer.heat = clamp(layer.heat + 2, 0, 100);
  account.algorithm = clamp(account.algorithm + 2, -100, 100);
  return { ok: true, outcome: 'clapback', text: 'You fire back. It gets more likes than the post did, and they are not all on your side.', inbox: { title: 'You answered back', text: 'It is getting more attention than the post did.', tone: 'warning', importance: 1 } };
}

/** Taking a post down: the more people saw it, the likelier somebody kept a copy. */
export function deletePost(sim: Sim, platformId: string, postId: string): ActionOutcome {
  const s = sim.state;
  const post = accountOn(sim, platformId)?.posts.find((p) => p.id === postId && !p.deleted);
  if (!post) return { ok: false, outcome: 'gone', text: 'That post is not there.' };
  post.deleted = true;
  const row = s.social?.pileOn;
  if (row?.aboutPostId === postId) row.strength = Math.max(0, row.strength - 10);
  const rng = sideRng(sim, `delete:${postId}`);
  const awkward = post.comments.some((c) => c.tone === 'heat');
  const kept = rng.chance(Math.min(0.9, 0.03 + Math.log10(post.reach + 1) * 0.13 + (awkward ? 0.12 : -0.1)));
  if (!kept) return { ok: true, outcome: 'deleted', text: 'Gone. Nobody seems to have kept a copy.' };
  const enemy = peopleHere(sim, platformId).find((n) => n.grudge >= 4 || n.relationship <= -20);
  if (!awkward) return { ok: true, outcome: 'screenshot', text: 'Gone. Somebody had already saved it, but there is nothing in it to use.' };
  const who = enemy ? fullName(enemy) : 'Somebody';
  const story = playerAge(sim) >= 18 ? feedFame(sim, { tag: 'deleted_post', title: `A deleted post: “${post.caption}”`, about: `deleted:${postId}`, slots: { post: post.caption }, ...(enemy ? { npcIds: [enemy.id] } : {}) }) : undefined;
  return { ok: true, outcome: 'screenshot', text: `${who} had a screenshot up within the hour.${story?.coverage.length ? ' By the evening it is a story.' : ' It goes round the people who already disliked you, and stops there.'}` };
}

// ---------------------------------------------------------------------------------------------------------------------
// The badge

export interface BadgeState {
  verified: boolean;
  /** How the badge works here this year; undefined = no such thing. */
  how?: 'invitation' | 'apply' | 'paid';
  /** What the app says it looks for, in words. */
  asks: string;
  waiting?: VerificationApplication;
  last?: VerificationApplication;
  /** Why the player cannot apply today. */
  reason?: string;
}

const badgeFee = (sim: Sim) => weeksPay(sim, 0.018);

export function badgeState(sim: Sim, account: SocialAccount): BadgeState {
  const s = sim.state;
  const era = badgeEra(sim, account.platformId);
  const p = platformById(sim, account.platformId);
  const mine = (s.publicLife?.applications ?? []).filter((x) => x.platformId === account.platformId);
  const waiting = mine.find((x) => x.status === 'waiting');
  const last = [...mine].reverse().find((x) => x.status !== 'waiting');
  const base = { verified: account.verified, ...(waiting ? { waiting } : {}), ...(last ? { last } : {}) };
  if (!era || !p?.features.includes('verification')) return { ...base, asks: `${p?.name ?? 'This app'} has no badge${yearOfDay(s.day) < (rulesFor(account.platformId).badges[0]?.from ?? 0) ? ' yet' : ''}.`, reason: 'There is nothing to apply for.' };
  const wants = [era.stories ? `${era.stories} or more stories about you in the last two years` : '', era.followers ? `${era.followers.toLocaleString('en-GB')} followers` : ''].filter(Boolean).join(' and ');
  const asks = era.mode === 'paid' ? `Anyone over 18 can have one for ${cashText(sim, badgeFee(sim))} a month and a photograph of their passport.`
    : era.mode === 'invitation' ? `You cannot apply. They write to people the public would look for: ${wants}.`
      : `You fill in a form and a person reads it. They look for ${wants}, and a name people search for.`;
  const reason = account.verified ? 'You already have it.'
    : account.status !== 'active' ? 'The account has to be active.'
      : era.mode === 'invitation' ? 'They choose. There is no form.'
        : waiting ? `Your form is in. They said ${Math.max(1, Math.round((waiting.dueDay - waiting.day) / 7))} weeks.`
          : last?.retryDay && last.retryDay > s.day ? `They said no. You can ask again in ${Math.ceil((last.retryDay - s.day) / 7)} weeks.`
            : era.mode === 'paid' && playerAge(sim) < 18 ? 'It needs a passport and a bank card: 18 and over.'
              : era.mode === 'paid' && s.player.money.units < badgeFee(sim).units ? 'You haven’t got the first month.'
                : undefined;
  return { ...base, how: era.mode, asks, ...(reason ? { reason } : {}) };
}

export function applyForBadge(sim: Sim, platformId: string): ActionOutcome {
  const account = accountOn(sim, platformId);
  if (!account) return { ok: false, outcome: 'offline', text: 'You are not on it.' };
  const state = badgeState(sim, account);
  if (state.reason) return { ok: false, outcome: 'blocked', text: state.reason };
  const s = sim.state;
  const era = badgeEra(sim, platformId)!;
  const name = platformById(sim, platformId)!.name;
  const weeks = sideRng(sim, `badgewait:${platformId}:${s.day}`).int(era.weeks[0], era.weeks[1]);
  if (era.mode === 'paid') {
    addMoney(sim, neg(badgeFee(sim)));
    publicLife(sim).last[`badge_paid:${platformId}`] = s.day;
  }
  const id = `badge_${platformId}_${s.day}`;
  publicLife(sim).applications.push({ id, platformId, day: s.day, dueDay: s.day + weeks * 7, status: 'waiting' });
  return {
    ok: true, outcome: 'applied',
    text: era.mode === 'paid' ? `Paid, and a photograph of your passport sent to a company you have never met. ${name} says about ${weeks} week.` : `You fill in the form: name, passport, and “why are you notable?”, which takes an evening. ${name} says about ${weeks} week${weeks === 1 ? '' : 's'}.`,
    followUps: [{ afterDays: weeks * 7, request: { system: 'fame', kind: 'badge_decision', actor: { type: 'system', name }, origin: 'follow_up', inputs: { id }, stream: 'events' } }],
  };
}

/** The reviewer's decision: from the account and the cuttings as they are on the day, with a reason either way. */
export function judgeBadge(sim: Sim, account: SocialAccount, id: string): { ok: boolean; reason: string } {
  const era = badgeEra(sim, account.platformId);
  if (!era) return { ok: false, reason: 'The badge no longer exists.' };
  if (era.mode === 'paid') return { ok: true, reason: sideWrite(sim, '{{@social_badge_yes_paid}}', id) };
  const s = sim.state;
  const layer = fameLayer(sim);
  const stories = pressCount(sim, 730);
  if (!account.posts.some((p) => !p.deleted && s.day - p.day <= 120)) return { ok: false, reason: 'The account has not posted in months. They only verify accounts in use.' };
  if (account.followers < era.followers) return { ok: false, reason: `They want ${era.followers.toLocaleString('en-GB')} followers. You have ${account.followers.toLocaleString('en-GB')}.` };
  if (stories < era.stories) return { ok: false, reason: stories === 0 ? 'They searched for your name and found no news stories about you.' : `They found ${stories} news stor${stories === 1 ? 'y' : 'ies'} about you in two years. They look for ${era.stories}.` };
  if (layer.reach.national < era.national) return { ok: false, reason: 'You are known at home, but not widely enough that anyone would pretend to be you.' };
  if (s.social?.pileOn && s.social.pileOn.strength >= 25) return { ok: false, reason: 'The account is the subject of current complaints. Ask again when it is quieter.' };
  const margin = Math.min(layer.reach.national - era.national, 20) / 20 + Math.min(stories - era.stories, 4) / 4;
  if (sideRng(sim, `judge:${id}`).chance(Math.max(0.03, 0.3 - margin * 0.2))) return { ok: false, reason: 'The reviewer could not match your documents to the account. It happens. Ask again.' };
  return { ok: true, reason: sideWrite(sim, '{{@social_badge_yes}}', id) };
}

function giveBadge(sim: Sim, account: SocialAccount, paid: boolean): void {
  account.verified = true;
  account.algorithm = clamp(account.algorithm + (paid ? 5 : 15), -100, 100);
  if (!paid) account.followers = Math.round(account.followers * 1.05);
  // Buying it when nobody knows you is noticed.
  const layer = fameLayer(sim);
  layer.opinion.online = clamp(layer.opinion.online + (paid ? (isKnown(sim) ? 0 : -3) : 3), -100, 100);
}

export function decideBadge(sim: Sim, id: string): ActionOutcome {
  const app = sim.state.publicLife?.applications.find((x) => x.id === id && x.status === 'waiting');
  const account = app && accountOn(sim, app.platformId);
  if (!app) return { ok: false, outcome: 'gone', text: '' };
  const name = platformById(sim, app.platformId)?.name ?? 'The app';
  if (!account || account.status === 'banned') {
    app.status = 'refused';
    app.reason = 'There was no account left to verify.';
    return { ok: false, outcome: 'refused', text: app.reason };
  }
  const verdict = judgeBadge(sim, account, id);
  app.status = verdict.ok ? 'accepted' : 'refused';
  app.reason = verdict.reason;
  if (verdict.ok) {
    const paid = badgeEra(sim, app.platformId)?.mode === 'paid';
    giveBadge(sim, account, paid);
    if (!paid) log(sim, { kind: 'milestone', title: `Verified on ${name}`, text: verdict.reason, significance: 2, eventId: 'social_verified' });
  } else app.retryDay = sim.state.day + 90;
  return { ok: verdict.ok, outcome: app.status, text: verdict.reason, inbox: { title: verdict.ok ? `${name}: you have the badge` : `${name}: no badge this time`, text: `${verdict.reason}${verdict.ok ? '' : ' You can ask again in three months.'}`, tone: verdict.ok ? 'good' : 'bad', importance: 3 } };
}

// ---------------------------------------------------------------------------------------------------------------------
// Messages

export interface DmChoice { id: string; label: string; reason?: string }

export function dmChoices(sim: Sim, dm: SocialDm): DmChoice[] {
  const t = sim.state.publicLife?.dms[dm.id];
  if (!t || t.status !== 'open') return [];
  const short = t.amount && sim.state.player.money.units < t.amount.units ? `You haven’t got ${cashText(sim, t.amount)}.` : undefined;
  switch (t.kind) {
    case 'chat': return [{ id: 'kind', label: 'Write back properly' }, { id: 'short', label: 'Send a thumbs up' }];
    case 'old_friend': return [{ id: 'meet', label: 'Suggest a coffee' }, { id: 'kind', label: 'Write back' }, { id: 'ignore', label: 'Leave it' }];
    case 'loan': return [{ id: 'lend', label: `Send ${t.amount ? cashText(sim, t.amount) : 'it'}`, ...(short ? { reason: short } : {}) }, { id: 'no', label: 'Say you can’t' }];
    case 'collab': return [{ id: 'collab', label: 'Make something together' }, { id: 'no', label: 'Not this time' }];
    case 'journalist': return [{ id: 'talk', label: 'Agree to talk', ...(interviewBlocker(sim) ? { reason: interviewBlocker(sim)! } : {}) }, { id: 'no', label: 'No comment' }];
    case 'brand': return [{ id: 'look', label: 'See the offer' }, { id: 'no', label: 'Not interested' }];
    case 'scam': return [{ id: 'report', label: 'Block and report' }, { id: 'ignore', label: 'Delete it' }, ...(playerAge(sim) >= 18 && t.amount ? [{ id: 'pay', label: `Pay the ${cashText(sim, t.amount)}`, ...(short ? { reason: short } : {}) }] : [])];
  }
}

export function answerDm(sim: Sim, dmId: string, choice: string): ActionOutcome {
  const s = sim.state;
  const dm = s.social?.dms.find((d) => d.id === dmId);
  const t = s.publicLife?.dms[dmId];
  if (!dm || !t || t.status !== 'open') return { ok: false, outcome: 'gone', text: 'That message has been dealt with.' };
  const option = dmChoices(sim, dm).find((c) => c.id === choice);
  if (!option || option.reason) return { ok: false, outcome: 'blocked', text: option?.reason ?? 'You can’t do that.' };
  const npc = s.npcs[dm.npcId];
  const name = npc?.firstName ?? 'They';
  const like = (n: number) => { if (npc) npc.relationship = clamp(npc.relationship + n, -100, 100); };
  const done = (text: string, outcome = choice): ActionOutcome => { t.status = 'answered'; t.result = text; dm.read = true; return { ok: true, outcome, text }; };
  switch (`${t.kind}:${choice}`) {
    case 'chat:kind': like(3); s.player.happiness = clamp(s.player.happiness + 1, 0, 100); return done(`You write three paragraphs and send one. ${name} answers straight away.`);
    case 'chat:short': return done(`${name} sees it.`);
    case 'old_friend:meet': {
      like(14);
      if (npc && npc.bond === 'acquaintance') npc.bond = 'friend';
      const text = `You meet ${name} in a café neither of you likes. Two hours go. You had forgotten that you used to be funny together.`;
      log(sim, { kind: 'milestone', title: `Found again: ${npc ? fullName(npc) : name}`, text, significance: 2, eventId: 'social_found_friend', ...(npc ? { npcIds: [npc.id] } : {}) });
      return done(text);
    }
    case 'old_friend:kind': like(6); return done(`You swap the short versions of your lives. ${name} says yours sounds like you.`);
    case 'loan:lend': {
      addMoney(sim, neg(t.amount!));
      like(8);
      if (npc) npc.favour = clamp(npc.favour + 3, 0, 20);
      const days = sideRng(sim, `loan:${dmId}`).int(90, 300);
      return { ...done(`You send ${cashText(sim, t.amount!)}. ${name} writes back one word, and it is the right one.`), followUps: [{ afterDays: days, request: { system: 'fame', kind: 'loan_due', actor: { type: 'npc', npcId: dm.npcId }, origin: 'follow_up', inputs: { dm: dmId }, stream: 'events' } }] };
    }
    case 'loan:no': like(-4); return done(`You say you can’t. ${name} says no, no, of course, and means it about halfway.`);
    case 'collab:collab': {
      const r = makePost(sim, { platformId: dm.platformId, tone: 'humble', withNpc: dm.npcId });
      if (!r.ok) return r;
      like(6);
      return done(`You and ${name} make a thing in an afternoon. ${r.text}`);
    }
    case 'journalist:talk': {
      const r = giveInterview(sim, t.outletId ?? '', 'careful');
      if (!r.ok) return r;
      done(r.text ?? '', r.outcome);
      return r;
    }
    case 'brand:look': return done('The offer is on your fame page, under Deals and money. Nothing is signed until you sign it.');
    case 'scam:report': t.status = 'blocked'; t.result = 'Blocked and reported.'; dm.read = true; return { ok: true, outcome: 'reported', text: 'Blocked and reported. The app thanks you in a sentence written by nobody.' };
    case 'scam:pay': {
      addMoney(sim, neg(t.amount!));
      const account = accountOn(sim, dm.platformId);
      if (account) { account.followers = Math.round(account.followers * 0.92); account.algorithm = clamp(account.algorithm - 20, -100, 100); }
      s.player.stress = clamp(s.player.stress + 5, 0, 100);
      const text = `You pay ${cashText(sim, t.amount!)}. There was no prize office. For two days your account sells sunglasses to everyone you know, and then you get it back.`;
      log(sim, { kind: 'event', title: 'Taken in by a message', text, significance: 2, eventId: 'social_scammed' });
      return done(text);
    }
    default: like(npc && t.kind !== 'scam' ? -1 : 0); return done(t.kind === 'scam' ? 'Deleted.' : `You leave it. ${name} does not write again.`);
  }
}

export function loanDue(sim: Sim, dmId: string): ActionOutcome {
  const s = sim.state;
  const t = s.publicLife?.dms[dmId];
  const dm = s.social?.dms.find((d) => d.id === dmId);
  const npc = dm && s.npcs[dm.npcId];
  if (!t?.amount || !npc || !isAlive(npc)) return { ok: false, outcome: 'gone', text: '' };
  const pays = sideRng(sim, `repay:${dmId}`).chance(clamp(0.35 + ((npc.attributes.loyaltyThreshold ?? 10) - 10) / 25 + npc.relationship / 250, 0.1, 0.95));
  if (pays) {
    const back = t.amount.currency === s.player.money.currency ? t.amount : sim.economy.convert(t.amount, s.player.money.currency, s.day);
    addMoney(sim, back);
    npc.favour = clamp(npc.favour - 2, 0, 20);
    const text = `${npc.firstName} pays back the ${cashText(sim, back)}, to the penny, with a card.`;
    return { ok: true, outcome: 'repaid', text, inbox: { title: `${npc.firstName} has paid you back`, text, tone: 'good', importance: 2 } };
  }
  npc.relationship = clamp(npc.relationship - 6, -100, 100);
  const text = `${npc.firstName} has not mentioned the money. Neither have you. You have both noticed.`;
  return { ok: false, outcome: 'unpaid', text, inbox: { title: 'About that loan', text, tone: 'bad', importance: 2 } };
}

/** Write to somebody you know. */
export function writeTo(sim: Sim, platformId: string, npcId: string): ActionOutcome {
  const reason = writeReason(sim, npcId);
  if (reason) return { ok: false, outcome: 'blocked', text: reason };
  const s = sim.state;
  const npc = s.npcs[npcId];
  const account = accountOn(sim, platformId);
  if (!npc || !account || account.status !== 'active' || !mayWrite(sim, npc) || !peopleHere(sim, platformId).some((n) => n.id === npcId)) return { ok: false, outcome: 'offline', text: 'You can’t reach them here.' };
  publicLife(sim).last[`wrote:${npcId}`] = s.day;
  pushDm(sim, { platformId, npcId, text: 'How are you? It’s been a while.', fromPlayer: true, read: true });
  if (npc.relationship < -20) return { ok: true, outcome: 'seen', text: `${npc.firstName} has read it. That is all.` };
  npc.relationship = clamp(npc.relationship + 2, -100, 100);
  pushDm(sim, { platformId, npcId, text: sideWrite(sim, '{{@social_dm_reply_kind}}', `write:${npcId}:${s.day}`), fromPlayer: false, read: true });
  return { ok: true, outcome: 'answered', text: `${npc.firstName} writes back before you have put the phone down.` };
}
export function writeReason(sim: Sim, npcId: string): string | undefined {
  const last = sim.state.publicLife?.last[`wrote:${npcId}`];
  return last !== undefined && sim.state.day - last < 28 ? 'You wrote this month.' : undefined;
}

function pushDm(sim: Sim, dm: Omit<SocialDm, 'id' | 'day'>, thread?: DmThread): SocialDm {
  const box = social(sim);
  const life = publicLife(sim);
  const full: SocialDm = { id: `dm_${sim.state.day}_${box.dms.length ? Number(box.dms.at(-1)!.id.split('_')[2]) + 1 : 1}`, day: sim.state.day, ...dm };
  box.dms.push(full);
  if (thread) life.dms[full.id] = thread;
  // An open loan keeps its message until it is settled.
  while (box.dms.length > DM_CAP) { const [old] = box.dms.splice(0, 1); if (life.dms[old!.id]?.kind !== 'loan') delete life.dms[old!.id]; }
  return full;
}

/** People a player may hear from: under 18, only family and people within three years of their own age. */
export function mayWrite(sim: Sim, n: Npc): boolean {
  const age = playerAge(sim);
  if (age >= 18) return ageOf(n, sim.state.day) >= 18 || Boolean(n.relation);
  return Boolean(n.relation) || Math.abs(ageOf(n, sim.state.day) - age) <= 3;
}

function newMessage(sim: Sim): void {
  const s = sim.state;
  const life = publicLife(sim);
  const accounts = liveAccounts(sim).filter((a) => a.status === 'active' && platformById(sim, a.platformId)?.features.includes('dms') && !hasFaded(sim, platformById(sim, a.platformId)!));
  if (!accounts.length || s.day - (life.last.post ?? 0) > 150) return;
  const rng = sideRng(sim, `dm:${s.day}`);
  if (!rng.chance(isKnown(sim) ? 0.5 : 0.28)) return;
  const account = rng.pick(accounts);
  const app = platformById(sim, account.platformId)!;
  const age = playerAge(sim);
  const here = peopleHere(sim, account.platformId).filter((n) => mayWrite(sim, n));
  const lately = new Set((s.social?.dms ?? []).filter((d) => s.day - d.day < 200).map((d) => d.npcId));
  const free = here.filter((n) => !lately.has(n.id));
  const friends = free.filter((n) => n.relationship >= 15 && !n.relation);
  const lost = free.filter((n) => !n.relation && n.bond === 'acquaintance' && n.relationship >= -5 && s.day - n.metDay > 3650);
  const loanable = age >= 18 && s.player.money.units > weeksPay(sim, 3).units;
  const known = age >= 18 && isKnown(sim);
  const kind = rng.weighted<DmThread['kind']>([
    { item: 'chat', weight: free.some((n) => n.relationship >= 15) ? 4 : 0 },
    { item: 'old_friend', weight: lost.length && age >= 25 ? 2 : 0 },
    { item: 'loan', weight: friends.length && loanable ? (known ? 2 : 0.7) : 0 },
    { item: 'collab', weight: friends.some((n) => ageOf(n, s.day) < 60) ? 1.2 : 0 },
    { item: 'journalist', weight: known && interestedOutlets(sim).length && !interviewBlocker(sim) ? 2 : 0 },
    { item: 'brand', weight: known && app.features.includes('brand_deals') ? 1.5 : 0 },
    { item: 'scam', weight: 1 },
  ]);
  const send = (npc: Npc, extra: Partial<DmThread> = {}, slots: Record<string, string> = {}) => pushDm(sim, {
    platformId: account.platformId, npcId: npc.id, fromPlayer: false, read: false,
    text: sideWrite(sim, `{{@social_dm_${kind}}}`, `dm:${s.day}`, { first: s.player.firstName, npc: npc.firstName, app: app.name, district: s.player.neighbourhood, ...(moments(sim)[0] ? { what: moments(sim)[0]!.theme === 'family' ? 'news' : 'thing' } : {}), ...slots }),
  }, { kind, status: 'open', ...extra });
  const stranger = (occupation: string) => createNpc(sim, rng, { birthDay: birthDayForAge(sim, rng, rng.int(26, 52)), context: 'work', occupation, relationship: 0 });
  switch (kind) {
    case 'chat': send(rng.pick(free.filter((n) => n.relationship >= 15))); return;
    case 'old_friend': send(rng.pick(lost)); return;
    case 'loan': { const amount = weeksPay(sim, 0.5 + rng.next() * 1.5); send(rng.pick(friends), { amount }, { amount: cashText(sim, amount) }); return; }
    case 'collab': send(rng.pick(friends.filter((n) => ageOf(n, s.day) < 60))); return;
    case 'journalist': { const outlet = rng.pick(interestedOutlets(sim)); send(stranger('journalist'), { outletId: outlet.id }, { outlet: outletById(sim, outlet.id)!.name }); return; }
    case 'brand': { const deal = makeOffer(sim, 'dm'); if (deal) send(stranger('brand manager'), { dealId: deal.id }, { brand: deal.brand }); return; }
    case 'scam': {
      const child = age < 18;
      const amount = weeksPay(sim, 0.6);
      pushDm(sim, {
        platformId: account.platformId, npcId: STRANGER, fromPlayer: false, read: false,
        text: child ? 'The app stopped a message from an account you don’t know, and has reported it. You never saw what it said.' : sideWrite(sim, '{{@social_dm_scam}}', `dm:${s.day}`, { app: app.name, amount: cashText(sim, amount) }),
      }, child ? { kind, status: 'blocked', result: 'Stopped by the app.' } : { kind, status: 'open', amount });
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Every month

export const creatorPay = (sim: Sim, a: SocialAccount): boolean => {
  const p = platformById(sim, a.platformId);
  const from = a.platformId === 'viewtube' ? 2008 : a.platformId === 'ditto' ? 2020 : 9999;
  return Boolean(p?.features.includes('creator_fund')) && yearOfDay(sim.state.day) >= from && a.followers >= (a.platformId === 'ditto' ? 10_000 : 1_000) && playerAge(sim) >= 18;
};

export function socialMonthly(sim: Sim): void {
  const s = sim.state;
  if (!s.social?.accounts.length) return;
  const box = social(sim);
  const life = publicLife(sim);
  const year = yearOfDay(s.day);
  const rng = sideRng(sim, `social:${s.day}`);
  // Crazes rise, peak and die.
  for (const [id, strength] of Object.entries(box.trends)) { const next = Math.round(strength * 0.6); if (next < 12) delete box.trends[id]; else box.trends[id] = next; }
  if (Object.keys(box.trends).length < 2 && rng.chance(0.5)) {
    const open = TRENDS.filter((t) => t.from <= year && !(t.id in box.trends));
    if (open.length) box.trends[rng.pick(open).id] = rng.int(45, 100);
  }
  if (box.pileOn) {
    box.pileOn.strength = Math.round(box.pileOn.strength * 0.55 + rng.int(-10, 8));
    if (box.pileOn.strength < 10) delete box.pileOn;
    else s.player.stress = clamp(s.player.stress + (liveAccounts(sim).some((a) => a.status === 'active') ? 2 : 0), 0, 100);
  }
  let biggest = 0;
  for (const a of box.accounts) {
    if (a.status !== 'active' && a.status !== 'dark') continue;
    const p = platformById(sim, a.platformId);
    if (!p) continue;
    if (hasFaded(sim, p)) {
      a.status = 'deleted';
      a.verified = false;
      const text = `${p.name} turns the lights off. ${a.posts.length} post${a.posts.length === 1 ? '' : 's'} of yours go with it, and ${a.followers.toLocaleString('en-GB')} people you will mostly not miss.`;
      log(sim, { kind: 'event', title: `${p.name} closes`, text, significance: 1, eventId: 'social_app_closed' });
      continue;
    }
    const lastPost = a.posts.at(-1)?.day ?? -99_999;
    const since = s.day - lastPost;
    const target = possibleFollowing(sim, p);
    if (since <= 60 && target > a.followers) a.followers += Math.round((target - a.followers) * 0.06);
    else if (since > 90 || a.followers > target * 6) a.followers = Math.max(Math.min(a.followers, peopleHere(sim, p.id).length), Math.round(a.followers * (a.status === 'dark' ? 0.97 : 0.985)));
    a.algorithm = Math.round(a.algorithm * (since > 45 ? 0.75 : 0.92));
    biggest = Math.max(biggest, a.followers);
    if (creatorPay(sim, a) && since <= 60) {
      const pay = weeksPay(sim, Math.min(8, (a.followers / 90_000) * (0.7 + rng.next() * 0.6)));
      if (pay.units > 0n) { earnFromFame(sim, pay); a.earnings = add(a.earnings.currency === pay.currency ? a.earnings : zero(pay.currency), pay); }
    }
    const era = badgeEra(sim, a.platformId);
    if (era?.mode === 'invitation' && !a.verified && a.status === 'active') {
      const id = `invite_${a.platformId}_${s.day}`;
      if (judgeBadge(sim, a, id).ok && rng.chance(0.2)) {
        giveBadge(sim, a, false);
        life.applications.push({ id, platformId: a.platformId, day: s.day, dueDay: s.day, status: 'accepted', reason: 'They wrote to you.' });
        log(sim, { kind: 'milestone', title: `Verified on ${p.name}`, text: `${p.name} writes, unasked, to say that you are you. A small tick appears.`, significance: 2, eventId: 'social_verified' });
      }
    }
    // A rented badge lasts as long as the rent; an older, given one ends when the app starts charging.
    if (era?.mode === 'paid' && a.verified) {
      const key = `badge_paid:${a.platformId}`;
      const fee = badgeFee(sim);
      if (life.last[key] !== undefined && s.player.money.units >= fee.units) addMoney(sim, neg(fee));
      else {
        a.verified = false;
        const given = life.last[key] === undefined;
        delete life.last[key];
        log(sim, { kind: 'event', title: `The badge goes on ${p.name}`, text: given ? `${p.name} takes the badge off everyone who earned it and offers to rent it back.` : 'The monthly payment bounced. The tick is gone by breakfast.', significance: 1, eventId: 'social_badge_lost' });
      }
    }
  }
  // A large following is itself a way of being known.
  if (biggest >= 8_000) {
    const size = Math.log10(biggest) - 3;
    feedFame(sim, { tag: 'online_following', title: 'A following online', about: `following:${s.day}`, scale: size * 1.5, caps: { street: size * 18, city: size * 14, national: size * 13, international: size * 6 }, news: false });
  }
  newMessage(sim);
}

/** Stop paying for a badge. */
export function dropBadge(sim: Sim, platformId: string): ActionOutcome {
  const a = accountOn(sim, platformId);
  if (!a?.verified) return { ok: false, outcome: 'none', text: 'There is no badge to give up.' };
  a.verified = false;
  delete publicLife(sim).last[`badge_paid:${platformId}`];
  return { ok: true, outcome: 'dropped', text: 'You stop paying. The tick goes. Nobody writes.' };
}

/** Apps the player had once, now gone. */
export const pastApps = (sim: Sim): Platform[] => allPlatforms(sim).filter((p) => hasFaded(sim, p) && (sim.state.social?.accounts ?? []).some((a) => a.platformId === p.id));
export const earningsText = (sim: Sim, a: SocialAccount): string | undefined => (a.earnings.units > 0n ? cashText(sim, multiply(a.earnings, 1)) : undefined);
