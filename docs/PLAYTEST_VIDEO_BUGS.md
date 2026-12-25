# Playtest video bugs (Olivia, Finchley/Ealing, Feb 2028 → Jan 2029)

From the owner's 4½-minute gameplay recording, checked frame by frame. Root causes confirmed in code are marked
**(code)**. Lane in brackets. Tickets: A-PV-*, B-PV-*, C-PV-*, CX-PV-* on the BOARD.

## Money and economy — game-breaking

1. **Business losses vanish (code)** [Codex] `src/world/business.ts:543` floors company cash at 0 when a month
   loses money, so a company losing £29k a month costs nobody anything. Losses should come out of company cash,
   then debt, then the owner (or force a decision).
2. **Valuations grow while losing money (code)** [Codex] `business.ts:553` grows valuation 1–2.5% a month plus a
   share of revenue regardless of profit. The radio studio (−£29k/month) is "worth £88k" and climbing.
3. **"Max profit" is still a loss** [Codex] Both businesses show Max Profit at about −£4.7k and −£29k a month.
4. **Property money machine** [A] One-bed flats cost about £48k but rent for £430 a week (≈ £22k a year, a 46%
   yield) in 2028 London, while a typical home is £603k and the player's own rent is £96 a week. The player
   bought 7 flats in one afternoon on mortgages (22 owned, £5.9k a week net) and went from £16k to £90k in
   five months. Flat prices and rents need to come from the same city figures as the typical home, with a
   realistic yield (about 4–6%).
5. **Mortgage affordability not enforced** [A] "The loan is over 4.5× household income" shows, but the purchase
   still goes through, repeatedly, for a player with no job.
6. **Cash goes negative through story choices** [A] "An old friend's pitch" offered and took £4,035 with £641
   in hand. Choices that cost money should be hidden or disabled when you can't pay.
7. **Three different net worths** [B/Codex] The same moment shows Worth £154,626 (header), Net worth £16,165
   (Accounts chip, which is just cash) and £156,532 (Business page). Property equity (£540k) and the £20M
   start-up stake aren't in any of them. The Accounts "Net worth" chip also goes stale (still £5,609 when cash
   was £641).
8. **"Home: Renting" while owning 22 properties** [B] The Accounts page says Renting, but the Home page lists 22
   owned flats. This is technically true (she rents where she lives), but the Accounts page should show the
   portfolio.
9. **Company borrowing is fiddly and inconsistent** [Codex] "Borrow £100" is one click per £100. After a few
   clicks the debt read £1,300, then £2,900, while the bank letter said £3,200 and then £1,700. Take Cash Out
   then offered £130 and £290, i.e. borrowed money paid straight out.
10. **Business buttons with no visible effect** [Codex] "List shares · 20% on sale", "Cut costs", "Open a unit"
    and "Restructure" changed nothing on screen (share stayed 100%, shares on sale 0.0%) and gave no message.
11. **Dirty money goes negative** [A] The Crime table shows Dirty £−4k, then £−10k, then £−20k as fronts run.
    Dirty money can't be below zero.
12. **Heat radar shows negative numbers** [A/B] The radar reads −12, −6, −26 while Heat is 0%.
13. **Stats over 100%** [A] Fame clout 111%. Finance "compliance heat −2%".
14. **Missing currency signs** [C/A] "about 2,073 a year" (The world, Cost of having); Finance "P&L 48k"; Founder
    "Burn £-4k/wk" (sign before the pound).

## Careers and life logic

15. **Five or six full-time careers at once** [A] At 22 she is a crime-syndicate Lieutenant, an Army/Intelligence
    Lieutenant, a Councillor, a Series A start-up founder, a City Associate and a music mogul, all in the same
    week. Careers need a time budget or exclusivity (at least: officer in the forces excludes councillor,
    syndicate and City job).
16. **Career page says "Not working"** [A/B] The Career page, Profile and side card all say "Not working" while she
    holds all of the above. Notable careers (`state.notable`) aren't counted as work.
17. **A criminal record is ignored for vetting** [A] She has a 2020 mugging conviction and "The world" says
    "Vetted professions are closed to you now", yet the officer selection board took her straight in as a
    Lieutenant ("fast start") and Intelligence clearance rose.
18. **Every job is "5% · Long shot" (code)** [A] `src/systems/jobMarket.ts:135` subtracts the record penalty even
    when the record is spent, while the screen shows the DBS check as passed. Bus conductor (no qualifications,
    skills 9 against 7 wanted) shows 5%.
19. **Convicted with no evidence** [A] Cases: Mugging, London 2020, Clues 0, Witnesses 0, Convicted, 1 year. With
    no evidence there should be no conviction (or at least a plea).
20. **Unlimited actions in one day** [A] The whole first half of the video happens on 3 February 2028: dozens of
    crime, military, politics and business actions with no time passing. Training says "used 1×", but
    operations, posts and purchases have no limit.
