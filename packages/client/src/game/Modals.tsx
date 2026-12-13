import { useState, type ReactNode } from 'react';
import { RESOURCES, handTotal, type GameEnvelope, type Resource, type ResourceHand } from '@bf/shared';
import { store } from '../store';
import { Cost, Hand } from '../ui/Hand';
import { COLOR_HEX, RES_NAME } from '../ui/format';
import { CardFace, ResourceIcon } from '../ui/icons';

export function Modal({ title, onClose, children, wide }: { title: string; onClose?: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`modal ${wide ? 'wide' : ''}`}>
        <header><h2>{title}</h2>{onClose && <button className="btn ghost small" onClick={onClose} aria-label="Close">✕</button>}</header>
        {children}
      </div>
    </div>
  );
}

const empty = (): ResourceHand => ({ wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 });
/** drop zero entries so payloads stay small and readable */
export const nzHand = (h: ResourceHand): Partial<ResourceHand> => Object.fromEntries(RESOURCES.filter((r) => h[r] > 0).map((r) => [r, h[r]]));

export function DiscardModal({ env }: { env: GameEnvelope }) {
  const need = env.view.discard[env.view.you]!;
  const have = env.view.yourResources;
  const [pick, setPick] = useState<ResourceHand>(empty());
  const n = handTotal(pick);
  const add = (r: Resource) => { if (pick[r] < have[r] && n < need) setPick({ ...pick, [r]: pick[r] + 1 }); };
  return (
    <Modal title="The robber strikes!">
      <p>You hold more than 7 cards. Discard <b>{need}</b> ({n}/{need} chosen). Tap a card to add it to the discard pile.</p>
      <Hand hand={have} selectable={pick} onSelect={add} />
      <div className="row"><button className="btn" onClick={() => setPick(empty())}>Reset</button>
        <button className="btn primary" disabled={n !== need} onClick={() => store.act({ type: 'discard', resources: nzHand(pick) })}>Discard {need}</button></div>
    </Modal>
  );
}

export function ResourcePick({ title, onPick, onClose, bank }: { title: string; onPick: (r: Resource) => void; onClose: () => void; bank?: ResourceHand }) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="res-pick">{RESOURCES.map((r) => (
        <button key={r} className="tp-card" onClick={() => onPick(r)} disabled={bank !== undefined && bank[r] <= 0} title={RES_NAME[r]}><CardFace res={r} className="tc" /></button>))}
      </div>
    </Modal>
  );
}

export function PlentyModal({ env, onClose }: { env: GameEnvelope; onClose: () => void }) {
  const [picked, setPicked] = useState<Resource[]>([]);
  const bank = env.view.bankCounts;
  const left = (r: Resource) => bank[r] - picked.filter((x) => x === r).length;
  return (
    <Modal title="Year of Plenty" onClose={onClose}>
      <p>Choose two resources from the bank ({picked.length}/2).</p>
      <div className="res-pick">{RESOURCES.map((r) => <button key={r} className="tp-card" disabled={picked.length >= 2 || left(r) <= 0} onClick={() => setPicked([...picked, r])} title={RES_NAME[r]}><CardFace res={r} className="tc" /></button>)}</div>
      <div className="row">{picked.map((r, i) => <span key={i} className="chip"><ResourceIcon r={r} size={16} />{RES_NAME[r]}</span>)}</div>
      <div className="row"><button className="btn" onClick={() => setPicked([])}>Reset</button>
        <button className="btn primary" disabled={picked.length !== 2} onClick={async () => { if (await store.act({ type: 'playYearOfPlenty', resources: [picked[0]!, picked[1]!] })) onClose(); }}>Take resources</button></div>
    </Modal>
  );
}

export function VictoryModal({ env, isHost }: { env: GameEnvelope; isHost: boolean }) {
  const v = env.view;
  const rows = [...v.players].sort((a, b) => (b.finalPoints ?? 0) - (a.finalPoints ?? 0));
  const winner = v.players.find((p) => p.id === v.winner);
  return (
    <div className="modal-bg victory" role="dialog" aria-label="Game over">
      <div className="confetti" aria-hidden>{Array.from({ length: 40 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 10) * 0.25}s`, background: Object.values(COLOR_HEX)[i % 8] }} />)}</div>
      <div className="modal wide">
        <h2 className="win-title">🏆 {winner?.name} wins!</h2>
        <p className="muted">{v.winner === v.you ? 'Congratulations — the Black Forest is yours.' : 'A hard-fought game.'}</p>
        <table className="scores"><thead><tr><th>Player</th><th>Points</th><th>Settlements</th><th>Cities</th><th>Knights</th><th>Longest road</th><th>Largest army</th><th>VP cards</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.id} className={p.id === v.winner ? 'winner' : ''}>
              <td><span className="swatch" style={{ background: COLOR_HEX[p.color] }} />{p.name}</td><td><b>{p.finalPoints}</b></td>
              <td>{p.settlements.length}</td><td>{p.cities.length}</td><td>{p.playedKnights}</td><td>{p.hasLongestRoad ? '✔ +2' : '–'}</td><td>{p.hasLargestArmy ? '✔ +2' : '–'}</td><td>{p.revealedVictoryCards ?? 0}</td>
            </tr>))}</tbody></table>
        <div className="row">
          {isHost ? <button className="btn primary big" onClick={() => store.rematch()}>Play again</button> : <span className="muted">Waiting for the host to start another game…</span>}
          <button className="btn" onClick={() => store.leave()}>Leave</button>
        </div>
      </div>
    </div>
  );
}
export { Cost };
