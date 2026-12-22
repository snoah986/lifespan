import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { money } from '../engine/money';
import { actionFlow, actionInbox } from '../engine/actions';
import { addMonths } from '../engine/calendar';
import { currentMonthForEconomy } from './cityEconomy';
import { appointExecutive, businessLocationOptions, businessMonthlyProjection, businessStoryChoice, buyMarketAsset, buyPosition, businessExit, buyoutListing, closeOption, foundBusiness, ipo, investPrivateVenture, issueDebt, linkCrimeFront, marketPortfolioResult, marketResult, openOption, publicAssets, quarterlyAction, repayDebt, scaleBusiness, sellPosition, sweepDividend, tickBusinesses, VENTURE_BOARD } from './business';
import { recordCrimeCase, setCaseStatus } from '../engine/justiceLedger';
import { draftBill, startCampaign, whipBill } from '../paths/politics';
import { imprison } from '../paths/paths';

const content = loadContentDir('content');
function fresh(seed: string) { const game = Game.start(createLifeState(seed, { year: 1980 }, content), content); game.state.player.money = money(game.state.player.money.currency, 100_000_000n); return game; }

describe('business, campaigns, and justice ledger', () => {
  it('keeps businesses running during custody with a measurable unmanaged margin penalty', () => {
    const ordinary = fresh('custody-business'); const inside = fresh('custody-business');
    const capital = money('GBP', 10_000_000n);
    const ordinaryCompany = foundBusiness(ordinary.sim, 'Ordinary Shop', 'retail', capital);
    const custodyCompany = foundBusiness(inside.sim, 'Custody Shop', 'retail', capital);
    imprison(inside.sim, 12);
    const ordinaryBefore = ordinaryCompany.treasury.units; const custodyBefore = custodyCompany.treasury.units;
    tickBusinesses(ordinary.sim); tickBusinesses(inside.sim);
    expect(custodyCompany.treasury.units - custodyBefore).toBeLessThan(ordinaryCompany.treasury.units - ordinaryBefore);
    expect(custodyCompany.auditHeat).toBeGreaterThan(ordinaryCompany.auditHeat);
  });

  it('offers map locations and uses the selected neighbourhood in a read-only monthly preview and live tick', () => {
    const g = fresh('business-map-location');
    const locations = businessLocationOptions(g.sim);
    expect(locations.length).toBeGreaterThan(3);
    expect(new Set(locations.map((location) => location.neighbourhood)).size).toBe(locations.length);
    const selected = locations.find((location) => location.neighbourhood !== g.state.player.neighbourhood)!;
    const c = foundBusiness(g.sim, 'Map Corner Shop', 'retail', money('GBP', 10_000_000n), selected.neighbourhood);
    expect(c.neighbourhood).toBe(selected.neighbourhood);
    const projection = businessMonthlyProjection(g.sim, c.id);
    expect(projection.city).toBe(c.city);
    expect(projection.neighbourhood).toBe(selected.neighbourhood);
    expect(projection.revenue.units).toBeGreaterThan(0n);
    const expectedChange = projection.profit.units;
    const before = c.treasury.units;
    tickBusinesses(g.sim);
    expect(c.treasury.units - before).toBe(expectedChange);
    expect(() => foundBusiness(g.sim, 'Off-map Shop', 'retail', money('GBP', 1n), 'Atlantis')).toThrow(/current city map/);
  });

  it('routes player business actions through the shared flow and files results in the Inbox', () => {
    const g = fresh('business-action-flow');
    const c = foundBusiness(g.sim, 'Shared Flow Shop', 'retail', money('GBP', 10_000_000n));
    const found = actionFlow(g.sim).history.at(-1)!;
    expect(found).toMatchObject({ system: 'business', kind: 'found', actor: { type: 'player' }, origin: 'player_choice', ok: true });
    expect(actionInbox(g.sim).at(-1)).toMatchObject({ system: 'business', title: 'Shared Flow Shop opened', refs: { businessIds: [c.id] } });

    expect(() => foundBusiness(g.sim, 'Too Expensive', 'retail', money('GBP', 9_999_999_999n))).toThrow(/Insufficient personal capital/);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'business', kind: 'found', ok: false });
    expect(actionInbox(g.sim).at(-1)).toMatchObject({ title: 'Business action not completed', tone: 'warning' });
  });

  it('routes business story choices and monthly economy changes through action history', () => {
    const g = fresh('business-story-economy-flow');
    const company = foundBusiness(g.sim, 'Neighbourhood Workshop', 'retail', money('GBP', 10_000_000n));
    const cityEconomy = g.state.worldEconomy!.cities.find((entry) => entry.city === company.city)!;
    const before = cityEconomy.sectors.retail.outputBp;
    const shock = g.state.worldEconomy!.shocks.find((entry) => entry.actionId === actionFlow(g.sim).history.at(-1)!.id)!;
    expect(shock).toBeDefined();

    for (let i = 1; i <= 6; i++) {
      g.state.day = addMonths(g.state.day, 1);
      tickBusinesses(g.sim, currentMonthForEconomy(g.state.day));
    }
    expect(cityEconomy.sectors.retail.outputBp).toBe(before + shock.outputBp);
    expect(actionFlow(g.sim).history.filter((record) => record.kind === 'monthly_tick').length).toBe(6);
    expect(actionInbox(g.sim).some((entry) => entry.title === 'Business update')).toBe(true);

    const choice = actionFlow(g.sim).history.length;
    // Business story effects travel through the story-card action and leave a readable result.
    businessStoryChoice(g.sim, 'test_business_story', 'Shop lease', [{ text: 'The landlord agrees.', weight: 1, effects: [{ type: 'stat', target: 'business.reputation', delta: 3 }] }], {});
    expect(actionFlow(g.sim).history).toHaveLength(choice + 1);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'business', kind: 'story_choice', origin: 'story_card', ok: true });
    expect(actionInbox(g.sim).at(-1)?.title).toBe('Shop lease');
  });

  it('keeps a one-unit business valuation tied to its own earnings rather than compounding into the billions', () => {
    const g = fresh('valuation-cap');
    const capital = money('GBP', 10_000_000n);
    const c = foundBusiness(g.sim, 'Corner Shop', 'retail', capital);
    for (let month = 0; month < 600; month++) { g.state.day += 30; tickBusinesses(g.sim); }
    const weekly = g.sim.economy.averageWeeklyEarnings('UK', g.state.day);
    expect(c.valuation.units).toBeGreaterThan(capital.units);
    // Weeks of average pay, not a listed-company valuation: the cap is 48× one month's revenue.
    expect(Number(c.valuation.units) / Number(weekly.units)).toBeLessThan(300);
  });

  it('records deterministic, save-friendly monthly market quotes for the workspace chart', () => {
    const g = fresh('market-chart-history');
    const asset = publicAssets(g.sim).find((quote) => quote.id === 'uk_broad_market')!;
    expect(asset.priceHistory).toHaveLength(1);
    const firstDay = asset.priceHistory![0]!.day;
    g.state.day += 30;
    tickBusinesses(g.sim);
    expect(asset.priceHistory).toHaveLength(2);
    expect(asset.priceHistory![0]!.day).toBe(firstDay);
    expect(asset.priceHistory![1]!.day).toBe(g.state.day);
  });

  it('keeps company capital, expansion, dividends, IPO, and portfolio positions in the save ledger', () => {
    const g = fresh('business-ledger'); const capital = money('GBP', 48_000_000n);
    const c = foundBusiness(g.sim, 'Corner Shop', 'retail', capital);
    expect(c.valuation.units).toBeGreaterThan(capital.units);
    scaleBusiness(g.sim, c.id, 1);
    sweepDividend(g.sim, c.id, money('GBP', 100n));
    ipo(g.sim, c.id, 10);
    expect(g.state.player.flags).toContain('business_owner');
    expect(g.state.player.flags).toContain('business_public_company');
    buyPosition(g.sim, c.id, 'public_stock', money('GBP', 100n), 2);
    const beforeMarket = c.treasury.units;
    marketResult(g.sim, c.id, { score: 0.8, metrics: { returnPct: 10, positionCount: 2, controlStake: 0 } });
    const loaded = Game.load(g.save(), content).state;
    expect(loaded.business?.companies[0]?.public).toBe(true);
    expect(loaded.business?.companies[0]?.ticker).toBeTruthy();
    expect(loaded.business?.companies[0]?.publicFloatPct).toBeGreaterThan(0);
    expect(loaded.business?.positions).toHaveLength(1);
    expect(loaded.business?.companies[0]?.treasury.units).toBeGreaterThan(beforeMarket);
  });

  it('trades cross-city index, sector, and speculative positions and applies terminal P&L', () => {
    const g = fresh('market-portfolio'); const amount = money('GBP', 480_000n);
    const assets = publicAssets(g.sim);
    expect(assets.map((x) => x.id)).toContain('us_technology');
    const position = buyMarketAsset(g.sim, 'us_technology', amount);
    expect(position.kind).toBe('sector_stock');
    const before = g.state.player.money.units;
    const pnl = marketPortfolioResult(g.sim, 'us_technology', { score: 0.65, metrics: { returnPct: 12, positionCount: 2 } });
    expect(pnl.units).toBeGreaterThan(0n);
    expect(g.state.player.money.units).toBeGreaterThan(before);
    expect(g.state.business?.positions[0]?.currentValue.units).toBeGreaterThan(position.invested.units);
    const proceeds = sellPosition(g.sim, position.id);
    expect(proceeds.units).toBeGreaterThan(0n);
    expect(g.state.business?.positions).toHaveLength(0);
  });

  it('opens and closes capped-risk calls with persisted quotes and correct cash settlement', () => {
    const g = fresh('direct-options');
    const asset = publicAssets(g.sim).find((quote) => quote.id === 'uk_broad_market')!;
    const cashBefore = g.state.player.money.units;
    const option = openOption(g.sim, asset.id, 'call', 2, 1, 6);
    expect(option.premiumPaid.units).toBeGreaterThan(0n);
    expect(option.expiryDay).toBe(g.state.day + 180);
    expect(g.state.player.money.units).toBeLessThan(cashBefore);
    const saved = Game.load(g.save(), content).state.business?.optionContracts?.[0];
    expect(saved?.status).toBe('open');
    asset.price = money(asset.price.currency, asset.price.units * 2n);
    g.state.day += 30;
    tickBusinesses(g.sim);
    expect(option.currentValue.units).toBeGreaterThan(0n);
    const beforeClose = g.state.player.money.units;
    closeOption(g.sim, option.id);
    expect(g.state.player.money.units).toBeGreaterThan(beforeClose);
    expect(option.status).toBe('closed');
  });

  it('settles expired puts without exposing the player to losses beyond premium', () => {
    const g = fresh('option-expiry');
    const asset = publicAssets(g.sim).find((quote) => quote.id === 'uk_property')!;
    const cashBefore = g.state.player.money.units;
    const option = openOption(g.sim, asset.id, 'put', 1, 1.05, 1);
    const afterPremium = g.state.player.money.units;
    g.state.day = option.expiryDay;
    tickBusinesses(g.sim);
    expect(option.status).toBe('expired');
    expect(g.state.player.money.units).toBeGreaterThanOrEqual(afterPremium);
    expect(g.state.player.money.units).toBeGreaterThanOrEqual(cashBefore - option.premiumPaid.units);
  });

  it('accounts for quarterly actions and lets a founder exit cleanly', () => {
    const g = fresh('business-quarter'); const c = foundBusiness(g.sim, 'Quarterly Goods', 'retail', money('GBP', 480_000n));
    quarterlyAction(g.sim, c.id, 'research');
    expect(c.valuation.units).toBeGreaterThan(0n);
    const cashBefore = g.state.player.money.units;
    const proceeds = businessExit(g.sim, c.id);
    expect(proceeds.units).toBeGreaterThan(0n);
    expect(g.state.player.money.units).toBeGreaterThan(cashBefore);
    expect(c.status).toBe('exited');
  });

  it('refuses to float more equity than the founder owns', () => {
    const g = fresh('business-float-cap'); const c = foundBusiness(g.sim, 'Small Founder Co', 'retail', money('GBP', 48_000_000n));
    c.equityPct = 3;
    expect(() => ipo(g.sim, c.id, 20)).toThrow(/5% founder ownership/);
    expect(c.equityPct).toBe(3);
    expect(c.publicFloatPct).toBe(0);
  });

  it('opens franchise, buyout and private-equity routes and scales into a named board', () => {
    const g = fresh('business-market-depth');
    const acquisition = buyoutListing(g.sim, 'borough_cafe');
    expect(acquisition.units).toBe(1);
    expect(acquisition.staff).toBeGreaterThan(0);
    const stake = investPrivateVenture(g.sim, VENTURE_BOARD[0].id, 5);
    expect(stake.kind).toBe('private_equity');
    expect(g.state.business?.companies.find((c) => c.id === stake.companyId)?.playerManaged).toBe(false);
    acquisition.units = 4; appointExecutive(g.sim, acquisition.id, 'Operations director');
    expect(acquisition.executives).toHaveLength(1);
    expect(g.state.npcs[acquisition.executives[0]!.npcId]?.occupation).toBe('Operations director');
  });

  it('repays company debt directly from treasury and lowers owner stress', () => {
    const g = fresh('business-debt-repayment');
    const c = foundBusiness(g.sim, 'Working Capital Co', 'retail', money('GBP', 48_000_000n));
    issueDebt(g.sim, c.id, money('GBP', 1_000_000n));
    const stressBefore = g.state.player.stress;
    const treasuryBefore = c.treasury.units;
    repayDebt(g.sim, c.id, c.debt);
    expect(c.debt.units).toBe(0n);
    expect(c.treasury.units).toBeLessThan(treasuryBefore);
    expect(g.state.player.stress).toBeLessThan(stressBefore);
  });

  it('links eligible cash businesses into crime fronts with audit exposure', () => {
    const g = fresh('business-crime-front'); const c = foundBusiness(g.sim, 'Corner Market', 'retail', money('GBP', 480_000n));
    g.state.player.paths.crime.active = true;
    linkCrimeFront(g.sim, c.id);
    expect(g.state.player.paths.crime.fronts).toHaveLength(1);
    expect(c.auditHeat).toBeGreaterThan(0);
  });

  it('migrates older company and holding records on save load', () => {
    const g = fresh('business-save-migration');
    const c = foundBusiness(g.sim, 'Old Company', 'retail', money('GBP', 48_000_000n));
    ipo(g.sim, c.id, 10); buyPosition(g.sim, c.id, 'public_stock', money('GBP', 100n), 1);
    const legacy = JSON.parse(g.save()) as { business: { companies: Record<string, unknown>[]; positions: Record<string, unknown>[] } };
    delete legacy.business.companies[0]!.businessType; delete legacy.business.companies[0]!.neighbourhood;
    for (const key of ['quarterlyRevenue','quarterlyCosts','quarterToDateRevenue','quarterToDateCosts','operatingMonths','sharePrice','dividendYield','publicFloatPct','reputation','status']) delete legacy.business.companies[0]![key];
    delete legacy.business.positions[0]!.assetId; delete legacy.business.positions[0]!.shares; delete legacy.business.positions[0]!.currentValue;
    const loaded = Game.load(JSON.stringify(legacy), content).state.business!;
    expect(loaded.companies[0]?.sharePrice.units).toBeGreaterThan(0n);
    expect(loaded.companies[0]?.businessType).toBe('local');
    expect(loaded.companies[0]?.neighbourhood).toBe(g.state.player.neighbourhood);
    expect(loaded.positions[0]?.currentValue.units).toBe(loaded.positions[0]?.invested.units);
  });

  it('records cases and persists investigation, charge, and verdict details', () => {
    const g = fresh('case-ledger'); const c = recordCrimeCase(g.sim, { crimeType: 'burglary', stolenAmount: 500n, perpetratorIds: [g.state.player.id], forensicClues: ['shoe print'] });
    expect(c.city).toBe('london'); expect(c.status).toBe('unsolved');
    setCaseStatus(g.sim, c.caseId, 'investigating'); setCaseStatus(g.sim, c.caseId, 'charged');
    setCaseStatus(g.sim, c.caseId, 'convicted', { sentenceYears: 2, recordIds: [`record_${c.caseId}`] });
    const loaded = Game.load(g.save(), content).state.justiceLedger?.[0];
    expect(loaded?.status).toBe('convicted'); expect(loaded?.recordIds).toEqual([`record_${c.caseId}`]);
  });

  it('stores a campaign plan and resolves a negotiated bill into policy modifiers and a headline', () => {
    const g = fresh('politics-ledger');
    startCampaign(g.sim, { officeId: 'uk_councillor', district: 'Hackney', planks: ['housing'], funding: 'grassroots', groundGame: 80, media: 20 });
    g.state.politics = { ...g.state.politics, bills: g.state.politics?.bills ?? [], office: { officeId: 'uk_councillor', party: 'Labour', from: g.state.day } };
    const id = draftBill(g.sim, { title: 'Housing access', area: 'housing', direction: 'tenants', lobby: ['tenants'], discipline: 100 });
    const before = g.state.policyModifiers.housingAccessBp; whipBill(g.sim, id);
    const bill = g.state.politics?.bills[0];
    expect(g.state.politics?.campaign?.district).toBe('Hackney');
    expect(['passed', 'failed']).toContain(bill?.status);
    if (bill?.status === 'passed') { expect(g.state.policyModifiers.housingAccessBp).toBeGreaterThan(before); expect(g.state.headlines?.some(h => h.title.includes('Housing access'))).toBe(true); }
  });

  it('turns losses into debt, lowers the value, and closes a firm the bank gives up on', () => {
    const g = fresh('business-goes-under');
    const c = foundBusiness(g.sim, 'Doomed Shop', 'retail', money('GBP', 100_000n));
    c.staff = 200; // a wage bill no corner shop can carry
    c.weeklyWage = money(c.treasury.currency, 200_000n);
    c.treasury = money(c.treasury.currency, 0n);
    const value = c.valuation.units;
    tickBusinesses(g.sim);
    expect(c.treasury.units).toBe(0n);
    expect(c.debt.units).toBeGreaterThan(0n);
    expect(c.valuation.units).toBeLessThan(value);
    const cash = g.state.player.money.units;
    for (let month = 0; month < 12 && !c.folded; month++) { g.state.day = addMonths(g.state.day, 1); tickBusinesses(g.sim); }
    expect(c.folded).toBe(true);
    expect(c.status).toBe('exited');
    expect(g.state.player.money.units).toBe(cash);
    expect(g.state.log.some((entry) => entry.eventId === 'business_folded')).toBe(true);
  });

  it('allows each quarterly decision once a quarter, so clicks cannot be stacked in a day', () => {
    const g = fresh('business-once-a-quarter');
    const c = foundBusiness(g.sim, 'Patient Shop', 'retail', money('GBP', 10_000_000n));
    quarterlyAction(g.sim, c.id, 'research');
    const value = c.valuation.units;
    expect(() => quarterlyAction(g.sim, c.id, 'research')).toThrow(/three months/);
    expect(c.valuation.units).toBe(value);
    g.state.day = addMonths(g.state.day, 4);
    expect(() => quarterlyAction(g.sim, c.id, 'research')).not.toThrow();
  });
});
