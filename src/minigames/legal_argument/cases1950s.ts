/**
 * Legal Argument — the 1954 magistrates' court pool (duty solicitor).
 *
 * Five short cases from a post-war London petty sessions list. Each needs a point of law and a
 * piece of proof; the decoys are plausible rules from the same court list that do not bite here.
 */
import type { LegalSkin } from './skins';

export const MAGISTRATES_1954: Omit<LegalSkin, 'palette'> = {
  id: 'magistrates_1950s',
  venue: "MAGISTRATES' COURT · LONDON · 1954",
  jobId: 'solicitor',
  jobLabel: 'Duty solicitor',
  paletteKey: '1950s',
  hint: 'Read the case, pick the one rule and one piece of proof that settle it, then submit before the court clock runs out.',
  lawLabel: 'POINT OF LAW',
  proofLabel: 'EVIDENCE',
  submitLabel: 'SUBMIT ARGUMENT',
  attributes: ['analytical', 'publicSpeaking', 'languageAptitude'],
  challenges: [
    {
      id: 'short_measure',
      issue: 'CHARGE',
      challenge:
        'A milk roundsman is charged with selling short measure. The inspector bought a pint at the depot gate and found it a fifth short.',
      laws: [
        { title: 'Short measure — intent is irrelevant', detail: 'Selling a short pint is an offence even when the mistake was honest.', correct: true },
        { title: 'Theft — dishonesty must be proved', detail: 'Taking property dishonestly requires proof that the seller meant to gain.' },
        { title: 'False labelling — the printed label must mislead', detail: 'This offence concerns the writing on the bottle, not the amount poured.' },
        { title: 'Faulty scales — only a broken machine counts', detail: 'It is only an offence if the weighing machine in the shop is faulty.' },
      ],
      evidence: [
        { title: "Inspector's signed test record", detail: 'Two sealed pints, measured at once and signed by the inspector and a witness.', correct: true },
        { title: "Roundsman's wage book", detail: 'Shows his weekly pay and deductions, nothing about the milk.' },
        { title: "Dairy's price list", detail: 'Lists the depot price per pint; it does not show what was poured.' },
        { title: "Driver's character note", detail: 'Says the roundsman is honest and well liked on the street.' },
      ],
      why: "A short pint is an offence whatever the seller intended, and the inspector's signed record proves the amount.",
    },
    {
      id: 'after_hours',
      issue: 'SUMMONS',
      challenge:
        'A publican is summonsed for selling ale after closing time. The constable says he bought a pint at twenty past ten, and the clock over the bar said ten.',
      laws: [
        { title: 'Licensing hours — selling after time is an offence', detail: 'Serving alcohol outside the permitted hours is an offence, even to a regular.', correct: true },
        { title: 'Clock error — the landlord may rely on the bar clock', detail: 'A slow or fast clock is a defence if the landlord honestly believed the time.' },
        { title: 'Police entry — a constable may not buy a drink', detail: 'A test purchase of ale by a constable is unlawful and needs no answer.' },
        { title: 'Short measure — only the size of the pint matters', detail: 'This court only considers whether the pint was short, not the hour it was sold.' },
      ],
      evidence: [
        { title: "Constable's checked pocket watch", detail: 'He set his watch by the Post Office clock before entering and checked it at the bar.', correct: true },
        { title: "Bar clock's repair receipt", detail: 'Shows the clock ran slow, which explains the reading but not the sale.' },
        { title: "Publican's takings sheet", detail: "A busy night's total, but no entry with a time against it." },
        { title: "Regular's beer mat", detail: 'A torn mat from the pub, with no date or hour written on it.' },
      ],
      why: "Selling after the permitted hour is the offence. The constable's checked watch fixes the time, so the slow bar clock does not help.",
    },
    {
      id: 'bare_attempt',
      issue: 'CHARGE',
      challenge:
        'A lad is charged with attempted theft from the bus depot. The night watchman saw him loiter by the cycle shed, empty-handed, then walk home.',
      laws: [
        { title: 'Attempt — needs a step beyond mere preparation', detail: 'An attempt requires an act that shows the plan has started, not simply waiting nearby.', correct: true },
        { title: 'Loitering — waiting near a depot at night is enough', detail: 'Being found near a depot after dark is itself an attempt to steal.' },
        { title: 'Conspiracy — talking about a theft becomes the offence', detail: 'Planning alone, even with another person, is an attempt without any act.' },
        { title: 'Trespass — being on depot ground is the offence', detail: 'Standing on the public side of the yard gate is an attempt to enter.' },
      ],
      evidence: [
        { title: "Watchman's statement on the loiterer", detail: 'He stood by the yard gate for ten minutes, empty-handed, then walked away home.', correct: true },
        { title: 'Depot key register', detail: 'Records who took which keys; no key is missing.' },
        { title: "Bus driver's rota", detail: 'Also records which driver took which shift.' },
        { title: "Cycle shed's new padlock", detail: 'Bought after thefts the previous month; no lock was cut.' },
      ],
      why: "Attempt needs a step beyond mere preparation. The watchman's statement shows only waiting, so the charge cannot stand.",
    },
    {
      id: 'wireless_licence',
      issue: 'SUMMONS',
      challenge:
        'A landlady is summonsed for keeping an unlicensed wireless set in her front room. She says the set belongs to a lodger and she never listens to it.',
      laws: [
        { title: 'Wireless licence — the occupier needs one for any set kept there', detail: 'A licence is needed for a set kept on the premises, whoever owns it and whoever listens.', correct: true },
        { title: 'Licensing hours — only drink sold after time', detail: 'This court list only covers public houses, not radio sets in a front room.' },
        { title: 'Nuisance — loud wireless sets only', detail: 'The offence only concerns unreasonable noise that disturbs the neighbours.' },
        { title: 'Signal theft — only listening without permission is an offence', detail: 'Keeping the set is lawful; an offence begins only if the owner switches it on.' },
      ],
      evidence: [
        { title: 'Licence register for the address', detail: 'No licence is recorded for the house, and the postman confirms none was taken out.', correct: true },
        { title: "Lodger's rent book", detail: 'Shows the lodger pays board, but nothing about his wireless set.' },
        { title: "Wireless dealer's receipt", detail: "Made out to the lodger's name, which does not put the set outside the licence rule." },
        { title: "Neighbour's complaint note", detail: 'Says the set is never loud; it does not mention a licence.' },
      ],
      why: 'The occupier needs a licence for any set kept on the premises. The licence register shows none, whoever owns the set.',
    },
    {
      id: 'stall_obstruction',
      issue: 'CHARGE',
      challenge:
        'A market trader is charged with obstructing the pavement. He left three crates of apples outside his stall for twenty minutes during the Saturday rush.',
      laws: [
        { title: 'Pavement obstruction — the walkway must not be blocked', detail: 'Leaving goods on the pavement so that people are obstructed is an offence.', correct: true },
        { title: 'Street trading — any sale in the street needs a licence', detail: 'He trades from his licensed stall; the question is what sits outside it.' },
        { title: 'Litter — discarded goods left on the street', detail: 'Litter means rubbish left behind, not crates of fruit set out for trade.' },
        { title: 'Public danger — only an injury to a passer-by counts', detail: 'Obstruction is lawful unless someone actually trips over the goods.' },
      ],
      evidence: [
        { title: "Surveyor's sketch of the walkway", detail: 'Shows only one metre of the two-metre walkway left clear beside the crates.', correct: true },
        { title: "Stallholder's trading licence", detail: 'Proves the stall is licensed, but says nothing about the pavement.' },
        { title: "Apple merchant's invoice", detail: 'Shows the price of the fruit; it says nothing about where it stood.' },
        { title: "Market inspector's rota", detail: 'Shows who was on duty, not what the pavement looked like.' },
      ],
      why: "The offence is blocking the pavement, and the surveyor's sketch shows the crates took half the walkway.",
    },
  ],
};
