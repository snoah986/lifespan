/** What a company is worth to its owner. One set of rules, used for selling a stake, net worth and the bank's limit. */
import { money, multiply, type Money } from '../engine/money';
import type { BusinessCompany } from '../engine/state';

/** Shares in every company. Nobody can hold more than all of them. */
export const SHARES = 1000;

/** The player's own company: they founded or bought it and still hold a share. A company they only backed is a holding. */
export const isOwnCompany = (c: BusinessCompany): boolean => c.playerManaged && c.equityPct > 0 && c.status !== 'exited';

/** The whole company once its lenders are paid. Company cash settles the debt first; it never goes below nothing. */
export function companyWorth(c: BusinessCompany): Money {
  const owed = c.debt.units > c.treasury.units ? c.debt.units - c.treasury.units : 0n;
  return money(c.valuation.currency, c.valuation.units > owed ? c.valuation.units - owed : 0n);
}

/** The player's share of it. */
export const ownStake = (c: BusinessCompany): Money => multiply(companyWorth(c), c.equityPct / 100);

/** Cash an owner may take: never the bank's money. */
export const spareCash = (c: BusinessCompany): Money => money(c.treasury.currency, c.treasury.units > c.debt.units ? c.treasury.units - c.debt.units : 0n);

/** A bank lends a firm up to half of what it is worth. */
export function borrowingRoom(c: BusinessCompany): Money {
  const limit = multiply(c.valuation, 0.5).units;
  return money(c.valuation.currency, limit > c.debt.units ? limit - c.debt.units : 0n);
}
