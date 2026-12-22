/**
 * Legal Argument — the 2023 data practice pool (data lawyer).
 *
 * Five modern complaints: a neighbour's doorbell camera, a gig cyclist's status, a computer loan
 * refusal, a fitness-app leak and a pre-ticked online subscription box.
 */
import type { LegalSkin } from './skins';

export const DATA_PRACTICE_2023: Omit<LegalSkin, 'palette'> = {
  id: 'digital_2020s',
  venue: 'COUNTY COURT · DATA AND TECHNOLOGY LIST · 2023',
  jobId: 'solicitor',
  jobLabel: 'Data lawyer',
  paletteKey: '2020s',
  hint: 'Read the complaint, choose the rule that applies and the record that proves it, then submit before the clock runs out.',
  lawLabel: 'POINT OF LAW',
  proofLabel: 'EVIDENCE',
  submitLabel: 'SUBMIT ARGUMENT',
  attributes: ['analytical', 'publicSpeaking', 'languageAptitude'],
  challenges: [
    {
      id: 'doorbell_camera',
      issue: 'COMPLAINT',
      challenge:
        "A neighbour's smart doorbell films the pavement outside Mr Okafor's house and records his visitors' voices. The neighbour says it only points at his own path.",
      laws: [
        { title: 'Personal data — doorbell footage of neighbours is personal data', detail: 'Images and voices of people outside the home are personal data, so the filming must be reasonable and limited.', correct: true },
        { title: 'Home cameras — filming from a private house is always exempt', detail: 'Any camera on a private house is exempt from data rules, wherever it points.' },
        { title: 'Privacy — only pictures of children are protected', detail: 'Only images of children count as private information; adults on the pavement have no claim.' },
        { title: 'Property — the pavement belongs to the neighbour', detail: 'The pavement outside the house belongs to the neighbour, so his camera is lawful.' },
      ],
      evidence: [
        { title: 'Doorbell angle test and footage list', detail: "Shows the camera aimed across the neighbour's path and 83 clips of Mr Okafor coming and going.", correct: true },
        { title: "Neighbour's purchase receipt", detail: 'Shows the price and date of the camera, not where it points.' },
        { title: 'Pavement repair bill', detail: 'A council bill for resurfacing, with no mention of filming.' },
        { title: 'Street lighting plan', detail: 'Marks the lamps on the road; it has no camera or footage details.' },
      ],
      why: "Footage of a neighbour's home and visitors is personal data. The angle test and clip list show it covers the pavement and his door, not just the owner's path.",
    },
    {
      id: 'gig_worker_status',
      issue: 'CLAIM',
      challenge:
        "A delivery cyclist works 50 hours a week for an app. The company calls him 'self-employed', controls his routes and app log-in times and pays a fixed rate per drop.",
      laws: [
        { title: 'Worker status — control and fixed pay point to a worker', detail: "If a company controls how, when and where he works, the label 'self-employed' does not decide his rights.", correct: true },
        { title: 'Self-employment — a contract label decides the matter', detail: 'A written label of self-employment is final and cannot be questioned in a claim.' },
        { title: 'Per-task pay — paying per drop removes holiday and minimum pay', detail: 'Paying per task removes any right to holiday pay or a minimum hourly rate.' },
        { title: 'Booking app — an app can never be a worker’s employer', detail: 'A booking app is only a noticeboard and can never be a worker’s employer.' },
      ],
      evidence: [
        { title: 'App terms, route records and log-in times', detail: 'The app sets every route and time slot, logs him in 50 hours a week and fixes the rate per drop.', correct: true },
        { title: 'Bicycle repair receipt', detail: 'Shows he bought new tyres; it says nothing about how the app controls his work.' },
        { title: 'Customer ratings page', detail: 'Five-star reviews from customers, with no record of routes or hours.' },
        { title: 'Local cycling club petition', detail: 'A petition for a cycle lane, with no mention of the app.' },
      ],
      why: "Control of routes and hours plus fixed pay make him a worker, whatever the app calls him. The app records prove that control.",
    },
    {
      id: 'computer_loan_refusal',
      issue: 'CLAIM',
      challenge:
        "A bank's computer refuses a small business loan and sends a standard letter saying 'your application scored too low'. Nobody at the bank will explain the score or check it.",
      laws: [
        { title: 'Automated decisions — a person must review a computer refusal', detail: 'Where a decision based only on a computer score seriously affects someone, they may ask for a human review and an explanation.', correct: true },
        { title: 'Banking secrecy — a lender never has to explain a refusal', detail: 'A lender never has to give any reason for refusing a loan or a credit application.' },
        { title: 'Credit scoring — a computer score is final', detail: 'A computer credit score is final and a human review is never allowed.' },
        { title: 'Contract — a bank may refuse anyone without a reason', detail: 'A bank can refuse any loan without giving a reason or keeping records.' },
      ],
      evidence: [
        { title: 'Standard refusal letter and loan application', detail: "The letter cites only 'the score'; the application shows no human looked at the figures.", correct: true },
        { title: "Bank's glossy brochure", detail: 'Advertises low rates; it has no record of this application.' },
        { title: 'High street branch opening hours', detail: 'Lists branch times, not the decision on the loan.' },
        { title: "Owner's coffee shop lease", detail: 'Shows the rent he pays, not how the bank reached its decision.' },
      ],
      why: 'A decision based only on a computer score needs a human review. The letter and application show nobody checked the figures.',
    },
    {
      id: 'fitness_app_leak',
      issue: 'CLAIM',
      challenge:
        "A fitness app leaks users' home addresses and heart-rate records when any account is reset. The company says users agreed to 'share data with partners'.",
      laws: [
        { title: 'Data security — a company must keep personal data safe', detail: "A company must use proper security to protect personal data, and a general consent line does not excuse a leak.", correct: true },
        { title: 'Consent — a general partners clause allows any use of data', detail: "A broad 'share with partners' clause lets a firm use personal data for anything, including a leak." },
        { title: 'Anonymity — a heart-rate record is not personal data', detail: 'Heart-rate records are never personal data because they are only numbers.' },
        { title: 'Terms — signing up waives any claim for a data leak', detail: 'A user who signs the terms cannot complain when their data leaks.' },
      ],
      evidence: [
        { title: 'Security test report and the sign-up terms', detail: "The report shows any reset exposed addresses and heart rates; the terms mention 'partners' but no sharing and no security.", correct: true },
        { title: "App's app-store reviews", detail: 'Users complain about the subscription price, not the leak.' },
        { title: "Fitness app's marketing video", detail: 'Shows runners using the app; it says nothing about security.' },
        { title: 'Server room rental invoice', detail: 'The monthly rent for the servers, with no test or terms.' },
      ],
      why: "The app had to keep personal data safe, and a vague 'partners' line does not excuse a leak. The security report shows the flaw.",
    },
    {
      id: 'pre_ticked_subscription',
      issue: 'DISPUTE',
      challenge:
        "A student buys a laptop online. The checkout box is already ticked with 'I agree to pay £10 a month for antivirus for 3 years'. She says she never saw the box and wants the plan cancelled.",
      laws: [
        { title: 'Online terms — a pre-ticked box is not a clear agreement', detail: 'A term is not binding unless the buyer clearly agreed to it; a box ticked in advance is not a clear agreement.', correct: true },
        { title: 'Pre-ticked boxes — a box ticked in advance binds the buyer', detail: 'A pre-ticked box is a valid agreement because the site put it there.' },
        { title: 'Online buyers — no right to cancel a subscription', detail: 'An online buyer has no cancellation rights once the order is sent.' },
        { title: 'First payment — paying one month binds the whole term', detail: 'Paying one monthly instalment makes the entire three-year term binding.' },
      ],
      evidence: [
        { title: 'Screenshot of the checkout page', detail: 'Shows the antivirus box already ticked under small grey print, with no separate click needed.', correct: true },
        { title: "Laptop's delivery label", detail: 'The address and delivery date, with no checkout page or terms.' },
        { title: "Student's bank statement", detail: 'Shows the first £10 left her account, not how she agreed to pay.' },
        { title: 'Antivirus box lid', detail: 'The product box, with no checkout page or click on record.' },
      ],
      why: 'A pre-ticked box is not a clear agreement to a three-year charge. The checkout screenshot shows she could not clearly see or untick it.',
    },
  ],
};
