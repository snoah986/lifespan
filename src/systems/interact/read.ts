/**
 * Plain words into plans (no AI, no network: AGENTS.md §2.4). It looks for what is being done, to whom, how, for how much
 * and when, in a list of ordinary ways of saying each. If it is not sure it says what it is missing, and never guesses at
 * anything that cannot be taken back.
 */
import { CAREERS } from '../../data/careers';
import { fromMajor } from '../../engine/money';
import { fullName, isAlive, playerAge, type Sim } from '../../engine/sim';
import type { Npc } from '../../engine/state';
import { quickGigsFor } from '../careerOverview';
import { partnerOf } from '../dating';
import { peopleAtWork } from '../career';
import { DEEDS, EVENINGS, PRACTICE, deedById } from './deeds';
import type { DeedId, Manner, MenuEntry, Step } from './types';

export interface Reading {
  steps: Step[];
  /** Somebody was meant who is not there: no father, no boss, or dead. */
  nobody?: string;
  /** What to ask, when something is missing or could be two things. */
  ask?: { text: string; field: 'who' | 'other' | 'what' | 'amount' | 'deed'; step: number; options: { id: string; label: string }[] };
}

/** Pages somebody may ask for by name. */
export const PAGES: readonly { id: string; label: string; words: RegExp }[] = [
  { id: 'property', label: 'Home', words: /\b(buy|rent|sell|move|look at|view|find)\b.*\b(house|flat|home|place to live|apartment|room)\b|\bmove (house|out|home)\b|decorat|furniture/ },
  { id: 'business', label: 'Business', words: /\b(start|open|run|set up|buy)\b.*\b(business|company|firm|shop of my own|my own shop)\b/ },
  { id: 'health', label: 'Health and mind', words: /\b(see|visit|go to|ring|call)\b.*\b(doctor|dentist|therapist|gp|hospital|clinic)\b/ },
  { id: 'politics', label: 'Politics', words: /\b(run for|stand for|join a party|become (an? )?(mp|mayor|councillor|prime minister|president|politician))\b|\belection\b/ },
  { id: 'shop', label: 'Shop', words: /\b(go|do the|do some) shopping\b|\bbuy (a|an|some) (phone|laptop|tv|television|coat|clothes|computer|tablet)\b/ },
  { id: 'desk', label: 'Money', words: /\b(buy|get|sell) (a |my |the )?(car|van|motorbike|shares|stocks)\b|\binvest\b|\b(open|look at) (my )?(bank|savings)\b|\bloan\b/ },
  { id: 'school', label: 'School', words: /\b(revise|homework|study for|skip school|bunk off|go to school|apply to (uni|university|college))\b/ },
  { id: 'crime', label: 'Underworld', words: /\b(rob a|join a gang|sell drugs|deal drugs|become a criminal|rob the)\b/ },
  { id: 'map', label: 'The city', words: /\b(move|emigrate|go) to (another|a different) (city|country)\b|\bemigrate\b|\bmove country\b/ },
  { id: 'family', label: 'Love & family', words: /\b(have|try for|adopt) (a |another )?(baby|child|kid)\b|\bgo on a date\b|\bfind (a )?(girlfriend|boyfriend|partner|date|love)\b|\bdating\b/ },
  { id: 'out', label: 'Out and about', words: /^(go|walk|get) (outside|out)$|\bgo for a walk\b|\btake a walk\b|\bgo outside\b/ },
  { id: 'market', label: 'Job market', words: /\b(look for|find|get|need) (a |some )?(job|work)$/ },
  { id: 'fame', label: 'Fame', words: /\b(become|be|get) famous\b/ },
];

