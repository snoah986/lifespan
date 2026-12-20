/**
 * C-WS-02: world-systems parody names and grammar packs exist, are well formed, refer only to rules that exist,
 * cover every requested category, and follow the tone rules (plain words, no graphic detail, no invented figures,
 * fictional parties/firms/operations/units).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

type Variant = string | { text: string; years?: { from?: number; to?: number }; region?: string };
type GrammarFile = { kind: string; id: string; rules: Record<string, Variant[]> };

const PACK_FILES = [
  'world_names.yaml',
  'world_military_lines.yaml',
  'world_case_files.yaml',
  'world_rulings.yaml',
  'world_briefings.yaml',
  'world_war_reports.yaml',
  'world_peace_terms.yaml',
  'world_campaign_speeches.yaml',
  'world_inbox_results.yaml',
];

function loadGrammar(name: string): GrammarFile {
  return parse(readFileSync(resolve(process.cwd(), 'content/grammar', name), 'utf8')) as GrammarFile;
}

const packs = PACK_FILES.map((file) => ({ file, pack: loadGrammar(file) }));
const allRules = new Map<string, Variant[]>();
for (const { file, pack } of packs) {
  for (const [name, variants] of Object.entries(pack.rules)) {
    expect(allRules.has(name), `duplicate rule ${name} in ${file}`).toBe(false);
    allRules.set(name, variants);
  }
}

function variantText(v: Variant): string {
  return typeof v === 'string' ? v : v.text;
}

const REQUIRED: Record<string, string[]> = {
  'world_names.yaml': [
    'world_party_name',
    'world_extremist_party_name',
    'world_firm_name',
    'world_operation_name',
    'world_unit_name',
    'world_asset_codename',
  ],
  'world_military_lines.yaml': [
    'military_enlist_line',
    'military_posting_line',
    'military_promotion_line',
    'military_command_line',
    'military_board_passed_over',
    'military_training_line',
    'military_deployment_good',
    'military_deployment_bad',
    'military_gathering_good',
    'military_gathering_empty',
    'military_covert_good',
    'military_covert_blown',
    'military_leak_line',
    'military_retirement_line',
  ],
  'world_case_files.yaml': [
    'case_file_summary',
    'case_file_prosecution_line',
    'case_file_defence_line',
    'case_file_accused_lawyer_line',
    'case_evidence_witness',
    'case_evidence_document',
    'case_evidence_recording',
    'case_evidence_forensic',
    'case_evidence_financial',
    'case_evidence_confession',
    'case_evidence_intercept',
    'case_evidence_report',
    'case_file_review_strong',
    'case_file_review_useful',
    'case_file_review_thin',
    'case_file_tactic_settle',
    'case_file_tactic_plea',
    'case_file_tactic_trial',
    'case_file_witness_call',
    'case_file_witness_discredit',
    'case_file_witness_skip',
    'case_file_leverage_legal',
    'case_file_leverage_aggressive',
    'case_file_leverage_bribe',
    'case_file_result_plea',
    'case_file_result_settled',
    'case_file_result_won',
    'case_file_result_lost',
    'case_file_result_struck_off',
  ],
  'world_rulings.yaml': [
    'ruling_guilty',
    'ruling_not_guilty',
    'ruling_dismissed',
    'ruling_settled',
    'ruling_plea',
    'ruling_appeal_upheld',
    'ruling_appeal_overturned',
    'ruling_appeal_sentence_reduced',
    'ruling_appeal_conviction_quashed',
    'ruling_sentence_fine',
    'ruling_sentence_community',
    'ruling_sentence_suspended',
    'ruling_sentence_custody',
  ],
  'world_briefings.yaml': [
    'briefing_opening',
    'briefing_cover_story',
    'briefing_asset_note',
    'briefing_method_lawful',
    'briefing_method_unlawful',
    'briefing_debrief_success',
    'briefing_debrief_partial',
    'briefing_debrief_exposed',
    'briefing_board_clear',
    'briefing_mission_war',
    'briefing_mission_history',
    'briefing_mission_tension',
    'briefing_recruit_asset',
    'briefing_debrief_failed',
    'briefing_debrief_blown_lawful',
    'briefing_debrief_blown_unlawful',
    'briefing_exposure_incident',
  ],
  'world_war_reports.yaml': [
    'war_report_month',
    'war_report_supply',
    'war_report_morale',
    'war_report_casualties',
    'war_report_home_front',
    'war_report_order_refused',
    'war_report_unlawful_order',
  ],
  'world_peace_terms.yaml': ['peace_term_terms', 'peace_term_signing', 'peace_term_rejection', 'peace_term_aftermath'],
  'world_campaign_speeches.yaml': [
    'campaign_speech_opening',
    'campaign_speech_platform',
    'campaign_speech_attack',
    'campaign_speech_authoritarian',
    'campaign_speech_closing',
  ],
  'world_inbox_results.yaml': [
    'inbox_title_law',
    'inbox_title_military',
    'inbox_title_spy',
    'inbox_title_war',
    'inbox_title_politics',
    'inbox_title_business',
    'inbox_body_law_case_filed',
    'inbox_body_law_verdict',
    'inbox_body_military_posting',
    'inbox_body_military_enlisted',
    'inbox_body_military_passed_over',
    'inbox_body_military_operation',
    'inbox_body_spy_briefing',
    'inbox_body_spy_success',
    'inbox_body_spy_exposed',
    'inbox_body_war_month',
    'inbox_body_war_peace',
    'inbox_body_politics_party',
    'inbox_body_business_deal',
  ],
};

const GRAPHIC = /\b(gore|gory|corpse|decapitat\w*|dismember\w*|tortur\w*|bloodbath|rape\w*|entrails|severed)\b/i;

describe('world systems grammar packs (C-WS-02)', () => {
  it('all world grammar packs are well formed and unique', () => {
    for (const { file, pack } of packs) {
      expect(pack.kind, file).toBe('grammar');
      expect(pack.id, file).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(file).toBe(`${pack.id}.yaml`);
      expect(Object.keys(pack.rules).length, file).toBeGreaterThan(0);
    }
  });

  it('covers every requested category with non-empty rules', () => {
    for (const { file, pack } of packs) {
      for (const name of REQUIRED[file] ?? []) {
        expect(pack.rules[name]?.length ?? 0, `missing rule ${name} in ${file}`).toBeGreaterThan(0);
      }
    }
  });

  it('every rule has plain prose with no digits, no stray braces and no graphic language', () => {
    for (const [name, variants] of allRules) {
      for (const v of variants) {
        const text = variantText(v).trim();
        expect(text.length, name).toBeGreaterThan(3);
        // Unit names carry their number ("1st Meridian Rifles"); prose carries no invented figures.
        if (!name.startsWith('world_unit_name')) expect(text, name).not.toMatch(/\d/);
        expect(text, name).not.toMatch(GRAPHIC);
        const prose = text.replace(/\{\{@[a-z0-9_]+\}\}/g, '');
        expect(prose, name).not.toMatch(/[{}]/);
        // Every variant must be usable: either region-neutral, or a rule that has both uk and us variants.
        const regions = variants.map((x) => (typeof x === 'object' ? x.region : undefined)).filter(Boolean);
        const neutral = variants.some((x) => typeof x === 'string' || x.region === undefined);
        if (!neutral) {
          expect(regions, `${name} needs both uk and us variants when it has no neutral variant`).toContain('uk');
          expect(regions, `${name} needs both uk and us variants when it has no neutral variant`).toContain('us');
        }
      }
    }
  });

  it('every grammar reference points to a known world rule', () => {
    for (const [name, variants] of allRules) {
      for (const v of variants) {
        for (const m of variantText(v).matchAll(/\{\{@([a-z0-9_]+)\}\}/g)) {
          expect(allRules.has(m[1]!), `${name} refers to missing rule ${m[1]}`).toBe(true);
        }
      }
    }
  });

  it('parody names are fictional and extremist names are not glamorised', () => {
    const names = packs.find((p) => p.file === 'world_names.yaml')!.pack;
    const allNames = Object.values(names.rules)
      .flat()
      .map((v) => variantText(v))
      .join('\n')
      .toLowerCase();
    const realNames = [
      'labour party',
      'conservative party',
      'republican',
      'democrat',
      'national front',
      'british national',
      ' bn b',
      'afd',
      'nazi',
      'golden dawn',
      'lockheed',
      'halliburton',
      'enron',
      'operation ajax',
      'operation paperclip',
      'operation banner',
      'kgb',
      'mi5',
      'mi6',
      ' cia ',
    ];
    for (const real of realNames) {
      expect(allNames, `parody names must not include real name "${real}"`).not.toContain(real);
    }
    const extremist = (names.rules.world_extremist_party_name ?? []).map(variantText).join(' ').toLowerCase();
    expect(extremist.length).toBeGreaterThan(0);
    for (const word of ['proud', 'glorious', 'heroic', 'great again', 'noble']) {
      expect(extremist, `extremist party names must not glamorise (${word})`).not.toContain(word);
    }
  });

  it('unlawful options sit beside lawful ones and name their consequences', () => {
    const briefings = packs.find((p) => p.file === 'world_briefings.yaml')!.pack;
    const lawful = (briefings.rules.briefing_method_lawful ?? []).map(variantText).join(' ');
    const unlawful = (briefings.rules.briefing_method_unlawful ?? []).map(variantText).join(' ');
    expect(lawful.toLowerCase()).toContain('lawful');
    expect(unlawful.toLowerCase()).toMatch(/incident|court/);
    const blown = (briefings.rules.briefing_debrief_blown_unlawful ?? []).map(variantText).join(' ');
    expect(blown.toLowerCase()).toMatch(/sanction|court|exposure/);
    const caseFiles = packs.find((p) => p.file === 'world_case_files.yaml')!.pack;
    const bribe = (caseFiles.rules.case_file_leverage_bribe ?? []).map(variantText).join(' ');
    expect(bribe.toLowerCase()).toMatch(/exposure|tribunal|court/);
    const discredit = (caseFiles.rules.case_file_witness_discredit ?? []).map(variantText).join(' ');
    expect(discredit.toLowerCase()).toMatch(/ethic|remember/);
    const war = packs.find((p) => p.file === 'world_war_reports.yaml')!.pack;
    expect((war.rules.war_report_order_refused ?? []).map(variantText).join(' ').toLowerCase()).toMatch(/lawful|rules of war/);
    expect((war.rules.war_report_unlawful_order ?? []).map(variantText).join(' ').toLowerCase()).toMatch(/evidence|cost/);
  });
});
