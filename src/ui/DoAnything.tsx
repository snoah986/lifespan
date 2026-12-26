/**
 * What do you do? Say it in your own words, or put it together from lists. Both make the same plan, shown back in words
 * before anything that matters happens. No rules live here (systems/interact).
 */
import { useRef, useState } from 'react';
import type { Game } from '../engine/game';
import { fromMajor, toMajor, currencySymbol } from '../engine/money';
import { deedBlocker, deedById, type DeedDef } from '../systems/interact/deeds';
import { choicesFor, deedsIn, readWords, sayStep, type Reading } from '../systems/interact/read';
import { MANNER_WORD, type Step } from '../systems/interact/types';
import type { PageId } from './frame/sections';
import './doAnything.css';

const GROUPS = [['talk', 'Talk'], ['help', 'Help'], ['trouble', 'Trouble'], ['love', 'Love'], ['self', 'Yourself'], ['work', 'Work']] as const;
const WHEN = [[undefined, 'Now'], [1, 'Tomorrow'], [7, 'Next week'], [30, 'Next month'], [180, 'In six months']] as const;
const whenWord = (days?: number) => (days ? { 1: ', tomorrow', 5: ', at the weekend', 7: ', next week', 14: ', in two weeks', 30: ', next month', 60: ', in two months', 180: ', in six months', 365: ', next year' }[days] ?? `, in ${days} days` : '');

