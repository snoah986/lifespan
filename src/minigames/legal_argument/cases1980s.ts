/**
 * Legal Argument — the 1987 commercial chambers pool (commercial counsel).
 *
 * Five commercial disputes: an insider trade, a penalty clause, a partnership debt, a stopped
 * cheque and a restraint of trade.
 */
import type { LegalSkin } from './skins';

export const COMMERCIAL_1987: Omit<LegalSkin, 'palette'> = {
  id: 'commercial_1980s',
  venue: 'COMMERCIAL CHAMBERS · LINCOLN’S INN · 1987',
  jobId: 'barrister',
  jobLabel: 'Commercial counsel',
  paletteKey: '1980s',
  hint: 'Read the commercial dispute, match it to the right rule and the right document, then submit before the clock runs out.',
  lawLabel: 'POINT OF LAW',
  proofLabel: 'EVIDENCE',
  submitLabel: 'SUBMIT ARGUMENT',
  attributes: ['analytical', 'publicSpeaking', 'memory'],
  challenges: [
    {
      id: 'insider_trade',
      issue: 'CLAIM',
      challenge:
        'A broker buys shares in Hartley Tooling two days before a takeover is announced. He learned of the bid at a lunch with a director of the bidding company.',
      laws: [
        { title: 'Insider dealing — trading on confidential price-sensitive news', detail: 'It is an offence to deal in shares while holding news not yet made public that would affect the price.', correct: true },
        { title: 'Market rigging — only false trades move a price', detail: 'Covers false or artificial trading, not a real purchase made on a secret tip.' },
        { title: 'Company fraud — only a director can offend', detail: 'Only a director of the company can commit the offence; a broker who trades on a tip cannot.' },
        { title: 'Takeover code — bids must stay secret for a year', detail: 'Sets rules for bidders, not for a broker who trades on a tip.' },
      ],
      evidence: [
        { title: 'Lunch diary and share ticket', detail: 'The lunch date with the director is in the diary; the share ticket is dated the next morning.', correct: true },
        { title: "Hartley's annual report", detail: 'Public accounts from last year, already in every library.' },
        { title: 'Stock exchange floor plan', detail: 'Shows where the brokers stand, not who bought what or when.' },
        { title: "Broker's golf club membership", detail: 'Shows he is a member; it gives no date, tip or trade.' },
      ],
      why: 'Trading on secret price-sensitive news is insider dealing. The diary and share ticket tie the tip to the trade before the announcement.',
    },
    {
      id: 'penalty_clause',
      issue: 'DISPUTE',
      challenge:
        "A builder erects a warehouse three weeks late. The contract says the firm must pay £5,000 a week in 'penalty'. The true loss of the delay is put at £300 a week.",
      laws: [
        { title: 'Penalty clause — a sum far above real loss is not enforced', detail: 'A clause that is a penalty to frighten the builder is void; a genuine estimate of loss is not.', correct: true },
        { title: 'Agreed damages — every sum written in a contract is payable', detail: 'Any figure the parties agree is payable exactly as written, however high it is.' },
        { title: 'Force majeure — bad weather excuses all delay', detail: 'Ordinary delay by a builder counts as bad weather and cancels the clause.' },
        { title: 'Rectification — the court rewrites a bad bargain', detail: 'The court rewrites any clause that turns out to be a poor bargain for one side.' },
      ],
      evidence: [
        { title: "Owner's own schedule of loss", detail: 'His quantity surveyor puts the lost rent at £300 a week for three weeks.', correct: true },
        { title: "Builder's order book", detail: 'Shows other jobs, nothing about this warehouse’s rent.' },
        { title: "Steel supplier's invoice", detail: 'Prices of girders for the job; it says nothing about lost rent.' },
        { title: "Architect's earlier sketch", detail: 'A plan of the warehouse, not evidence of what the delay cost.' },
      ],
      why: '£5,000 a week is a penalty, not a genuine estimate of loss. The owner’s own schedule shows the real loss is £300 a week.',
    },
    {
      id: 'partnership_debt',
      issue: 'CLAIM',
      challenge:
        'A printing partnership of three dissolves. A paper merchant who supplied £4,000 of paper seeks payment from one partner alone. He says the other two have left the country.',
      laws: [
        { title: 'Partnership debt — any partner may be sued for the whole', detail: 'A creditor may sue any partner for the whole firm debt; that partner then looks to the others for their shares.', correct: true },
        { title: 'Limited liability — each partner loses only his stake', detail: 'A partner’s stake in the firm is the most he can ever be made to pay.' },
        { title: 'Dissolution — old debts die with the partnership', detail: 'Once a partnership is dissolved, the debts it already owed are cancelled.' },
        { title: 'Set-off — all partners must be sued together, or none', detail: 'A creditor must sue all three partners together, or not at all.' },
      ],
      evidence: [
        { title: 'Partnership deed and paper ledger', detail: 'The deed names all three as partners during the supply, and the signed ledger shows £4,000 owed.', correct: true },
        { title: "One partner's holiday postcard", detail: 'Shows he was abroad in August; it does not change the deed.' },
        { title: 'Printing press insurance policy', detail: 'Covers fire damage to the press, not the paper bill.' },
        { title: 'Dissolution notice in the Gazette', detail: 'Announces the end of the firm after the paper was supplied.' },
      ],
      why: 'Every partner is liable for the whole firm debt, and the signed ledger shows the paper was supplied while the firm existed.',
    },
    {
      id: 'stop_cheque',
      issue: 'CLAIM',
      challenge:
        'A garage accepts a customer’s cheque for a second-hand van and hands over the keys. On Monday the customer telephones the bank to stop the cheque, saying the tyres are worn.',
      laws: [
        { title: 'Stopped cheque — the price is still owed', detail: 'Stopping a cheque does not cancel the price; the garage may sue on the sale contract.', correct: true },
        { title: 'Cheque — handing one over is payment in full', detail: 'A cheque counts as cash the moment it is handed over, whatever the bank later does.' },
        { title: 'Satisfaction — worn tyres cancel the whole sale', detail: 'Any fault in the goods cancels the whole contract, so the buyer pays nothing.' },
        { title: 'Bills of exchange — only the bank may sue', detail: 'Only the bank can sue on a stopped cheque, never the seller.' },
      ],
      evidence: [
        { title: 'Signed sales invoice and car log', detail: 'The invoice shows the price and delivery of the van; the log lists its worn tyres.', correct: true },
        { title: 'Cash till roll for the week', detail: 'Totals the week’s takings, but has no line for this van.' },
        { title: "Garage's tyre price list", detail: "Prices for new tyres, with no note of this van's condition." },
        { title: 'Bank branch opening hours', detail: 'Shows when the bank was open, not what the buyer agreed to pay.' },
      ],
      why: 'Stopping the cheque does not cancel the price. The signed invoice proves the van and its price were agreed, so the buyer still owes the money.',
    },
    {
      id: 'restraint_trade',
      issue: 'CLAIM',
      challenge:
        'A sales manager left a dairy firm in March and joined a rival dairy in April. Her contract bans her from any job in the food trade in Britain for five years.',
      laws: [
        { title: 'Restraint of trade — a ban after leaving must be reasonable', detail: 'A clause must protect a genuine interest and go no wider than needed in time and place.', correct: true },
        { title: 'Contract — a signed restraint is enforced as written', detail: 'A signed restraint is enforced exactly as written, whatever its width or length.' },
        { title: 'Confidence — any move to a rival is a breach', detail: 'Working for any rival is a breach of confidence, with no restraint clause needed.' },
        { title: 'Garden leave — the old firm must pay for each year of the ban', detail: 'An employer must pay full salary for every year of a restraint it imposed.' },
      ],
      evidence: [
        { title: 'Contract clause and her job description', detail: 'The clause covers every food job in Britain for five years; her job is selling milk to five named depots.', correct: true },
        { title: 'Dairy firm’s annual accounts', detail: 'Profits and debts, nothing about her customers or her contract.' },
        { title: 'Rival dairy’s prospectus', detail: 'Its plans for the next five years, with no mention of her.' },
        { title: 'Milk bottling line rota', detail: 'Shift times at the dairy she joined; no customer lists.' },
      ],
      why: 'The five-year ban over all food jobs in Britain is far wider than needed to protect five depots. The contract and job description show the clause is unreasonable.',
    },
  ],
};
