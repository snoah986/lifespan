/**
 * Correspondence (DESIGN.md §7.3, the Desk): letters and, from the late 1990s, emails that arrive at life's
 * milestones — a letter of appointment, a P45, exam results, a birthday card from {{uk:mum|us:mom}}, condolences, a
 * pension statement, a stiff note from the bank.
 *
 * The engine decides *when* something is sent and *who* sends it; the words come from `content/grammar/mail.yaml`
 * through the writing engine, so the owner can rewrite every letter without touching code. Sending mail never
 * consumes a gameplay RNG stream (only the cosmetic text stream, through `write`).
 */
import { dayFromIso, yearOfDay } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import { ageOf, isAlive, newId, playerAge, write, type Sim } from '../engine/sim';
import type { Mail, MailKind, Npc } from '../engine/state';
import { careerById } from '../data/careers';
import { educationAuthority } from '../data/london';

// ---------------------------------------------------------------------------------------------------------------------
// Era rules

/** Home email: widespread enough in London households from the late 1990s. */
export const HOME_EMAIL_FROM = 1998;
/** Office jobs moved internal mail to email a little earlier; shop floors and depots much later. */
const OFFICE_EMAIL_FROM = 1996;
const SHOPFLOOR_EMAIL_FROM = 2008;
const OFFICE_CAREERS = new Set(['office_clerk', 'teacher']);
/** Banks went paperless by default in the 2010s. */
const BANK_EMAIL_FROM = 2012;

export function mediumFor(sim: Sim, kind: MailKind, senderAge?: number): Mail['medium'] {
  const year = yearOfDay(sim.state.day);
  switch (kind) {
    case 'official':
      return 'letter'; // the state still writes letters
    case 'bank':
      return year >= BANK_EMAIL_FROM ? 'email' : 'letter';
    case 'work': {
      const job = sim.state.player.job;
      const from = job && OFFICE_CAREERS.has(job.careerId) ? OFFICE_EMAIL_FROM : SHOPFLOOR_EMAIL_FROM;
      return year >= from ? 'email' : 'letter';
    }
    case 'personal':
      // Older relatives kept writing (and sending cards) long after everyone else stopped.
      if (senderAge !== undefined && senderAge >= 70 && year < 2015) return 'letter';
      return year >= HOME_EMAIL_FROM ? 'email' : 'letter';
    case 'card':
      return 'letter'; // birthday and sympathy cards come through the door
  }
}

/** Deterministic pick from a list by hashing a key — no RNG stream consumed. */
export function pickByKey<T>(key: string, items: readonly T[]): T {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return items[(h >>> 0) % items.length]!;
}

// ---------------------------------------------------------------------------------------------------------------------
// Addresses and names

/** "Mr Green", "Mrs Green", "Miss Green" — "Ms" in official letters from the 1990s. */
export function formalName(sim: Sim): string {
  const p = sim.state.player;
  if (p.sex === 'male') return `Mr ${p.surname}`;
  const married = Object.values(sim.state.npcs).some((n) => n.bond === 'spouse' && isAlive(n));
  if (married) return `Mrs ${p.surname}`;
  return yearOfDay(sim.state.day) >= 1990 ? `Ms ${p.surname}` : `Miss ${p.surname}`;
}

const PERSONAL_DOMAINS_EARLY = ['hotpost.com', 'freenet.co.uk', 'lineone.net'];
const PERSONAL_DOMAINS_LATE = ['gmeel.com', 'hotpost.co.uk', 'iclod.com'];

export function emailAddress(first: string, last: string, year: number, key: string): string {
  const domain = pickByKey(key, year < 2005 ? PERSONAL_DOMAINS_EARLY : PERSONAL_DOMAINS_LATE);
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  return `${clean(first)}.${clean(last)}@${domain}`;
}

/** Era-correct body paying the state pension. */
export function pensionsAuthority(year: number): string {
  if (year < 1966) return 'Ministry of Pensions and National Insurance';
  if (year < 1968) return 'Ministry of Social Security';
  if (year < 1988) return 'Department of Health and Social Security';
  if (year < 2001) return 'Department of Social Security';
  return 'Department for Work and Pensions';
}

/** University admissions: direct to the university, then UCCA (from 1961), then UCAS (from 1993). */
export function admissionsBody(year: number): string | undefined {
  if (year < 1961) return undefined;
  return year < 1993 ? 'the Universities Central Council on Admissions (UCCA)' : 'UCAS';
}

/** Universities the player can be offered a place at, by the year they opened (charter dates). */
const UNIVERSITIES: [string, number][] = [
  ['University of London', 1836],
  ['University of Manchester', 1903],
  ['University of Birmingham', 1900],
  ['University of Bristol', 1909],
  ['University of Leeds', 1904],
  ['University of Sheffield', 1905],
  ['University of Nottingham', 1948],
  ['University of Exeter', 1955],
  ['University of Sussex', 1961],
  ['University of York', 1963],
  ['University of Essex', 1965],
  ['University of Warwick', 1965],
  ['University of Kent', 1965],
];

