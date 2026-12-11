import { useEffect, useState } from 'react';

const PIPS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};
function Die({ v, rolling }: { v: number; rolling: boolean }) {
  return (
    <svg className={`die ${rolling ? 'rolling' : ''}`} viewBox="-26 -26 52 52" width="52" height="52" role="img" aria-label={`die ${v}`}>
      <rect x="-23" y="-23" width="46" height="46" rx="9" fill="#fbf7ea" stroke="#8c7a4d" strokeWidth="2" />
      {PIPS[v]!.map(([x, y], i) => <circle key={i} cx={x * 11} cy={y * 11} r="4.2" fill={v === 1 ? '#c4201a' : '#2b2418'} />)}
    </svg>
  );
}
export function Dice({ dice }: { dice: [number, number] | null }) {
  const [shown, setShown] = useState<[number, number]>(dice ?? [1, 1]);
  const [rolling, setRolling] = useState(false);
  const key = dice ? dice.join('-') : '';
  useEffect(() => {
    if (!dice) return;
    setRolling(true);
    let n = 0;
    const iv = setInterval(() => { setShown([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]); if (++n > 7) { clearInterval(iv); setShown(dice); setRolling(false); } }, 70);
    return () => clearInterval(iv);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="dice" aria-live="polite">
      <Die v={shown[0]} rolling={rolling} /><Die v={shown[1]} rolling={rolling} />
      <span className="dice-sum">{dice ? dice[0] + dice[1] : '–'}</span>
    </div>
  );
}