21. **Unlimited social posting** [A/Codex] Posts can be spammed on the same day for followers.
22. **Bills "PASSED" with more No votes (code)** [B] `src/ui/notable/workspaces.tsx:166` draws Aye/No from
    approval (Aye 46, No 54) beside the bill's real status (PASSED). Aye 50 / No 50 also shows PASSED.
23. **A councillor passing private member's bills** [A] Private member's bills belong to MPs; a councillor should
    be voting on council motions.
24. **Fame "Demo · rung 1 of 5" with chart #60 and 162M streams** [A] The rung doesn't follow the numbers.
25. **Crime "Lieutenant" with "No crew on the books yet"** [A] The rank implies a crew.
26. **Stress "in crisis" with Mood "elated" and Health "in peak condition"** [A] These three should move together.
27. **"The pile-on" with no social account** [C/A] The daily card fired before she joined Friend Circle. Gate it
    on having an account.
28. **"The crack is spreading" on a brick mobile** [C] The card is about a cracked smartphone screen; her phone is a
    1992-style brick. Gate on device era.
29. **2028 phone list offers a "brick mobile"** [Codex] The Phone page shows "2028 · brick mobile" as her device.
    Phones from a past era should be second-hand or gone.
30. **"Musketry" in 2028** [C/A] "Section drills done. Musketry, movement and shouting the right thing."
31. **Military ladder is generic** [A] Cadet → Lieutenant → Captain → Major → Colonel for "Military & Intelligence",
    with no branch or era. A-WS-12 (read `military_ranks`) fixes this.

## Text and display

32. **Raw keys in the Inbox (code)** [Codex] "quarter:High Street Coffee Franchise:money in £9,842.83; costs
    £18,326.97" — `business.ts:551` notes are joined raw at `business.ts:694`. Strip the `kind:name:` prefix and
    write a sentence.
33. **Random headline under the player's name** [B/C] "Your opponent has the better night, and the local paper
    says so." sits under "Olivia's life" with no election going on.
34. **"Latest: Untitled Labs lists."** [C] The World page headline reads like a placeholder.
35. **Duplicate knock-on effects** [A] "A private member's bill: the consequences — 2024 · Your own rent eases"
    appears twice.
36. **Phone and Social follower counts differ** [Codex] Phone app: 89 followers; Social page: 109 at the same time.
37. **Every post says "1 reply waiting"** [Codex] Only the oldest reply can be answered; the rest pile up.
38. **"Feed · Today · 21 things" lists one or two** [B] The count doesn't match what's shown.
39. **Economy reads "Inflation" with confidence 97** [A] Prices outrun pay but confidence is near maximum.
40. **"A year on" stopped after a month** [B] Possibly intended (it stops at a story card). If so, the button should
    say it will stop at the next decision.

## Second pass (one frame every 1.25 s)

41. **Partner missing from "Your people"** [B] Oliver Turner (partner, 34, met 2024) is absent from the Feed's
    "Your people" and from Profile "People who matter" (≈0:20).
42. **Year summary contradicts the Feed** [B] "2028 so far: things that happened 13 · turning points none yet ·
    people involved 0" beside "January 2028 · 24 things" and Turning point cards (≈0:30).
43. **People counts disagree** [B] "Your circle: 18 people in your life" vs Known 15 / Living 15 vs "Your web 11
    people" on the same screen (2:26).
44. **A mugging filed as theft** [A] The case file says "Case filed: theft"; a mugging is robbery.
45. **"Two of yours are hurt" with no crew** [A/C] "Hunt the informant" reports injured crew while the page says
    there is no crew; heat moves 0→2% only.
46. **Feed backdrop blank on return** [B] Coming back to Feed at 0:45 the street backdrop is black until reload.
47. **Wrong reason text** [A/B] "Work overtime" is disabled with "No job to play politics in".
48. **Officer board shows raw numbers** [B] "Assertiveness 10, Fitness 18…" breaks words-first; all three answers
    project "a strong case for the fast track".
49. **Enlist straight to Lieutenant** [A] No basic training or officer school time passes.
50. **Unexplained cash drop** [A/B] £18,143 → £16,165 on the Military page with no purchase or card shown.
51. **Notable-career pages don't tick** [A] Trading desk shows "+£48k this quarter", standing 76, stress 23% from
    July 2028 to January 2029 unchanged; the path state isn't advancing with time.
52. **Startup missing from Business** [Codex/A] Founder Console shows a Series A startup (valuation £20M, 88%
    equity) but Business lists two companies and net worth ignores it.
53. **Company costs charged to the player (content)** [C] `daily_d_four_day_week` (daily_pulse_2020s.json ≈3000)
    takes `weeksOfIncome: 0.5` from personal cash and names no company; it fired while she wasn't working. Should
    hit the business treasury and require an owned business.