export function universityFor(sim: Sim): string {
  const year = yearOfDay(sim.state.day);
  return pickByKey(`${sim.state.seed}:uni`, UNIVERSITIES.filter(([, from]) => from <= year).map(([n]) => n));
}

/** Employers per career (parody names; real public bodies where the employer was public). */
export function employerFor(sim: Sim, careerId: string): string {
  const year = yearOfDay(sim.state.day);
  const key = `${sim.state.seed}:${careerId}:${sim.state.day}`;
  switch (careerId) {
    case 'factory_worker':
      return pickByKey(key, ['Dunmore & Pryce Ltd', 'Holloway Manufacturing Co.', 'Thameside Works Ltd', 'Bexley & Crane Ltd']);
    case 'shop_assistant':
      return pickByKey(key, ['Hartleys of Rye Lane', 'Brennan & Shaw', 'Coopers Stores', year >= 1975 ? 'Pennywise Supermarkets' : 'Pennywise Provisions']);
    case 'office_clerk':
      return pickByKey(key, ['the Metropolitan & Provincial Assurance Society', 'Gresham Lane Insurance', 'Ashworth Shipping Agency', 'the London & Counties Building Society']);
    case 'bus_driver':
      return year < 1970 ? 'London Transport' : year < 1984 ? 'London Transport Executive' : year < 2000 ? 'London Buses' : 'Transport for London';
    case 'nurse':
      return pickByKey(key, ["St Saviour's Hospital, Southwark", 'the Royal Eastern Hospital', 'Lambeth General Hospital']);
    case 'teacher':
      return educationAuthority(sim.state.player.neighbourhood, year);
    default:
      return 'the company';
  }
}

const BANKS = ['the Midland & Counties Bank', 'the Northern Provincial Bank', 'the Thames & Mercantile Bank', 'the Brook Street Savings Bank'];
export const bankFor = (sim: Sim): string => pickByKey(`${sim.state.seed}:bank`, BANKS);

// ---------------------------------------------------------------------------------------------------------------------
// Sending

export interface SendOptions {
  kind: MailKind;
  /** Display name of the sender. */
  from: string;
  fromNpcId?: string;
  subject: string;
  /** Template text (writing engine syntax). Paragraphs separated by a blank line. */
  body: string;
  /** Template for the sign-off line(s), e.g. "Yours sincerely,\n{{role.sender.fullName}}". */
  signOff?: string;
  /** Machine tag (e.g. "overdraft", "birthday_30") so the engine can tell what it already sent. */
  tag?: string;
  roles?: Record<string, string>;
}

export function sendMail(sim: Sim, o: SendOptions): Mail {
  const s = sim.state;
  const roles = o.roles ?? {};
  const sender = o.fromNpcId ? s.npcs[o.fromNpcId] : undefined;
  const medium = mediumFor(sim, o.kind, sender ? ageOf(sender, s.day) : undefined);
  const year = yearOfDay(s.day);
  const mail: Mail = {
    id: newId(sim, 'm'),
    day: s.day,
    medium,
    kind: o.kind,
    from: o.from,
    fromAddress: medium === 'email' && sender ? emailAddress(sender.firstName, sender.surname, year, sender.id) : undefined,
    fromNpcId: o.fromNpcId,
    subject: write(sim, o.subject, roles),
    body: write(sim, o.body, roles),
    signOff: o.signOff ? write(sim, o.signOff, roles) : undefined,
    tag: o.tag,
    read: false,
  };
  s.mail.push(mail);
  return mail;
}

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

/** The centenarian's card came from the Queen until her death on 8 September 2022. */
const ACCESSION_2022 = dayFromIso('2022-09-08');

const hasTag = (sim: Sim, tag: string): boolean => sim.state.mail.some((m) => m.tag === tag);

function closest(sim: Sim, filter: (n: Npc) => boolean): Npc | undefined {
  return Object.values(sim.state.npcs)
    .filter((n) => isAlive(n) && filter(n))
    .sort((a, b) => b.relationship - a.relationship)[0];
}

const mother = (sim: Sim) => closest(sim, (n) => n.relation === 'mother');
const partnerOf = (sim: Sim) => closest(sim, (n) => n.bond === 'spouse' || n.bond === 'partner');

// ---------------------------------------------------------------------------------------------------------------------
// Life's correspondence

