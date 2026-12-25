/**
 * Read and nudge hooks that let content packs reach into the deeper systems (syndicate, schemes, politics,
 * football, royalty, business, ventures, lifestyle, housing) without each pack inventing its own interface.
 *
 * - `domainField` answers condition paths such as `player.syndicate.turf` or `player.politics.approval`.
 *   Unknown or inactive domains resolve to `undefined` (or `false` for `active`), so conditions fail safely.
 * - `applyStat` applies the `stat` effect: a clamped integer nudge to one whitelisted number. A nudge to a domain
 *   the player is not in is a no-op.
 *
 * Pure: reads and writes GameState only (no paths/ imports, which would be circular).
 */
import type { GameState } from './state';

export const STAT_TARGETS = [
  // Syndicate (paths/syndicate.ts)
  'syndicate.turf',
  'syndicate.customsHeat',
  'syndicate.informants',
  'syndicate.loyalty',
  'syndicate.pipeline',
  'syndicate.war',
  // White-collar schemes (paths/fraud.ts): every running scheme
  'fraud.heat',
  'fraud.loyalty',
  // Politics (paths/politics.ts)
  'politics.approval',
  'politics.party',
  'politics.scandal',
  'politics.credibility',
  'politics.rivals',
  'forces.readiness',
  'forces.morale',
  'forces.loyalty',
  // Football (systems/football.ts)
  'football.form',
  'football.fatigue',
  'football.buzz',
  'football.trust',
  'football.mood',
  'football.outDays',
  // Royalty (systems/royalty.ts)
  'royalty.approval',
  'royalty.legitimacy',
  'royalty.scandals',
  'royalty.republicanPressure',
  'royalty.loyalistPressure',
  'royalty.treasuryWeeks',
  // Business (world/business.ts): every operating company the player runs
  'business.reputation',
  'business.auditHeat',
  'business.staffMorale',
  'business.clout',
  // Bought people (paths/ventures.ts)
  'bribed.judges',
  'bribed.officials',
  // Lifestyle (systems/lifestyle.ts)
  'lifestyle.scrutiny',
  'lifestyle.blackmail',
  'lifestyle.clout',
] as const;
export type StatTarget = (typeof STAT_TARGETS)[number];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));
const pct = (v: number) => clamp(v, 0, 100);

/** The companies a content event may touch: every one the player still owns. */
function liveCompanies(s: GameState) {
  return (s.business?.companies ?? []).filter((c) => c.status !== 'exited');
}

function runningSchemes(s: GameState) {
  return (s.schemes ?? []).filter((x) => x.status === 'running');
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);