export function DoAnything({ game, onChange, onPage, pages }: { game: Game; onChange: () => void; onPage: (p: PageId) => void; pages?: ReadonlySet<PageId> }) {
  const { sim } = game;
  const [mode, setMode] = useState<'words' | 'lists'>('words');
  const [words, setWords] = useState('');
  const [plan, setPlan] = useState<Reading>();
  const [said, setSaid] = useState<{ ok: boolean; text: string }[]>([]);
  const [group, setGroup] = useState<string>('talk');
  const [draft, setDraft] = useState<Step>();
  const [amount, setAmount] = useState('');
  const box = useRef<HTMLInputElement>(null);
  const busy = game.blocked || game.state.ended;
  const menu = game.menuEntries();
  const sign = currencySymbol(sim.state.player.money.currency, sim.state.day);

  const perform = (steps: readonly Step[]) => {
    const out: { ok: boolean; text: string }[] = [];
    let page: PageId | undefined;
    for (const step of steps) {
      if (step.deed === 'page') {
        if (pages && !pages.has(step.what as PageId)) out.push({ ok: false, text: 'You cannot do that at this age.' });
        else page = step.what as PageId;
        break;
      }
      const r = game.act(step);
      out.push({ ok: r.ok, text: r.text });
      // The rest of a plan waits if the first part went wrong, or if something came up.
      if (!r.ok || game.blocked) { if (step !== steps.at(-1)) out.push({ ok: false, text: 'You leave the rest of it for now.' }); break; }
    }
    setSaid(out); setPlan(undefined); setWords(''); setDraft(undefined); setAmount('');
    onChange();
    if (page) onPage(page);
  };
  const risky = (steps: readonly Step[]) => steps.some((x) => deedById(x.deed)?.stakes);
  const settle = (r: Reading) => {
    if (r.steps.length && !r.ask && !risky(r.steps) && r.steps.length === 1) perform(r.steps);
    else setPlan(r);
  };
  const submit = () => {
    if (!words.trim()) return;
    setSaid([]);
    const r = readWords(sim, words, menu);
    if (!r.steps.length) { setPlan(undefined); setSaid([{ ok: false, text: r.nobody ?? 'I did not follow that. Say what you do and who to: “say sorry to Mum”, “ask the boss for a rise”, “go to the pub, then ring my brother”.' }]); return; }
    settle(r);
  };
  const fill = (field: NonNullable<Reading['ask']>['field'], id: string) => {
    if (!plan?.ask) return;
    const at = plan.ask.step;
    const steps = plan.steps.map((x, i) => (i === at ? ({ ...x, [field]: id } as Step) : x));
    const def = deedById(steps[at]!.deed)!;
    const missing = def.needs?.find((f) => steps[at]![f] === undefined);
    settle(missing ? { steps, ask: { step: at, field: missing, text: missing === 'amount' ? 'How much?' : missing === 'who' ? 'Who?' : missing === 'other' ? 'And who else?' : 'Which one?', options: choicesFor(sim, steps[at]!, missing) } } : { steps });
  };
  const toUnits = (text: string) => { const n = Number(text.replace(/,/g, '')); return Number.isFinite(n) && n > 0 && n < 1e12 ? fromMajor(sim.state.player.money.currency, n, sim.state.day).units.toString() : undefined; };
  const riskOf = (step: Step) => deedById(step.deed)?.risk?.(sim, step, step.who ? sim.state.npcs[step.who] : undefined);
  const start = (d: DeedDef) => { setSaid([]); setDraft({ deed: d.id }); setAmount(''); };
  const field = (key: 'who' | 'other' | 'what', label: string) => {
    if (!draft) return null;
    const options = choicesFor(sim, draft, key);
    return (
      <label key={key}><span>{label}</span>
        <select data-nav value={draft[key] ?? ''} onChange={(e) => setDraft({ ...draft, [key]: e.target.value || undefined })}>
          <option value="">Choose</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
    );
  };
  const def = draft && deedById(draft.deed);
  const full = draft && def?.needs?.includes('amount') ? { ...draft, ...(toUnits(amount) ? { amount: toUnits(amount)! } : {}) } : draft;
  const missing = full && def?.needs?.find((f) => !full[f]);
  const why = full && !missing ? deedBlocker(sim, full) : undefined;
  return (
    <section className="do-it" aria-label="What do you do?">
      <div className="do-head">
        <h2>What do you do?</h2>
        <button data-nav type="button" className="link" onClick={() => { setMode(mode === 'words' ? 'lists' : 'words'); setPlan(undefined); setDraft(undefined); }}>{mode === 'words' ? 'Choose from a list instead' : 'Say it in your own words'}</button>
      </div>
      {mode === 'words' ? (
        <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <input ref={box} data-nav type="text" value={words} disabled={busy} maxLength={300} aria-label="Say what you do" placeholder={busy ? 'Answer the card first.' : 'Say sorry to Mum, then go to the pub'} onChange={(e) => { setWords(e.target.value); setPlan(undefined); }} onKeyDown={(e) => e.stopPropagation()} />
          <button data-nav type="submit" className="primary" disabled={busy || !words.trim()}>Do it</button>
        </form>
      ) : (
        <>
          <div className="family-subtabs" role="tablist" aria-label="Kinds of thing">
            {GROUPS.filter(([id]) => deedsIn(sim, id).length > 0).map(([id, label]) => <button key={id} data-nav type="button" role="tab" aria-selected={group === id} className={`seg${group === id ? ' active' : ''}`} onClick={() => { setGroup(id); setDraft(undefined); }}>{label}</button>)}
          </div>
          <div className="do-list">
            {deedsIn(sim, group).map((d) => <button key={d.id} data-nav type="button" disabled={busy} aria-pressed={draft?.deed === d.id} onClick={() => start(d)}><strong>{d.label}</strong><span>{d.does}</span></button>)}
          </div>
          {draft && def && full && (
            <div className="do-build">
              {def.needs?.includes('who') && field('who', 'Who')}
              {def.needs?.includes('other') && field('other', draft.deed === 'introduce' ? 'And who else' : 'About whom')}
              {def.needs?.includes('what') && field('what', 'Which')}
              {def.needs?.includes('amount') && <label><span>How much</span><span className="do-money">{sign}<input data-nav inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.stopPropagation()} aria-label="How much" /></span></label>}
              {def.manners && <label><span>How</span><select data-nav value={draft.manner ?? ''} onChange={(e) => { const { manner: _old, ...rest } = draft; setDraft(e.target.value ? { ...rest, manner: e.target.value as NonNullable<Step['manner']> } : rest); }}><option value="">However it comes out</option>{def.manners.map((m) => <option key={m} value={m}>{MANNER_WORD[m]}</option>)}</select></label>}
              <label><span>When</span><select data-nav value={draft.days ?? ''} onChange={(e) => { const { days: _old, ...rest } = draft; setDraft(e.target.value ? { ...rest, days: Number(e.target.value) } : rest); }}>{WHEN.map(([d, l]) => <option key={l} value={d ?? ''}>{l}</option>)}</select></label>
              <div className="do-go">
                {riskOf(full) && <p className="do-risk">{riskOf(full)}</p>}
                {why && !full.days && <p className="do-why">{why}</p>}
                <button data-nav type="button" className="primary" disabled={busy || Boolean(missing) || Boolean(why && !full.days)} onClick={() => perform([full])}>{sayStep(sim, full, menu)}{whenWord(full.days)}</button>
              </div>
            </div>
          )}
        </>
      )}
      {plan && (
        <div className="do-plan" role="group" aria-label="Your plan">
          <ol>{plan.steps.map((x, i) => <li key={i}><strong>{sayStep(sim, x, menu)}{whenWord(x.days)}</strong>{x.amount && ` (${sign}${toMajor({ currency: sim.state.player.money.currency, units: BigInt(x.amount) }, sim.state.day).toLocaleString('en-GB')})`}{x.manner && `, ${MANNER_WORD[x.manner].toLowerCase()}`}{riskOf(x) && <span className="do-risk">{riskOf(x)}</span>}</li>)}</ol>
          {plan.ask ? (
            <div className="do-ask"><p>{plan.ask.text}</p>
              {plan.ask.field === 'amount'
                ? <form onSubmit={(e) => { e.preventDefault(); const u = toUnits(amount); if (u) { setAmount(''); fill('amount', u); } }}><span className="do-money">{sign}<input data-nav autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.stopPropagation()} aria-label="How much" /></span><button data-nav type="submit">That much</button></form>
                : <div className="do-options">{plan.ask.options.slice(0, 14).map((o) => <button key={o.id} data-nav type="button" onClick={() => fill(plan.ask!.field, o.id)}>{o.label}</button>)}</div>}
            </div>
          ) : <button data-nav type="button" className="primary" onClick={() => perform(plan.steps)}>{plan.steps.length > 1 ? 'Do all of it' : 'Yes, do it'}</button>}
          <button data-nav type="button" className="link" onClick={() => { setPlan(undefined); box.current?.focus(); }}>Never mind</button>
        </div>
      )}
      {said.length > 0 && <div className="do-said" role="status">{said.map((x, i) => <p key={i} className={x.ok ? '' : 'no'}>{x.text}</p>)}</div>}
    </section>
  );
}
