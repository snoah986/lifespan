/**
 * Diagnostic Puzzle — job skins.
 *
 * One fault-finding simulation, four workplaces: a garage, a radio repair shop, a clinic and a
 * helpdesk. Each skin has five possible causes (with two symptoms each) and four tests. Parody and
 * generic names only.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type DiagnosticSkinId = 'garage' | 'radio_tv' | 'hospital' | 'it_desk';

export interface DiagnosticPalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly card: string;
  readonly cardAlt: string;
  readonly ink: string;
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly good: string;
  readonly warn: string;
  readonly bad: string;
  readonly line: string;
}

export interface DiagnosticCause {
  readonly name: string;
  readonly symptoms: readonly [string, string];
}

export interface DiagnosticTest {
  readonly name: string;
  readonly positive: string;
  readonly negative: string;
}

export interface DiagnosticSkin {
  readonly id: DiagnosticSkinId;
  readonly venue: string;
  readonly hint: string;
  readonly causes: readonly DiagnosticCause[];
  readonly tests: readonly DiagnosticTest[];
  readonly attributes: readonly VisibleAttributeId[];
  readonly palette: DiagnosticPalette;
}

const POSTWAR: DiagnosticPalette = {
  bg: '#e9e0c6', bgDeep: '#d6c9a6', panel: '#e1d6b8', card: '#f4edda', cardAlt: '#e7dcc2',
  ink: '#1b1710', text: '#241f16', dim: '#6f6553', accent: '#9a6b2f', accentSoft: '#c99a52',
  good: '#3f7d4d', warn: '#b9791f', bad: '#a93b2c', line: '#c2b394',
};

const SIXTIES: DiagnosticPalette = {
  bg: '#dfe4d8', bgDeep: '#c6d0be', panel: '#eef2e8', card: '#f7faf2', cardAlt: '#dde5d3',
  ink: '#141c14', text: '#1f2a1f', dim: '#5c6b5c', accent: '#3d6b52', accentSoft: '#6fa47f',
  good: '#2f7a45', warn: '#b2852a', bad: '#a34334', line: '#aebca6',
};

const SEVENTIES: DiagnosticPalette = {
  bg: '#3a2414', bgDeep: '#27170c', panel: '#52331b', card: '#6b4425', cardAlt: '#4c2e18',
  ink: '#160d06', text: '#f6e6ca', dim: '#c9a989', accent: '#e39032', accentSoft: '#ffc46b',
  good: '#70b061', warn: '#e6a52a', bad: '#d94f3c', line: '#7a5229',
};

const EIGHTIES: DiagnosticPalette = {
  bg: '#1f1f2e', bgDeep: '#14141f', panel: '#2e2e44', card: '#3a3a56', cardAlt: '#282840',
  ink: '#0b0b13', text: '#eceaf7', dim: '#a5a3c2', accent: '#e04f9b', accentSoft: '#ff8ac9',
  good: '#57c58f', warn: '#f0c23a', bad: '#f05454', line: '#48486b',
};

const NINETIES: DiagnosticPalette = {
  bg: '#1c2f33', bgDeep: '#111f22', panel: '#284247', card: '#325259', cardAlt: '#23393e',
  ink: '#0a1416', text: '#e4f1f2', dim: '#98b7ba', accent: '#22a6a6', accentSoft: '#63d6d2',
  good: '#5cc27e', warn: '#e0b84a', bad: '#e26054', line: '#3f5f65',
};

const MODERN: DiagnosticPalette = {
  bg: '#232a31', bgDeep: '#171c21', panel: '#313a43', card: '#3a454f', cardAlt: '#2c353d',
  ink: '#0d1114', text: '#e8eff5', dim: '#9aa9b6', accent: '#2f8fd1', accentSoft: '#79c6ff',
  good: '#4cc46a', warn: '#e5c33a', bad: '#e2483d', line: '#4a5661',
};

const GARAGE: DiagnosticSkin = {
  id: 'garage',
  venue: 'THE GARAGE',
  hint: 'Read the symptoms, run tests to rule out causes, then commit the diagnosis you can stand behind.',
  causes: [
    { name: 'Blocked fuel line', symptoms: ['Engine turns over but will not catch.', 'Strong fuel smell, no pressure at the line.'] },
    { name: 'Flat battery', symptoms: ['Starter turns slowly, then stops.', 'Lights dim when the ignition is turned.'] },
    { name: 'Worn brake shoes', symptoms: ['Pedal travels a long way before biting.', 'Grinding noise from one rear wheel.'] },
    { name: 'Faulty ignition coil', symptoms: ['Engine misses under load.', 'Misfire worse when warm.'] },
    { name: 'Split radiator hose', symptoms: ['Coolant loss with no puddle under the engine.', 'Steam from the bonnet after a run.'] },
    { name: 'Worn clutch', symptoms: ['Gears crunch when changing up.', 'Bite point sits very high.'] },
    { name: 'Faulty alternator', symptoms: ['Battery goes flat overnight.', 'Charge light flickers at idle.'] },
    { name: 'Blocked air filter', symptoms: ['Engine feels flat at high revs.', 'Black smoke under hard acceleration.'] },
    { name: 'Worn spark plugs', symptoms: ['Cold starts are rough.', 'Misfire clears after a few minutes.'] },
    { name: 'Leaking shock absorber', symptoms: ['Car bounces after a bump.', 'Oil on one damper body.'] },
    { name: 'Faulty thermostat', symptoms: ['Heater stays cold for miles.', 'Temperature gauge swings wildly.'] },
    { name: 'Worn timing belt', symptoms: ['Ticking from the front of the engine.', 'Performance drops and fuel use rises.'] },
    { name: 'Low oil pressure', symptoms: ['Warning light flickers on corners.', 'Engine sounds dry when hot.'] },
    { name: 'Faulty starter motor', symptoms: ['A click, then nothing.', 'Starter spins but does not engage.'] },
  ],
  tests: [
    { name: 'Compression check', positive: 'Out of spec', negative: 'Within spec' },
    { name: 'Ignition check', positive: 'Out of spec', negative: 'Within spec' },
    { name: 'Brake check', positive: 'Out of spec', negative: 'Within spec' },
    { name: 'Fuel check', positive: 'Out of spec', negative: 'Within spec' },
  ],
  attributes: ['analytical', 'coordination', 'resilience'],
  palette: POSTWAR,
};

const RADIO_TV: DiagnosticSkin = {
  id: 'radio_tv',
  venue: 'THE REPAIR SHOP',
  hint: 'Read the symptoms, run tests to rule out causes, then commit the diagnosis you can stand behind.',
  causes: [
    { name: 'Failed smoothing capacitor', symptoms: ['Loud hum over the sound.', 'Case gets warm at the back.'] },
    { name: 'Loose aerial', symptoms: ['Signal fades when the set is moved.', 'Picture is stable on one channel only.'] },
    { name: 'Worn valve', symptoms: ['Sound distorts after ten minutes.', 'Weak output from the speaker.'] },
    { name: 'Broken solder joint', symptoms: ['Set cuts out when tapped.', 'Comes back after a sharp knock.'] },
    { name: 'Faulty speaker', symptoms: ['Rattle at high volume.', 'Equal fault on headphones.'] },
  ],
  tests: [
    { name: 'Power rail check', positive: 'Out of spec', negative: 'Within spec' },
    { name: 'Signal check', positive: 'Out of spec', negative: 'Within spec' },
    { name: 'Valve check', positive: 'Out of spec', negative: 'Within spec' },
    { name: 'Continuity check', positive: 'Out of spec', negative: 'Within spec' },
  ],
  attributes: ['analytical', 'coordination', 'memory'],
  palette: SIXTIES,
};

const HOSPITAL: DiagnosticSkin = {
  id: 'hospital',
  venue: 'THE CLINIC',
  hint: 'Read the symptoms, run tests to rule out causes, then commit the diagnosis you can stand behind.',
  causes: [
    { name: 'Iron deficiency', symptoms: ['Tired for three weeks, short of breath on stairs.', 'Pale skin, no fever.'] },
    { name: 'Underactive thyroid', symptoms: ['Weight gain and feeling cold.', 'Slow pulse, dry skin.'] },
    { name: 'Viral infection', symptoms: ['Sore throat and aching limbs.', 'Low fever that comes and goes.'] },
    { name: 'Reaction to new tablets', symptoms: ['Rash began two days after a new prescription.', 'Itching worse at night.'] },
    { name: 'Kidney stone', symptoms: ['Sharp pain in one side of the back.', 'Cloudy urine, no fever.'] },
    { name: 'Migraine', symptoms: ['Throbbing headache with light sensitivity.', 'Nausea, no fever.'] },
    { name: 'Asthma flare', symptoms: ['Wheeze after walking uphill.', 'Chest tight, oxygen normal.'] },
    { name: 'Urinary infection', symptoms: ['Burning when passing water.', 'Frequency, no back pain.'] },
    { name: 'Gallstones', symptoms: ['Pain after a fatty meal.', 'Right upper abdomen, no fever.'] },
    { name: 'Anxiety', symptoms: ['Racing heart and breathlessness.', 'Normal tests, worse at night.'] },
    { name: 'Vitamin D deficiency', symptoms: ['Bone aches and low mood.', 'Little sunlight, normal blood count.'] },
    { name: 'Ear infection', symptoms: ['Earache and muffled hearing.', 'Fever, no neck stiffness.'] },
    { name: 'Gastritis', symptoms: ['Burning stomach after meals.', 'No weight loss, normal tests.'] },
    { name: 'Hypertension', symptoms: ['Headaches and flushed face.', 'High readings on three visits.'] },
  ],
  tests: [
    { name: 'Blood panel', positive: 'Abnormal', negative: 'Normal' },
    { name: 'Imaging scan', positive: 'Abnormal', negative: 'Normal' },
    { name: 'Urine sample', positive: 'Abnormal', negative: 'Normal' },
    { name: 'Heart trace', positive: 'Abnormal', negative: 'Normal' },
  ],
  attributes: ['analytical', 'memory', 'empathy'],
  palette: SEVENTIES,
};

const IT_DESK: DiagnosticSkin = {
  id: 'it_desk',
  venue: 'THE HELPDESK',
  hint: 'Read the symptoms, run tests to rule out causes, then commit the diagnosis you can stand behind.',
  causes: [
    { name: 'Failed disk', symptoms: ['Machine freezes during file saves.', 'Clicking from the case.'] },
    { name: 'Loose network cable', symptoms: ['Connection drops when the desk is nudged.', 'No link light at the wall port.'] },
    { name: 'Corrupt login profile', symptoms: ['Desktop resets after every sign-in.', 'One user only, other accounts fine.'] },
    { name: 'Blocked cooling fan', symptoms: ['Fan noise rises, then machine slows.', 'Shutdowns only under heavy work.'] },
    { name: 'Expired certificate', symptoms: ['Browser warning on every secure site.', 'Clock and date look correct.'] },
  ],
  tests: [
    { name: 'Disk check', positive: 'Fault found', negative: 'Clear' },
    { name: 'Network check', positive: 'Fault found', negative: 'Clear' },
    { name: 'Profile check', positive: 'Fault found', negative: 'Clear' },
    { name: 'Temperature check', positive: 'Fault found', negative: 'Clear' },
  ],
  attributes: ['analytical', 'memory', 'resilience'],
  palette: NINETIES,
};

export const DIAGNOSTIC_SKINS: Readonly<Record<DiagnosticSkinId, DiagnosticSkin>> = {
  garage: GARAGE,
  radio_tv: RADIO_TV,
  hospital: HOSPITAL,
  it_desk: IT_DESK,
};

export function resolveDiagnosticSkin(input: MinigameInput): DiagnosticSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  let skin: DiagnosticSkin;
  if (/helpdesk|help_desk|it_|technician|computer|support|network|software|sysadmin/.test(key)) skin = IT_DESK;
  else if (/radio|television|tv_|repair|electronic|valve|aerial/.test(key)) skin = RADIO_TV;
  else if (/clinic|hospital|doctor|nurse|medic|ward|health|surgeon|gp_|physician/.test(key)) skin = HOSPITAL;
  else if (/garage|mechanic|motor|car_|auto|engine|workshop/.test(key)) skin = GARAGE;
  else skin = GARAGE;

  const decade = /(19|20)\d{2}/.exec(input.skin.palette);
  const year = decade ? Number.parseInt(decade[0], 10) : input.year;
  const palette =
    year <= 1959
      ? POSTWAR
      : year <= 1969
        ? SIXTIES
        : year <= 1979
          ? SEVENTIES
          : year <= 1989
            ? EIGHTIES
            : year <= 1999
              ? NINETIES
              : MODERN;

  return { ...skin, palette };
}
