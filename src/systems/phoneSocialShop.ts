/**
 * Every Fame, Social, phone and shop button, resolved through the shared action flow. The rules live in fameLayer.ts,
 * pressLayer.ts, publicMoney.ts, socialLife.ts and goods.ts; this file only registers the handlers and keeps the names
 * older code and saves use.
 */
import { registerActionHandler, resolveAction } from '../engine/actions';
import type { Sim } from '../engine/sim';
import type { ActionOutcome } from '../contracts/actions';
import type { PhoneState } from '../engine/state';
import type { SocialAccount, SocialComment, SocialState } from '../contracts/fame';
import { buyStatus, STATUS_ITEMS } from './lifestyle';
import { buyGood, sellGood, buyPhone, goodById, goodsNow, repairPhone, shopState, type Good } from './goods';
import { platformsNow, type Platform } from './platformRules';
import { answerDeal } from './publicMoney';
import { answerScandal, giveInterview, hirePr, plantRumour, type InterviewLine, type ScandalAnswer } from './pressLayer';
import { securePhone } from './phoneCases';
import type { RumourAngle } from './fameTypes';
import { answerDm, applyForBadge, closeAccount, decideBadge, deletePost, deviceAbilities, dropBadge, join, liveAccounts, loanDue, makePost, reply, setQuiet, toTone, waitingReplies, writeTo } from './socialLife';
import { doCupboard } from './market';

export { shopState };
export const availablePlatforms = (sim: Sim): Platform[] => platformsNow(sim);
export const availableShopItems = (sim: Sim): Good[] => goodsNow(sim);
export const phoneState = (sim: Sim): PhoneState | undefined => sim.state.phone;
export const socialState = (sim: Sim): SocialState | undefined => sim.state.social;
/** The first account still open (older callers know only one). */
export const socialAccount = (sim: Sim): SocialAccount | undefined => liveAccounts(sim)[0];
export const pendingComments = (account: SocialAccount): { postId: string; comment: SocialComment }[] => waitingReplies(account);
export const hasInternetDevice = (sim: Pick<Sim, 'state' | 'content'>): boolean => deviceAbilities(sim).has('internet');
export const ownedShopItemLabel = (sim: Pick<Sim, 'content'>, id: string): string => goodById(sim, id)?.name ?? id;

type Inputs = Record<string, string | number | boolean>;
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

const HANDLERS = {
  buy_phone: (sim, i) => buyPhone(sim, String(i.model), i.contract === true, str(i.shop)),
  repair_phone: (sim) => repairPhone(sim),
  buy_item: (sim, i) => buyGood(sim, String(i.item), str(i.shop), str(i.for)),
  sell_item: (sim, i) => sellGood(sim, String(i.item)),
  cupboard: (sim, i) => doCupboard(sim, String(i.what)),
  buy_status: (sim, i) => {
    const item = STATUS_ITEMS.find((entry) => entry.id === i.item);
    if (!item) return { ok: false, outcome: 'unavailable', text: 'That item is not in the shop.' };
    const text = buyStatus(sim, item.id);
    const ok = text.includes('is yours.');
    return { ok, outcome: ok ? 'bought' : 'not_bought', text, ...(ok ? { inbox: { title: 'Big purchase', text, tone: 'good' as const, importance: 2 } } : {}) };
  },
  join_social: (sim, i) => join(sim, String(i.platform)),
  post_social: (sim, i) => {
    const platformId = str(i.platform) ?? socialAccount(sim)?.platformId;
    if (!platformId) return { ok: false, outcome: 'offline', text: 'You do not have an account yet.' };
    return makePost(sim, { platformId, tone: toTone(i.tone), aboutId: str(i.about), trend: str(i.trend), dealId: str(i.deal), sorryFor: str(i.sorry) });
  },
  reply_social: (sim, i) => {
    const account = liveAccounts(sim).find((a) => a.platformId === i.platform) ?? socialAccount(sim);
    const id = str(i.comment) ?? (account && waitingReplies(account)[0]?.comment.id);
    if (!account || !id) return { ok: false, outcome: 'nothing_to_reply_to', text: 'Nothing is waiting for a reply.' };
    return reply(sim, account.platformId, id, i.style === 'friendly');
  },
  toggle_social: (sim, i) => setQuiet(sim, str(i.platform) ?? socialAccount(sim)?.platformId ?? ''),
  close_social: (sim, i) => closeAccount(sim, String(i.platform)),
  delete_post: (sim, i) => deletePost(sim, String(i.platform), String(i.post)),
  apply_badge: (sim, i) => applyForBadge(sim, String(i.platform)),
  drop_badge: (sim, i) => dropBadge(sim, String(i.platform)),
  badge_decision: (sim, i) => decideBadge(sim, String(i.id)),
  answer_dm: (sim, i) => answerDm(sim, String(i.dm), String(i.choice)),
  write_dm: (sim, i) => writeTo(sim, String(i.platform), String(i.npc)),
  loan_due: (sim, i) => loanDue(sim, String(i.dm)),
  answer_deal: (sim, i) => answerDeal(sim, String(i.deal), i.accept === true),
  answer_scandal: (sim, i) => answerScandal(sim, String(i.scandal), String(i.how) as ScandalAnswer),
  give_interview: (sim, i) => giveInterview(sim, String(i.outlet), String(i.line) as InterviewLine),
  hire_pr: (sim) => hirePr(sim),
  plant_rumour: (sim, i) => plantRumour(sim, String(i.target), String(i.angle) as RumourAngle),
  secure_phone: (sim) => securePhone(sim),
  toggle_overlay: (sim) => {
    const layer = sim.state.fameLayer;
    if (!layer) return { ok: false, outcome: 'none', text: 'There is nothing to show yet.' };
    layer.overlayOn = !layer.overlayOn;
    return { ok: true, outcome: layer.overlayOn ? 'on' : 'off', text: layer.overlayOn ? 'The headline strip is on.' : 'The headline strip is off.' };
  },
} satisfies Record<string, (sim: Sim, inputs: Inputs) => ActionOutcome>;

export type PublicActionKind = keyof typeof HANDLERS;
for (const [kind, run] of Object.entries(HANDLERS)) registerActionHandler('fame', kind, (sim, request) => run(sim, request.inputs));

export function runPhoneShopAction(sim: Sim, kind: PublicActionKind, inputs: Inputs = {}) {
  return resolveAction(sim, { system: 'fame', kind, actor: { type: 'player' }, origin: 'player_choice', inputs, stream: 'events' });
}
