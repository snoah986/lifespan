/**
 * Character attributes (1–20 scale), harvested from the legacy `src/engine/character.js` CharacterTemplate.
 *
 * Visibility follows DECISIONS.md #31 / DESIGN.md §5.2: things a person would know about themselves are visible;
 * deeper traits are hidden and only ever revealed in the post-death Chronicle (AGENTS.md invariant 6).
 */

export const ATTRIBUTE_GROUPS = ['cognitive', 'social', 'psychological', 'physical', 'hidden'] as const;
export type AttributeGroup = (typeof ATTRIBUTE_GROUPS)[number];

export interface AttributeDef {
  readonly id: string;
  readonly group: AttributeGroup;
  readonly visible: boolean;
  /** Default starting value from the legacy template. */
  readonly defaultValue: number;
}

const def = <const I extends string, const V extends boolean>(
  id: I,
  group: AttributeGroup,
  visible: V,
  defaultValue = 10,
) => ({ id, group, visible, defaultValue });

export const ATTRIBUTES = [
  // Cognitive
  def('intelligence', 'cognitive', true),
  def('memory', 'cognitive', true),
  def('creativity', 'cognitive', true),
  def('analytical', 'cognitive', true),
  def('wisdom', 'cognitive', false),
  def('languageAptitude', 'cognitive', true),
  def('mathAptitude', 'cognitive', true),
  // Social
  def('charisma', 'social', true),
  def('empathy', 'social', true),
  def('assertiveness', 'social', true),
  def('manipulation', 'social', false),
  def('trustworthiness', 'social', false),
  def('humour', 'social', true),
  def('socialAwareness', 'social', false),
  def('networking', 'social', true),
  def('publicSpeaking', 'social', true),
  // Psychological
  def('ambition', 'psychological', true),
  def('resilience', 'psychological', true),
  def('emotionalStability', 'psychological', false),
  def('impulseControl', 'psychological', false),
  def('courage', 'psychological', true),
  def('integrity', 'psychological', false),
  def('adaptability', 'psychological', true),
  def('stressTolerance', 'psychological', true),
  def('forgiveness', 'psychological', false),
  def('paranoia', 'psychological', false, 5),
  // Physical
  def('fitness', 'physical', true),
  def('strength', 'physical', true),
  def('stamina', 'physical', true),
  def('appearance', 'physical', true),
  def('coordination', 'physical', true),
  def('healthConstitution', 'physical', false),
  // Hidden risk traits
  def('addictionVulnerability', 'hidden', false, 0),
  def('criminalTendency', 'hidden', false, 0),
  def('mentalHealthFragility', 'hidden', false, 0),
  def('loyaltyThreshold', 'hidden', false, 10),
  def('darkTriadPotential', 'hidden', false, 0),
] as const satisfies readonly AttributeDef[];

export type AttributeId = (typeof ATTRIBUTES)[number]['id'];
export type VisibleAttributeId = Extract<(typeof ATTRIBUTES)[number], { visible: true }>['id'];
export type HiddenAttributeId = Extract<(typeof ATTRIBUTES)[number], { visible: false }>['id'];

export const ATTRIBUTE_IDS = ATTRIBUTES.map((a) => a.id) as [AttributeId, ...AttributeId[]];
export const VISIBLE_ATTRIBUTE_IDS = ATTRIBUTES.filter((a) => a.visible).map((a) => a.id) as [
  VisibleAttributeId,
  ...VisibleAttributeId[],
];
export const HIDDEN_ATTRIBUTE_IDS = ATTRIBUTES.filter((a) => !a.visible).map((a) => a.id) as [
  HiddenAttributeId,
  ...HiddenAttributeId[],
];

export const ATTRIBUTE_MIN = 1;
export const ATTRIBUTE_MAX = 20;

/** Life stats (0–100), from the legacy template's `lifeStats`. Wealth is money, not a 0–100 stat. */
export const LIFE_STATS = ['health', 'happiness', 'stress'] as const;
export type LifeStat = (typeof LIFE_STATS)[number];

export function isVisibleAttribute(id: string): id is VisibleAttributeId {
  return (VISIBLE_ATTRIBUTE_IDS as readonly string[]).includes(id);
}

/** Display label for an attribute id: `impulseControl` → "Impulse control". */
export function attributeLabel(id: string): string {
  const words = id.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