/** Ordinary ways of saying each thing, most particular first. */
const SAYS: readonly [DeedId, RegExp][] = [
  ['propose', /\b(propose|marry|get engaged|pop the question|ask .* to marry)\b/],
  ['break_up', /\b(break up|split up|divorce|dump|end it with|leave my (husband|wife|partner|boyfriend|girlfriend))\b/],
  ['quit', /\b(quit|resign|walk out of|hand in my notice|leave my job|leave work for good|pack in (my|the) job)\b/],
  ['raise', /\b(ask|push|go) for (a |more )?(pay )?(rise|raise|more money at work|money at work)\b|\bask .*\b(boss|manager)\b.*\b(rise|raise|money)\b|\bpay (rise|raise)\b/],
  ['stay_late', /\b(stay late|work late|overtime|work harder)\b/],
  ['cover', /\bcover for\b/],
  ['cut_off', /\b(cut (.* )?(off|out)|never (speak|talk) to|stop (seeing|talking to|speaking to)|disown|block)\b/],
  ['threaten', /\b(threaten|scare|frighten|intimidate|lean on|blackmail)\b/],
  ['hit', /\b(hit|punch|slap|fight|beat up|attack|kick|batter|smack)\b/],
  ['steal', /\b(steal|nick|rob|pinch|take money from|swipe)\b/],
  ['spy', /\b(spy on|follow|tail|stalk|watch where)\b/],
  ['dirt', /\b(dig up|dig for|find out about|dirt on|investigate|look into)\b/],
  ['rumour', /\b(spread|start) (a |some )?(rumou?r|gossip|stor(y|ies)|lies?)\b|\bgossip about\b|\btell .* (lies|a lie|a rumou?r|a story) about\b/],
  ['warn', /\bwarn\b/],
  ['introduce', /\b(introduce|set up .* with|fix up)\b/],
  ['forgive', /\b(forgive|let it go|bury the hatchet|make peace|call it quits)\b/],
  ['apologise', /\b(apologi[sz]e|say sorry|sorry|make (it )?up (to|with)|make amends|patch things up)\b/],
  ['promise', /\bpromise\b/],
  ['confide', /\b(confide|tell .* (a |my |the )?(secret|truth)|open up to|admit|confess|come clean)\b/],
  ['lie', /\b(lie to|lie about|make something up|boast|show off to|pretend)\b/],
  ['give_away', /\b(donate|charity|give .* (to charity|to the poor|away))\b/],
  ['lend', /\blend\b|\bloan .* to\b/],
  ['borrow', /\b(borrow|ask .* for (some |a bit of )?(money|a loan|cash|help with money)|ask .* for (£|\$|€)?\d[\d,.]*k?)\b/],
  ['favour', /\b(call in|ask .* for) (a |my )?favou?r\b|\bfavou?r\b/],
  ['gift', /\b(gift|present|buy .* (a |some )?(flowers|chocolates|something|drink|ring|toy|book)|give .*(£|\$|€)?\d[\d,.]*k?|give .* (money|something))\b/],
  ['advice', /\b(advice|ask .* what (to|i should) do|what does .* think)\b/],
  ['compliment', /\b(compliment|praise|say something nice|flatter|be nice to|thank)\b/],
  ['insult', /\b(insult|mock|make fun of|laugh at|swear at|be rude to|tease|call .* (an? )?(idiot|fool|liar|names))\b/],
  ['argue', /\b(argue|row with|shout at|have it out|confront|stand up to|have a go at|complain to|yell at)\b/],
  ['evening', /\b(date night|night in|night out with my|weekend away|evening (in|out)|see (his|her|their) family|romantic)\b/],
  ['gig', /\b(paper round|saturday job|day of labouring|labouring|deliver(y|ies)|odd job|cash in hand)\b/],
  ['job', /\b(apply|become|get a job as|work as|train as|be) (for |as |to be )?(an? )?\w+/],
  ['practise', /\b(practi[cs]e|learn|get better at|train|study|teach myself|write|draw|paint)\b/],
  ['exercise', /\b(run|jog|exercise|swim|work ?out|go to the gym|get fit|keep fit)\b/],
  ['rest', /\b(rest|relax|sleep|do nothing|take it easy|stay in bed|lie down|nap|day off)\b/],
  ['place', /\b(pub|caf[eé]|coffee|library|park|allotment|garden|football pitch|the pitch|sunday league|drink|bar)\b/],
  ['visit', /\b(visit|see|spend (time|the day|the afternoon|an afternoon)|hang out|hang around|meet( up)?|go (round|over) to|play with|have (lunch|dinner|tea|a drink) with|take .* out|go .* with)\b/],
  ['talk', /\b(talk|speak|chat|ring|phone|call|text|message|write to|ask|tell|say|check on|catch up)\b/],
];
const PLACES: readonly [string, RegExp][] = [['pub', /\b(pub|bar|drink|pint)\b/], ['cafe', /\b(caf[eé]|coffee|tea)\b/], ['library', /\blibrary\b/], ['allotment', /\ballotment|garden\b/], ['pitch', /\bpitch|football|sunday league|kick.?about\b/], ['park', /\bpark\b/]];
const MANNER: readonly [Manner, RegExp][] = [
  ['kindly', /\b(kindly|gently|nicely|softly|warmly|politely)\b/], ['honestly', /\b(honestly|sincerely|properly|from the heart|truthfully)\b/], ['bluntly', /\b(bluntly|straight|directly|to (his|her|their) face|firmly)\b/],
  ['jokingly', /\b(jok(e|ing|ingly)|funny|for a laugh|playfully)\b/], ['quietly', /\b(quietly|secretly|on the quiet|calmly|coldly|in private)\b/], ['angrily', /\b(angrily|furious(ly)?|in a rage|shouting|loudly)\b/],
];
const WHEN: readonly [RegExp, number][] = [[/\b(next month|in a month)\b/, 30], [/\bin (two|2) months\b/, 60], [/\bin (six|6) months\b/, 180], [/\b(next year|in a year)\b/, 365], [/\b(in a fortnight|in (two|2) weeks)\b/, 14], [/\b(next week|in a week)\b/, 7], [/\b(at|this|on the) weekend\b/, 5], [/\b(tomorrow)\b/, 1]];

