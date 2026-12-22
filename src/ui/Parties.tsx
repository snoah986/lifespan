/** Public life → nights out: whose door you can get through, and your own party. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import { PARTY_DEFAULTS, PARTY_GUEST_LABELS, PARTY_OUTCOME_LABELS, PARTY_SECURITY_LABELS, PARTY_VIBE_LABELS, attendParty, hostParty, partyAccess, partyCost, partyRisk, partyTier, recentParties, type PartyConfig } from '../systems/lifestyle';
import { Action, Group } from './kit';
import { youPageAccess } from './lifeGates';

const WILD = { 1: 'Home by one', 2: 'Talked about', 3: 'Never spoken of' } as const;

function Pick<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: readonly [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="fl-row" role="group" aria-label={label}>
      {options.map(([id, name]) => <button key={id} data-nav type="button" aria-pressed={id === value} className={id === value ? 'fl-pick on' : 'fl-pick'} onClick={() => onPick(id)}>{name}</button>)}
    </div>
  );
}
const pairs = <K extends string>(r: Record<K, string>) => Object.entries(r) as [K, string][];

export function Parties({ game, onChange }: { game: Game; onChange: () => void }) {
  const [config, setConfig] = useState<PartyConfig>(PARTY_DEFAULTS);
  const [note, setNote] = useState<string>();
  if (youPageAccess(game.age).minor) return <p className="meta">Nights out are a grown-up part of life. Not yet.</p>;
  const sim = game.sim;
  const say = (text: string) => { setNote(text); onChange(); };
  const tier = partyTier(sim);
  const risk = partyRisk(sim, config);
  const past = recentParties(sim);
  return (
    <>
      <p>{partyAccess(sim)}</p>
      {note && <p className="shift-note">{note}</p>}
      {tier >= 1 && <Action label="Go to somebody else’s party" hint="A new outfit, a present and a car home: about four weeks’ pay." onClick={() => say(attendParty(sim))} />}
      {tier >= 3 && (
        <Group title="Host your own" collapsible open>
          <Pick label="Guests" value={config.guestTier} options={pairs(PARTY_GUEST_LABELS)} onPick={(guestTier) => setConfig({ ...config, guestTier })} />
          <Pick label="Kind" value={config.vibe} options={pairs(PARTY_VIBE_LABELS)} onPick={(vibe) => setConfig({ ...config, vibe })} />
          <Pick label="Door" value={config.security} options={pairs(PARTY_SECURITY_LABELS)} onPick={(security) => setConfig({ ...config, security })} />
          <Pick label="How late" value={config.wildness} options={[[1, WILD[1]], [2, WILD[2]], [3, WILD[3]]]} onPick={(wildness) => setConfig({ ...config, wildness })} />
          <Action label={`Send the invitations, ${formatMoney(partyCost(sim, config), { date: game.state.day })}`} hint={risk >= 0.35 ? 'Something will get out. It is only a question of what.' : risk >= 0.18 ? 'Somebody may talk.' : 'It should stay in the room.'} onClick={() => say(hostParty(sim, config))} />
        </Group>
      )}
      {past.length > 0 && (
        <Group title="Lately" collapsible>
          <ul className="desk-list">{past.map((p, i) => <li key={`${p.day}-${i}`}><strong>{p.headline}</strong><span className="meta"> · {p.guests} people. {PARTY_OUTCOME_LABELS[p.outcome]}.</span></li>)}</ul>
        </Group>
      )}
    </>
  );
}