54. **A loan that is never repaid (content)** [C] "A small favour" (daily_pulse_2020s.json ≈1853) says the friend
    "pays it back three weeks later" but only has a money-out effect. Add a delayed repayment or change the text.
55. **Negative money formatted "£-4k"** [B] Burn "£-4k/wk", Dirty "£-20k"; should read "−£4k".
56. **"A week's pay" costs while unemployed** [C/A] Hints like "Costs a week or so" and `weeksOfIncome` costs
    still charge (£100–£200) when she has no income; say what it costs in money.

Not bugs: the Freebuff notification in the corner is the desktop app, not the game. The Profile traits shown are all
visible traits; no hidden trait is displayed.

## State of each bug, December 2026

Checked against the running game, by test, script or screen.

| Bug | State | How we know |
|-----|-------|-------------|
| 1 | Already fixed | `business.test.ts`: losses leave company cash, then debt, then the owner |
| 2 | Fixed | Valuation follows profit and drifts down when there is none (`business.test.ts`) |
| 3 | Fixed | The plan uses the real monthly accounts and sheds jobs until it is in profit |
| 4 | Already fixed | `property.test.ts`, `home.test.ts`: 4–6% yields, one purchase a month |
| 5 | Already fixed | `home.test.ts`, `housing.test.ts`: loans beyond the multiple refused |
| 6, 56 | Already fixed | `choicePrices.test.ts`: priced choices close, and give the price in money |
| 7, 52 | Fixed | One `worthOf` for every page, the yearly record and the Chronicle (`worth.test.ts`) |
| 8 | No longer applies | The Accounts page is gone; Money and Home list the homes you let |
| 9 | Fixed | Limit of half the company's worth, sensible sums, no paying out borrowed cash |
| 10 | Fixed | Every action answers in a line that stays on screen; closed buttons say why |
| 11, 13 | Already fixed | `playtestRanges.test.ts` now pins every scale through four lives |
| 12 | No longer applies | The radar is gone; heat is held at 0–100 by the same test |
| 14 | No longer applies | Those texts and the Finance page are gone |
| 15 | Already fixed | `week.test.ts`: a week has only so many hours |
| 16 | Fixed | The line under the name and the Career page say what you do without a payslip |
| 17 | Already fixed | `paths.test.ts`: no commission with a conviction |
| 18 | Fixed | Past 2026, in Berlin and in some trades any record meant 5%; a card's conviction could never be spent (`jobMarket.test.ts`) |
| 19 | Already fixed | `paths.test.ts`: an empty folder is dismissed; only a guilty plea convicts without evidence |
| 20, 21 | Already fixed | `pace.test.ts`; one post a day an app |
| 22 | No longer applies | The Aye/No bars are gone |
| 23 | Already fixed | Councillors move council motions |
| 24 | No longer applies | No chart or stream figures are shown; music audiences are capped by rung |
| 25, 45 | Already fixed | No crewless Lieutenant in 27 simulated lives; no crew, no injured crew |
| 26 | Fixed | Mood reads lower under heavy strain on every page (`words.test.ts`) |
| 27, 28 | Fixed | Cards need an account, a working smartphone or a landlord (`domainHooks.test.ts`) |
| 29 | Already fixed | `phoneSocialShop.test.ts`: only phones on sale that year; old ones wear out |
| 30, 31 | No longer applies | The text is gone; ranks follow branch, country and track |
| 32 | Fixed | `quarter:` was gone; `expiry:` now reads as a sentence too |
| 33 | No longer applies | Nothing unrelated sits under the name |
| 34 | Fixed | The headline names the company and founder; no “Untitled Labs” |
| 35 | Already fixed | No repeated knock-on in 27 simulated lives |
| 36, 37 | Already fixed | Every page reads the same account; each reply can be answered |
| 38 | Already fixed | `feedCards.test.ts` |
| 39 | Fixed | Confidence has a ceiling in inflation, recession and crash (`playtestRanges.test.ts`) |
| 40 | Fixed | The button says it stops early at a decision |
| 41 | Already fixed | Partner heads “Your people” (seen on screen) |
| 42 | Fixed | The year card counts the Feed's own list (`feedCards.test.ts`) |
| 43 | No longer applies | The clashing totals are gone |
| 44 | Partly fixed | Charged as robbery; the incident contract still files it under violence (owner's decision) |
| 46, 48 | No longer applies | The backdrop and the board were rebuilt |
| 47 | Already fixed | The wrong text is gone |
| 49 | Fixed | Officer Cadet for forty-four weeks, then the commission (`paths.test.ts`) |
| 50 | Not reproduced | Going on tour, a course and leaving were tried from the same page: none moves cash. The cause in the video is unknown |
| 51 | Already fixed | Users, revenue and valuations all move over eight months |
| 53, 54 | Already fixed | The company pays and must exist; the loan comes back |
| 55 | Already fixed | “−£4k” |