const RELATION: readonly [RegExp, (n: Npc, sim: Sim) => boolean][] = [
  [/\b(my )?(mum|mom|mother|ma|mummy|mam)\b/, (n) => n.relation === 'mother'], [/\b(my )?(dad|father|daddy|pa)\b/, (n) => n.relation === 'father'],
  [/\b(my )?parents?\b/, (n) => n.relation === 'mother' || n.relation === 'father'],
  [/\bbrother\b/, (n) => n.relation === 'sibling' && n.sex === 'male'], [/\bsister\b/, (n) => n.relation === 'sibling' && n.sex === 'female'], [/\bsibling\b/, (n) => n.relation === 'sibling'],
  [/\b(gran|nan|nana|grandma|grandmother|granny)\b/, (n) => n.relation === 'grandparent' && n.sex === 'female'], [/\b(grandad|granddad|grandpa|grandfather)\b/, (n) => n.relation === 'grandparent' && n.sex === 'male'],
  [/\bson\b/, (n) => n.relation === 'child' && n.sex === 'male'], [/\bdaughter\b/, (n) => n.relation === 'child' && n.sex === 'female'], [/\bmy (kid|child|children|kids)\b/, (n) => n.relation === 'child'],
  [/\b(wife|husband|partner|girlfriend|boyfriend|fianc[eé]e?)\b/, (n) => n.bond === 'spouse' || n.bond === 'partner'], [/\bmy ex\b/, (n) => n.bond === 'ex_partner'],
  [/\b(boss|manager|supervisor)\b/, (n, sim) => Boolean(n.isBoss) && peopleAtWork(sim).some((x) => x.id === n.id)], [/\b(colleague|workmate|co-?worker)\b/, (n, sim) => !n.isBoss && peopleAtWork(sim).some((x) => x.id === n.id)],
  [/\b(enemy|nemesis|rival)\b/, (n) => n.nemesis || n.grudge >= 10], [/\b(my )?(best )?(friend|mate)\b/, (n) => n.bond === 'friend'],
];

