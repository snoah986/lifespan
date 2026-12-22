/**
 * Help glossary (B-S-03): every term the interface uses, in plain words. Searchable and pure so it is testable.
 */
export interface GlossaryTerm {
  term: string;
  group: 'You' | 'People' | 'Work and money' | 'Health' | 'Fame and crime' | 'World';
  text: string;
}

export const GLOSSARY: readonly GlossaryTerm[] = [
  { term: 'Health', group: 'Health', text: 'How well your body is holding up. Words like "run down" or "in good health" stand in for a number.' },
  { term: 'Mood', group: 'You', text: 'How happy you feel day to day. It moves with choices, people and money.' },
  { term: 'Stress', group: 'Health', text: 'How wound tight you are. A little is useful; a lot wears health and judgement down.' },
  { term: 'Paranoia', group: 'Health', text: 'How much watchfulness follows you around. Heat, open cases and overwork push it up.' },
  { term: 'Addiction', group: 'Health', text: 'How firmly a habit has taken hold. It grows with use and eases with help.' },
  { term: 'Fitness', group: 'Health', text: 'How ready your body is for sport and hard work. Built by training and play.' },
  { term: 'Attributes', group: 'You', text: 'The visible parts of your character: smarts, looks, charm, humour, ambition, empathy and fitness.' },
  { term: 'Reputation', group: 'Fame and crime', text: 'What people expect from you, built from things you have done that stuck.' },
  { term: 'Wishes', group: 'You', text: 'What you hope to reach next, written as a wish rather than a score bar.' },
  { term: 'Opinion', group: 'People', text: 'What one person thinks of you, from hostile through neutral to devoted.' },
  { term: 'Grudge', group: 'People', text: 'A grievance someone is keeping against you. Big grudges can turn into rivals.' },
  { term: 'Nemesis', group: 'People', text: 'Someone who has made beating you part of their story.' },
  { term: 'Inner circle', group: 'People', text: 'The people who have been with you longest. Loyalty is what they will do for you.' },
  { term: 'Snitch risk', group: 'Fame and crime', text: 'How likely someone is to talk to the police if they are asked.' },
  { term: 'Estate', group: 'Work and money', text: 'Everything you own added together: cash, home, businesses and possessions, minus debts.' },
  { term: 'Leverage', group: 'Fame and crime', text: 'Secrets and favours you can call in. Spending it can make a police problem smaller.' },
  { term: 'Stash', group: 'Fame and crime', text: 'Cash kept out of the bank and out of the estate. It can be lost to a search.' },
  { term: 'Laundering', group: 'Fame and crime', text: 'Turning dirty cash into money that looks clean, for a fee and a trail.' },
  { term: 'Scrutiny', group: 'Fame and crime', text: 'How closely the tax office is watching your money. High scrutiny invites an audit.' },
  { term: 'Exile', group: 'Fame and crime', text: 'A one-way move abroad that puts distance between you and a record at home.' },
  { term: 'Heat', group: 'Fame and crime', text: 'How much the police are watching you. It rises with crime and falls with time and distance.' },
  { term: 'Clout', group: 'Fame and crime', text: 'Presence and pull bought by style, status and the room you walk into.' },
  { term: 'Fame', group: 'Fame and crime', text: 'How widely you are known, and how much people love or hate what they know.' },
  { term: 'Form', group: 'Work and money', text: 'How well you are playing or performing lately.' },
  { term: 'Scouts', group: 'Work and money', text: 'People from clubs and academies watching for talent.' },
  { term: 'Wages', group: 'Work and money', text: 'Money paid for work, shown with whether it is a week or a year.' },
  { term: 'Apprenticeship', group: 'Work and money', text: 'Earn while you learn a trade, with a qualification at the end.' },
  { term: 'Mortgage', group: 'Work and money', text: 'A loan taken to buy a home, paid back over many years.' },
  { term: 'Tax band', group: 'Work and money', text: 'The share of income taken in tax, set by the era and the country.' },
  { term: 'Turning point', group: 'You', text: 'A card or event that changes the direction of a life.' },
  { term: 'Moment', group: 'You', text: 'A smaller event that still leaves a mark on the story.' },
  { term: 'Wildcard', group: 'You', text: 'A shock that does not come twice, often catching an adult off guard.' },
  { term: 'Public life', group: 'Fame and crime', text: 'The fame screen: press, deals, beefs, nights out and the story you sell.' },
  { term: 'Put forward', group: 'Work and money', text: 'Someone you know gave your name for a job. It waits on the Job market page for a few weeks.' },
  { term: 'Welfare', group: 'World', text: 'State support for people with little or no income, set by the era and country.' },
  { term: 'Food bank', group: 'World', text: 'A place giving free groceries to people who cannot cover the basics.' },
  { term: 'Rent', group: 'Work and money', text: 'Weekly or monthly payment for living in a home you do not own.' },
  { term: 'Ironman', group: 'World', text: 'A life that saves after every move and cannot be reloaded into a different outcome.' },
];

export function searchGlossary(query: string): GlossaryTerm[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...GLOSSARY];
  return GLOSSARY.filter((e) => e.term.toLowerCase().includes(q) || e.text.toLowerCase().includes(q) || e.group.toLowerCase().includes(q));
}
