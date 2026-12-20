/**
 * Money helpers built on the frozen money contract (src/engine/money.ts), kept here so that contract stays unchanged.
 */
import type { Day } from './calendar';
import { majorUnitOn, type Money } from './money';

/**
 * Display rounding for big prices (A-PT-06): £100–£999 to the nearest pound, £1,000–£9,999 to the nearest £10,
 * £10,000 and up to the nearest £100. Small amounts stay exact. UI should call this before formatMoney.
 */
export function roundForDisplay(m: Money, date: Day): Money {
  const per = majorUnitOn(m.currency, date);
  if (per <= 0n) return m;
  const abs = m.units < 0n ? -m.units : m.units;
  const whole = abs / per;
  const step = whole >= 10_000n ? 100n : whole >= 1_000n ? 10n : whole >= 100n ? 1n : 0n;
  if (step === 0n) return m;
  const unit = per * step;
  const rounded = ((abs + unit / 2n) / unit) * unit;
  return { currency: m.currency, units: m.units < 0n ? -rounded : rounded };
}

/** How much is missing to reach a target; zero when the money is enough. Same currency only. */
export function shortfall(target: Money, money: Money): Money {
  if (target.currency !== money.currency) throw new Error(`Currency mismatch: ${target.currency} vs ${money.currency}`);
  return { currency: target.currency, units: target.units > money.units ? target.units - money.units : 0n };
}
