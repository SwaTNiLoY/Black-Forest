import { RESOURCES, type Resource, type ResourceHand } from '@bf/shared';
import { RES_NAME } from './format';
import { CardFace, ResourceIcon } from './icons';

interface Float { id: number; r: Resource; n: number }
/** Resource cards with a floating "+n" whenever a count goes up. */
export function Hand({ hand, selectable, onSelect, small }: { hand: ResourceHand; selectable?: Partial<Record<Resource, number>>; onSelect?: (r: Resource) => void; small?: boolean }) {
  return (
    <div className={`hand ${small ? 'small' : ''}`} role="list" aria-label="Your resources">
      {RESOURCES.map((r) => {
        const sel = selectable?.[r] ?? 0, n = hand[r];
        return (
          <button key={r} role="listitem" className={`tp-card ${n === 0 ? 'empty' : ''}`} disabled={!onSelect || n - sel <= 0} onClick={() => onSelect?.(r)} title={RES_NAME[r]} data-res={r}>
            <CardFace res={r} n={n - sel} className="tc" />
            {sel > 0 ? <span className="sel">−{sel}</span> : null}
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
