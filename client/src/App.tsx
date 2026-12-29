import { Logo } from './components/Logo.tsx';
import { WakingHint } from './components/WakingHint.tsx';
import { useGame } from './net/useGame.ts';
import { Final } from './screens/Final.tsx';
import { Game } from './screens/Game.tsx';
import { Home } from './screens/Home.tsx';
import { Lobby } from './screens/Lobby.tsx';

export function App() {
  const { state, online, restoring, toasts, send, notify } = useGame();

  let screen;
  if (!state) {
    screen = restoring ? (
      <main className="center-screen">
        <Logo size="xl" />
        <p className="muted pulse">Volviendo a tu sala…</p>
        {!online && <WakingHint />}
      </main>
    ) : (
      <Home send={send} online={online} />
    );
  } else if (state.phase === 'lobby') {
    screen = <Lobby state={state} send={send} notify={notify} />;
  } else if (state.phase === 'finished') {
    screen = <Final state={state} send={send} />;
  } else {
    screen = <Game state={state} send={send} />;
  }

  return (
    <>
      {state && !online && <div className="offline-banner">Sin conexión · reconectando…</div>}
      {state?.settings.testMode && <div className="test-banner">🧪 Sala en modo test</div>}
      {screen}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>{t.text}</div>
        ))}
      </div>
    </>
  );
}
