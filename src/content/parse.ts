/**
 * Content parsing and validation without any file system access, so it runs anywhere: Node (tools, tests) and the
 * game's renderer (content bundled at build time). `loader.ts` adds directory loading on top.
 *
 * Validates every file, cross-checks references between packs, and FAILS LOUDLY with file, line, column, path and
 * reason for every problem found.
 */
import { LineCounter, isNode, parseDocument, type Document } from 'yaml';
import type { z } from 'zod';
import type { EventDef } from '../engine/eventTypes';
import type { LifeEventDefinition } from '../engine/lifeEvents';
import { referencedRules, type GrammarVariant } from '../writing/types';
import type { SportPack } from '../contracts/sport';
import type { CourtLaddersPack, ElectionRulesPack, MilitaryRanksPack, SanctionsRegimesPack, SectorSeedsPack, SpySettingsPack, WarAnchorsPack } from '../contracts/worldPacks';
import type { CrimeAreasPack, CrimeErasPack, JusticeExtensionsPack, MusicScenesPack, TurfCellsPack } from '../contracts/crime';
import type { DevicesPack, FameRulesPack, ItemsPack, PlatformsPack, PressOutletsPack, ShopsPack } from '../contracts/fame';
import type { HealthConditionsPack } from './health';
import { yearOf, type EconomicsPack, type EducationPack, type HistoricalEvent, type JusticePack, type Law, type MediaRulesPack, type MigrationRulesPack, type OfficeHoldersPack, type QualificationPack, type SportsPathwayPack, type WorldRulesPack } from '../world/historyTypes';
import { PACK_SCHEMAS, PackHeaderSchema, type ContentPack, type PackKind } from './schemas';

export interface ContentError {
  file: string;
  line?: number;
  column?: number;
  /** Dotted path inside the file, e.g. events[3].choices[0].label */
  path: string;
  message: string;
}

export class ContentValidationError extends Error {
  constructor(readonly errors: ContentError[]) {
    super(`${errors.length} content error(s):\n${formatContentErrors(errors)}`);
    this.name = 'ContentValidationError';
  }
}

export function formatContentErrors(errors: ContentError[]): string {
  return errors
    .map((e) => {
      const loc = e.line !== undefined ? `${e.file}:${e.line}:${e.column ?? 1}` : e.file;
      return `  ✗ ${loc}${e.path ? `  [${e.path}]` : ''}\n      ${e.message}`;
    })
    .join('\n');
}

export interface LoadedFile {
  file: string;
  pack: ContentPack;
}

export interface LoadedContent {
  files: LoadedFile[];
  events: Map<string, EventDef>;
  grammarRules: Map<string, GrammarVariant[]>;
  timeline: Map<string, HistoricalEvent>;
  economics: EconomicsPack[];
  laws: Map<string, Law>;
  offices: OfficeHoldersPack[];
  education: EducationPack[];
  qualifications: QualificationPack[];
  sportsPathways: SportsPathwayPack[];
  justice: JusticePack[];
  mediaRules: MediaRulesPack[];
  worldRules: WorldRulesPack[];
  migrationRules: MigrationRulesPack[];
  /** Context-filtered life events, by id (engine/lifeEvents.ts). */
  lifeEvents: Map<string, LifeEventDefinition>;
  /** Redesign packs (src/contracts/sport.ts, crime.ts, fame.ts). */
  sports: SportPack[];
  crimeAreas: CrimeAreasPack[];
  turfCells: TurfCellsPack[];
  crimeEras: CrimeErasPack[];
  musicScenes: MusicScenesPack[];
  justiceExtensions: JusticeExtensionsPack[];
  fameRules: FameRulesPack[];
  devices: DevicesPack[];
  platforms: PlatformsPack[];
  items: ItemsPack[];
  shops: ShopsPack[];
  pressOutlets: PressOutletsPack[];
  /** World history packs (src/contracts/worldPacks.ts). */
  warAnchors: WarAnchorsPack[];
  militaryRanks: MilitaryRanksPack[];
  courtLadders: CourtLaddersPack[];
  electionRules: ElectionRulesPack[];
  sanctionsRegimes: SanctionsRegimesPack[];
  spySettings: SpySettingsPack[];
  sectorSeeds: SectorSeedsPack[];
  healthConditions: HealthConditionsPack[];
}

