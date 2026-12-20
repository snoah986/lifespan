/**
 * Spy tab (B-WS-04, docs/WORLD_SYSTEMS.md §5): the briefing desk, the mission board with its lawful and unlawful
 * methods, the asset list as real people, and the debriefs of closed missions. Every rule and change lives in
 * systems/spy.ts; this screen only calls it.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import {
  recruitAsset,
  requestSpyBriefing,
  runSpyMission,
  type SpyMethod,
} from '../systems/spy';
import {
  assetViews,
  burnedAssets,
  debriefs,
  methodOptions,
  openMissions,
  spyStatus,
  type AssetView,
  type MissionView,
} from './spyModel';
import { Action, ButtonRow, Facts, Group, LockNote, Meter, PanelHead, Pill, Pills } from './kit';

function MissionCard({
  game,
  mission,
  assets,
  onAct,
}: {
  game: Game;
  mission: MissionView;
  assets: AssetView[];
  onAct: (fn: () => { outcome?: { ok: boolean; text: string } }) => void;
}) {
  const [assetId, setAssetId] = useState(assets[0]?.id ?? '');
  const chosen = assets.some((asset) => asset.id === assetId) ? assetId : (assets[0]?.id ?? '');
  const options = methodOptions(game.state, mission);
  return (
    <section className="law-offer spy-mission">
      <h4>{mission.title}</h4>
      <Facts
        rows={[
          ['Target', mission.target],
          ['Source', mission.source],
          ['Difficulty', mission.difficulty],
          ['Reward', mission.reward],
        ]}
      />
      <p className="meta">{mission.brief}</p>
      <label className="field">
        <span className="field-label">Asset for this mission</span>
        <select data-nav value={chosen} onChange={(event) => setAssetId(event.target.value)} disabled={!assets.length}>
          {assets.length === 0 && <option value="">No assets yet</option>}
          {assets.map((asset) => (
            <option key={asset.id} value={asset.id}>
              {asset.name} — {asset.role}
            </option>
          ))}
        </select>
      </label>
      <ButtonRow>
        {options.map((option) => (
          <Action
            key={option.id}
            label={option.label}
            hint={option.hint}
            reason={option.reason}
            primary={option.id === 'lawful'}
            onClick={() => onAct(() => runSpyMission(game.sim, mission.id, option.id as SpyMethod, chosen))}
          />
        ))}
      </ButtonRow>
    </section>
  );
}

export function SpyPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const [note, setNote] = useState<string>();
  const [role, setRole] = useState('local contact');
  /** Action-flow results carry their plain text on the outcome. */
  const actFlow = (fn: () => { outcome?: { ok: boolean; text: string } }) => {
    const result = fn();
    setNote(result.outcome?.text ?? '');
    onChange();
  };
  const status = spyStatus(s);
  const missions = openMissions(s);
  const assets = assetViews(s);
  const closed = debriefs(s);
  const burned = burnedAssets(s);

  return (
    <div className="spy-screen">
      <PanelHead kicker="Intelligence" title="The station desk">
        <Pills>
          <Pill label="Intel" value={String(status.intel)} tone={status.intel > 0 ? 'good' : 'neutral'} />
          <Pill label="Assets" value={String(status.assets)} tone={status.assets > 0 ? 'good' : 'neutral'} />
          <Pill label="Open taskings" value={String(status.open)} tone={status.open > 0 ? 'accent' : 'neutral'} />
          <Pill label="World tension" value={status.tension} tone={status.tension === 'High' ? 'bad' : status.tension === 'Rising' ? 'warn' : 'good'} />
        </Pills>
      </PanelHead>
      {note && <p className="meta">{note}</p>}

      <Group title="Briefing desk" meta={missions.length ? `${missions.length} on the board` : 'The board is clear'} collapsible open>
        <p className="meta">Taskings come from active wars, the year you live in and the countries causing the most tension.</p>
        <Action
          label="Request a briefing"
          hint="Ask the desk for the taskings on the board today."
          primary
          onClick={() => actFlow(() => requestSpyBriefing(game.sim))}
        />
      </Group>

      <Group title="Mission board" meta={missions.length ? `${missions.length} open` : 'Nothing open'} tone={missions.length ? 'active' : undefined} collapsible open>
        {missions.length === 0 && (
          <p className="meta">No taskings on the board. Request a briefing above. The desk writes new taskings when the board is empty.</p>
        )}
        {missions.map((mission) => (
          <MissionCard key={mission.id} game={game} mission={mission} assets={assets} onAct={actFlow} />
        ))}
      </Group>

      <Group title="Assets" meta={assets.length ? `${assets.length} active${burned ? ` · ${burned} burned` : ''}` : burned ? `${burned} burned` : 'None recruited'} collapsible open>
        <p className="meta">An asset is a real person in the world. Exposure burns them; loyalty keeps them useful.</p>
        {assets.length === 0 && <LockNote title="No assets yet">Recruit someone first. An operation needs a person on the ground: a contact, a clerk, a driver.</LockNote>}
        {assets.map((asset) => (
          <section key={asset.id} className="law-offer spy-asset">
            <h4>
              {asset.name} — {asset.role}
            </h4>
            <div className="mil-meters">
              <Meter label="Loyalty" value={asset.loyalty} tone={asset.loyalty >= 50 ? 'good' : 'bad'} word={asset.loyaltyWord} />
              <Meter label="Exposure" value={asset.exposure} tone={asset.exposure >= 60 ? 'bad' : asset.exposure >= 30 ? 'accent' : 'good'} word={asset.exposureWord} />
            </div>
          </section>
        ))}
        <label className="field">
          <span className="field-label">Role of the new asset</span>
          <input data-nav value={role} maxLength={60} onChange={(event) => setRole(event.target.value)} placeholder="local contact" />
        </label>
        <Action
          label="Recruit an asset"
          hint="Finds a real person in the world and opens a file on them."
          primary
          onClick={() => actFlow(() => recruitAsset(game.sim, role.trim() || 'local contact'))}
        />
      </Group>

      {closed.length > 0 && (
        <Group title="Debriefs" meta={`${closed.length} closed`} collapsible>
          <ul className="law-cases">
            {closed.map((item) => (
              <li key={item.id}>
                <strong>{item.title}</strong>
                <span className="meta">
                  {item.target} · {item.status}
                </span>
                {item.blown && <span className="meta">The operation was exposed. An incident and diplomatic fallout follow.</span>}
              </li>
            ))}
          </ul>
        </Group>
      )}
    </div>
  );
}
