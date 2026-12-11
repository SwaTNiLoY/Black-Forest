import { useState } from 'react';
import type { LobbyView, RoomSettings } from '@bf/shared';
import { store } from '../store';
import { COLOR_HEX } from '../ui/format';

const TIMERS: Array<[string, number | null]> = [['Off', null], ['30 s', 30], ['60 s', 60], ['90 s', 90], ['2 min', 120], ['3 min', 180]];

export function Lobby({ lobby }: { lobby: LobbyView }) {
  const me = lobby.members.find((m) => m.id === lobby.you);
  const host = lobby.you === lobby.hostId;
  const link = `${location.origin}/?room=${lobby.code}`;
  const [copied, setCopied] = useState('');
  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 1500); } catch { store.toast('Copy failed — select and copy manually', 'info'); } };
  const set = (p: Partial<RoomSettings>) => store.setSettings(p);
  const s = lobby.settings;
  return (
    <main className="lobby">
      <header className="lobby-head">
        <div>
          <h1>Game lobby</h1>
          <div className="code-row">
            <span className="room-code" aria-label="Room code">{lobby.code}</span>
            <button className="btn small" onClick={() => copy('code', lobby.code)}>{copied === 'code' ? 'Copied!' : 'Copy code'}</button>
            <button className="btn small" onClick={() => copy('link', link)}>{copied === 'link' ? 'Copied!' : 'Copy invite link'}</button>
          </div>
        </div>
        <button className="btn ghost" onClick={() => store.leave()}>Leave</button>
      </header>

      <div className="lobby-grid">
        <section className="panel">
          <h2>Players <span className="muted">{lobby.members.length}/{s.maxPlayers}</span></h2>
          <ul className="members">
            {lobby.members.map((m) => (
              <li key={m.id} className={m.connected ? '' : 'offline'}>
                <span className="swatch" style={{ background: COLOR_HEX[m.color] }} title={m.color} />
                <span className="mname">{m.name}{m.id === lobby.you ? ' (you)' : ''}</span>
                {m.isHost && <span className="tag">Host</span>}
                {m.isBot && <span className="tag">Bot</span>}
                {!m.connected && !m.isBot && <span className="tag warn">Offline</span>}
                <span className={`ready ${m.ready ? 'yes' : ''}`}>{m.ready ? 'Ready' : 'Not ready'}</span>
                {host && !m.isHost && <button className="btn small ghost" aria-label={`Remove ${m.name}`} onClick={() => store.removePlayer(m.id)}>✕</button>}
              </li>
            ))}
            {Array.from({ length: Math.max(0, s.maxPlayers - lobby.members.length) }, (_, i) => <li key={`e${i}`} className="empty-seat">Waiting for player…</li>)}
          </ul>
          <div className="row wrap">
            {!host && <button className={`btn ${me?.ready ? '' : 'primary'}`} onClick={() => store.ready(!me?.ready)}>{me?.ready ? 'Not ready' : "I'm ready"}</button>}
            {host && <button className="btn" disabled={lobby.members.length >= s.maxPlayers} onClick={() => store.addBot()}>Add bot</button>}
          </div>
        </section>

        <section className="panel">
          <h2>Game settings</h2>
          <div className="settings">
            <label>Players (max)<select disabled={!host} value={s.maxPlayers} onChange={(e) => set({ maxPlayers: +e.target.value })}>{[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}</select></label>
            <label>Victory points<select disabled={!host} value={s.victoryPoints} onChange={(e) => set({ victoryPoints: +e.target.value })}>{Array.from({ length: 9 }, (_, i) => 10 + i).map((n) => <option key={n}>{n}</option>)}</select></label>
            <label>Turn timer<select disabled={!host} value={s.turnTimerSec ?? ''} onChange={(e) => set({ turnTimerSec: e.target.value === '' ? null : +e.target.value })}>{TIMERS.map(([l, v]) => <option key={l} value={v ?? ''}>{l}</option>)}</select></label>
            <label>Map<select disabled={!host} value={s.mapMode} onChange={(e) => set({ mapMode: e.target.value as RoomSettings['mapMode'] })}><option value="random">Black Forest — random</option><option value="predefined">Black Forest — classic</option></select></label>
            <label className="check"><input type="checkbox" disabled={!host} checked={s.shuffleOrder} onChange={(e) => set({ shuffleOrder: e.target.checked })} />Randomize turn order</label>
            <label className="check"><input type="checkbox" disabled={!host} checked={s.isPublic} onChange={(e) => set({ isPublic: e.target.checked })} />Public room (listed on the home page)</label>
          </div>
          {!host && <p className="muted">Only the host can change settings.</p>}
          {host && (
            <div className="start-box">
              <button className="btn primary big" disabled={!lobby.canStart} onClick={() => store.start()}>Start game</button>
              {lobby.startBlockedReason && <p className="muted">{lobby.startBlockedReason}</p>}
            </div>
          )}
          {!host && lobby.startBlockedReason === null && <p className="muted">Waiting for the host to start…</p>}
        </section>
      </div>
    </main>
  );
}