type PathKey = string | number;

function pathToString(path: readonly PathKey[]): string {
  let out = '';
  for (const key of path) out += typeof key === 'number' ? `[${key}]` : out ? `.${key}` : key;
  return out;
}

interface ParsedDoc {
  doc: Document;
  lineCounter: LineCounter;
}

/** Grammar roots invoked from engine code rather than content templates. Keep in sync with system calls to `write()`. */
/** Rule families looked up by name at runtime (systems/fameLayer.ts, systems/socialLife.ts; their tests check each name). */
const RUNTIME_GRAMMAR_PREFIXES = ['headline_', 'press_label_', 'social_'] as const;
const RUNTIME_GRAMMAR_ROOTS = new Set([
  'birth_line', 'new_school_feeling', 'parent_pride', 'eleven_plus_fail_reaction', 'leaving_school_mood',
  'job_search_intro', 'first_day_at_work', 'keep_looking_line', 'promotion_line', 'dismissal_line',
  'retirement_line', 'grief_line', 'death_line',
  // Life pages (C-LP-01): consumed by A-LP-01/B-LP once doors, chapters and health pages land.
  // Remove this block once those runtime callers reference the rules directly.
  'door_offer_footballer', 'door_offer_service', 'door_offer_politician', 'door_offer_lawyer',
  'door_offer_founder', 'door_offer_studio', 'door_offer_royalty', 'door_offer_syndicate',
  'door_offer_finance', 'door_offer_factory_worker', 'door_offer_shop_assistant', 'door_offer_office_clerk',
  'door_offer_bus_driver', 'door_offer_nurse', 'door_offer_teacher', 'door_offer_doctor',
  'door_offer_engineer', 'door_offer_analyst', 'door_offer_programmer', 'door_offer_journalist',
  'door_offer_producer', 'door_offer_athlete', 'door_offer_coach', 'door_offer_electrician',
  'door_offer_mechanic', 'door_offer_estate_agent',
  'door_offer_police_officer', 'door_offer_firefighter', 'door_offer_paramedic', 'door_offer_prison_officer',
  'door_offer_security_guard', 'door_offer_postal_worker', 'door_offer_courier', 'door_offer_taxi_driver',
  'door_offer_lorry_driver', 'door_offer_train_driver', 'door_offer_airline_pilot', 'door_offer_cabin_crew',
  'door_offer_driving_instructor', 'door_offer_chef', 'door_offer_waiter', 'door_offer_bartender',
  'door_offer_baker', 'door_offer_builder', 'door_offer_plumber', 'door_offer_carpenter',
  'door_offer_gardener', 'door_offer_hairdresser', 'door_offer_photographer', 'door_offer_graphic_designer',
  'door_offer_cleaner', 'door_offer_refuse_collector', 'door_offer_care_worker', 'door_offer_warehouse_worker',
  'door_offer_docker', 'door_offer_accountant', 'door_offer_bank_teller', 'door_offer_call_centre',
  'door_offer_it_support', 'door_offer_librarian', 'door_offer_translator', 'door_offer_architect',
  'door_offer_social_worker', 'door_offer_midwife', 'door_offer_pharmacist', 'door_offer_dentist',
  'door_offer_vet', 'door_offer_undertaker', 'door_offer_scientist', 'door_offer_robot_technician',
  // Chapter titles, written by engine/chapters.ts.
  'chapter_title_childhood', 'chapter_title_school', 'chapter_title_study', 'chapter_title_first_job',
  'chapter_title_work', 'chapter_title_between', 'chapter_title_football', 'chapter_title_service',
  'chapter_title_fame', 'chapter_title_crime', 'chapter_title_prison', 'chapter_title_politics',
  'chapter_title_business', 'chapter_title_law', 'chapter_title_family', 'chapter_title_later',
  'health_body_word', 'health_mind_word', 'health_stress_line', 'health_sleep_line', 'health_appetite_line',
  'health_paranoia_word', 'health_addiction_word', 'health_vice_line', 'health_doctor_line',
  'health_therapy_line', 'health_fitness_line', 'health_recovery_line',
  // World systems (C-WS-02): consumed by A-WS*/B-WS-01 once Law, Military, Spy, War and Politics handlers call these.
  // Remove this block once those runtime callers reference the rules directly.
  'case_file_summary', 'case_file_prosecution_line', 'case_file_defence_line', 'case_file_accused_lawyer_line',
  'case_evidence_witness', 'case_evidence_document', 'case_evidence_recording', 'case_evidence_forensic',
  'case_evidence_financial', 'case_evidence_confession', 'case_evidence_intercept', 'case_evidence_report',
  'ruling_guilty', 'ruling_not_guilty', 'ruling_dismissed', 'ruling_settled', 'ruling_plea',
  'ruling_appeal_upheld', 'ruling_appeal_overturned', 'ruling_sentence_fine', 'ruling_sentence_community',
  'ruling_sentence_suspended', 'ruling_sentence_custody', 'ruling_judge_remark',
  'briefing_opening', 'briefing_cover_story', 'briefing_asset_note', 'briefing_method_lawful',
  'briefing_method_unlawful', 'briefing_debrief_success', 'briefing_debrief_partial', 'briefing_debrief_exposed',
  'war_report_month', 'war_report_supply', 'war_report_morale', 'war_report_casualties', 'war_report_home_front',
  'war_report_order_refused', 'war_report_unlawful_order',
  'peace_term_terms', 'peace_term_signing', 'peace_term_rejection', 'peace_term_aftermath',
  'campaign_speech_opening', 'campaign_speech_platform', 'campaign_speech_attack',
  'campaign_speech_authoritarian', 'campaign_speech_closing',
  'inbox_title_law', 'inbox_title_military', 'inbox_title_spy', 'inbox_title_war', 'inbox_title_politics',
  'inbox_title_business',
  'inbox_body_law_case_filed', 'inbox_body_law_verdict', 'inbox_body_law_appeal',
  'inbox_body_military_posting', 'inbox_body_military_promotion', 'inbox_body_military_command',
  'inbox_body_spy_success', 'inbox_body_spy_exposed', 'inbox_body_war_month', 'inbox_body_war_peace',
  'inbox_body_war_unlawful_order', 'inbox_body_politics_party', 'inbox_body_politics_election',
  'inbox_body_politics_coup', 'inbox_body_politics_authoritarian_pressure', 'inbox_body_business_deal',
  'inbox_body_business_shock',
  // World systems (C-WS-03): lines matched to the A-WS-05/06/07 handlers (lawBench.ts, military.ts, spy.ts, service.ts).
  // Remove these once A calls them from the handlers; see docs/research/world/content_map.md.
  'military_enlist_line', 'military_posting_line', 'military_promotion_line', 'military_command_line',
  'military_board_passed_over', 'military_training_line', 'military_deployment_good', 'military_deployment_bad',
  'military_gathering_good', 'military_gathering_empty', 'military_covert_good', 'military_covert_blown',
  'military_leak_line', 'military_retirement_line',
  'ruling_appeal_sentence_reduced', 'ruling_appeal_conviction_quashed',
  'briefing_board_clear', 'briefing_mission_war', 'briefing_mission_history', 'briefing_mission_tension',
  'briefing_recruit_asset', 'briefing_debrief_failed', 'briefing_debrief_blown_lawful',
  'briefing_debrief_blown_unlawful', 'briefing_exposure_incident',
  'inbox_body_military_enlisted', 'inbox_body_military_passed_over', 'inbox_body_military_operation',
  'inbox_body_spy_briefing',
  // World systems (C-WS-03): law.ts case-file lines (review evidence, tactic, witness, leverage, results).
  // Remove these once src/systems/law.ts calls them; see docs/research/world/content_map.md.
  'case_file_review_strong', 'case_file_review_useful', 'case_file_review_thin',
  'case_file_tactic_settle', 'case_file_tactic_plea', 'case_file_tactic_trial',
  'case_file_witness_call', 'case_file_witness_discredit', 'case_file_witness_skip',
  'case_file_leverage_legal', 'case_file_leverage_aggressive', 'case_file_leverage_bribe',
  'case_file_result_plea', 'case_file_result_settled', 'case_file_result_won', 'case_file_result_lost',
  'case_file_result_struck_off',
]);

