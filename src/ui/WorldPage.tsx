/** The world: today's paper, or everything this world has written down. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { NewspaperPage } from './NewspaperPage';
import { WorldRecord } from './WorldRecord';

export function WorldPage({ game }: { game: Game }) {
  const [tab, setTab] = useState<'paper' | 'record'>('paper');
  return (
    <>
      <div className="family-subtabs" role="tablist" aria-label="The world">
        <button data-nav type="button" role="tab" aria-selected={tab === 'paper'} className={`seg${tab === 'paper' ? ' active' : ''}`} onClick={() => setTab('paper')}>The paper</button>
        <button data-nav type="button" role="tab" aria-selected={tab === 'record'} className={`seg${tab === 'record' ? ' active' : ''}`} onClick={() => setTab('record')}>What this world remembers</button>
      </div>
      {tab === 'paper' ? <NewspaperPage game={game} /> : <WorldRecord state={game.state} />}
    </>
  );
}