/** `player.<domain>.<field>` for the domain roots below; undefined for anything else. */
export function domainField(s: GameState, domain: string, field: string | undefined): unknown {
  switch (domain) {
    case 'syndicate': {
      const y = s.syndicate;
      if (field === 'active') return Boolean(y);
      if (!y) return undefined;
      switch (field) {
        case 'turf': return y.turf;
        case 'customsHeat': return y.customsHeat;
        case 'informants': return y.informants;
        case 'pipeline': return y.pipeline;
        case 'lieutenants': return y.lieutenants.length;
        case 'loyalty': return avg(y.lieutenants.map((l) => l.loyalty));
        case 'routes': return Object.keys(y.routes).length;
        case 'atWar': return Boolean(y.rivalWar);
        case 'war': return y.rivalWar?.intensity ?? 0;
        default: return undefined;
      }
    }
    case 'fraud': {
      const run = runningSchemes(s);
      switch (field) {
        case 'active': return run.length > 0;
        case 'schemes': return run.length;
        case 'heat': return run.length ? Math.max(...run.map((x) => x.heat)) : 0;
        case 'partners': return run.reduce((n, x) => n + x.partners.length, 0);
        case 'loyalty': return avg(run.flatMap((x) => x.partners.map((p) => p.loyalty)));
        case 'exposed': return (s.schemes ?? []).filter((x) => x.status === 'exposed').length;
        case 'crypto': return run.some((x) => x.kind === 'crypto_fund');
        default: return undefined;
      }
    }
    case 'politics': {
      const p = s.politics;
      const st = p?.standing;
      switch (field) {
        case 'inOffice': return Boolean(p?.office);
        case 'office': return p?.office?.officeId ?? 'none';
        case 'portfolio': return p?.office?.portfolio ?? 'none';
        case 'party': return st?.party;
        case 'partyName': return p?.office?.party ?? 'none';
        case 'approval': return st?.approval;
        case 'scandal': return st?.scandal;
        case 'credibility': return st?.credibility;
        case 'rivals': return st?.rivals;
        case 'campaigning': return Boolean(p?.campaign);
        case 'bills': return p?.bills.length ?? 0;
        case 'dictator': return Boolean(p?.regime);
        case 'termsServed': return p?.terms?.length ?? 0;
        default: return undefined;
      }
    }
    case 'forces': {
      const f = s.politics?.forces;
      if (!f) return undefined;
      switch (field) {
        case 'readiness': return f.readiness;
        case 'morale': return f.morale;
        case 'loyalty': return f.loyalty;
        case 'troops': return f.troops;
        default: return undefined;
      }
    }
    case 'football': {
      // A career that has stopped (quit, released, retired) is no longer active.
      const f = s.player.football?.stopped ? undefined : s.player.football;
      if (field === 'active') return Boolean(f);
      if (!f) return undefined;
      switch (field) {
        case 'tier': return f.tier;
        case 'club': return f.club;
        case 'form': return f.form;
        case 'fatigue': return f.fatigue;
        case 'buzz': return f.buzz;
        case 'trust': return f.trust ?? 50;
        case 'mood': return f.mood ?? 60;
        case 'injured': return f.outDays > 0;
        case 'outDays': return f.outDays;
        case 'apps': return f.apps;
        case 'goals': return f.goals;
        case 'pro': return f.tier >= 4;
        default: return undefined;
      }
    }
    case 'royalty': {
      const r = s.royalty;
      if (field === 'active') return Boolean(r?.active);
      if (!r?.active) return undefined;
      switch (field) {
        case 'rank': return r.rank;
        case 'powers': return r.powers;
        case 'ruling': return r.powers === 'ruling';
        case 'approval': return r.publicApproval;
        case 'legitimacy': return r.legitimacy;
        case 'scandals': return r.scandals;
        case 'republicanPressure': return r.republicanPressure;
        case 'loyalistPressure': return r.loyalistPressure;
        case 'treasuryWeeks': return r.treasuryWeeks;
        case 'successionRank': return r.successionRank ?? 99;
        case 'monarch': return r.rank === 'monarch';
        default: return undefined;
      }
    }
    case 'business': {
      const cs = liveCompanies(s);
      switch (field) {
        case 'count': return cs.length;
        case 'owner': return cs.length > 0;
        case 'public': return cs.some((c) => c.public);
        case 'tech': return cs.some((c) => c.sector === 'tech');
        case 'media': return cs.some((c) => c.sector === 'media');
        case 'distressed': return cs.some((c) => c.status === 'distressed');
        case 'reputation': return cs.length ? avg(cs.map((c) => c.reputation)) : undefined;
        case 'auditHeat': return cs.length ? Math.max(...cs.map((c) => c.auditHeat)) : undefined;
        case 'staffMorale': return cs.length ? avg(cs.map((c) => c.staffMorale)) : undefined;
        case 'staff': return cs.reduce((n, c) => n + c.staff, 0);
        default: return undefined;
      }
    }
    case 'bribed': {
      const b = s.ventures?.bribed;
      if (field === 'judges') return b?.judges ?? 0;
      if (field === 'officials') return b?.officials ?? 0;
      return undefined;
    }
    case 'lifestyle': {
      const l = s.lifestyle;
      switch (field) {
        case 'scrutiny': return l?.scrutiny ?? 0;
        case 'blackmail': return l?.blackmail ?? 0;
        case 'clout': return l?.clout ?? 0;
        case 'items': return l?.items.length ?? 0;
        default: return undefined;
      }
    }
    case 'home': {
      const h = s.player.assets?.housing;
      switch (field) {
        case 'tenure': return h?.tenure ?? 'renting';
        case 'mortgaged': return h?.tenure === 'mortgaged';
        case 'owned': return h?.tenure === 'owned';
        // Rents from a landlord: not the family home, not a council place.
        case 'privateTenant': return h?.tenure === 'renting' && h.tenancy?.kind === 'private';
        case 'variableRate': return h?.tenure === 'mortgaged' && h.rateType === 'variable';
        default: return undefined;
      }
    }
    case 'social': {
      // Being on an app at all: a post, a reply or a pile-on needs an account to happen to.
      const on = (s.social?.accounts ?? []).filter((a) => a.status === 'active');
      switch (field) {
        case 'active': return on.length > 0;
        case 'followers': return on.reduce((n, a) => n + a.followers, 0);
        default: return undefined;
      }
    }
    default:
      return undefined;
  }
}