export function mailJobOffer(sim: Sim, careerId: string, employer: string): void {
  const c = careerById(careerId);
  if (!c) return;
  sendMail(sim, {
    kind: 'work',
    from: `Personnel Department, ${employer}`,
    subject: `Your appointment as ${c.titles[0].toLowerCase()}`,
    body: `Dear ${formalName(sim)},\n\nFurther to your recent interview, I am pleased to confirm your appointment as ${c.titles[0].toLowerCase()} with ${employer}, starting on Monday. {{@appointment_terms}}\n\n{{@appointment_close}}`,
    signOff: 'Yours sincerely,\n{{@personnel_signatory}}\nPersonnel Officer',
    tag: `job_${careerId}_${sim.state.day}`,
  });
}

export function mailPromotion(sim: Sim, newTitle: string, wageText: string): void {
  const s = sim.state;
  const boss = closest(sim, (n) => n.context === 'work' && !!n.isBoss);
  const employer = s.player.job?.employer ?? 'the company';
  sendMail(sim, {
    kind: 'work',
    from: boss ? `${boss.firstName} ${boss.surname}` : `Personnel Department, ${employer}`,
    fromNpcId: boss?.id,
    roles: boss ? { sender: boss.id } : {},
    subject: `Your new position`,
    body: `Dear ${boss ? s.player.firstName : formalName(sim)},\n\nI am delighted to let you know that, with effect from next week, you will be ${newTitle.toLowerCase()}, on ${wageText}. {{@promotion_letter_line}}\n\n{{@promotion_letter_close}}`,
    signOff: boss ? 'Best wishes,\n{{role.sender.fullName}}' : 'Yours sincerely,\nPersonnel Department',
  });
}

export function mailDismissal(sim: Sim): void {
  const employer = sim.state.player.job?.employer ?? 'the company';
  sendMail(sim, {
    kind: 'official',
    from: `Personnel Department, ${employer}`,
    subject: 'Termination of employment',
    body: `Dear ${formalName(sim)},\n\nI write to confirm that your employment with ${employer} has ended. {{@dismissal_letter_line}}\n\nYour P45 is enclosed. Please keep it safe; you will need to give it to your next employer.`,
    signOff: 'Yours faithfully,\n{{@personnel_signatory}}\nPersonnel Officer',
  });
}

export function mailRetirement(sim: Sim): void {
  const year = yearOfDay(sim.state.day);
  const weekly = formatMoney(sim.economy.averageWeeklyEarnings('UK', sim.state.day), { date: sim.state.day, style: 'compact' });
  sendMail(sim, {
    kind: 'official',
    from: pensionsAuthority(year),
    subject: 'Your State Pension',
    body: `Dear ${formalName(sim)},\n\nYou will shortly reach State Pension age. {{@pension_letter_line}}\n\n(For comparison, average weekly earnings this year are about ${weekly}.)`,
    signOff: 'Yours faithfully,\nPensions Section',
    tag: 'pension',
  });
}

export function mailElevenPlus(sim: Sim, passed: boolean): void {
  const year = yearOfDay(sim.state.day);
  const parent = sim.state.player.sex === 'male' ? 'son' : 'daughter';
  sendMail(sim, {
    kind: 'official',
    from: educationAuthority(sim.state.player.neighbourhood, year),
    subject: 'Secondary school allocation',
    body: passed
      ? `Dear Parent,\n\nI am pleased to inform you that, as a result of the recent selection examination, your ${parent} {{player.fullName}} has been allocated a place at a grammar school from September. {{@eleven_plus_letter_pass}}`
      : `Dear Parent,\n\nFollowing the recent selection examination, your ${parent} {{player.fullName}} has been allocated a place at a secondary modern school from September. {{@eleven_plus_letter_fail}}`,
    signOff: 'Yours faithfully,\nDivisional Education Officer',
    tag: 'eleven_plus',
  });
}

export function mailUniversityOffer(sim: Sim, university: string): void {
  const via = admissionsBody(yearOfDay(sim.state.day));
  sendMail(sim, {
    kind: 'official',
    from: `Admissions Office, ${university}`,
    subject: 'Offer of a place',
    body: `Dear ${formalName(sim)},\n\nI am pleased to confirm that, in the light of your examination results, ${university} is able to offer you a place to begin in October${via ? `, as notified through ${via}` : ''}. {{@university_offer_line}}`,
    signOff: 'Yours sincerely,\nAdmissions Tutor',
    tag: 'university_offer',
  });
}

