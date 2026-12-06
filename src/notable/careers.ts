/**
 * The nine notable careers: entry scenes, training modules, tactical edges, board moves and board-triggered scenarios.
 *
 * Everything here is data (plus pure telemetry formatters). Rules live in engine.ts, so balance and copy can change
 * without touching the simulation or the UI.
 */
import type { NotableCareerDef, NotableCareerId, NotableTrack, TelemetryItem } from './types';

const pct = (n: number | undefined) => `${Math.round(Math.max(0, Math.min(100, n ?? 0)))}%`;
const num = (n: number | undefined) => Math.round(n ?? 0).toLocaleString('en-GB');
const money = (weeks: number | undefined) => `£${(Math.max(0, Math.round(weeks ?? 0))).toLocaleString('en-GB')}k`;
const ok = (v: number, good = 60, bad = 30): TelemetryItem['tone'] => (v >= good ? 'good' : v <= bad ? 'bad' : 'warn');

function entry(id: NotableCareerDef['id'], kicker: string, title: string, intro: string) {
  return { kicker, title, intro, tier2: 74, tier3: 88, pass: 62 };
}

const CAREER_LIST: NotableCareerDef[] = [
  {
    id: 'footballer',
    label: 'Footballer',
    title: 'Pitch & Locker Room',
    domain: 'football',
    accent: 'emerald',
    kicker: 'Scout Showcase',
    blurb: 'The pitch is the board. Form, fitness and a contract that someone else is always trying to buy.',
    minAge: 16,
    fullAge: 16,
    youth: { title: 'Academy Drill', hint: 'Under-16s train with the youth coach until the first-team gate opens.', module: 'academy' },
    entry: {
      ...entry('footballer', 'Scout Showcase', 'Forty minutes to be seen', 'Three scouts, one muddy pitch and a coach who has already decided what he wants to see.'),
      choices: [
        { id: 'simple', label: 'Play the simple pass', hint: 'Safe, tidy, exactly what the report asks for.', skills: ['coordination', 'adaptability'], bonus: 5 },
        { id: 'wonder', label: 'Try the wonder goal', hint: 'A moment that lives on a highlight reel — or dies in the mud.', skills: ['coordination', 'creativity'], bonus: 9 },
        { id: 'instructions', label: 'Follow the scout’s instructions', hint: 'Do the unglamorous job he actually came to watch.', skills: ['intelligence', 'resilience'], bonus: 7 },
      ],
    },
    training: [
      { id: 'sprints', label: 'Sprint work', hint: 'Explosive repeats. Cheap, brutal, effective.', attribute: 'stamina', load: 12, gain: 6, coach: 0 },
      { id: 'finishing', label: 'Finishing drills', hint: 'A thousand balls into the same corner.', attribute: 'coordination', load: 11, gain: 8, coach: 1 },
      { id: 'gym', label: 'Strength block', hint: 'Hold-up play starts in the gym.', attribute: 'strength', load: 16, gain: 9, coach: 1 },
    ],
    edges: [
      { id: 'set_piece', label: 'Set-Piece Specialist', hint: 'Every dead ball becomes a chance — and a unique scenario choice.', bonus: 14, costWeeks: 1.5 },
      { id: 'press', label: 'Gegenpress Trigger', hint: 'Win the ball higher, look sharper in the derby.', bonus: 10, costWeeks: 1 },
    ],
    boards: [
      { id: 'first_team', label: 'Train with the first team', hint: 'Get noticed by the manager. Load rises.', cooldownDays: 14, success: { text: 'The manager keeps you back for the shape walk. A nod is worth more than a goal here.', effect: { standing: 4, load: 10 } } },
      { id: 'terms', label: 'Renegotiate terms', hint: 'Ask for a wage rise while your stock is high.', cooldownDays: 90, costWeeks: 0, success: { text: 'Your agent gets a number out of the club. It is not everything, but it is a start.', effect: { moneyWeeks: 8, metric: { wageWeeks: 4 }, standing: -2 } } },
      { id: 'transfer', label: 'Request a transfer', hint: 'Force a move. The board may call your bluff.', cooldownDays: 120, risk: 0.35, success: { text: 'The club opens talks. Your agent’s phone does not stop.', effect: { metric: { club: -8, form: 4 }, standing: 3 } }, fail: { text: 'The board refuses and the dressing room notices. You are training with the reserves.', effect: { standing: -12, metric: { club: -12 }, load: 8 } } },
      { id: 'media', label: 'Front the media', hint: 'Take the interview nobody else wants.', cooldownDays: 21, success: { text: 'You handle the questions cleanly. The club notices who can be trusted.', effect: { standing: 3, metric: { club: 5 }, load: 4 } } },
    ],
    scenarios: [
      {
        id: 'matchday',
        label: 'Matchday',
        kicker: 'Derby week',
        title: 'The ball drops in the box',
        body: 'The derby is level and the ball falls to you with the keeper committed. The crowd is already rising.',
        cooldownDays: 21,
        choices: [
          { id: 'shoot', label: 'Take the shot', hint: 'First time, across the keeper.', skills: ['coordination'], tags: ['+Goal risk', '+Form'], success: { text: 'It clips the post and goes in. The away end goes quiet.', effect: { standing: 7, metric: { form: 10 }, moneyWeeks: 2 } }, failure: { text: 'You snatch at it and the ball ends up in the second tier.', effect: { standing: -4, metric: { form: -6 } } } },
          { id: 'square', label: 'Square it', hint: 'The striker is unmarked.', skills: ['intelligence', 'empathy'], tags: ['+Team'], success: { text: 'The tap-in is the easiest goal he will score all season.', effect: { standing: 5, metric: { club: 5, form: 4 } } }, failure: { text: 'The pass is behind him and the chance dies.', effect: { standing: -2, metric: { form: -4 } } } },
          { id: 'setpiece', label: 'Win the free kick', hint: 'Use the Set-Piece Specialist routine.', skills: ['creativity'], edgeOnly: 'set_piece', tags: ['Edge'], success: { text: 'The rehearsed routine catches them cold. The keeper never moves.', effect: { standing: 9, metric: { form: 12 }, moneyWeeks: 3 } }, failure: { text: 'The routine is read and cleared at the near post.', effect: { standing: -2 } } },
        ],
      },
      {
        id: 'deadline',
        label: 'Transfer deadline',
        kicker: 'Deadline day',
        title: 'A bid lands at 10pm',
        body: 'A bigger club has met the release clause. Your agent wants an answer before midnight.',
        cooldownDays: 120,
        choices: [
          { id: 'stay', label: 'Stay and fight for the badge', hint: 'The fans will remember this.', skills: ['resilience', 'integrity'], success: { text: 'You post a picture in the shirt and the training ground applauds.', effect: { standing: 8, metric: { club: 12, wageWeeks: 2 } } }, failure: { text: 'The club reads it as a bargaining chip and the relationship cools.', effect: { standing: -1, metric: { club: -4 } } } },
          { id: 'go', label: 'Take the move', hint: 'Bigger stage, bigger wage, bigger pressure.', skills: ['ambition', 'adaptability'], success: { text: 'The medical is at 7am. By noon you are holding a scarf above your head.', effect: { moneyWeeks: 18, metric: { club: 8, wageWeeks: 8 }, load: 8 } }, failure: { text: 'The move collapses on personal terms and the window closes.', effect: { standing: -6, metric: { club: -8 } } } },
        ],
      },
    ],
    telemetry: (t: NotableTrack) => [
      { label: 'Form', value: pct(t.metrics.form), tone: ok(t.metrics.form ?? 0) },
      { label: 'Fitness', value: pct(100 - t.load), tone: ok(100 - t.load, 70, 40) },
      { label: 'Club', value: num(t.metrics.club), tone: ok(t.metrics.club ?? 0) },
      { label: 'Wage', value: money(t.metrics.wageWeeks), tone: 'neutral' },
    ],
  },

  {
    id: 'service',
    label: 'Military & Intelligence',
    title: 'Tactical Ops & Command',
    domain: 'service',
    accent: 'steel',
    kicker: 'Officer Selection Board',
    blurb: 'A rank ladder, a readiness board and the kind of operations that never make the papers.',
    minAge: 17,
    fullAge: 18,
    youth: { title: 'Cadet Prep', hint: 'Drill, map-reading and fitness until the selection board opens at 17.', module: 'cadet' },
    entry: {
      ...entry('service', 'Officer Selection Board', 'Three officers, one table', 'The board has your file. What they do not have is a reason to remember you.'),
      choices: [
        { id: 'lead', label: 'Own the leadership question', hint: 'Talk about the people you would be responsible for.', skills: ['assertiveness', 'publicSpeaking'], bonus: 8 },
        { id: 'grit', label: 'Show physical grit', hint: 'Make the endurance test the answer.', skills: ['fitness', 'resilience'], bonus: 6 },
        { id: 'honest', label: 'Admit the mistake', hint: 'A candidate who can name a failure is rarer than one who cannot.', skills: ['integrity', 'wisdom'], bonus: 9 },
      ],
    },
    training: [
      { id: 'drills', label: 'Section drills', hint: 'Musketry, movement and shouting the right thing.', attribute: 'coordination', load: 12, gain: 6, coach: 0 },
      { id: 'fieldcraft', label: 'Fieldcraft weekend', hint: 'Navigation, cover and a very cold night.', attribute: 'resilience', load: 15, gain: 8, coach: 1 },
      { id: 'languages', label: 'Language lab', hint: 'The intercept is only useful if someone can read it.', attribute: 'languageAptitude', load: 8, gain: 7, coach: 1 },
    ],
    edges: [
      { id: 'ambush', label: 'Rehearsed Ambush', hint: 'The contact drill is already in muscle memory.', bonus: 14, costWeeks: 1.5 },
      { id: 'cover', label: 'Clean Cover', hint: 'A legend that survives a background check.', bonus: 11, costWeeks: 1 },
    ],
    boards: [
      { id: 'patrol', label: 'Lead a patrol', hint: 'Take the new section out. Live risk, real credit.', cooldownDays: 28, risk: 0.28, success: { text: 'The patrol comes back with everyone and a map full of new ground.', effect: { standing: 7, metric: { readiness: 4, brass: 4 }, path: { id: 'military', standing: 8, operations: 1 } } }, fail: { text: 'An ambush on the way back costs the section a casualty and the board an explanation.', effect: { standing: -6, load: 12, metric: { readiness: -8 } } } },
      { id: 'sweep', label: 'Run an intelligence sweep', hint: 'Listen first. The picture is rarely on the surface.', cooldownDays: 21, success: { text: 'A pattern emerges in the intercepts. Someone above you notices.', effect: { standing: 4, metric: { intel: 6, clearance: 1 }, path: { id: 'intelligence', standing: 6 } } } },
      { id: 'mess', label: 'Network at the mess', hint: 'The promotion board drinks here.', cooldownDays: 30, costWeeks: 1, success: { text: 'You are invited to the right table and remembered for the right reason.', effect: { standing: 5, metric: { brass: 8 } } } },
      { id: 'selection', label: 'Apply for special forces', hint: 'The hardest course in the building.', cooldownDays: 180, minTier: 2, risk: 0.4, success: { text: 'You pass selection. The badge changes how people talk to you.', effect: { tier: 1, standing: 10, metric: { readiness: 6, brass: 6 }, load: 15 } }, fail: { text: 'You are binned on the hills. The regulars are kind about it, which is worse.', effect: { standing: -6, load: 18, metric: { readiness: -10 } } } },
    ],
    scenarios: [
      {
        id: 'contact',
        label: 'Contact',
        kicker: 'Operation',
        title: 'Contact, front left',
        body: 'The lead section is pinned in a ditch. You have the radio and about four seconds to decide.',
        cooldownDays: 35,
        choices: [
          { id: 'assault', label: 'Push through the ambush', hint: 'Violence of action, before they settle.', skills: ['courage', 'coordination'], tags: ['+Credit', '+Risk'], success: { text: 'The section breaks through and the position is taken. The after-action report is short and glowing.', effect: { standing: 9, metric: { readiness: 4, brass: 5 }, path: { id: 'military', standing: 10, heat: 4 } } }, failure: { text: 'The push stalls and the section takes casualties getting back.', effect: { standing: -8, load: 15, metric: { readiness: -10 } } } },
          { id: 'cover', label: 'Call fire and break contact', hint: 'Bring everyone home. Let the staff argue about the ground.', skills: ['intelligence', 'stressTolerance'], tags: ['+Safety'], success: { text: 'Everyone comes back. The board calls it disciplined.', effect: { standing: 4, metric: { readiness: 3, brass: 2 } } }, failure: { text: 'The withdrawal is ragged and the radio traffic sounds like panic.', effect: { standing: -3, metric: { brass: -4 } } } },
        ],
      },
      {
        id: 'coup',
        label: 'The whisper',
        kicker: 'Command',
        title: 'A general asks a favour',
        body: 'A two-star wants to know where your loyalty would sit if the government fell. He says it is a hypothetical.',
        cooldownDays: 180,
        choices: [
          { id: 'report', label: 'Report the conversation', hint: 'The constitution is not a suggestion.', skills: ['integrity', 'courage'], success: { text: 'The file goes to the right desk. You make an enemy and a reputation.', effect: { standing: 6, metric: { brass: -8, clearance: 1 } } }, failure: { text: 'The report is buried and the general hears your name.', effect: { standing: -4, metric: { brass: -12 } } } },
          { id: 'listen', label: 'Listen and say nothing', hint: 'Keep the option open.', skills: ['manipulation', 'socialAwareness'], tags: ['Risky'], success: { text: 'He takes your silence as agreement and starts treating you as an ally.', effect: { standing: 3, metric: { brass: 10 }, path: { id: 'military', heat: 4 } } }, failure: { text: 'Someone else reports the meeting and your name is in the annex.', effect: { standing: -6, metric: { brass: -6 }, load: 8 } } },
        ],
      },
    ],
    telemetry: (t: NotableTrack) => [
      { label: 'Rank', value: ['Cadet', 'Lieutenant', 'Captain', 'Major', 'Colonel'][Math.min(4, t.tier)]!, tone: 'neutral' },
      { label: 'Readiness', value: pct(t.metrics.readiness), tone: ok(t.metrics.readiness ?? 0) },
      { label: 'Brass', value: pct(t.metrics.brass), tone: ok(t.metrics.brass ?? 0) },
      { label: 'Op load', value: pct(t.load), tone: t.load >= 75 ? 'bad' : t.load >= 50 ? 'warn' : 'good' },
    ],
  },

  {
    id: 'politician',
    label: 'Politician',
    title: 'War Room',
    domain: 'politics',
    accent: 'astral',
    kicker: 'Party Vetting & Hustings',
    blurb: 'A bill board, a whip count and a party that would replace you by Friday.',
    minAge: 18,
    fullAge: 18,
    youth: { title: 'Youth Wing', hint: 'Canvas, debate and learn the names of the people who pick candidates.', module: 'youth_wing' },
    entry: {
      ...entry('politician', 'Party Vetting & Hustings', 'The selection meeting', 'The shortlist is down to three. The room wants to know whether you are one of them.'),
      choices: [
        { id: 'message', label: 'Stay on message', hint: 'Discipline beats authenticity in a vetting room.', skills: ['publicSpeaking', 'emotionalStability'], bonus: 6 },
        { id: 'attack', label: 'Attack the frontrunner', hint: 'Draw a dividing line and hope the room follows.', skills: ['assertiveness', 'manipulation'], bonus: 8 },
        { id: 'members', label: 'Meet the members', hint: 'Learn the room before the room learns you.', skills: ['empathy', 'networking'], bonus: 7 },
      ],
    },
    training: [
      { id: 'media', label: 'Media training', hint: 'Answer the question you want, not the one asked.', attribute: 'publicSpeaking', load: 8, gain: 7, coach: 0 },
      { id: 'clinic', label: 'Constituency clinic', hint: 'Casework is the boring foundation of every career.', attribute: 'empathy', load: 10, gain: 6, coach: 0 },
      { id: 'policy', label: 'Policy brief', hint: 'Know the bill better than the minister does.', attribute: 'intelligence', load: 9, gain: 8, coach: 1 },
    ],
    edges: [
      { id: 'populist', label: 'Populist Pivot', hint: 'Find the wedge issue and drive it through the debate.', bonus: 14, costWeeks: 1.5 },
      { id: 'ground', label: 'Ground Game Blitz', hint: 'Every door, every evening, every marginal ward.', bonus: 11, costWeeks: 1.2 },
    ],
    boards: [
      { id: 'whip', label: 'Whip a bill', hint: 'Spend capital to hold the party together.', cooldownDays: 21, success: { text: 'The whips deliver. The bill clears its first reading with room to spare.', effect: { standing: 6, metric: { party: 5, capital: -6, approval: 2 }, path: { id: 'fame', standing: 4 } } } },
      { id: 'deal', label: 'Cut a deal', hint: 'Trade a concession for a vote.', cooldownDays: 30, costWeeks: 2, success: { text: 'The rebel group folds in exchange for a review clause nobody will read.', effect: { standing: 4, metric: { party: 7, capital: -3, approval: -1 } } } },
      { id: 'fundraise', label: 'Work the donor circuit', hint: 'A difficult evening for a useful number.', cooldownDays: 45, success: { text: 'The reception raises more than the target and nobody asks for anything in writing.', effect: { moneyWeeks: 10, metric: { capital: 8, party: 4 }, standing: 2 } } },
      { id: 'dirt', label: 'Open the dirt file', hint: 'There is always something on the frontbench.', cooldownDays: 120, risk: 0.32, success: { text: 'The story lands and the frontbench spends the week denying it.', effect: { standing: 5, metric: { party: -4, approval: 6 }, path: { id: 'fame', standing: 5 } } }, fail: { text: 'The file is traced back to your office. The party is not amused.', effect: { standing: -12, metric: { party: -12, approval: -4 }, load: 6 } } },
    ],
    scenarios: [
      {
        id: 'vote',
        label: 'The vote',
        kicker: 'Division bell',
        title: 'Three votes short',
        body: 'The bill is on the floor and the numbers are moving. The whips need a decision before the doors close.',
        cooldownDays: 30,
        choices: [
          { id: 'whip', label: 'Whip the rebels', hint: 'Call in every favour at once.', skills: ['assertiveness', 'networking'], tags: ['+Pass odds', '-Party'], success: { text: 'The rebels come back. The bill passes by four and the chamber erupts.', effect: { standing: 8, metric: { party: -4, approval: 5, capital: -8 } } }, failure: { text: 'Two rebels refuse and the bill falls by one. The post-mortem is already leaking.', effect: { standing: -7, metric: { party: -8, approval: -4 } } } },
          { id: 'compromise', label: 'Offer a compromise', hint: 'Water it down to save it.', skills: ['empathy', 'wisdom'], tags: ['+Pass odds'], success: { text: 'The amendment buys the votes. It is not the bill you wanted, but it is law.', effect: { standing: 5, metric: { approval: 3, party: 4, capital: -3 } } }, failure: { text: 'Both wings call it a betrayal and the bill still falls.', effect: { standing: -5, metric: { party: -6, approval: -3 } } } },
          { id: 'populist', label: 'Take it to the country', hint: 'Use the Populist Pivot and make it a public fight.', skills: ['publicSpeaking'], edgeOnly: 'populist', tags: ['Edge'], success: { text: 'The clip travels. The government is forced to back the bill.', effect: { standing: 9, metric: { approval: 10, party: -5 } } }, failure: { text: 'The public argument hardens the opposition and the bill dies.', effect: { standing: -3, metric: { approval: -5 } } } },
        ],
      },
      {
        id: 'revolt',
        label: 'Backbench revolt',
        kicker: 'Leadership',
        title: 'The letters are in',
        body: 'Enough letters have gone to the chair. Your own backbenches are organising the coup.',
        cooldownDays: 120,
        choices: [
          { id: 'purge', label: 'Reshuffle the plotters out', hint: 'Strength now, enemies later.', skills: ['manipulation', 'assertiveness'], success: { text: 'Two resign and the rest remember why they stayed quiet.', effect: { standing: 5, metric: { party: 8, approval: -4 } } }, failure: { text: 'The reshuffle looks panicked and the letters keep coming.', effect: { standing: -8, metric: { party: -10 } } } },
          { id: 'charm', label: 'Meet them one by one', hint: 'Listen, concede, survive.', skills: ['empathy', 'networking'], success: { text: 'You give away two policies and keep the leadership.', effect: { standing: 3, metric: { party: 6, capital: -6 } } }, failure: { text: 'The concessions are read as weakness and the revolt grows.', effect: { standing: -4, metric: { party: -5, approval: -3 } } } },
        ],
      },
    ],
    telemetry: (t: NotableTrack) => [
      { label: 'Approval', value: pct(t.metrics.approval), tone: ok(t.metrics.approval ?? 0) },
      { label: 'Party', value: pct(t.metrics.party), tone: ok(t.metrics.party ?? 0) },
      { label: 'Military', value: pct(t.metrics.military), tone: ok(t.metrics.military ?? 0) },
      { label: 'Capital', value: num(t.metrics.capital), tone: t.metrics.capital !== undefined && t.metrics.capital < 15 ? 'warn' : 'good' },
    ],
  },

  {
    id: 'lawyer',
    label: 'Lawyer & Judiciary',
    title: 'Case Docket & Chambers',
    domain: 'law',
    accent: 'ivory',
    kicker: 'Pupillage & Chambers Trial',
    blurb: 'The docket is the board. Every brief is a lever, every witness a risk.',
    minAge: 18,
    fullAge: 18,
    youth: { title: 'Moot Court', hint: 'Arguing in front of a retired judge and a bored sixth form.', module: 'moot' },
    entry: {
      ...entry('lawyer', 'Pupillage & Chambers Trial', 'The ten-minute argument', 'A panel of silks gives you one point of law and no time to prepare.'),
      choices: [
        { id: 'doctrine', label: 'Argue the point of law', hint: 'Precedent, principle, conclusion.', skills: ['intelligence', 'analytical'], bonus: 9 },
        { id: 'charm', label: 'Charm the panel', hint: 'They have to want to work with you.', skills: ['charisma', 'networking'], bonus: 6 },
        { id: 'evidence', label: 'Attack the evidence', hint: 'Show them the file is weaker than it looks.', skills: ['analytical', 'assertiveness'], bonus: 8 },
      ],
    },
    training: [
      { id: 'moot', label: 'Moot court', hint: 'Stand up and be wrong in front of people who can help you.', attribute: 'publicSpeaking', load: 8, gain: 7, coach: 0 },
      { id: 'evidence', label: 'Evidence drill', hint: 'Read the bundle until the gaps glow.', attribute: 'analytical', load: 10, gain: 8, coach: 1 },
      { id: 'client', label: 'Client pitch', hint: 'The best argument is useless if nobody retains you.', attribute: 'charisma', load: 7, gain: 6, coach: 0 },
    ],
    edges: [
      { id: 'cross', label: 'Hostile Cross-Examination', hint: 'Take the witness apart on the stand.', bonus: 15, costWeeks: 1.5 },
      { id: 'drafting', label: 'Drafting Marathon', hint: 'A motion so tight the other side concedes.', bonus: 11, costWeeks: 1 },
    ],
    boards: [
      { id: 'brief', label: 'Take a brief', hint: 'A fresh file, a fee and a deadline.', cooldownDays: 14, success: { text: 'The clerk sends up a case with a decent fee and an impossible timetable.', effect: { standing: 3, metric: { docket: 1, fatigue: 8 }, moneyWeeks: 3 } } },
      { id: 'witness', label: 'Prepare a witness', hint: 'Find out what they will say before the other side does.', cooldownDays: 14, success: { text: 'The witness holds up under preparation. The account is credible now.', effect: { standing: 4, metric: { winRate: 5, fatigue: 5 } } } },
      { id: 'motion', label: 'File a motion', hint: 'Paper the other side into a corner.', cooldownDays: 21, costWeeks: 1, success: { text: 'The motion is granted on the papers. The other side has to rebuild its case.', effect: { standing: 5, metric: { winRate: 7, judicial: 4, fatigue: 6 } } } },
      { id: 'chambers', label: 'Work the chambers', hint: 'The clerk decides who gets the good briefs.', cooldownDays: 30, costWeeks: 1.5, success: { text: 'You are on the right side of the clerk and the next list shows it.', effect: { standing: 3, metric: { prestige: 8, judicial: 4 } } } },
    ],
    scenarios: [
      {
        id: 'cross',
        label: 'Cross-examination',
        kicker: 'Trial',
        title: 'The witness changes their story',
        body: 'The key witness has just contradicted the statement. The judge is watching you decide what to do with it.',
        cooldownDays: 21,
        choices: [
          { id: 'press', label: 'Press the contradiction', hint: 'Keep them talking until the account collapses.', skills: ['assertiveness', 'analytical'], tags: ['+Win odds'], success: { text: 'The witness folds. The judge’s note is short and devastating.', effect: { standing: 8, metric: { winRate: 10, fatigue: 6 } } }, failure: { text: 'The witness explains it away and the jury stops trusting you.', effect: { standing: -5, metric: { winRate: -8 } } } },
          { id: 'document', label: 'Move to the document', hint: 'Let the paper do the arguing.', skills: ['intelligence', 'memory'], success: { text: 'The document is read into the record. The point is made without a raised voice.', effect: { standing: 6, metric: { winRate: 7, judicial: 3 } } }, failure: { text: 'The document is ruled inadmissible and the moment passes.', effect: { standing: -2, metric: { winRate: -3 } } } },
          { id: 'hostile', label: 'Go hostile', hint: 'Use the Hostile Cross-Examination preparation.', skills: ['assertiveness'], edgeOnly: 'cross', tags: ['Edge'], success: { text: 'The cross-examination becomes the whole case. The other side never recovers.', effect: { standing: 10, metric: { winRate: 14, fatigue: 8 } } }, failure: { text: 'The judge intervenes and your client looks badly served.', effect: { standing: -6, metric: { winRate: -9, judicial: -5 } } } },
        ],
      },
      {
        id: 'verdict',
        label: 'Verdict watch',
        kicker: 'Chambers',
        title: 'The jury is back',
        body: 'The jury has been out for two days. The clerk says they have a verdict and the press is in the lobby.',
        cooldownDays: 30,
        choices: [
          { id: 'wait', label: 'Wait in the cell with the client', hint: 'Whatever happens, they should not hear it alone.', skills: ['empathy', 'resilience'], success: { text: 'Not guilty. The client cries before you do and the press gets a picture of a human being.', effect: { standing: 7, metric: { winRate: 8, prestige: 6 } } }, failure: { text: 'Guilty on all counts. You file the appeal before you leave the building.', effect: { standing: -3, metric: { winRate: -5, fatigue: 10 } } } },
          { id: 'press', label: 'Brief the press first', hint: 'Frame the result before the other side does.', skills: ['publicSpeaking', 'manipulation'], success: { text: 'The quote lands and the firm’s phone rings all afternoon.', effect: { standing: 5, metric: { prestige: 10, winRate: 3 } } }, failure: { text: 'The quote is read as gloating and the client’s family sees it.', effect: { standing: -4, metric: { prestige: -6 } } } },
        ],
      },
    ],
    telemetry: (t: NotableTrack) => [
      { label: 'Win rate', value: pct(t.metrics.winRate), tone: ok(t.metrics.winRate ?? 0, 65, 45) },
      { label: 'Judicial', value: pct(t.metrics.judicial), tone: ok(t.metrics.judicial ?? 0) },
      { label: 'Prestige', value: pct(t.metrics.prestige), tone: ok(t.metrics.prestige ?? 0) },
      { label: 'Fatigue', value: pct(t.metrics.fatigue), tone: (t.metrics.fatigue ?? 0) >= 70 ? 'bad' : (t.metrics.fatigue ?? 0) >= 45 ? 'warn' : 'good' },
    ],
  },

  {
    id: 'founder',
    label: 'Tech Startup Founder',
    title: 'Founder Console',
    domain: 'founder',
    accent: 'electric',
    kicker: 'Seed Pitch Deck',
    blurb: 'A cap table, a burn rate and a runway that gets shorter every time you refresh the dashboard.',
    minAge: 16,
    fullAge: 18,
    youth: { title: 'Garage MVP', hint: 'Ship something small from a bedroom before the real console opens.', module: 'garage' },
    entry: {
      ...entry('founder', 'Seed Pitch Deck', 'Seven minutes and a projector', 'The partner on the left has already looked at her phone twice. The one on the right asks the first question.'),
      choices: [
        { id: 'traction', label: 'Lead with traction', hint: 'Numbers first, vision second.', skills: ['analytical', 'mathAptitude'], bonus: 8 },
        { id: 'vision', label: 'Sell the vision', hint: 'Make them believe the market exists.', skills: ['charisma', 'publicSpeaking'], bonus: 7 },
        { id: 'numbers', label: 'Show the model', hint: 'Open the spreadsheet and defend every assumption.', skills: ['analytical', 'intelligence'], bonus: 9 },
      ],
    },
    training: [
      { id: 'product', label: 'Product sprint', hint: 'Ship the feature nobody asked for but everybody uses.', attribute: 'creativity', load: 12, gain: 7, coach: 0 },
      { id: 'users', label: 'User research', hint: 'Watch five people fail to use your product.', attribute: 'empathy', load: 8, gain: 6, coach: 0 },
      { id: 'sales', label: 'Sales calls', hint: 'The founder is the first salesperson.', attribute: 'charisma', load: 10, gain: 8, coach: 1 },
    ],
    edges: [
      { id: 'viral', label: 'Viral Guerrilla Rollout', hint: 'No budget, one clip, every group chat by Friday.', bonus: 14, costWeeks: 1.5 },
      { id: 'demo', label: 'Demo-Day Story', hint: 'The narrative that makes the round close itself.', bonus: 11, costWeeks: 1 },
    ],
    boards: [
      { id: 'ship', label: 'Ship a feature', hint: 'Momentum is a feature too.', cooldownDays: 14, success: { text: 'The release goes out at midnight. Retention ticks up by Monday.', effect: { standing: 4, metric: { users: 6, valuation: 3, burn: 2, runway: -1 } } } },
      { id: 'poach', label: 'Poach a senior engineer', hint: 'Expensive, fast, transformative.', cooldownDays: 45, costWeeks: 4, success: { text: 'She joins on a package the board grumbles about and ships more in a month than the team did all quarter.', effect: { standing: 6, metric: { product: 10, burn: 4, runway: -2 } } } },
      { id: 'raise', label: 'Raise a round', hint: 'Trade equity for runway.', cooldownDays: 120, minTier: 1, risk: 0.25, success: { text: 'The round closes oversubscribed. You have eighteen months and a new boss.', effect: { standing: 7, tier: 1, metric: { runway: 12, valuation: 18, equity: -12, board: -5 }, moneyWeeks: 12 } }, fail: { text: 'The lead investor passes at the last minute and the bridge round is ugly.', effect: { standing: -5, metric: { runway: 3, equity: -6, board: -8 } } } },
      { id: 'burn', label: 'Cut burn', hint: 'Lay off the team before the money runs out.', cooldownDays: 60, success: { text: 'The cuts hurt and the runway doubles. The company survives the quarter.', effect: { standing: -3, metric: { burn: -5, runway: 6, product: -6 } } } },
    ],
    scenarios: [
      {
        id: 'outage',
        label: 'The outage',
        kicker: 'Production',
        title: 'Everything is down',
        body: 'The status page is red, the support inbox is on fire and the biggest customer is calling your mobile.',
        cooldownDays: 30,
        choices: [
          { id: 'rollback', label: 'Roll back first', hint: 'Stability beats elegance.', skills: ['analytical', 'resilience'], tags: ['+Uptime'], success: { text: 'The rollback holds. You post a plain-language post-mortem and the customer stays.', effect: { standing: 5, metric: { product: 6, valuation: 3, burn: 1 } } }, failure: { text: 'The rollback is incomplete and the outage runs for six hours.', effect: { standing: -7, metric: { product: -10, valuation: -8 } } } },
          { id: 'patch', label: 'Patch forward', hint: 'Fix the bug live and keep the new feature.', skills: ['intelligence', 'stressTolerance'], tags: ['Risky'], success: { text: 'The patch holds and the feature ships on time. Nobody outside ever knows.', effect: { standing: 7, metric: { product: 8, valuation: 5 }, load: 8 } }, failure: { text: 'The patch makes it worse. The outage becomes the story.', effect: { standing: -9, metric: { product: -12, valuation: -10 }, load: 10 } } },
        ],
      },
      {
        id: 'acquisition',
        label: 'Hostile acquisition',
        kicker: 'Board',
        title: 'The offer has a deadline',
        body: 'A competitor has gone hostile. The board wants a recommendation by Friday and your equity is on the table.',
        cooldownDays: 180,
        choices: [
          { id: 'fight', label: 'Fight the board', hint: 'Keep the company and the upside.', skills: ['assertiveness', 'courage'], tags: ['+Control', '+Risk'], success: { text: 'You win the proxy fight. The company stays independent and the board remembers.', effect: { standing: 8, metric: { board: 10, equity: 4, valuation: 8 } } }, failure: { text: 'The board accepts and you are voted off your own cap table.', effect: { standing: -10, metric: { board: -20, equity: -20 }, moneyWeeks: 10 } } },
          { id: 'sell', label: 'Take the exit', hint: 'Cash now, legacy later.', skills: ['analytical', 'wisdom'], success: { text: 'The deal closes. You are rich and unemployed in the same afternoon.', effect: { moneyWeeks: 80, standing: 4, metric: { equity: -100 }, tier: 1 } }, failure: { text: 'The deal collapses in diligence and the company is left exposed.', effect: { standing: -6, metric: { valuation: -12, board: -8 } } } },
        ],
      },
    ],
    telemetry: (t: NotableTrack) => [
      { label: 'Valuation', value: `£${num(t.metrics.valuation)}M`, tone: 'neutral' },
      { label: 'Burn', value: `£${num(t.metrics.burn)}k/wk`, tone: (t.metrics.burn ?? 0) > 6 ? 'warn' : 'good' },
      { label: 'Runway', value: `${num(t.metrics.runway)} mo`, tone: (t.metrics.runway ?? 0) <= 4 ? 'bad' : (t.metrics.runway ?? 0) <= 8 ? 'warn' : 'good' },
      { label: 'Equity', value: pct(t.metrics.equity), tone: (t.metrics.equity ?? 0) >= 25 ? 'good' : 'warn' },
    ],
  },

  {
    id: 'studio',
    label: 'Music & Film Mogul',
    title: 'Studio & Charts',
    domain: 'studio',
    accent: 'rose',
    kicker: 'A&R / Studio Audition',
    blurb: 'A release board, a royalty ledger and a chart position that changes by breakfast.',
    minAge: 14,
    fullAge: 16,
    youth: { title: 'Bedroom Studio', hint: 'Post clips and learn the craft until the release board opens at 16.', module: 'bedroom' },
    entry: {
      ...entry('studio', 'A&R / Studio Audition', 'The room goes quiet', 'A label scout, a broken monitor and three minutes to prove you are worth a second meeting.'),
      choices: [
        { id: 'hit', label: 'Play the hit', hint: 'Give them the song they can hum on the way out.', skills: ['creativity', 'charisma'], bonus: 8 },
        { id: 'improvise', label: 'Improvise something new', hint: 'Show them you are not a one-song trick.', skills: ['creativity', 'adaptability'], bonus: 9 },
        { id: 'room', label: 'Own the room', hint: 'Presence before performance.', skills: ['charisma', 'appearance'], bonus: 6 },
      ],
    },
    training: [
      { id: 'booth', label: 'Vocal booth', hint: 'Takes, comps and the same four bars until they sit.', attribute: 'creativity', load: 10, gain: 7, coach: 0 },
      { id: 'camp', label: 'Writing camp', hint: 'Six writers, one hook, no ego allowed.', attribute: 'creativity', load: 12, gain: 8, coach: 1 },
      { id: 'stage', label: 'Stage rehearsal', hint: 'The record is not the show.', attribute: 'coordination', load: 9, gain: 6, coach: 0 },
    ],
    edges: [
      { id: 'hook', label: 'Radio-Ready Hook', hint: 'The chorus lands before the first advert break.', bonus: 14, costWeeks: 1.5 },
      { id: 'clip', label: 'Viral Clip', hint: 'One vertical video that does the marketing for you.', bonus: 11, costWeeks: 1 },
    ],
    boards: [
      { id: 'single', label: 'Record a single', hint: 'Spend the weeks, chase the playlist.', cooldownDays: 21, costWeeks: 2, success: { text: 'The single is finished. The first playlist add comes through at 2am.', effect: { standing: 5, metric: { streams: 8, chart: 3, masters: -2 } } } },
      { id: 'deal', label: 'Sign a distribution deal', hint: 'Reach, in exchange for a slice.', cooldownDays: 90, success: { text: 'The deal gives you a global pipeline and a contract you will reread for years.', effect: { standing: 4, metric: { streams: 12, masters: -15, chart: 4 }, moneyWeeks: 6 } } },
      { id: 'tour', label: 'Book a tour', hint: 'Twelve cities, one bus, no sleep.', cooldownDays: 60, risk: 0.2, success: { text: 'The tour sells out the mid-size rooms and the merch table carries the rest.', effect: { moneyWeeks: 10, standing: 6, metric: { clout: 8, streams: 6 }, load: 10 } }, fail: { text: 'Two dates cancel and the bus breaks down outside Leeds.', effect: { moneyWeeks: -4, standing: -4, load: 12 } } },
      { id: 'beef', label: 'Start a beef', hint: 'Attention is attention.', cooldownDays: 120, risk: 0.3, success: { text: 'The diss track trends for a week and the streams double.', effect: { standing: 4, metric: { clout: 14, streams: 10, reputation: -6 }, path: { id: 'fame', standing: 6 } } }, fail: { text: 'The other side lands the better record and your mentions are unusable.', effect: { standing: -8, metric: { clout: -8, reputation: -10 } } } },
    ],
    scenarios: [
      {
        id: 'drop',
        label: 'Release day',
        kicker: 'Charts',
        title: 'The album is out',
        body: 'The record is live. The label wants a rollout decision before the first chart update.',
        cooldownDays: 60,
        choices: [
          { id: 'push', label: 'Push the single hard', hint: 'All the marketing behind one track.', skills: ['charisma', 'networking'], tags: ['+Chart'], success: { text: 'The single climbs into the top ten and the label books the TV slots.', effect: { standing: 7, metric: { chart: 8, streams: 14, clout: 8 }, moneyWeeks: 8 } }, failure: { text: 'The spend disappears and the single stalls outside the top forty.', effect: { moneyWeeks: -5, standing: -3, metric: { chart: -4 } } } },
          { id: 'slow', label: 'Let the album find its audience', hint: 'Trust the fans and the long tail.', skills: ['wisdom', 'empathy'], success: { text: 'The reviews are strong and the album keeps selling into the winter.', effect: { standing: 5, metric: { streams: 8, reputation: 8, chart: 3 } } }, failure: { text: 'The moment passes and the record becomes a cult favourite with a small royalty cheque.', effect: { standing: 1, metric: { streams: 3 } } } },
          { id: 'viral', label: 'Run the viral rollout', hint: 'Use the Viral Clip plan.', skills: ['creativity'], edgeOnly: 'clip', tags: ['Edge'], success: { text: 'The clip is everywhere by lunchtime. The album goes back to number one.', effect: { standing: 10, metric: { chart: 12, streams: 20, clout: 14 } } }, failure: { text: 'The clip is mocked and the label quietly stops answering.', effect: { standing: -5, metric: { clout: -8 } } } },
        ],
      },
      {
        id: 'dispute',
        label: 'Contract dispute',
        kicker: 'Legal',
        title: 'The label owns the masters',
        body: 'Your lawyer reads the clause aloud. The label says the deal is the deal.',
        cooldownDays: 180,
        choices: [
          { id: 'renegotiate', label: 'Renegotiate', hint: 'Stay and get a better share.', skills: ['assertiveness', 'networking'], success: { text: 'The label blinks and the masters revert in seven years instead of never.', effect: { standing: 5, metric: { masters: 18, clout: 4 }, moneyWeeks: 4 } }, failure: { text: 'The label refuses and the relationship turns transactional.', effect: { standing: -3, metric: { masters: -4, streams: -5 } } } },
          { id: 'leave', label: 'Walk away independent', hint: 'Own everything, fund everything.', skills: ['courage', 'ambition'], tags: ['+Masters', '-Reach'], success: { text: 'You leave with the rights and a smaller machine. It is yours.', effect: { standing: 3, metric: { masters: 30, streams: -8, clout: 4 } } }, failure: { text: 'The exit is messy and the release schedule freezes for a year.', effect: { standing: -6, metric: { streams: -14, masters: 8 }, moneyWeeks: -6 } } },
        ],
      },
    ],
    telemetry: (t: NotableTrack) => [
      { label: 'Chart', value: t.metrics.chart ? `#${num(t.metrics.chart)}` : '—', tone: (t.metrics.chart ?? 99) <= 10 ? 'good' : 'neutral' },
      { label: 'Streams', value: `${num(t.metrics.streams)}M`, tone: 'neutral' },
      { label: 'Masters', value: pct(t.metrics.masters), tone: (t.metrics.masters ?? 0) >= 50 ? 'good' : 'warn' },
      { label: 'Clout', value: pct(t.metrics.clout), tone: ok(t.metrics.clout ?? 0) },
    ],
  },

  {
    id: 'royalty',
    label: 'Royalty',
    title: 'Crown Chamber',
    domain: 'royalty',
    accent: 'violet',
    kicker: 'Royal Household',
    blurb: 'A succession board, a treasury and a family that has been doing this for a thousand years.',
    minAge: 0,
    fullAge: 16,
    youth: { title: 'Heir Prep', hint: 'Tutors, protocol and the long memory of the institution.', module: 'tutor' },
    entry: {
      ...entry('royalty', 'Royal Household', 'A place in the line', 'The court is not an audition. You were born into it. What you do with it is another matter.'),
      choices: [
        { id: 'boxes', label: 'Study the red boxes', hint: 'Learn the machinery before you inherit it.', skills: ['intelligence', 'wisdom'], bonus: 8 },
        { id: 'court', label: 'Charm the court', hint: 'The household decides what the public sees.', skills: ['charisma', 'networking'], bonus: 7 },
        { id: 'estate', label: 'Walk the estate', hint: 'Be seen with the people who actually live there.', skills: ['empathy', 'publicSpeaking'], bonus: 6 },
      ],
    },
    training: [
      { id: 'tutor', label: 'Royal tutoring', hint: 'Constitutional law, history and three languages.', attribute: 'intelligence', load: 7, gain: 7, coach: 0 },
      { id: 'protocol', label: 'Protocol drill', hint: 'The order of the room is the point of the room.', attribute: 'socialAwareness', load: 6, gain: 6, coach: 0 },
      { id: 'patronage', label: 'Patronage round', hint: 'Show up, listen, lend the name.', attribute: 'empathy', load: 8, gain: 8, coach: 1 },
    ],
    edges: [
      { id: 'charisma', label: 'Crown Charisma', hint: 'The walk, the wave, the pause before the answer.', bonus: 13, costWeeks: 1 },
      { id: 'quiet', label: 'The Quiet Hand', hint: 'Nothing in the papers, everything in the room.', bonus: 11, costWeeks: 1.2 },
    ],
    boards: [
      { id: 'tour', label: 'Take a royal tour', hint: 'The Commonwealth, a plane and forty engagements.', cooldownDays: 45, success: { text: 'The tour is a success. The clips are warm and the republicans have nothing.', effect: { standing: 6, metric: { favor: 8, legitimacy: 4 }, load: 10 } } },
      { id: 'patron', label: 'Take on a patronage', hint: 'A cause with your name on it.', cooldownDays: 30, success: { text: 'The charity gets a patron and you get a cause that outlasts the news cycle.', effect: { standing: 4, metric: { favor: 5, legitimacy: 5 } } } },
      { id: 'relative', label: 'Manage a rogue relative', hint: 'The family problem is always public.', cooldownDays: 60, risk: 0.3, success: { text: 'The relative is moved to a quiet estate and the story dies.', effect: { standing: 5, metric: { favor: 4, legitimacy: 3, directRule: 2 } } }, fail: { text: 'The relative gives an interview and the palace is blamed for the silence.', effect: { standing: -7, metric: { favor: -8, legitimacy: -5 } } } },
      { id: 'pm', label: 'Clash with the Prime Minister', hint: 'The constitution has a shape. Test it.', cooldownDays: 120, minTier: 2, risk: 0.35, success: { text: 'The palace wins the argument in private and the public never hears about it.', effect: { standing: 7, metric: { legitimacy: 7, directRule: 8, favor: 3 } } }, fail: { text: 'The leak makes the palace look political and the PM looks stronger.', effect: { standing: -8, metric: { favor: -10, legitimacy: -8, directRule: -5 } } } },
    ],
    scenarios: [
      {
        id: 'succession',
        label: 'Succession',
        kicker: 'The line',
        title: 'The line moves',
        body: 'A death in the family puts the succession in play. The court is waiting to see what you do.',
        cooldownDays: 180,
        choices: [
          { id: 'claim', label: 'Press your claim', hint: 'The line is not a queue. It is an argument.', skills: ['assertiveness', 'ambition'], tags: ['+Crown', '-Favor'], success: { text: 'The council confirms the new order and your name moves up.', effect: { tier: 1, standing: 8, metric: { legitimacy: 6, directRule: 6, favor: -4 } } }, failure: { text: 'The council backs the other claim and the court watches you concede.', effect: { standing: -7, metric: { legitimacy: -6, favor: -6 } } } },
          { id: 'steady', label: 'Steady the institution', hint: 'The crown outlasts the person.', skills: ['wisdom', 'emotionalStability'], success: { text: 'You are seen holding the family together. The public notices the restraint.', effect: { standing: 6, metric: { favor: 8, legitimacy: 8 } } }, failure: { text: 'The silence looks like indifference and the press fills the gap.', effect: { standing: -3, metric: { favor: -5 } } } },
        ],
      },
      {
        id: 'crisis',
        label: 'Constitutional crisis',
        kicker: 'The palace',
        title: 'The PM asks for dissolution',
        body: 'A hung parliament and a Prime Minister who wants the crown to break the tie. The red boxes are open.',
        cooldownDays: 180,
        choices: [
          { id: 'refuse', label: 'Refuse and cite the convention', hint: 'The crown does not choose the government.', skills: ['intelligence', 'integrity'], success: { text: 'The refusal is calm, constitutional and unanswerable. The PM backs down.', effect: { standing: 7, metric: { legitimacy: 10, favor: 4 } } }, failure: { text: 'The refusal is spun as a royal party and the republicans gain a point.', effect: { standing: -5, metric: { favor: -8, legitimacy: -4 } } } },
          { id: 'influence', label: 'Use the Quiet Hand', hint: 'Fix it in private, deny it in public.', skills: ['manipulation', 'socialAwareness'], edgeOnly: 'quiet', tags: ['Edge'], success: { text: 'A compromise appears from nowhere and everyone credits the palace.', effect: { standing: 9, metric: { directRule: 12, legitimacy: 6, favor: 5 } } }, failure: { text: 'The backchannel leaks and the palace is accused of governing.', effect: { standing: -9, metric: { legitimacy: -10, favor: -8 } } } },
        ],
      },
    ],
    telemetry: (t: NotableTrack) => [
      { label: 'Favor', value: pct(t.metrics.favor), tone: ok(t.metrics.favor ?? 0) },
      { label: 'Legitimacy', value: pct(t.metrics.legitimacy), tone: ok(t.metrics.legitimacy ?? 0) },
      { label: 'Treasury', value: pct(t.metrics.treasury), tone: ok(t.metrics.treasury ?? 0) },
      { label: 'Rule', value: pct(t.metrics.directRule), tone: (t.metrics.directRule ?? 0) >= 60 ? 'bad' : 'neutral' },
    ],
  },

  {
    id: 'syndicate',
    label: 'Organized Crime',
    title: 'Operations Table',
    domain: 'crime',
    accent: 'crimson',
    kicker: 'Syndicate Initiation',
    blurb: 'Turf, lieutenants, a customs route and a heat radar that never quite goes quiet.',
    minAge: 16,
    fullAge: 16,
    youth: { title: 'Corner Lookout', hint: 'Learn the street before the table has a chair for you.', module: 'lookout' },
    entry: {
      ...entry('syndicate', 'Syndicate Initiation', 'A back room and a test', 'The table has three men and one empty chair. The test is not the one they describe.'),
      choices: [
        { id: 'test', label: 'Take the test', hint: 'Do the job and say nothing about it.', skills: ['courage', 'resilience'], bonus: 7 },
        { id: 'ledger', label: 'Offer the ledger', hint: 'Bring them something they cannot get themselves.', skills: ['intelligence', 'analytical'], bonus: 9 },
        { id: 'price', label: 'Name your price', hint: 'A man who knows his worth is easier to trust.', skills: ['assertiveness', 'manipulation'], bonus: 6 },
      ],
    },
    training: [
      { id: 'range', label: 'Range time', hint: 'The tool is only half the skill.', attribute: 'coordination', load: 9, gain: 6, coach: 0 },
      { id: 'counter', label: 'Counter-surveillance', hint: 'Learn the tail before you lose one.', attribute: 'socialAwareness', load: 8, gain: 8, coach: 1 },
      { id: 'ledger', label: 'Ledger work', hint: 'Clean money is a craft.', attribute: 'analytical', load: 7, gain: 7, coach: 0 },
    ],
    edges: [
      { id: 'inside', label: 'Inside Man', hint: 'Someone on the inside is already yours.', bonus: 14, costWeeks: 1.5 },
      { id: 'route', label: 'Clean Route', hint: 'The shipment moves without a stop.', bonus: 11, costWeeks: 1 },
    ],
    boards: [
      { id: 'front', label: 'Open a front', hint: 'A laundromat, a car wash, a paper trail.', cooldownDays: 30, costWeeks: 3, success: { text: 'The front opens and the dirty cash has somewhere to become clean.', effect: { metric: { clean: 10, dirty: -6, power: 4 }, standing: 3 } } },
      { id: 'customs', label: 'Pay customs', hint: 'A route is only as good as the man on the gate.', cooldownDays: 45, costWeeks: 2, success: { text: 'The gate opens on schedule. The route runs clean for another month.', effect: { metric: { heat: -6, power: 5, immunity: 4 } } } },
      { id: 'informant', label: 'Hunt the informant', hint: 'Someone in the crew is talking.', cooldownDays: 60, risk: 0.25, success: { text: 'The leak is found and the crew is quieter for it.', effect: { metric: { heat: -8, power: 6 }, standing: 4 } }, fail: { text: 'You accuse the wrong man and the crew splits.', effect: { standing: -6, metric: { power: -8, heat: 6 } } } },
      { id: 'rival', label: 'Move on a rival', hint: 'Territory is taken, not negotiated.', cooldownDays: 90, minTier: 1, risk: 0.4, success: { text: 'The rival’s corner is yours by morning. The table notices.', effect: { standing: 8, tier: 1, metric: { power: 12, heat: 8 }, path: { id: 'crime', standing: 5, heat: 6 } } }, fail: { text: 'The move is expected. Two of yours are hurt and the police get a tip.', effect: { standing: -8, metric: { power: -10, heat: 14 }, load: 10 } } },
    ],
    scenarios: [
      {
        id: 'raid',
        label: 'Raid',
        kicker: 'Heat',
        title: 'Blue lights on the street',
        body: 'The raid is early. The ledgers are in the back room and the back door is not as quiet as it was.',
        cooldownDays: 45,
        choices: [
          { id: 'burn', label: 'Burn the ledgers', hint: 'Lose the paper, keep the table.', skills: ['impulseControl', 'resilience'], tags: ['-Evidence', '-Cash'], success: { text: 'The ledgers are ash before the door opens. They leave with nothing that sticks.', effect: { metric: { dirty: -10, heat: -10, immunity: 3 }, standing: 4 } }, failure: { text: 'The fire is still smoking when they come in. The case writes itself.', effect: { metric: { heat: 16, dirty: -12 }, standing: -8, load: 10 } } },
          { id: 'lawyer', label: 'Call the lawyer', hint: 'Say nothing and let the suit do the talking.', skills: ['intelligence', 'socialAwareness'], success: { text: 'The lawyer arrives before the interview starts. The paperwork is suddenly correct.', effect: { moneyWeeks: -4, metric: { heat: -4, immunity: 6 }, standing: 2 } }, failure: { text: 'The lawyer is late and the interview goes badly.', effect: { metric: { heat: 10, immunity: -4 }, standing: -4 } } },
          { id: 'inside', label: 'Use the Inside Man', hint: 'Someone in the raid is on your payroll.', skills: ['manipulation'], edgeOnly: 'inside', tags: ['Edge'], success: { text: 'The search stops at the wrong door. Nobody explains why.', effect: { metric: { heat: -12, immunity: 10, power: 4 } } }, failure: { text: 'The inside man is not on duty and the favour is exposed.', effect: { metric: { heat: 14, immunity: -8 }, standing: -6 } } },
        ],
      },
      {
        id: 'ultimatum',
        label: 'Cartel ultimatum',
        kicker: 'Supply',
        title: 'The supplier wants a meeting',
        body: 'The cartel sends a man with no security and a very simple proposal: a larger cut or a new route.',
        cooldownDays: 120,
        choices: [
          { id: 'accept', label: 'Accept the new terms', hint: 'Pay more and keep the supply.', skills: ['wisdom', 'emotionalStability'], success: { text: 'The route stays open and the margin is thinner. The table survives.', effect: { moneyWeeks: -6, metric: { power: 4, heat: -4 } } }, failure: { text: 'The cartel reads the concession as weakness and asks for more.', effect: { moneyWeeks: -10, metric: { power: -8 } } } },
          { id: 'refuse', label: 'Refuse and find another route', hint: 'Independence is expensive.', skills: ['assertiveness', 'networking'], tags: ['Risky'], success: { text: 'A new route opens through a smaller port. The cartel is left holding its terms.', effect: { standing: 7, metric: { power: 10, heat: 6 }, moneyWeeks: -4 } }, failure: { text: 'The new route falls through and the old supply stops.', effect: { standing: -7, metric: { power: -12, dirty: -10 }, moneyWeeks: -8 } } },
        ],
      },
    ],
    telemetry: (t: NotableTrack) => [
      { label: 'Heat', value: pct(t.metrics.heat), tone: (t.metrics.heat ?? 0) >= 60 ? 'bad' : (t.metrics.heat ?? 0) >= 35 ? 'warn' : 'good' },
      { label: 'Dirty', value: `£${num(t.metrics.dirty)}k`, tone: 'neutral' },
      { label: 'Power', value: pct(t.metrics.power), tone: ok(t.metrics.power ?? 0) },
      { label: 'Immunity', value: pct(t.metrics.immunity), tone: ok(t.metrics.immunity ?? 0, 50, 20) },
    ],
  },

  {
    id: 'finance',
    label: 'Corporate & High Finance',
    title: 'Trading & Boardroom Desk',
    domain: 'finance',
    accent: 'amber',
    kicker: 'Quant / IB Superday',
    blurb: 'A P&L, a board and a compliance officer who reads everything twice.',
    minAge: 18,
    fullAge: 18,
    youth: { title: 'Trading Club', hint: 'Paper trades and maths olympiads until the desk opens.', module: 'paper' },
    entry: {
      ...entry('finance', 'Quant / IB Superday', 'The superday', 'Six interviews, one case study and a room full of people who already work there.'),
      choices: [
        { id: 'price', label: 'Price the deal', hint: 'Get the number right and defend it.', skills: ['mathAptitude', 'analytical'], bonus: 9 },
        { id: 'room', label: 'Work the room', hint: 'The interview is also a popularity contest.', skills: ['networking', 'charisma'], bonus: 7 },
        { id: 'risk', label: 'Flag the risk', hint: 'The senior banker wants someone who sees the downside.', skills: ['intelligence', 'integrity'], bonus: 8 },
      ],
    },
    training: [
      { id: 'model', label: 'Modelling drill', hint: 'Rebuild the model without the template.', attribute: 'mathAptitude', load: 10, gain: 8, coach: 0 },
      { id: 'market', label: 'Market read', hint: 'Know why the screen moved before the client asks.', attribute: 'analytical', load: 9, gain: 7, coach: 1 },
      { id: 'client', label: 'Client golf', hint: 'The deal closes on the back nine.', attribute: 'networking', load: 7, gain: 6, coach: 0 },
    ],
    edges: [
      { id: 'whisper', label: 'Insider Whisper', hint: 'A tip you should not have. It shifts the odds and the compliance file.', bonus: 16, costWeeks: 1 },
      { id: 'model', label: 'Model Edge', hint: 'The number is better than theirs.', bonus: 11, costWeeks: 1.2 },
    ],
    boards: [
      { id: 'pitch', label: 'Pitch an M&A', hint: 'Find the deal, win the mandate.', cooldownDays: 30, success: { text: 'The pitch lands and the mandate is yours. The fee is already in the model.', effect: { standing: 5, moneyWeeks: 8, metric: { pnl: 8, board: 4, stress: 6 } } } },
      { id: 'leverage', label: 'Run a leverage play', hint: 'Borrow big and hope the market agrees.', cooldownDays: 60, risk: 0.3, success: { text: 'The trade works. The P&L is the best on the desk this quarter.', effect: { moneyWeeks: 20, standing: 7, metric: { pnl: 18, stress: 8, compliance: 3 } } }, fail: { text: 'The market moves against you and the losses are visible to everyone.', effect: { moneyWeeks: -14, standing: -9, metric: { pnl: -20, stress: 12 } } } },
      { id: 'board', label: 'Build a boardroom alliance', hint: 'The board is a constituency.', cooldownDays: 45, costWeeks: 2, success: { text: 'Two directors now take your call first. The next vote is already decided.', effect: { standing: 4, metric: { board: 10 } } } },
      { id: 'compliance', label: 'Run a compliance sweep', hint: 'Clean the files before someone else reads them.', cooldownDays: 60, costWeeks: 1, success: { text: 'The audit finds nothing it can use. The file is cleaner than your conscience.', effect: { standing: 3, metric: { compliance: -10, board: 3 } } } },
    ],
    scenarios: [
      {
        id: 'earnings',
        label: 'Earnings',
        kicker: 'Market',
        title: 'The number misses',
        body: 'The company you put your clients into has missed earnings. The call starts in four minutes.',
        cooldownDays: 30,
        choices: [
          { id: 'hold', label: 'Hold the line', hint: 'Defend the thesis and take the questions.', skills: ['assertiveness', 'publicSpeaking'], success: { text: 'The call goes better than the print. The clients stay.', effect: { standing: 6, metric: { pnl: 6, board: 3, stress: 5 } } }, failure: { text: 'The defence sounds thin and two clients ask for a review.', effect: { standing: -6, metric: { pnl: -8, stress: 8 } } } },
          { id: 'cut', label: 'Cut the position', hint: 'Take the loss before it grows.', skills: ['analytical', 'impulseControl'], success: { text: 'The exit is clean. By Friday the stock is down another twelve per cent.', effect: { standing: 4, metric: { pnl: 2, compliance: -2 } } }, failure: { text: 'You sell the bottom and the stock rebounds without you.', effect: { standing: -4, metric: { pnl: -6 } } } },
          { id: 'whisper', label: 'Call in the whisper', hint: 'Use what you heard at dinner.', skills: ['manipulation'], edgeOnly: 'whisper', tags: ['Edge', 'Illegal'], success: { text: 'You are out before the announcement. Nobody can prove why.', effect: { moneyWeeks: 12, metric: { pnl: 14, compliance: 8 }, standing: 3 } }, failure: { text: 'Compliance asks how you knew. The answer is not one you can give.', effect: { standing: -8, metric: { compliance: 22, pnl: -10, board: -6 } } } },
        ],
      },
      {
        id: 'regulator',
        label: 'Regulator',
        kicker: 'Compliance',
        title: 'The regulator calls',
        body: 'A routine inquiry has turned into a document request. The general counsel wants to know what is in the archive.',
        cooldownDays: 120,
        choices: [
          { id: 'cooperate', label: 'Cooperate fully', hint: 'Give them everything and take the hit.', skills: ['integrity', 'wisdom'], success: { text: 'The inquiry closes with a fine and no finding of intent. Your licence survives.', effect: { moneyWeeks: -12, standing: 2, metric: { compliance: -12, board: 2 } } }, failure: { text: 'The archive has a gap and the inquiry widens.', effect: { moneyWeeks: -18, standing: -5, metric: { compliance: 10 } } } },
          { id: 'lawyer', label: 'Lawyer up and slow it down', hint: 'Buy time and hope the story moves on.', skills: ['manipulation', 'networking'], success: { text: 'The request is narrowed and the story loses oxygen.', effect: { moneyWeeks: -8, metric: { compliance: -4, stress: 4 } } }, failure: { text: 'The delay is noted and the regulator comes back with a wider warrant.', effect: { standing: -7, moneyWeeks: -10, metric: { compliance: 18, board: -5 } } } },
        ],
      },
    ],
    telemetry: (t: NotableTrack) => [
      { label: 'P&L', value: `${num(t.metrics.pnl)}k`, tone: (t.metrics.pnl ?? 0) >= 0 ? 'good' : 'bad' },
      { label: 'Board', value: pct(t.metrics.board), tone: ok(t.metrics.board ?? 0) },
      { label: 'Compliance', value: pct(t.metrics.compliance), tone: (t.metrics.compliance ?? 0) >= 60 ? 'bad' : 'neutral' },
      { label: 'Stress', value: pct(t.metrics.stress), tone: (t.metrics.stress ?? 0) >= 70 ? 'bad' : 'warn' },
    ],
  },
];