/** Find the closest YAML node for a path and return its 1-based line/column. */
function locate(parsed: ParsedDoc, path: readonly PathKey[]): { line?: number; column?: number } {
  for (let len = path.length; len >= 0; len--) {
    const node = parsed.doc.getIn(path.slice(0, len), true);
    if (isNode(node) && node.range) {
      const pos = parsed.lineCounter.linePos(node.range[0]);
      return { line: pos.line, column: pos.col };
    }
  }
  return {};
}

/** Parse + schema-validate one file's text. Pure (no fs) so tests can call it directly. */
export function parseContentFile(
  file: string,
  text: string,
): { pack?: ContentPack; errors: ContentError[]; parsed?: ParsedDoc } {
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, uniqueKeys: true, prettyErrors: false });
  const parsed: ParsedDoc = { doc, lineCounter };

  if (doc.errors.length > 0) {
    return {
      errors: doc.errors.map((err) => {
        const pos = lineCounter.linePos(err.pos[0]);
        return { file, line: pos.line, column: pos.col, path: '', message: `syntax error: ${err.message.split('\n')[0]}` };
      }),
    };
  }

  const data: unknown = doc.toJS();
  const header = PackHeaderSchema.safeParse(data);
  if (!header.success) {
    return { errors: zodErrors(file, parsed, header.error), parsed };
  }

  const schema = PACK_SCHEMAS[header.data.kind as PackKind] as z.ZodType<ContentPack>;
  const result = schema.safeParse(data);
  if (!result.success) return { errors: zodErrors(file, parsed, result.error), parsed };
  return { pack: result.data, errors: [], parsed };
}

