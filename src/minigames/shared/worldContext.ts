/**
 * Optional world-linked payload shared by crime and justice minigames.
 *
 * Modules accept real case ids, suspects, witnesses, clues, stolen amounts, named crews and
 * business/market ledgers from the simulation. Standalone harness runs get deterministic ids,
 * names and figures instead, so a preview never depends on a live save.
 */
import type { MinigameInput } from '../types';

export const BUSINESS_SECTORS = [
  'hospitality',
  'retail',
  'franchise',
  'media',
  'tech',
  'fame_brand',
  'logistics',
  'finance',
  'property',
] as const;
export type BusinessSector = (typeof BUSINESS_SECTORS)[number];

export const WORLD_MARKET_REGIMES = ['bull', 'bear', 'volatile', 'bubble', 'stagnant'] as const;
export type WorldMarketRegime = (typeof WORLD_MARKET_REGIMES)[number];

export interface WorldContext {
  readonly caseId: string;
  readonly suspectId: string;
  /** The subject's stated whereabouts; police and vetting rooms must not contradict a corroborated account. */
  readonly alibi: string;
  /** Named interviewer, officer or counterpart in the room. */
  readonly counterpart: string;
  readonly witnessIds: readonly string[];
  readonly forensicClues: readonly string[];
  /** Evidence facts stated plainly, distinct from the forensic shorthand. */
  readonly evidenceFacts: readonly string[];
  readonly stolenAmount: number;
  readonly city: string;
  readonly year: number;
  /** 0–100 standing with the people who can open doors. Defaults to a deterministic mid value. */
  readonly clout: number;
  /** 0–100 public standing; low values make every room colder. */
  readonly reputation: number;
  /** 0–100 press and investigator attention already pointed at the player. */
  readonly pressHeat: number;
  /** Draft bill clauses from a politics path, used as lobby-room questions. */
  readonly billClauses: readonly string[];
  /** Seat or ward the player answers for, e.g. "Bermondsey North". */
  readonly constituency: string;
  /** Electors or members the seat answers for, used in lobby and debate copy. */
  readonly constituencyVotes: number;
  /** Policy planks a candidate is defending, used as debate beats. */
  readonly policyPlanks: readonly string[];
  /** Business ledger id for the company under review. */
  readonly businessId: string;
  readonly companyName: string;
  readonly sector: BusinessSector;
  /** Whole-currency company valuation (never used for gameplay money). */
  readonly valuation: number;
  readonly revenue: number;
  readonly debt: number;
  /** 0–100: how far the partner can be trusted with the books. */
  readonly partnerTrust: number;
  readonly dueDiligenceClues: readonly string[];
  readonly ticker: string;
  readonly marketRegime: WorldMarketRegime;
  readonly crew: readonly string[];
  readonly rivals: readonly string[];
  readonly businesses: readonly string[];
  readonly districts: readonly string[];
  readonly raw: Readonly<Record<string, unknown>>;
}

const CREW_FALLBACK = ['Mara Voss', 'Teddy Shaw', 'Iris Bell', 'Nico Hale', 'Rook Adeyemi'];
const RIVAL_FALLBACK = ['The Kestrel', 'Bell Brothers', 'Mister Glass'];
const BUSINESS_FALLBACK = ['Harbour Grill', 'Blue Line Car Wash', 'The Lantern Club', 'Kestrel Property'];
const DISTRICT_FALLBACK = ['Bermondsey', 'Soho', 'Docklands', 'Camden'];
const CLUE_FALLBACK = ['CCTV clock drift', 'partial fingerprint', 'cell-site handoff', 'ledger micro-edit'];
const ALIBI_FALLBACK = 'a late shift at the depot, signed in by two colleagues';
const COUNTERPART_FALLBACK = 'the officer across the table';
const BILL_CLAUSE_FALLBACK = [
  'procurement thresholds raised without a vote',
  'the union recognition carve-out',
  'the evening licensing exemption',
];
const POLICY_PLANK_FALLBACK = ['homes before speculation', 'fund the clinics', 'cut the licence fees'];
const COMPANY_FALLBACK = ['Harbour Grill', 'Blue Line Motors', 'Lantern Media', 'Kestrel Property'];
const DILIGENCE_FALLBACK = [
  'revenue is concentrated in one contract',
  'a soft quarter was booked as a one-off',
  'the lease renewal is below market',
  'supplier terms are shorter than the sector norm',
];

