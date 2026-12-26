/**
 * Top-level screens: the start page → settings, or a new life as a descent from space → play → Chronicle.
 * The simulation runs here in the renderer; React only reads state and calls Game methods.
 */
import { useMemo, useState } from 'react';
import { rollBabies } from '../engine/creation';
import { Game } from '../engine/game';
import { gameContent } from './content';
import { saveIdFor, saves } from './platform';
import { AppSettings, StartPage } from './frame/StartPage';
import { Descent } from './frame/Descent';
import { Play } from './Play';
import { ChronicleView } from './ChronicleView';
import { rollNextLives } from '../engine/newLife';
import { continueAsHeir } from '../engine/heir';

type Screen = { name: 'title' } | { name: 'settings' } | { name: 'create' } | { name: 'play'; game: Game } | { name: 'chronicle'; game: Game };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'title' });
  const { content, error } = useMemo(() => {
    try {
      return { content: gameContent(), error: undefined };
    } catch (e) {
      return { content: undefined, error: e instanceof Error ? e.message : String(e) };
    }
  }, []);

  if (error || !content) {
    return (
      <main className="fatal">
        <h1>Content failed to load</h1>
        <pre>{error}</pre>
      </main>
    );
  }

  switch (screen.name) {
    case 'title':
      return (
        <StartPage
          onStart={() => setScreen({ name: 'create' })}
          onSettings={() => setScreen({ name: 'settings' })}
          onContinue={async (id) => {
            const game = Game.load(await saves.read(id), content);
            setScreen(game.state.ended ? { name: 'chronicle', game } : { name: 'play', game });
          }}
        />
      );
    case 'settings':
      return (
        <AppSettings
          onBack={() => setScreen({ name: 'title' })}
          onLoad={async (id) => {
            const game = Game.load(await saves.read(id), content);
            setScreen(game.state.ended ? { name: 'chronicle', game } : { name: 'play', game });
          }}
        />
      );
    case 'create':
      return (
        <Descent
          onBack={() => setScreen({ name: 'title' })}
          roll={(seed, year, sex, cls, city, background) => rollBabies(seed, { year, sex, socialClass: cls, city, background }, content)}
          onPick={(baby) => {
            const game = Game.start(baby.state, content);
            void saves.write(saveIdFor(baby.seed), game.save());
            setScreen({ name: 'play', game });
          }}
        />
      );
    case 'play':
      return <Play game={screen.game} onDeath={() => setScreen({ name: 'chronicle', game: screen.game })} onQuit={() => setScreen({ name: 'title' })} />;
    case 'chronicle':
      return <ChronicleView game={screen.game} onDone={() => setScreen({ name: 'title' })} onContinueAsHeir={(id) => {
        const next = Game.start(continueAsHeir(screen.game.state, id), content);
        void saves.write(saveIdFor(next.state.seed), next.save());
        setScreen({ name: 'play', game: next });
      }} nextLife={{
        roll: (options) => rollNextLives(screen.game.state, options, content, crypto.randomUUID()),
        onPick: (baby) => {
          const next = Game.start(baby.state, content);
          void saves.write(saveIdFor(baby.seed), next.save());
          setScreen({ name: 'play', game: next });
        },
      }} />;
  }
}
