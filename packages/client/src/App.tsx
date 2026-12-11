import { useEffect } from 'react';
import { store, useStore } from './store';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
import { GameScreen } from './game/GameScreen';

export function App() {
  useEffect(() => { store.connect(); }, []);
  const { status, session, lobby, game, kicked, toasts } = useStore((s) => s);
  let screen;
  if (kicked) screen = (<main className="home"><section className="panel home-card"><h2>Disconnected</h2><p>{kicked}</p><button className="btn primary" onClick={() => store.dismissKick()}>OK</button></section></main>);
  else if (!session) screen = <Home />;
  else if (!lobby) screen = <main className="home"><section className="panel home-card"><p>Rejoining your game…</p></section></main>;
  else if (lobby.inGame && game) screen = <GameScreen env={game} hostId={lobby.hostId} />;
  else screen = <Lobby lobby={lobby} />;
  return (
    <>
      {status === 'offline' && <div className="conn-banner" role="status">Connection lost — reconnecting…</div>}
      {screen}
      <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
    </>
  );
}