const closeness = (n: Npc): number => (n.relation ? 60 : 0) + (n.bond === 'spouse' || n.bond === 'partner' ? 80 : n.bond === 'friend' ? 40 : 0) + Math.abs(n.relationship);
interface Found { ids: string[]; at: number }
/** Everybody a sentence mentions, in the order they are mentioned. A word that fits several people gives several ids. */
export function peopleIn(sim: Sim, text: string): Found[] {
  const all = Object.values(sim.state.npcs).filter(isAlive);
  const out: Found[] = [];
  const taken: [number, number][] = [];
  const add = (at: number, length: number, found: Npc[]) => {
    if (!found.length || taken.some(([a, b]) => at < b && at + length > a)) return;
    taken.push([at, at + length]);
    out.push({ at, ids: found.sort((a, b) => closeness(b) - closeness(a) || a.id.localeCompare(b.id)).map((n) => n.id) });
  };
  for (const n of all) { const at = text.indexOf(fullName(n).toLowerCase()); if (at >= 0) add(at, fullName(n).length, [n]); }
  const firsts = new Map<string, Npc[]>();
  for (const n of all) firsts.set(n.firstName.toLowerCase(), [...(firsts.get(n.firstName.toLowerCase()) ?? []), n]);
  for (const [name, who] of [...firsts].sort((a, b) => b[0].length - a[0].length)) { const m = new RegExp(`(^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u').exec(text); if (m) add(m.index + m[1]!.length, name.length, who); }
  for (const [re, test] of RELATION) { const m = re.exec(text); if (m) add(m.index, m[0].length, all.filter((n) => test(n, sim))); }
  return out.sort((a, b) => a.at - b.at);
}

function amountIn(sim: Sim, text: string): string | undefined {
  const m = /(?:£|\$|€)\s?(\d[\d,]*(?:\.\d+)?)\s*(k|m)?|\b(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*(?:pounds?|quid|dollars?|bucks|marks?|euros?)\b/.exec(text) ?? /\b(\d[\d,]*(?:\.\d+)?)\s*(k)?\b(?!\s*(?:days?|weeks?|months?|years?))/.exec(text);
  if (!m) return undefined;
  const digits = (m[1] ?? m[3])!.replace(/,/g, '');
  const unit = m[2] ?? m[4];
  const n = Number(digits) * (unit === 'k' ? 1000 : unit === 'm' ? 1_000_000 : 1);
  if (!Number.isFinite(n) || n <= 0 || n > 1e12) return undefined;
  return fromMajor(sim.state.player.money.currency, n, sim.state.day).units.toString();
}
const common = new Set(['the', 'a', 'an', 'to', 'for', 'my', 'and', 'with', 'of', 'on', 'in', 'at', 'it', 'go', 'do', 'get', 'some', 'your', 'i', 'want', 'try', 'out', 'up', 'work', 'make', 'take', 'start']);
const wordsOf = (t: string): string[] => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !common.has(w)).map((w) => w.replace(/(ing|ed|s)$/, ''));

function onMenu(menu: readonly MenuEntry[], text: string): MenuEntry | undefined {
  const said = new Set(wordsOf(text));
  let best: MenuEntry | undefined;
  let top = 0;
  for (const e of menu) {
    const label = wordsOf(e.label);
    if (!label.length) continue;
    const hits = label.filter((w) => said.has(w)).length;
    const score = hits / label.length + (hits >= 2 ? 0.2 : 0) + (e.reason ? 0 : 0.05);
    if (score > top) { top = score; best = e; }
  }
  return top >= 0.7 ? best : undefined;
}

export function readWords(sim: Sim, said: string, menu: readonly MenuEntry[] = []): Reading {
  const whole = said.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').replace(/[.!?]+$/g, '').trim().slice(0, 300);
  if (!whole) return { steps: [] };
  const parts = whole.split(/(?:,|;|\.)?\s*\b(?:and then|then|after that|afterwards)\b\s*|\s*;\s*|\.\s+/).filter(Boolean).slice(0, 4);
  const steps: Step[] = [];
  let ask: Reading['ask'];
  let lastWho: string | undefined;
  let nobody: string | undefined;
  for (const part of parts) {
    const text = part.replace(/^(please |i want to |i'd like to |i would like to |i will |i'll |let's |can i |could i |try to |i )+/, '').trim();
    const index = steps.length;
    const page = PAGES.find((p) => p.words.test(text));
    const people = peopleIn(sim, text);
    if (!people.length && lastWho && /\b(him|her|them)\b/.test(text)) people.push({ ids: [lastWho], at: 0 });
    if (!people.length && !page) {
      const meant = RELATION.map(([re]) => re.exec(text)?.[0]).find(Boolean);
      const gone = Object.values(sim.state.npcs).find((n) => !isAlive(n) && new RegExp(`(^|[^\\p{L}])${n.firstName.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u').test(text));
      const lost = !meant ? undefined : Object.values(sim.state.npcs).find((n) => !isAlive(n) && RELATION.some(([re, test]) => re.test(text) && test(n, sim)));
      if (gone ?? lost) nobody ??= `${(gone ?? lost)!.firstName} died. You can only talk to the wall about it.`;
      else if (meant && !/\b(raise|rise|money at work)\b/.test(text)) nobody ??= `There is no ${meant.replace(/^my /, '')} in your life just now.`;
    }
    const listed = onMenu(menu, text);
    // The verb nobody needs a person for is only right when nobody is named, and the other way about.
    const hit = SAYS.find(([id, re]) => {
      if (!re.test(text)) return false;
      const needs = deedById(id)!.needs ?? [];
      if (['job', 'practise', 'exercise', 'place', 'rest'].includes(id) && people.length) return false;
      if (id === 'job') return CAREERS.some((c) => jobIn(text, c.id));
      if ((id === 'visit' || id === 'talk') && !people.length) return false;
      if (id === 'gift' && !people.length && page) return false;
      return !(needs.includes('who') && !people.length && (page || listed));
    });
    if (page && (!hit || !people.length) && !(hit && ['quit', 'raise', 'break_up', 'job', 'gig'].includes(hit[0]))) { steps.push({ deed: 'page', what: page.id }); continue; }
    if (listed && (!hit || !people.length)) { steps.push({ deed: 'menu', what: listed.id }); continue; }
    if (!hit) {
      if (people.length) { steps.push({ deed: 'talk', who: people[0]!.ids[0]! }); ask ??= { field: 'deed', step: index, text: `What do you want to do with ${sim.state.npcs[people[0]!.ids[0]!]!.firstName}?`, options: ['talk', 'visit', 'gift', 'apologise', 'argue'].map((id) => ({ id, label: deedById(id)!.label })) }; }
      continue;
    }
    const step: Step = { deed: hit[0] };
    const def = deedById(hit[0])!;
    const manner = MANNER.find(([, re]) => re.test(text))?.[0];
    if (manner && def.manners?.includes(manner)) step.manner = manner;
    const when = WHEN.find(([re]) => re.test(text));
    if (when) step.days = when[1];
    if (def.needs?.includes('who')) {
      const order = step.deed === 'rumour' && /about/.test(text) && people.length > 1 && people[0]!.at > text.indexOf('about') ? [...people].reverse() : people;
      const first = order[0];
      // "Spread a rumour about Dan": Dan is who it is about, and somebody has to be told.
      if (step.deed === 'rumour' && order.length === 1) step.other = first!.ids[0]!;
      else if (first) {
        step.who = first.ids[0]!;
        if (first.ids.length > 1 && !ask) ask = { field: 'who', step: index, text: 'Which one?', options: first.ids.slice(0, 5).map((id) => ({ id, label: fullName(sim.state.npcs[id]!) })) };
      }
      if (order[1]) step.other = order[1].ids[0]!;
    }
    if (step.deed === 'evening') step.what = /away|weekend/.test(text) ? 'away' : /family/.test(text) ? 'family' : /\bin\b/.test(text) ? 'in' : 'out';
    if (step.deed === 'place') step.what = PLACES.find(([, re]) => re.test(text))?.[0];
    if (step.deed === 'practise') step.what = PRACTICE.find((x) => x.words.test(text))?.id;
    if (step.deed === 'job') step.what = CAREERS.find((c) => jobIn(text, c.id))?.id;
    if (step.deed === 'gig') step.what = /paper/.test(text) ? 'paper_round' : /saturday/.test(text) ? 'saturday_job' : /deliver/.test(text) ? 'delivery' : quickGigsFor(sim)[0]?.id;
    if (def.needs?.includes('amount')) step.amount = amountIn(sim, text);
    for (const key of ['who', 'other', 'what', 'amount', 'manner'] as const) if (step[key] === undefined) delete step[key];
    const missing = def.needs?.find((f) => step[f] === undefined);
    if (missing && !ask) ask = { field: missing, step: index, text: question(step, missing), options: choicesFor(sim, step, missing) };
    if (step.who) lastWho = step.who;
    steps.push(step);
  }
  return { steps, ...(ask ? { ask } : {}), ...(nobody && !steps.length ? { nobody } : {}) };
}

const jobIn = (text: string, id: string): boolean => {
  const c = CAREERS.find((x) => x.id === id)!;
  return [id.replace(/_/g, ' '), ...c.titles.map((t) => t.toLowerCase())].some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\b`).test(text));
};
const question = (step: Step, field: 'who' | 'other' | 'what' | 'amount'): string => (field === 'amount' ? 'How much?' : field === 'who' ? (step.deed === 'rumour' ? 'Who do you tell?' : 'Who?') : field === 'other' ? (step.deed === 'introduce' ? 'And who else?' : 'About whom?') : step.deed === 'job' ? 'What job?' : step.deed === 'practise' ? 'Practise what?' : step.deed === 'place' ? 'Where?' : 'Which one?');

/** What could go in a gap: for the builder, and for asking. */
export function choicesFor(sim: Sim, step: Step, field: 'who' | 'other' | 'what' | 'amount'): { id: string; label: string }[] {
  if (field === 'amount') return [];
  if (field === 'who' || field === 'other') {
    const skip = field === 'who' ? step.other : step.who;
    return Object.values(sim.state.npcs).filter((n) => isAlive(n) && n.id !== skip && (n.relation || n.bond !== 'acquaintance' || Math.abs(n.relationship) >= 8 || n.grudge > 0)).sort((a, b) => closeness(b) - closeness(a) || a.id.localeCompare(b.id)).slice(0, 40).map((n) => ({ id: n.id, label: fullName(n) }));
  }
  switch (step.deed) {
    case 'place': return [{ id: 'cafe', label: 'The café' }, { id: 'pub', label: 'The pub' }, { id: 'library', label: 'The library' }, { id: 'park', label: 'The park' }, { id: 'allotment', label: 'The allotment' }, { id: 'pitch', label: 'The pitch' }];
    case 'practise': return PRACTICE.map((x) => ({ id: x.id, label: x.label }));
    case 'evening': return [...EVENINGS];
    case 'gig': return quickGigsFor(sim).map((g) => ({ id: g.id, label: g.label }));
    case 'job': return CAREERS.map((c) => ({ id: c.id, label: c.titles[0] })).sort((a, b) => a.label.localeCompare(b.label));
    default: return [];
  }
}

/** The plan back in words, so that nobody does something they did not mean. */
export function sayStep(sim: Sim, step: Step, menu: readonly MenuEntry[] = []): string {
  const s = sim.state;
  const d = deedById(step.deed)!;
  const n = step.who ? s.npcs[step.who]?.firstName : undefined;
  const o = step.other ? s.npcs[step.other]?.firstName : undefined;
  const page = PAGES.find((p) => p.id === step.what);
  let text = step.deed === 'page' ? `Go to ${page?.label ?? 'a page'}` : step.deed === 'menu' ? menu.find((m) => m.id === step.what)?.label ?? 'Something from another page'
    : step.deed === 'rumour' ? `Tell ${n ?? 'somebody'} a story about ${o ?? 'somebody'}` : step.deed === 'introduce' ? `Introduce ${n ?? 'somebody'} to ${o ?? 'somebody'}` : step.deed === 'warn' ? `Warn ${n ?? 'somebody'} about ${o ?? 'somebody'}`
    : step.deed === 'break_up' ? `End it with ${partnerOf(sim)?.firstName ?? 'them'}`
    : n ? d.label.replace(/\btheir\b/, `${n}’s`).replace(/\bthem\b/, n) : d.label;
  if (n && !text.includes(n)) text += ` ${step.deed === 'talk' ? '' : 'to '}${n}`.replace('  ', ' ');
  if (step.what && !['page', 'menu'].includes(step.deed)) { const label = choicesFor(sim, step, 'what').find((x) => x.id === step.what)?.label; if (label) text += `: ${label.toLowerCase()}`; }
  return text;
}
/** Which things to offer for a person or for nobody in particular, by group. */
export const deedsIn = (sim: Sim, group: string) => DEEDS.filter((d) => d.group === group && d.id !== 'menu' && d.id !== 'page' && (!d.from || playerAge(sim) >= d.from));