/** A card on the big birthdays, from whoever is closest. */
export function mailBirthday(sim: Sim): void {
  const age = playerAge(sim);
  if (![18, 21, 30, 40, 50, 60, 65, 70, 75, 80, 85, 90, 95, 100].includes(age)) return;
  if (hasTag(sim, `birthday_${age}`)) return;
  const sender = mother(sim) ?? partnerOf(sim) ?? closest(sim, (n) => n.relation === 'child') ?? closest(sim, (n) => n.bond === 'friend');
  if (age === 100) {
    const monarch = sim.state.day >= ACCESSION_2022 ? 'The King' : 'The Queen';
    sendMail(sim, { kind: 'card', from: 'Buckingham Palace', subject: 'Congratulations on your hundredth birthday', body: `${monarch} is so pleased to know that you are celebrating your one hundredth birthday, and sends congratulations and best wishes on such a special occasion.`, tag: 'birthday_100' });
  }
  if (!sender) return;
  const father = Object.values(sim.state.npcs).find((n) => n.relation === 'father');
  const rule = sender.relation === 'mother' ? 'birthday_card_mother' : sender.bond === 'spouse' || sender.bond === 'partner' ? 'birthday_card_partner' : sender.relation === 'child' ? 'birthday_card_child' : 'birthday_card_friend';
  sendMail(sim, {
    kind: 'card',
    from: `${sender.firstName} ${sender.surname}`,
    fromNpcId: sender.id,
    roles: { sender: sender.id, ...(father ? { father: father.id } : {}) },
    subject: `Happy ${ordinal(age)} birthday`,
    body: `{{@${rule}}}`,
    signOff: sender.relation === 'mother' ? '{{@mother_sign_off}}' : '{{@card_sign_off}}\n{{role.sender.firstName}}',
    tag: `birthday_${age}`,
  });
}

/** Condolences after a death in the family, from someone close who is still alive. */
export function mailCondolence(sim: Sim, deceased: Npc): void {
  const sender = closest(sim, (n) => n.id !== deceased.id && n.relation !== 'child' && (n.bond === 'friend' || n.relation === 'sibling' || n.context === 'neighbourhood' || n.context === 'work') && n.relationship >= 10);
  if (!sender) return;
  sendMail(sim, {
    kind: sender.relation === 'sibling' ? 'personal' : 'card',
    from: `${sender.firstName} ${sender.surname}`,
    fromNpcId: sender.id,
    roles: { sender: sender.id, deceased: deceased.id },
    subject: 'With deepest sympathy',
    body: `Dear {{player.firstName}},\n\n{{@condolence_line}}\n\n{{@condolence_close}}`,
    signOff: '{{@card_sign_off}}\n{{role.sender.firstName}}',
  });
}

export function mailWedding(sim: Sim, spouse: Npc): void {
  const sender = mother(sim) ?? closest(sim, (n) => n.relation === 'father') ?? closest(sim, (n) => n.bond === 'friend');
  if (!sender) return;
  sendMail(sim, {
    kind: 'card',
    from: `${sender.firstName} ${sender.surname}`,
    fromNpcId: sender.id,
    roles: { sender: sender.id, spouse: spouse.id },
    subject: 'On your wedding day',
    body: `{{@wedding_card_line}}`,
    signOff: sender.relation === 'mother' ? '{{@mother_sign_off}}' : '{{@card_sign_off}}\n{{role.sender.firstName}}',
  });
}

export function mailNewBaby(sim: Sim, child: Npc): void {
  const sender = mother(sim) ?? closest(sim, (n) => n.relation === 'father') ?? closest(sim, (n) => n.bond === 'friend');
  if (!sender) return;
  sendMail(sim, {
    kind: 'card',
    from: `${sender.firstName} ${sender.surname}`,
    fromNpcId: sender.id,
    roles: { sender: sender.id, baby: child.id },
    subject: `Welcome, ${child.firstName}`,
    body: `{{@new_baby_card_line}}`,
    signOff: sender.relation === 'mother' ? '{{@mother_sign_off}}' : '{{@card_sign_off}}\n{{role.sender.firstName}}',
  });
}

/** The bank writes when the account goes overdrawn — at most every two years. */
export function mailOverdraftIfDue(sim: Sim): void {
  const s = sim.state;
  if (s.player.money.units >= 0n || playerAge(sim) < 16) return;
  // Children's and pupils' money is the household's: the bank writes to the account holder, not to them.
  if (s.player.education.stage !== 'finished' && s.player.education.stage !== 'university') return;
  // A first letter, then a reminder every other year while the account stays overdrawn.
  const last = [...s.mail].reverse().find((m) => m.tag === 'overdraft');
  if (last && s.day - last.day < 730) return;
  const balance = formatMoney(s.player.money, { date: s.day });
  sendMail(sim, {
    kind: 'bank',
    from: `${bankFor(sim).replace(/^the /, '').replace(/^./, (c) => c.toUpperCase())}`,
    subject: 'Your account',
    body: `Dear ${formalName(sim)},\n\nOur records show that your account is overdrawn by ${balance.replace('-', '').replace('−', '')}. {{@overdraft_line}}\n\n{{@overdraft_close}}`,
    signOff: 'Yours faithfully,\nBranch Manager',
    tag: 'overdraft',
  });
}
