import { useEffect, useRef, useState } from 'react';
import { RESOURCES, type Resource, type ResourceHand } from '@bf/shared';
import { play } from '../audio';
import { RES_NAME } from './format';
import { ResourceIcon } from './icons';

interface Float { id: number; r: Resource; n: number }
/** Resource cards with a floating "+n" whenever a count goes up. */
export function Hand({ hand, selectable, onSelect, small }: { hand: ResourceHand; selectable?: Partial<Record<Resource, number>>; onSelect?: (r: Resource) => void; small?: boolean }) {
  const prev = useRef<ResourceHand>(hand);
  const [floats, setFloats] = useState<Float[]>([]);
  useEffect(() => {
    const gained: Float[] = [];
    for (const r of RESOURCES) if (hand[r] > prev.current[r]) gained.push({ id: Math.random(), r, n: hand[r] - prev.current[r] });
    prev.current = hand;
    if (!gained.length) return;
    play('gain');
    setFloats((f) => [...f, ...gained]);
    const t = setTimeout(() => setFloats((f) => f.filter((x) => !gained.includes(x))), 1300);
    return () => clearTimeout(t);
  }, [hand]);
  return (
    <div className={`hand ${small ? 'small' : ''}`} role="list" aria-label="Your resources">
      {RESOURCES.map((r) => {
        const n = hand[r];
        const sel = selectable?.[r];
        return (
          <button key={r} role="listitem" className={`card res-${r} ${n === 0 ? 'empty' : ''}`} disabled={!onSelect} onClick={() => onSelect?.(r)} title={RES_NAME[r]} data-res={r}>
            <ResourceIcon r={r} size={small ? 22 : 30} />
            <span className="count">{n}</span>
            <span className="label">{RES_NAME[r]}</span>
            {sel ? <span className="sel">−{sel}</span> : null}
            {floats.filter((f) => f.r === r).map((f) => <span key={f.id} className="float-gain">+{f.n}</span>)}
          </button>
        );
      })}
    </div>
  );
}

export function Cost({ cost }: { cost: Partial<ResourceHand> }) {
  return <span className="cost">{RESOURCES.filter((r) => cost[r]).map((r) => <span key={r} className="cost-item"><ResourceIcon r={r} size={14} />{cost[r]! > 1 ? <b>{cost[r]}</b> : null}</span>)}</span>;
}

/** Pick N resources (steppers). Used by trade, discard, year of plenty. */
export function Stepper({ value, max, onChange, r }: { value: number; max?: number; onChange: (n: number) => void; r: Resource }) {
  return (
    <div className="stepper">
      <ResourceIcon r={r} size={22} />
      <button aria-label={`less ${r}`} onClick={() => onChange(Math.max(0, value - 1))} disabled={value <= 0}>−</button>
      <output>{value}</output>
      <button aria-label={`more ${r}`} onClick={() => onChange(value + 1)} disabled={max !== undefined && value >= max}>+</button>
    </div>
  );
}
