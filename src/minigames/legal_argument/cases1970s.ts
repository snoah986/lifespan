/**
 * Legal Argument — the 1976 legal aid office pool (duty solicitor).
 *
 * Five plain-English cases from a high-street legal aid practice: dismissal, a leaking roof, a
 * mail-order credit form, an unguarded press and an equal pay claim.
 */
import type { LegalSkin } from './skins';

export const LEGAL_AID_1976: Omit<LegalSkin, 'palette'> = {
  id: 'legal_aid_1970s',
  venue: 'LEGAL AID OFFICE · HIGH STREET · 1976',
  jobId: 'solicitor',
  jobLabel: 'Legal aid solicitor',
  paletteKey: '1970s',
  hint: "Read the client's trouble, choose the rule that governs it and the proof that supports it, then submit before time is up.",
  lawLabel: 'POINT OF LAW',
  proofLabel: 'EVIDENCE',
  submitLabel: 'SUBMIT ARGUMENT',
  attributes: ['analytical', 'publicSpeaking', 'languageAptitude'],
  challenges: [
    {
      id: 'unfair_dismissal',
      issue: 'CLAIM',
      challenge:
        'A clerk is sacked from a mail-order firm after a month. Her manager gave no reason and no chance to put her case. Her weekly pay was £28.',
      laws: [
        { title: 'Unfair dismissal — a reason and a fair hearing', detail: 'An employer must give a reason for a dismissal and let the worker answer it.', correct: true },
        { title: 'Redundancy — the job itself must disappear', detail: 'There is no shortage of work here; the manager simply wanted her gone.' },
        { title: 'Constructive dismissal — she must resign first', detail: 'This covers workers who leave over a breach, not a sacking already carried out.' },
        { title: 'Union recognition — only branch members may claim', detail: 'The right to a fair dismissal belongs to the worker, not only to union members.' },
      ],
      evidence: [
        { title: 'Notice of dismissal in writing', detail: 'One line, no reason given, handed over after the shift on Friday.', correct: true },
        { title: "Firm's sales ledger", detail: 'Shows a good month of orders; it says nothing about why she was sacked.' },
        { title: "Payroll clerk's note on pay", detail: 'Records her weekly pay; it does not give any reason for the sacking.' },
        { title: "Works notice board on hours", detail: 'Lists shift times, with no mention of her dismissal.' },
      ],
      why: 'The employer must give a reason and a hearing. The one-line notice shows that neither was given.',
    },
    {
      id: 'unfit_house',
      issue: 'CLAIM',
      challenge:
        "A tenant withholds rent because the roof leaks and the ceiling in her son's room has partly fallen in. The landlord demands the rent and serves a notice to evict her.",
      laws: [
        { title: 'Repairing duty — the landlord must keep the house in repair', detail: 'He must fix the structure, and he cannot evict for rent withheld over a repair he failed to do.', correct: true },
        { title: 'Rent arrears — unpaid rent always ends the tenancy', detail: 'Any arrears give the landlord an automatic right to evict, whatever the reason.' },
        { title: 'Rent control — the rent officer sets every rent', detail: 'The rent officer fixes the amount payable, not whether the roof must be repaired.' },
        { title: 'Nuisance — only neighbours may complain about damp', detail: 'Nuisance concerns interference from outside, not a landlord keeping his own roof sound.' },
      ],
      evidence: [
        { title: "Housing officer's inspection report", detail: "Records the gap in the roof tiles and the fallen ceiling in the boy's room.", correct: true },
        { title: "Tenant's rent book", detail: 'Shows the rent was paid until the leak; it has no note on the state of the roof.' },
        { title: "Plumber's bill for a blocked sink", detail: 'Repairs a sink the tenant broke herself, nothing to do with the roof.' },
        { title: "Landlord's rent demand letter", detail: 'Demands the money; it says no word about the leaking roof.' },
      ],
      why: "The landlord's repair duty comes before his claim for rent, and the inspection report proves the roof was left broken.",
    },
    {
      id: 'catalogue_credit',
      issue: 'CLAIM',
      challenge:
        'A welder signed a mail-order form for a full set of spanners priced at £64 on credit. The form never stated the cash price or the total charge for credit.',
      laws: [
        { title: 'Consumer credit — the cash price and total charge must be in writing', detail: 'A credit agreement that leaves out the cash price or the total charge cannot be enforced against the buyer.', correct: true },
        { title: 'Sale of goods — only faulty goods may be returned', detail: 'This is about the credit terms on the form, not whether the spanners work.' },
        { title: 'Hire purchase — the shop always owns the goods', detail: 'Marks who owns the goods until the last payment, not what the form had to state.' },
        { title: 'Unsolicited goods — anything sent unasked may be kept', detail: 'He ordered the spanners, so this concerns the form, not a surprise parcel.' },
      ],
      evidence: [
        { title: 'Signed order form with no total charge', detail: 'The form shows the weekly payments but leaves both the cash price and total charge blank.', correct: true },
        { title: "Spanner maker's price list", detail: 'Trade prices for the tools; it is not the form the welder signed.' },
        { title: "Welder's pay slips", detail: 'Show he could afford the instalments, not what the form said.' },
        { title: "Agent's sales manual", detail: 'Tells agents how to collect orders, with no rule on what must be printed.' },
      ],
      why: 'The law requires the cash price and the total charge in writing. The signed form shows both missing.',
    },
    {
      id: 'factory_guard',
      issue: 'CLAIM',
      challenge:
        "A press operator loses two fingers at work. The machine's guard had been removed for six weeks and the supervisor knew it. The employer says the worker was careless.",
      laws: [
        { title: 'Safe working — an employer must guard dangerous machinery', detail: 'The factory must fence dangerous parts and keep the guard in place; a careless worker does not erase that duty.', correct: true },
        { title: 'Accident at work — only the factory inspector may act', detail: 'The inspector enforces the safety law; an injured worker can bring his own claim for damages.' },
        { title: 'Contributory fault — any careless act bars the claim', detail: 'A careless slip by the operator wipes out the employer’s duty to guard the press.' },
        { title: 'Shut-down — an unsafe machine must be closed by its owner', detail: 'A power to close the plant is not an answer to a claim for the injury.' },
      ],
      evidence: [
        { title: 'Maintenance log with missing guard entries', detail: 'Shows the guard was removed six weeks ago and signed off as not refitted.', correct: true },
        { title: "Operator's training certificate", detail: 'Shows he was trained on the press, not that the machine was guarded.' },
        { title: 'First-aid box inventory', detail: 'Lists bandages and splints; it says nothing about the guard.' },
        { title: 'Union meeting minutes on pay', detail: 'Records a pay claim; the guard is not discussed.' },
      ],
      why: 'The employer must guard the press. The maintenance log proves the guard was removed and left off for six weeks.',
    },
    {
      id: 'equal_pay',
      issue: 'CLAIM',
      challenge:
        "A woman on a factory paint line is paid £1.10 an hour. A man doing the same work on the same line is paid £1.45. The firm says the rate is 'the foreman's business'.",
      laws: [
        { title: 'Equal pay — same work means the same rate', detail: 'A woman and a man on the same or equivalent work must get the same pay and terms.', correct: true },
        { title: 'Minimum wage — only the lowest legal rate can be claimed', detail: 'Fixes a floor for every worker; it says nothing about one worker being paid less than another.' },
        { title: 'Custom and practice — the foreman sets the lawful rate', detail: 'A pay rate set by a foreman counts as lawful custom and needs no comparison.' },
        { title: 'Separate rates — men and women on the same task may be paid differently', detail: 'An employer may pay men and women different rates for the same line work.' },
      ],
      evidence: [
        { title: 'Payroll sheets for the paint line', detail: 'Show the same grade and same job, with £1.10 for her and £1.45 for him.', correct: true },
        { title: "Foreman's notebook on overtime", detail: 'Records who worked late; it says nothing about the hourly rate.' },
        { title: "Paint suppliers' invoice", detail: 'Prices of paint and thinners, with no pay details.' },
        { title: 'Works canteen menu', detail: 'Shows the price of a dinner, not the wages of the line.' },
      ],
      why: 'Equal work must get equal pay. The payroll sheets show the same job paid at two rates, which the law does not allow.',
    },
  ],
};