export const NOTABLE_CAREERS: Record<NotableCareerId, NotableCareerDef> = Object.fromEntries(
  CAREER_LIST.map((career) => [career.id, career]),
) as Record<NotableCareerId, NotableCareerDef>;

export const NOTABLE_CAREER_LIST: readonly NotableCareerDef[] = CAREER_LIST;

export const CAREER_BY_DOMAIN: Partial<Record<NotableCareerDef['domain'], NotableCareerId>> = Object.fromEntries(
  CAREER_LIST.map((career) => [career.domain, career.id]),
) as Partial<Record<NotableCareerDef['domain'], NotableCareerId>>;

export function notableCareer(id: string): NotableCareerDef | undefined {
  return (NOTABLE_CAREERS as Record<string, NotableCareerDef>)[id];
}

/** The starting metrics for each career. Kept beside the copy so the telemetry and the entry start agree. */
export const STARTING_METRICS: Record<NotableCareerId, Record<string, number>> = {
  footballer: { form: 55, club: 40, wageWeeks: 8 },
  service: { readiness: 70, brass: 45, intel: 30, clearance: 1 },
  politician: { approval: 42, party: 48, military: 55, capital: 24 },
  lawyer: { winRate: 50, judicial: 35, prestige: 30, fatigue: 12, docket: 0 },
  founder: { valuation: 2, burn: 1, runway: 9, equity: 100, users: 10, product: 35, board: 50 },
  studio: { chart: 0, streams: 0, masters: 100, clout: 25, reputation: 50 },
  royalty: { favor: 55, legitimacy: 72, treasury: 80, directRule: 8 },
  syndicate: { heat: 8, dirty: 12, clean: 0, power: 28, immunity: 0 },
  finance: { pnl: 40, board: 30, compliance: 12, stress: 18 },
};
