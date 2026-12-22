/**
 * Legal Argument — the 2004 employment tribunal pool (employment lawyer).
 *
 * Five workplace claims: minimum wage hours, a reasonable adjustment, a protected safety report,
 * holiday pay on a rota and a fixed-term lecturer passed over for a permanent post.
 */
import type { LegalSkin } from './skins';

export const TRIBUNAL_2004: Omit<LegalSkin, 'palette'> = {
  id: 'tribunal_2000s',
  venue: 'EMPLOYMENT TRIBUNAL · LONDON CENTRAL · 2004',
  jobId: 'solicitor',
  jobLabel: 'Employment lawyer',
  paletteKey: '2000s',
  hint: 'Read the tribunal claim, pick the rule that decides it and the proof that shows it, then submit before time runs out.',
  lawLabel: 'POINT OF LAW',
  proofLabel: 'EVIDENCE',
  submitLabel: 'SUBMIT ARGUMENT',
  attributes: ['analytical', 'publicSpeaking', 'languageAptitude'],
  challenges: [
    {
      id: 'minimum_wage_hours',
      issue: 'CLAIM',
      challenge:
        'A cook at a nursery works from 7am to 4pm each day for £180 a week. The manager says the kitchen closes for an hour at lunch, so she is paid for 37 hours, not 42.',
      laws: [
        { title: 'Minimum wage — pay for every hour actually worked', detail: 'The hourly rate must reach the minimum for every hour she worked, including time she had to stay on the premises.', correct: true },
        { title: 'Tips — a share of the tip jar may count towards pay', detail: 'Tips left by parents count towards the hourly rate for the kitchen staff.' },
        { title: 'Weekly wage — a salary buys all the hours needed', detail: 'A fixed weekly wage covers whatever hours the nursery asks her to work.' },
        { title: 'Trainee rate — new starters have no minimum rate', detail: 'Anyone in the first two years of a job is exempt from the minimum wage.' },
      ],
      evidence: [
        { title: 'Clock-in cards and payslips', detail: 'Show she clocked in for 42 hours a week and was paid £180 each week.', correct: true },
        { title: "Nursery's snack menu", detail: 'Lists what the children eat each day; it has no hours or pay.' },
        { title: "Manager's shopping list", detail: 'A note of kitchen orders, with no record of her hours.' },
        { title: "Parents' thank-you card", detail: 'Thanks the staff at Christmas, with no mention of hours or pay.' },
      ],
      why: 'The minimum hourly rate must be met for every hour worked, and the clock cards show 42 hours paid at far less.',
    },
    {
      id: 'reasonable_adjustment',
      issue: 'CLAIM',
      challenge:
        'A warehouse picker with a back injury asks for a change to light parcels only. The firm dismisses him as unable to do the job without answering the request.',
      laws: [
        { title: 'Disability discrimination — the employer must consider reasonable changes', detail: 'An employer must make reasonable changes, like lighter lifting, for a worker whose disability makes the job harder.', correct: true },
        { title: 'Health and safety — any worker with a bad back may be dismissed', detail: 'A firm may dismiss any worker with a back injury at once, to cut the risk of a claim.' },
        { title: 'Sickness — a medical certificate means the firm need do nothing more', detail: 'Once a worker has a sick note, the firm has no further duty to change the job.' },
        { title: 'Ill-health retirement — the worker must retire early', detail: 'A worker with a long-term injury must retire on health grounds.' },
      ],
      evidence: [
        { title: "Occupational health note and doctor's letter", detail: 'Advises lifting no more than 5kg and says lighter parcels would let him do the full shift.', correct: true },
        { title: 'Warehouse bay plan', detail: 'Shows where the shelves stood; it has no note of his limits or duties.' },
        { title: "Picker's timetable", detail: 'Lists his breaks, but not the lifting limits or the request.' },
        { title: 'Parcel scanner instructions', detail: 'Tells staff how to scan a label, with no health advice.' },
      ],
      why: 'The firm had to consider reasonable changes before dismissing him. The doctors’ note shows lighter parcels would have let him carry on.',
    },
    {
      id: 'protected_report',
      issue: 'CLAIM',
      challenge:
        'A care-home cook emails her manager that fire doors are propped open. Two days later she is moved to nights and then dismissed. The trust says it can move staff as it likes.',
      laws: [
        { title: 'Protected disclosure — reporting a genuine danger is protected', detail: 'Dismissing a worker for raising a real safety risk in good faith is unlawful.', correct: true },
        { title: 'Loyalty — a worker who reports the employer loses the job', detail: 'A worker who reports a safety risk against the firm loses its trust and may be dismissed.' },
        { title: 'Grievance — only a written complaint signed by two staff is protected', detail: 'A report signed by two colleagues is the only route to legal protection.' },
        { title: 'Public interest — only reports made after leaving are protected', detail: 'A worker must have left the job before the report is protected.' },
      ],
      evidence: [
        { title: 'Email report and shift rota', detail: 'The email reports fire doors propped open; the rota shows her move to nights two days later.', correct: true },
        { title: 'Fire drill record', detail: 'Shows the last drill was held; it says nothing about the doors or the report.' },
        { title: 'Kitchen fridge temperature log', detail: 'Records fridge checks, which are not mentioned in the report.' },
        { title: "Trust's newsletter", detail: 'Announces a new chief executive; it has no mention of her report.' },
      ],
      why: 'Raising a genuine fire-safety risk is a protected disclosure. The email and rota show she was moved and then dismissed for making the report.',
    },
    {
      id: 'holiday_pay_rota',
      issue: 'CLAIM',
      challenge:
        'A shop assistant works 30 days a year on a zero-hours rota. Her manager says she gets no paid leave because agency cover is cheaper.',
      laws: [
        { title: 'Holiday pay — every worker gets paid leave, even on a rota', detail: 'Part-time and rota workers must be paid for statutory holiday, worked out from their average hours.', correct: true },
        { title: 'Zero hours — no guaranteed hours means no holiday rights', detail: 'A worker with no guaranteed hours has no right to paid holiday.' },
        { title: 'Bank holidays — only days the shop is shut count as leave', detail: 'Only bank holidays on which the shop closes count towards paid leave.' },
        { title: 'Agency cover — paid leave may be swapped for a bonus', detail: 'A manager may swap paid leave for a cash bonus without the worker’s agreement.' },
      ],
      evidence: [
        { title: 'Rota and payslips for the last year', detail: 'The rota shows 30 days worked a year; the payslips show no holiday pay in any week.', correct: true },
        { title: "Shop's sale posters", detail: 'Advertises the January sale, with no hours or pay.' },
        { title: "Shop's till roll", detail: 'Totals each day’s takings, not her days worked or her pay.' },
        { title: 'Retail union leaflet', detail: 'Explains joining a union; it has no record of her work.' },
      ],
      why: 'Workers on a rota still earn paid holiday, and the rota and payslips show a full year’s work with no holiday pay.',
    },
    {
      id: 'fixed_term_post',
      issue: 'CLAIM',
      challenge:
        'A college lecturer has taught on one-year contracts for four years. When a permanent post opens in her subject, the college hires an outsider without telling her.',
      laws: [
        { title: 'Fixed-term staff — the same chance at permanent posts', detail: 'A fixed-term worker must get the same chance to apply for permanent jobs as other staff.', correct: true },
        { title: 'Rolling contracts — one-year contracts never build a right', detail: 'A chain of one-year contracts can continue for ever and never gives a right to a permanent post.' },
        { title: 'Outside hire — a college may always hire outside without advertising', detail: 'A college may fill any permanent post with an outsider and need not tell its fixed-term staff.' },
        { title: 'Probation — four yearly contracts are still a trial', detail: 'Each yearly contract restarts her probation and gives no permanent expectation.' },
      ],
      evidence: [
        { title: 'Four yearly contracts and the job advert', detail: 'The contracts cover the same subject and hours; the advert was placed externally only.', correct: true },
        { title: 'College prospectus', detail: 'Describes courses for students, with nothing on staff posts.' },
        { title: 'Lecture room timetable', detail: 'Shows her classes, but not her contract type or the hiring round.' },
        { title: 'Student union survey', detail: 'Rates the course; it has no record of the permanent vacancy.' },
      ],
      why: 'Fixed-term staff must get the same chance at permanent posts. The four contracts and the advert show the post was filled without telling her.',
    },
  ],
};
