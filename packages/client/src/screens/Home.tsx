import { useEffect, useState } from 'react';
import { store, useStore } from '../store';

interface PublicRoom { code: string; host: string; players: number; maxPlayers: number; victoryPoints: number }

export function Home() {
  const status = useStore((s) => s.status);
  const [name, setName] = useState(() => localStorage.getItem('bf.name') ?? '');
  const urlRoom = new URLSearchParams(location.search).get('room') ?? '';
  const [code, setCode] = useState(urlRoom.toUpperCase());
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [busy, setBusy] = useState(false);
  const session = useStore((s) => s.session);
  useEffect(() => {
    let live = true;
    const load = () => fetch('/api/public-rooms').then((r) => r.json()).then((d) => live && setRooms(d)).catch(() => {});
    load(); const t = setInterval(load, 5000);
    return () => { live = false; clearInterval(t); };
  }, []);
  const ok = name.trim().length > 0 && status === 'online' && !busy;
  const run = async (fn: () => Promise<boolean>) => {
    localStorage.setItem('bf.name', name.trim()); setBusy(true);
    const good = await fn(); setBusy(false);
    if (good && urlRoom) history.replaceState(null, '', location.pathname);
  };
  return (
    <main className="home">
      <div className="hero">
        <svg viewBox="0 0 64 64" width="72" height="72" aria-hidden><path d="M32 4l16 24h-9l12 18H13l12-18h-9z" fill="#2f8f4e" stroke="#0f3a22" strokeWidth="2" strokeLinejoin="round" /><rect x="29" y="46" width="6" height="12" fill="#6b4423" /></svg>
        <h1>Black Forest</h1>
        <p>Settle the woods, trade with rivals and chart the islands hidden in the fog.</p>
      </div>
      {session?.away && (
        <section className="panel home-card resume" data-resume>
          <h2>Your game is still running</h2>
          <p className="muted">Room <b>{session.code}</b> — a bot is playing your seat. Come back any time.</p>
          <div className="row"><button className="btn primary big" disabled={status !== 'online'} onClick={() => void store.returnToGame()}>Return to game</button><button className="btn ghost" onClick={() => store.forgetGame()}>Forget it</button></div>
        </section>
      )}
      <section className="panel home-card">
        <label className="field"><span>Your name</span>
          <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="Enter a name" autoFocus />
        </label>
        <button className="btn primary big" disabled={!ok} onClick={() => run(() => store.createRoom(name.trim()))}>Create game</button>
        <div className="or"><span>or join a friend</span></div>
        <div className="row">
          <input className="code-input" value={code} maxLength={6} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ROOM CODE" aria-label="Room code" />
          <button className="btn" disabled={!ok || code.trim().length < 4} onClick={() => run(() => store.joinRoom(code, name.trim()))}>Join</button>
        </div>
        {status !== 'online' && <p className="muted">Connecting to the server…</p>}
      </section>
      {rooms.length > 0 && (
        <section className="panel public-rooms">
          <h2>Open games</h2>
          {rooms.map((r) => (
            <div className="room-row" key={r.code}>
              <div><b>{r.host}</b>’s game <span className="muted">· {r.victoryPoints} VP</span></div>
              <span className="muted">{r.players}/{r.maxPlayers}</span>
              <button className="btn small" disabled={!ok} onClick={() => run(() => store.joinRoom(r.code, name.trim()))}>Join</button>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
