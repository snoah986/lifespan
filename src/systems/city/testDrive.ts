/** Round the block in something that is not yours yet, and what the dealer says about the state it comes back in. */
import { registerActionHandler, resolveAction } from '../../engine/actions';
import { formatMoney, multiply, neg } from '../../engine/money';
import { addMoney, type Sim } from '../../engine/sim';
import { carModel } from '../../data/cars';
import { vehiclePrice } from '../vehicles';

const KIND = 'test_drive';
registerActionHandler('life', KIND, (sim, request) => {
  const { model, bumps } = request.inputs as { model: string; bumps: number };
  if (bumps < 1) return { ok: true, outcome: 'clean', text: 'You hand the keys back. The dealer walks all the way round it, and looks almost disappointed.' };
  const bill = multiply(vehiclePrice(sim, model), 0.004 * Math.min(8, bumps));
  addMoney(sim, neg(bill));
  return { ok: true, outcome: 'knocked', text: `The dealer walks round the ${carModel(model).name} once, slowly, and writes something down. It is ${formatMoney(bill, { date: sim.state.day })}, for the paint.` };
});
export const finishTestDrive = (sim: Sim, model: string, bumps: number): string =>
  resolveAction(sim, { system: 'life', kind: KIND, actor: { type: 'player' }, origin: 'player_choice', stream: 'world', inputs: { model, bumps } }).outcome?.text ?? '';
export { testDriveBrief } from './brief';
