# Nothing stays buried: the plan for seven features

Status: **all five steps are built** (one and two on 25 December 2026, owner: "Yeah", "do next tasks"; three to five on
26 December 2026).
Step five: `aftermath.ts` (one unlawful order on a war tour, how the people beside you carry it, a family from there) and
`inquiry.ts` (three days of evidence, then a report that may say who lied).
Step two: `src/systems/echoes/coldCases.ts` (what can come back, the three versions, the too-late version) and `coldLaw.ts`
(time limits and DNA dates by country, with sources). Charges are now heard on their day (`hearingDay` in `localJustice.ts`).
Step three: `reporter.ts` (a named reporter speaks to the people who really know; friends keep quiet, enemies do not).
Step four: `keepsakes.ts` (a letter, tape or phone from a real incident, on Home under Life at home) and `wrongly.ts`
(somebody inside for what you did, or you for what they did) with `wrongLaw.ts` (what each country pays, with sources).
`index.ts` runs all of them, one big thing at a time. In 40-year test lives a quiet person sees about 0.1 of these and
somebody with three serious crimes behind them about two.
Step one: `src/systems/echoes/thread.ts` (each big moment keeps the ids of its incidents and case files), verdicts now
written into the life story, "How did this happen?" in Life story, and full chains under "What came back" in the
Chronicle. Older saves show chains only for what happens from now on.

## The idea
One thing really happened. The game knows who did it, who saw it and what proves it, and it does not forget. All seven
features read that one record. None of them invents a crime, a witness or a scandal to fill a page.

## What is already there
- Incidents, evidence and court cases (`contracts/incidents.ts`, `systems/investigation.ts`), from crime, war, politics,
  work and ordinary life.
- Incidents and cases already pass to the next generation: `continueAsHeir` copies them. Nothing reads them there yet.
- Gossip, grudges, reappearance, family secrets, heirlooms, sealed ancestor folders, the press and its scandals.
- The log already stores `causes`, and ancestors keep theirs.
- Gaps: a memoir only sets a `cold_case_reopened` flag; a public inquiry is one choice on one politics card.

## Rules for all seven
1. Every accusation points at a real incident. No incident, no story.
2. Slow. Nothing comes back within weeks. A life sees one or two big returns, not one a year; many lives see none.
3. A quiet, honest life can still be touched, as witness, relative, juror, neighbour or the person wrongly accused.
4. Every return is a decision with a cost on each side, and what you choose can itself become evidence.
5. People who know something behave as people: loyal, frightened, dying, broke or sorry.
6. **No new pages.** Each feature lives where the player already looks (last column below).
7. Real wars and disasters are treated soberly. No real living people. No graphic detail.
8. Saved in one new optional block, so old saves load. All new randomness uses its own seeded stream.

## The seven

| # | Feature | What the player does | Where it shows |
|---|---|---|---|
| 1 | Old cases reopen | A cause brings it back: new science by year, a deathbed confession, a guilty witness, a found object. Confess, run, hire a lawyer, lean on someone, or let another person take the blame. If the culprit is dead, the heir decides: tell the truth, protect the name, or pay the family who lost someone | Card, then Law |
| 2 | Newspapers investigate you | A named reporter starts from one real clue and gets closer month by month by speaking to people who really know. Talk, deny, sue, give them somebody bigger, or lean on them | Newspaper, phone or post |
| 3 | Wars come home | People you served with keep the same memory and their own view of it. Some cope, some do not. Refugees from that war arrive, find work, and may know your face | People, street, cards |
| 4 | Public inquiries | After a war, a disaster or a scandal: a summons, the file to read, then evidence under oath over several days. Protect a friend, name a superior, or say you do not recall. A report years later says who lied | Law; Politics if you hold office |
| 5 | Wrong convictions | Somebody is in prison for what you did, or you are there for what they did. Stay silent, own up, or campaign: new evidence, an appeal, compensation by country and year | Law, prison, post |
| 6 | Evidence you can hold | A letter, photograph, tape or phone from a real incident. Keep, hide, use, sell, burn, or leave it in a will. Burning it is a crime if anybody saw | Home, with heirlooms and the will |
| 7 | How did this happen? | Press any big moment and read the chain back: the order in 1982, the witness, the story, the trial in 2011. Only shows what the character could know; the rest appears after death | Life story and Chronicle |

## An example that uses all seven
1982: an unlawful order; a corporal keeps a photograph (6). 1991: a family from that war opens a shop on your street (3).
1999: an innocent man is still serving the sentence (5). 2008: a reporter finds the corporal (2). 2011: an inquiry (4)
sends the file to prosecutors and the case reopens (1). 2031: your daughter reads how it happened (7).

## Order to build
Each step is finished, looked at and tested before the next begins.

1. **The thread.** Link incidents, evidence, people and headlines so the chain is real. First version of 7, because
   every later feature must leave a trail in it.
2. **Old cases (1).** Including what a child inherits.
3. **Reporters (2).**
4. **Things you can hold (6)**, then **wrong convictions (5)**, which needs hidden evidence to matter.
5. **Wars come home (3)**, then **inquiries (4)**, which bring everything together.

## Facts to research first
Sources needed, for the UK, US and Germany: when DNA and other tests became usable in court; time limits on prosecution
(and which crimes have none); compensation for wrong conviction; powers of public inquiries; source protection for
reporters; refugee arrivals by war and year.

## How we know it works
- Hundreds of simulated lives: how often each feature appears, never twice for one incident at once, never from nothing.
- A test that every accusation, headline and chain ends in a real incident.
- An old save, and a family of three generations, played through each feature.
- Screens looked at with the words covered, as with the minigames.

## Who builds it
Claude, in a new folder `src/systems/echoes/`, so it does not collide with Codex (`codex/world-depth`) or Freebuff
(`feat/screens-polish`). Wars come home and inquiries wait for Codex's war and spy work to land. No shared contract change
is expected; if one turns out to be needed, the owner is asked first.
