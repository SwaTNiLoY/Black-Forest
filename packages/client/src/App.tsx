import { useEffect, useState } from 'react';
import { store, useStore } from './store';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
import { GameScreen } from './game/GameScreen';

/** Shown while the saved seat is being re-joined; offers a manual retry if it takes too long. */
function Rejoining({ online }: { online: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 6000); return () => clearTimeout(t); }, []);
  return (
    <main className="home"><section className="panel home-card" data-rejoin>
      <h2>Rejoining your game…</h2>
      <p className="muted">{online ? 'Getting your seat back.' : 'Waiting for the connection.'}</p>
      {slow && <div className="row"><button className="btn primary" onClick={() => void store.returnToGame()}>Try again</button><button className="btn" onClick={() => store.forgetGame()}>Forget this game</button></div>}
    </section></main>
  );
}

export function App() {
  useEffect(() => { store.connect(); }, []);
  const { status, session, lobby, game, kicked, toasts } = useStore((s) => s);
  let screen;
  if (kicked) screen = (
    <main className="home"><section className="panel home-card" data-kicked>
      <h2>Playing somewhere else</h2><p>{kicked} Your seat is safe — a bot is not playing for you here unless you leave.</p>
      <div className="row"><button className="btn primary" onClick={() => void store.returnToGame()}>Take my seat back here</button><button className="btn" onClick={() => store.dismissKick()}>Not now</button></div>
    </section></main>
  );
  else if (!session || session.away) screen = <Home />;
  else if (!lobby) screen = <Rejoining online={status === 'online'} />;
  else if (lobby.inGame && game) screen = <GameScreen env={game} hostId={lobby.hostId} />;
  else screen = <Lobby lobby={lobby} />;
  return (
    <>
      {status === 'offline' && <div className="conn-banner" role="status">Connection lost — reconnecting… your seat is kept</div>}
      {screen}
      <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
    </>
  );
}