/** The roots `domainField` answers (player.<root>.*). */
export const DOMAIN_ROOTS = ['syndicate', 'fraud', 'politics', 'forces', 'football', 'royalty', 'business', 'bribed', 'lifestyle', 'home', 'social'] as const;

/** Apply a `stat` effect. Returns false (and changes nothing) when the player has no such domain. */
export function applyStat(s: GameState, target: StatTarget, delta: number): boolean {
  const [domain, field] = target.split('.') as [string, string];
  switch (domain) {
    case 'syndicate': {
      const y = s.syndicate;
      if (!y) return false;
      if (field === 'loyalty') { for (const l of y.lieutenants) l.loyalty = pct(l.loyalty + delta); return true; }
      if (field === 'pipeline') { y.pipeline = clamp(y.pipeline + delta, 0, 3); return true; }
      if (field === 'informants') { y.informants = clamp(y.informants + delta, 0, 9); return true; }
      if (field === 'war') {
        if (!y.rivalWar) return false;
        y.rivalWar.intensity = pct(y.rivalWar.intensity + delta);
        return true;
      }
      if (field === 'turf') { y.turf = pct(y.turf + delta); return true; }
      if (field === 'customsHeat') { y.customsHeat = pct(y.customsHeat + delta); return true; }
      return false;
    }
    case 'fraud': {
      const run = runningSchemes(s);
      if (!run.length) return false;
      for (const x of run) {
        if (field === 'heat') x.heat = pct(x.heat + delta);
        else for (const p of x.partners) p.loyalty = pct(p.loyalty + delta);
      }
      return true;
    }
    case 'politics': {
      const st = s.politics?.standing;
      if (!st || !s.politics?.office) return false;
      const k = field as keyof typeof st;
      st[k] = pct(st[k] + delta);
      return true;
    }
    case 'forces': {
      const f = s.politics?.forces;
      if (!f) return false;
      const k = field as 'readiness' | 'morale' | 'loyalty';
      f[k] = pct(f[k] + delta);
      return true;
    }
    case 'football': {
      const f = s.player.football;
      if (!f || f.stopped) return false;
      if (field === 'outDays') { f.outDays = clamp(f.outDays + delta, 0, 365); return true; }
      if (field === 'trust') { f.trust = pct((f.trust ?? 50) + delta); return true; }
      if (field === 'mood') { f.mood = pct((f.mood ?? 60) + delta); return true; }
      const k = field as 'form' | 'fatigue' | 'buzz';
      f[k] = pct(f[k] + delta);
      return true;
    }
    case 'royalty': {
      const r = s.royalty;
      if (!r?.active) return false;
      if (field === 'approval') r.publicApproval = pct(r.publicApproval + delta);
      else if (field === 'scandals') r.scandals = clamp(r.scandals + delta, 0, 99);
      else if (field === 'treasuryWeeks') r.treasuryWeeks = clamp(r.treasuryWeeks + delta, 0, 100000);
      else {
        const k = field as 'legitimacy' | 'republicanPressure' | 'loyalistPressure';
        r[k] = pct(r[k] + delta);
      }
      return true;
    }
    case 'business': {
      const cs = liveCompanies(s);
      if (!cs.length) return false;
      const k = field as 'reputation' | 'auditHeat' | 'staffMorale' | 'clout';
      for (const c of cs) c[k] = pct(c[k] + delta);
      return true;
    }
    case 'bribed': {
      const v = (s.ventures ??= { bribed: { officials: 0, judges: 0 }, last: {}, seq: 0 });
      const k = field as 'judges' | 'officials';
      // Content can only take bought people away (a judge retires, an official is moved); buying goes through the
      // ventures actions, which charge for it.
      v.bribed[k] = clamp(v.bribed[k] + Math.min(0, delta), 0, 99);
      return true;
    }
    case 'lifestyle': {
      const l = s.lifestyle;
      if (!l) return false;
      if (field === 'scrutiny') l.scrutiny = pct((l.scrutiny ?? 0) + delta);
      else if (field === 'blackmail') l.blackmail = clamp(l.blackmail + delta, 0, 99);
      else l.clout = pct(l.clout + delta);
      return true;
    }
    default:
      return false;
  }
}