const SECTOR_PATTERNS: ReadonlyArray<{ sector: BusinessSector; pattern: RegExp }> = [
  { sector: 'hospitality', pattern: /hospitality|hotel|restaurant|bar\b|cafe|food|drink|leisure|nightclub/ },
  { sector: 'retail', pattern: /retail|shop|store|outlet|grocer|market_stall/ },
  { sector: 'franchise', pattern: /franchise|chain|licen[cs]e|branch_network/ },
  { sector: 'media', pattern: /media|press|news|tv|radio|film|studio|publish|podcast/ },
  { sector: 'tech', pattern: /tech|software|app\b|digital|saas|platform|data|cyber/ },
  { sector: 'fame_brand', pattern: /fame|brand|influencer|talent|celebrity|agency|merch/ },
  { sector: 'logistics', pattern: /logistic|haul|freight|courier|fleet|shipping|warehouse|transport/ },
  { sector: 'finance', pattern: /financ|bank|fund|capital|insurance|broker|credit|equit/ },
  { sector: 'property', pattern: /property|estate|land\b|letting|developer|rent|build/ },
];

/** Map any sector wording the simulation sends onto the nine business sectors. */
export function coerceSector(value: string | undefined, hash: number): BusinessSector {
  const key = (value ?? '').toLowerCase().trim();
  const direct = BUSINESS_SECTORS.find((sector) => sector === key.replace(/[\s-]+/g, '_'));
  if (direct) return direct;
  for (const entry of SECTOR_PATTERNS) {
    if (entry.pattern.test(key)) return entry.sector;
  }
  return BUSINESS_SECTORS[hash % BUSINESS_SECTORS.length]!;
}

/** Map a free-text regime label ("credit crunch", "dot-com boom") onto the five tags. */
export function coerceMarketRegime(value: string | undefined, hash: number): WorldMarketRegime {
  const key = (value ?? '').toLowerCase().trim();
  const direct = WORLD_MARKET_REGIMES.find((regime) => regime === key);
  if (direct) return direct;
  if (/bubble|boom|mania|frenzy|dot-?com boom|speculat/.test(key)) return 'bubble';
  if (/crash|panic|volatile|choppy|turbulen|uncertain/.test(key)) return 'volatile';
  if (/bull|rally|recover|growth/.test(key)) return 'bull';
  if (/bear|bust|crunch|recession|lockdown|slump|depress/.test(key)) return 'bear';
  if (/stagnant|flat|stall|stagnat|quiet/.test(key)) return 'stagnant';
  return WORLD_MARKET_REGIMES[hash % WORLD_MARKET_REGIMES.length]!;
}

function tickerFor(name: string, hash: number): string {
  const letters = name.toUpperCase().replace(/[^A-Z]/g, '');
  if (letters.length >= 3) return letters.slice(0, 4);
  return `B${100 + (hash % 900)}`;
}

/** Turn a machine id such as `new_york` into `New York` for room labels. */
export function humanizeId(value: string): string {
  return value
    .split(/[\s_]+/)
    .filter((part) => part.length > 0)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

function percent(raw: Record<string, unknown>, keys: readonly string[], fallback: number): number {
  const value = numberValue(raw, keys);
  return Math.min(100, Math.max(0, Math.round(Number.isFinite(value as number) ? (value as number) : fallback)));
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function text(raw: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  }
  return undefined;
}

function numberValue(raw: Record<string, unknown>, keys: readonly string[]): number | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  }
  return undefined;
}

function list(raw: Record<string, unknown>, keys: readonly string[]): string[] {
  for (const key of keys) {
    const value = raw[key];
    if (Array.isArray(value)) {
      return value
        .map((entry) => {
          if (typeof entry === 'string') return entry.trim();
          if (entry && typeof entry === 'object' && 'name' in entry && typeof entry.name === 'string') return entry.name.trim();
          return '';
        })
        .filter((entry) => entry.length > 0);
    }
  }
  return [];
}