function zodErrors(file: string, parsed: ParsedDoc, error: z.ZodError): ContentError[] {
  const out: ContentError[] = [];
  const visit = (issues: z.core.$ZodIssue[], prefix: PathKey[]) => {
    for (const issue of issues) {
      const path = [...prefix, ...(issue.path as PathKey[])];
      // For unions, zod reports one nested error list per branch; show the branch that got furthest.
      if (issue.code === 'invalid_union' && issue.errors.length > 0) {
        const best = issue.errors.reduce((a, b) => (deepest(b) > deepest(a) ? b : a));
        if (deepest(best) > 0) {
          visit(best, path);
          continue;
        }
      }
      out.push({ file, ...locate(parsed, path), path: pathToString(path), message: issue.message });
    }
  };
  visit(error.issues, []);
  return out;
}

function deepest(issues: z.core.$ZodIssue[]): number {
  return issues.reduce((m, i) => Math.max(m, i.path.length), 0);
}

/** All template strings in a pack, with their paths, for cross-reference checks. */
function* templatesOf(pack: ContentPack): Generator<{ path: PathKey[]; text: string }> {
  switch (pack.kind) {
    case 'events':
      for (const [ei, ev] of pack.events.entries()) {
        const base: PathKey[] = ['events', ei];
        yield { path: [...base, 'title'], text: ev.title };
        yield { path: [...base, 'body'], text: ev.body };
        for (const [ci, c] of ev.choices.entries()) {
          yield { path: [...base, 'choices', ci, 'label'], text: c.label };
          if (c.hint) yield { path: [...base, 'choices', ci, 'hint'], text: c.hint };
          for (const [oi, o] of c.outcomes.entries()) {
            yield { path: [...base, 'choices', ci, 'outcomes', oi, 'text'], text: o.text };
            for (const [fi, f] of o.effects.entries()) {
              if (f.type === 'memory_card') {
                yield { path: [...base, 'choices', ci, 'outcomes', oi, 'effects', fi, 'title'], text: f.title };
                yield { path: [...base, 'choices', ci, 'outcomes', oi, 'effects', fi, 'text'], text: f.text };
              }
            }
          }
        }
      }
      break;
    case 'grammar':
      for (const [name, variants] of Object.entries(pack.rules)) {
        for (const [vi, v] of variants.entries()) {
          yield typeof v === 'string' ? { path: ['rules', name, vi], text: v } : { path: ['rules', name, vi, 'text'], text: v.text };
        }
      }
      break;
    case 'timeline':
      for (const [i, e] of pack.events.entries()) {
        yield { path: ['events', i, 'title'], text: e.title };
        yield { path: ['events', i, 'description'], text: e.description };
        if (e.headline) yield { path: ['events', i, 'headline'], text: e.headline };
      }
      break;
    case 'laws':
      for (const [i, l] of pack.laws.entries()) yield { path: ['laws', i, 'summary'], text: l.summary };
      break;
    case 'life_events':
      for (const [i, ev] of pack.events.entries()) {
        yield { path: ['events', i, 'title'], text: ev.title ?? ev.headline! };
        yield { path: ['events', i, 'body'], text: ev.body };
        if (ev.delayedCallback) {
          yield { path: ['events', i, 'delayedCallback', 'title'], text: ev.delayedCallback.title ?? ev.delayedCallback.callbackHeadline! };
          yield { path: ['events', i, 'delayedCallback', 'body'], text: ev.delayedCallback.body ?? ev.delayedCallback.callbackBody! };
        }
        for (const [j, choice] of (ev.choices ?? []).entries()) {
          yield { path: ['events', i, 'choices', j, 'label'], text: choice.label };
          if (choice.outcome) yield { path: ['events', i, 'choices', j, 'outcome'], text: choice.outcome };
          if (choice.delayedCallback) {
            yield { path: ['events', i, 'choices', j, 'delayedCallback', 'title'], text: choice.delayedCallback.title ?? choice.delayedCallback.callbackHeadline! };
            yield { path: ['events', i, 'choices', j, 'delayedCallback', 'body'], text: choice.delayedCallback.body ?? choice.delayedCallback.callbackBody! };
          }
        }
      }
      break;
    default:
      break;
  }
}