/** Resolve `context`, `seedPayload`, or `params.context` into a small typed payload. */
export function readWorldContext(input: MinigameInput): WorldContext {
  const params = input.params as Record<string, unknown>;
  const merged: Record<string, unknown> = {
    ...(params.context && typeof params.context === 'object' ? (params.context as Record<string, unknown>) : {}),
    ...(params.seedPayload && typeof params.seedPayload === 'object' ? (params.seedPayload as Record<string, unknown>) : {}),
    ...(input.context ?? {}),
    ...(input.seedPayload ?? {}),
  };
  const hash = stableHash(`${input.sessionId}:${input.skin.id}:${input.year}`);
  const suffix = hash.toString(36).slice(0, 7).toUpperCase();
  const year = Math.round(numberValue(merged, ['year', 'gameYear']) ?? input.year);
  const city = text(merged, ['city', 'homeCity']) ?? input.city;
  const caseId = text(merged, ['caseId', 'case_id', 'case']) ?? `CASE-${year}-${suffix}`;
  const suspectId = text(merged, ['suspectId', 'suspect_id', 'suspect']) ?? `suspect_${suffix.toLowerCase()}`;
  const alibi = text(merged, ['alibi', 'alibiStatement', 'alibi_statement', 'whereabouts']) ?? ALIBI_FALLBACK;
  const counterpart =
    text(merged, ['counterpart', 'counterpartName', 'counterpart_name', 'interviewer', 'investigator', 'officer']) ??
    COUNTERPART_FALLBACK;
  const witnessIds = list(merged, ['witnessIds', 'witness_ids', 'witnesses']);
  const forensicClues = list(merged, ['forensicClues', 'forensic_clues', 'clues', 'evidence']);
  const evidenceFacts = list(merged, ['evidenceFacts', 'evidence_facts', 'evidence']);
  const stolenAmount = Math.max(0, numberValue(merged, ['stolenAmount', 'stolen_amount', 'haul']) ?? 8000 + (hash % 24) * 1250);
  const districts = list(merged, ['districts', 'turf']).length ? list(merged, ['districts', 'turf']) : DISTRICT_FALLBACK;
  const billClauses = list(merged, ['billClauses', 'bill_clauses', 'clauses']);
  const policyPlanks = list(merged, ['policyPlanks', 'policy_planks', 'planks', 'policies']);
  const companyName =
    text(merged, ['companyName', 'company_name', 'businessName', 'business_name', 'business']) ??
    COMPANY_FALLBACK[hash % COMPANY_FALLBACK.length]!;
  const valuation = Math.max(0, Math.round(numberValue(merged, ['valuation', 'companyValuation', 'price']) ?? 40_000 + (hash % 60) * 25_000));
  const revenue = Math.max(0, Math.round(numberValue(merged, ['revenue', 'turnover', 'sales']) ?? valuation * (0.5 + ((hash >>> 7) % 45) / 100)));
  const debt = Math.max(0, Math.round(numberValue(merged, ['debt', 'borrowings']) ?? valuation * (((hash >>> 11) % 38) / 100)));
  const partnerTrust = percent(merged, ['partnerTrust', 'partner_trust', 'trust'], 40 + ((hash >>> 13) % 50));
  const diligenceClues = list(merged, ['dueDiligenceClues', 'due_diligence_clues', 'dueDiligence', 'due_diligence']);
  const leverageClue = debt * 2 > valuation ? 'heavy leverage against the valuation' : 'debt is serviced but the covenant is tight';
  const trustClue = partnerTrust < 55 ? 'the partner keeps a second set of books' : 'the partner has opened the accounts';

  return {
    caseId,
    suspectId,
    alibi,
    counterpart,
    witnessIds: witnessIds.length ? witnessIds : ['witness_cctv', 'witness_forensic', 'witness_informant'],
    forensicClues: forensicClues.length ? forensicClues : CLUE_FALLBACK.slice(0, 3),
    evidenceFacts: evidenceFacts.length ? evidenceFacts : (forensicClues.length ? forensicClues : CLUE_FALLBACK.slice(0, 3)),
    stolenAmount,
    city,
    year,
    clout: percent(merged, ['clout', 'influence'], 30 + (hash % 55)),
    reputation: percent(merged, ['reputation', 'standing'], 40 + ((hash >>> 3) % 45)),
    pressHeat: percent(merged, ['pressHeat', 'press_heat', 'heat'], 20 + ((hash >>> 5) % 50)),
    billClauses: billClauses.length ? billClauses : BILL_CLAUSE_FALLBACK,
    businessId:
      text(merged, ['businessId', 'business_id', 'companyId', 'company_id', 'listingId', 'listing_id']) ??
      `BIZ-${year}-${suffix}`,
    companyName,
    sector: coerceSector(text(merged, ['sector', 'industry', 'trade']), hash),
    valuation,
    revenue,
    debt,
    partnerTrust,
    dueDiligenceClues: diligenceClues.length
      ? diligenceClues
      : [leverageClue, trustClue, DILIGENCE_FALLBACK[hash % DILIGENCE_FALLBACK.length]!].slice(0, 3),
    ticker: (text(merged, ['ticker', 'symbol']) ?? tickerFor(companyName, hash)).toUpperCase().slice(0, 6),
    marketRegime: coerceMarketRegime(text(merged, ['marketRegime', 'market_regime', 'regime']), hash),
    constituency:
      text(merged, ['constituency', 'seat', 'ward']) ??
      `${districts[hash % districts.length] ?? DISTRICT_FALLBACK[0]} ${humanizeId(city)}`,
    constituencyVotes: Math.max(0, Math.round(numberValue(merged, ['constituencyVotes', 'constituency_votes', 'electors', 'turnout']) ?? 8_000 + (hash % 18_000))),
    policyPlanks: policyPlanks.length ? policyPlanks : POLICY_PLANK_FALLBACK,
    crew: list(merged, ['crew', 'crewNames', 'collaborators']).length
      ? list(merged, ['crew', 'crewNames', 'collaborators'])
      : CREW_FALLBACK,
    rivals: list(merged, ['rivals', 'rivalNames']).length ? list(merged, ['rivals', 'rivalNames']) : RIVAL_FALLBACK,
    businesses: list(merged, ['businesses', 'fronts']).length ? list(merged, ['businesses', 'fronts']) : BUSINESS_FALLBACK,
    districts,
    raw: merged,
  };
}