/** Validate a set of already-parsed files together: duplicates and cross-pack references. */
export function crossCheck(
  files: { file: string; pack: ContentPack; parsed?: ParsedDoc }[],
): { content: LoadedContent; errors: ContentError[] } {
  const errors: ContentError[] = [];
  const err = (f: { file: string; parsed?: ParsedDoc }, path: PathKey[], message: string) =>
    errors.push({ file: f.file, ...(f.parsed ? locate(f.parsed, path) : {}), path: pathToString(path), message });

  const content: LoadedContent = {
    files: files.map(({ file, pack }) => ({ file, pack })),
    events: new Map(),
    grammarRules: new Map(),
    timeline: new Map(),
    economics: [],
    laws: new Map(),
    offices: [],
    education: [],
    qualifications: [],
    sportsPathways: [],
    justice: [],
    mediaRules: [],
    worldRules: [],
    migrationRules: [],
    sports: [],
    crimeAreas: [],
    turfCells: [],
    crimeEras: [],
    musicScenes: [],
    justiceExtensions: [],
    fameRules: [],
    devices: [],
    platforms: [],
    items: [],
    shops: [],
    pressOutlets: [],
    warAnchors: [],
    militaryRanks: [],
    courtLadders: [],
    electionRules: [],
    sanctionsRegimes: [],
    spySettings: [],
    sectorSeeds: [],
    healthConditions: [],
    lifeEvents: new Map(),
  };

  const packIds = new Map<string, string>();
  const eventOwner = new Map<string, string>();
  const ruleOwner = new Map<string, string>();
  const timelineOwner = new Map<string, string>();
  const lawOwner = new Map<string, string>();

  for (const f of files) {
    const { pack } = f;
    const key = `${pack.kind}:${pack.id}`;
    if (packIds.has(key)) err(f, ['id'], `duplicate ${pack.kind} pack id "${pack.id}" (also in ${packIds.get(key)})`);
    packIds.set(key, f.file);

    switch (pack.kind) {
      case 'events':
        pack.events.forEach((ev, i) => {
          if (eventOwner.has(ev.id)) err(f, ['events', i, 'id'], `duplicate event id "${ev.id}" (also in ${eventOwner.get(ev.id)})`);
          eventOwner.set(ev.id, f.file);
          content.events.set(ev.id, ev);
        });
        break;
      case 'grammar':
        for (const [name, variants] of Object.entries(pack.rules)) {
          if (ruleOwner.has(name)) err(f, ['rules', name], `duplicate grammar rule "${name}" (also in ${ruleOwner.get(name)})`);
          ruleOwner.set(name, f.file);
          content.grammarRules.set(name, variants);
        }
        break;
      case 'timeline':
        pack.events.forEach((ev, i) => {
          if (timelineOwner.has(ev.id)) err(f, ['events', i, 'id'], `duplicate timeline id "${ev.id}" (also in ${timelineOwner.get(ev.id)})`);
          timelineOwner.set(ev.id, f.file);
          content.timeline.set(ev.id, ev);
        });
        break;
      case 'economics':
        content.economics.push(pack);
        break;
      case 'laws':
        pack.laws.forEach((law, i) => {
          if (lawOwner.has(law.id)) err(f, ['laws', i, 'id'], `duplicate law id "${law.id}" (also in ${lawOwner.get(law.id)})`);
          lawOwner.set(law.id, f.file);
          content.laws.set(law.id, law);
        });
        break;
      case 'office_holders':
        content.offices.push(pack);
        break;
      case 'education':
        content.education.push(pack);
        break;
      case 'qualifications':
        content.qualifications.push(pack);
        break;
      case 'sports_pathways':
        content.sportsPathways.push(pack);
        break;
      case 'justice':
        content.justice.push(pack);
        break;
      case 'media_rules':
        content.mediaRules.push(pack);
        break;
      case 'world_rules':
        content.worldRules.push(pack);
        break;
      case 'migration_rules':
        content.migrationRules.push(pack);
        break;
      case 'sport':
        content.sports.push(pack);
        break;
      case 'crime_areas':
        content.crimeAreas.push(pack);
        break;
      case 'turf_cells':
        content.turfCells.push(pack);
        break;
      case 'crime_eras':
        content.crimeEras.push(pack);
        break;
      case 'music_scenes':
        content.musicScenes.push(pack);
        break;
      case 'justice_extensions':
        content.justiceExtensions.push(pack);
        break;
      case 'fame_rules':
        content.fameRules.push(pack);
        break;
      case 'devices':
        content.devices.push(pack);
        break;
      case 'platforms':
        content.platforms.push(pack);
        break;
      case 'items':
        content.items.push(pack);
        break;
      case 'shops':
        content.shops.push(pack);
        break;
      case 'press_outlets':
        content.pressOutlets.push(pack);
        break;
      case 'war_anchors':
        content.warAnchors.push(pack);
        break;
      case 'military_ranks':
        content.militaryRanks.push(pack);
        break;
      case 'court_ladders':
        content.courtLadders.push(pack);
        break;
      case 'election_rules':
        content.electionRules.push(pack);
        break;
      case 'sanctions_regimes':
        content.sanctionsRegimes.push(pack);
        break;
      case 'spy_settings':
        content.spySettings.push(pack);
        break;
      case 'sector_seeds':
        content.sectorSeeds.push(pack);
        break;
      case 'health_conditions':
        content.healthConditions.push(pack);
        break;
      case 'life_events':
        pack.events.forEach((event, i) => {
          if (content.lifeEvents.has(event.id)) err(f, ['events', i, 'id'], `duplicate life event id "${event.id}"`);
          content.lifeEvents.set(event.id, event);
          if (event.delayedCallback?.id && event.delayedCallback.id === event.id) {
            err(f, ['events', i, 'delayedCallback', 'id'], 'a callback id must differ from its event id');
          }
        });
        break;
    }
  }

  const educationCredentials = new Set(content.education.flatMap((pack) => pack.stages.flatMap((stage) => stage.credentials.map((id) => `${pack.country}:${id}`))));
  for (const f of files) if (f.pack.kind === 'education') {
    const educationPack = f.pack;
    educationPack.courses?.forEach((course, i) => {
      if (!educationCredentials.has(`${educationPack.country}:${course.degreeCredential}`)) err(f, ['courses', i, 'degreeCredential'], `degree credential "${course.degreeCredential}" is not declared by the ${educationPack.country} education system`);
    });
  }
  for (const f of files) if (f.pack.kind === 'qualifications') {
    const pack = f.pack;
    pack.mappings.forEach((mapping, i) => {
      if (!educationCredentials.has(`${pack.country}:${mapping.credential}`)) err(f, ['mappings', i, 'credential'], `credential "${mapping.credential}" is not declared by the ${pack.country} education system`);
    });
  }
  const qualificationCredentials = new Set(content.qualifications.flatMap((pack) => pack.mappings.map((mapping) => `${pack.country}:${mapping.credential}`)));
  for (const f of files) if (f.pack.kind === 'migration_rules') f.pack.credentialEquivalences.forEach((equivalence, i) => {
    if (!qualificationCredentials.has(`${equivalence.sourceCountry}:${equivalence.credential}`)) err(f, ['credentialEquivalences', i, 'credential'], `credential "${equivalence.credential}" has no ${equivalence.sourceCountry} qualification mapping`);
  });
  const mediaHookOwner = new Map<string, string>();
  for (const f of files) if (f.pack.kind === 'media_rules') {
    const mediaPack = f.pack;
    const regimeIds = new Set(mediaPack.regimes.map((regime) => regime.id));
    mediaPack.timelineHooks.forEach((hook, i) => {
      if (mediaHookOwner.has(hook.id)) err(f, ['timelineHooks', i, 'id'], `duplicate media timeline hook id "${hook.id}" (also in ${mediaHookOwner.get(hook.id)})`);
      mediaHookOwner.set(hook.id, f.file);
      if (content.timeline.has(hook.id)) err(f, ['timelineHooks', i, 'id'], `media timeline hook id "${hook.id}" collides with a timeline event`);
      if (hook.regimeId && !regimeIds.has(hook.regimeId)) err(f, ['timelineHooks', i, 'regimeId'], `media timeline hook refers to unknown regime "${hook.regimeId}"`);
      if (hook.lawId && !content.laws.has(hook.lawId)) err(f, ['timelineHooks', i, 'lawId'], `media timeline hook refers to unknown law "${hook.lawId}"`);
      const country = mediaPack.regimes.find((regime) => regime.id === hook.regimeId)?.country ?? mediaPack.regimes[0]!.country;
      const linkedRegime = mediaPack.regimes.find((regime) => regime.id === hook.regimeId);
      const legalHook = Boolean(hook.lawId) || /fcc|ftc|payola|disclosure|regulation|act_/i.test(`${hook.id} ${linkedRegime?.regime ?? ''}`);
      const candidates = [...content.timeline.values()].filter((event) => event.countries.includes(country) && Math.abs(yearOf(event.date) - yearOf(hook.date)) <= 2);
      candidates.sort((a, b) => Math.abs(yearOf(a.date) - yearOf(hook.date)) - Math.abs(yearOf(b.date) - yearOf(hook.date))
        || Number(!['culture', 'technology', 'law', 'social'].includes(a.category)) - Number(!['culture', 'technology', 'law', 'social'].includes(b.category)));
      const historyEvent = candidates[0];
      if (historyEvent) {
        const kind = legalHook ? 'Regulatory milestone' : 'Media milestone';
        historyEvent.description += `\n\n${kind}: ${hook.title}.${hook.note ? ` ${hook.note}` : ''}`;
      }
    });
  }

  // Grammar references and follow-up events must exist.
  const usedRules = new Set<string>();
  const officeAnchors = new Set(content.offices.flatMap((pack) => pack.holders.map((holder) => holder.anchor)));
  const knownAnchors = new Set([...officeAnchors, ...[...content.timeline.values()].flatMap((event) => event.divergence.mode === 'conditional' ? [event.divergence.anchor] : [])]);
  const rippleOwner = new Map<string, string>();
  for (const f of files) if (f.pack.kind === 'world_rules') f.pack.anchorRipples.forEach((ripple, i) => {
    if (rippleOwner.has(ripple.id)) err(f, ['anchorRipples', i, 'id'], `duplicate anchor ripple id "${ripple.id}" (also in ${rippleOwner.get(ripple.id)})`);
    rippleOwner.set(ripple.id, f.file);
    ripple.triggerAnchors.forEach((anchor, ai) => {
      if (!knownAnchors.has(anchor)) err(f, ['anchorRipples', i, 'triggerAnchors', ai], `ripple refers to unknown anchor "${anchor}"`);
    });
    [...ripple.effect.turnLawsOn, ...ripple.effect.turnLawsOff].forEach((law, li) => {
      if (!content.laws.has(law)) err(f, ['anchorRipples', i, 'effect', li < ripple.effect.turnLawsOn.length ? 'turnLawsOn' : 'turnLawsOff', li < ripple.effect.turnLawsOn.length ? li : li - ripple.effect.turnLawsOn.length], `ripple refers to unknown law "${law}"`);
    });
  });
  for (const f of files) {
    // Crew names are drawn from the rule an era names (world/crews.ts).
    if (f.pack.kind === 'crime_eras') for (const era of f.pack.eras) usedRules.add(era.crewNameRule);
    for (const { path, text } of templatesOf(f.pack)) {
      for (const rule of referencedRules(text)) {
        usedRules.add(rule);
        if (!content.grammarRules.has(rule)) err(f, path, `unknown grammar rule "{{@${rule}}}"`);
      }
    }
    if (f.pack.kind === 'events') {
      f.pack.events.forEach((ev, ei) => {
        if (ev.age) {
          const bands: Record<string, [number, number]> = { early_childhood: [0, 5], childhood: [6, 12], adolescence: [13, 17], adulthood: [18, 64], old_age: [65, 130] };
          if (!ev.stages.some((stage) => { const [lo, hi] = bands[stage]!; return ev.age!.min <= hi && ev.age!.max >= lo; })) {
            err(f, ['events', ei, 'when', 'age'], 'age bounds do not overlap any enabled life stage');
          }
        }
        ev.choices.forEach((c, ci) =>
          c.outcomes.forEach((o, oi) =>
            o.effects.forEach((fx, fi) => {
              if (fx.type === 'follow_up' && !content.events.has(fx.event)) {
                err(f, ['events', ei, 'choices', ci, 'outcomes', oi, 'effects', fi, 'event'], `follow_up to unknown event "${fx.event}"`);
              }
              if (fx.type === 'law' && !content.laws.has(fx.law)) {
                err(f, ['events', ei, 'choices', ci, 'outcomes', oi, 'effects', fi, 'law'], `effect refers to unknown law "${fx.law}"`);
              }
              if (fx.type === 'break_anchor' && !knownAnchors.has(fx.anchor)) {
                err(f, ['events', ei, 'choices', ci, 'outcomes', oi, 'effects', fi, 'anchor'], `effect breaks unknown history anchor "${fx.anchor}"`);
              }
              if (fx.type === 'political_office' && !knownAnchors.has(fx.anchor)) {
                err(f, ['events', ei, 'choices', ci, 'outcomes', oi, 'effects', fi, 'anchor'], `political office effect uses unknown history anchor "${fx.anchor}"`);
              }
            }),
          ),
        );
      });
    }
  }

  // Grammar rules must be referenced by content or an explicit runtime template root.
  for (const rule of content.grammarRules.keys()) {
    if (!usedRules.has(rule) && !RUNTIME_GRAMMAR_ROOTS.has(rule) && !RUNTIME_GRAMMAR_PREFIXES.some((prefix) => rule.startsWith(prefix))) {
      const owner = files.find((f) => f.file === ruleOwner.get(rule));
      if (owner) err(owner, ['rules', rule], `unreferenced grammar rule "${rule}"`);
    }
  }
  for (const f of files) if (f.pack.kind === 'timeline') {
    f.pack.events.forEach((event, i) => {
      if (event.divergence.mode === 'conditional' && !officeAnchors.has(event.divergence.anchor)) {
        err(f, ['events', i, 'divergence', 'anchor'], `conditional timeline anchor "${event.divergence.anchor}" has no office-holder producer`);
      }
    });
  }

  return { content, errors };
}

/** Parse + validate a set of in-memory files ({ file: 'content/events/x.yaml', text }). Throws on any problem. */
export function loadContentTexts(files: readonly { file: string; text: string }[]): LoadedContent {
  const errors: ContentError[] = [];
  const ok: { file: string; pack: ContentPack; parsed?: ParsedDoc }[] = [];
  for (const { file, text } of [...files].sort((a, b) => a.file.localeCompare(b.file))) {
    const res = parseContentFile(file, text);
    errors.push(...res.errors);
    if (res.pack) ok.push({ file, pack: res.pack, parsed: res.parsed });
  }
  const cross = crossCheck(ok);
  errors.push(...cross.errors);
  if (errors.length > 0) throw new ContentValidationError(errors);
  return cross.content;
}
