import type { Resource } from '@bf/shared';

/** Original resource icons, 24x24. */
export function ResourceIcon({ r, size = 20 }: { r: Resource; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', 'aria-label': r, role: 'img' as const };
  switch (r) {
    case 'wood': return (<svg {...p}><rect x="10.5" y="16" width="3" height="6" rx="1" fill="#7a4a24" /><path d="M12 2l6 8h-3l4 6H5l4-6H6z" fill="#2f8f4e" stroke="#1b5c31" strokeWidth="1" strokeLinejoin="round" /></svg>);
    case 'brick': return (<svg {...p}><rect x="2" y="5" width="20" height="14" rx="2" fill="#c4562f" stroke="#8a361a" strokeWidth="1.2" /><path d="M2 12h20M8 5v7M16 12v7M12 5v0" stroke="#e9a07f" strokeWidth="1.2" /></svg>);
    case 'sheep': return (<svg {...p}><g fill="#f4f1ea" stroke="#9aa0a6" strokeWidth="1"><circle cx="8" cy="10" r="4" /><circle cx="13" cy="8.5" r="4" /><circle cx="16" cy="12" r="3.6" /><circle cx="10" cy="13" r="4" /></g><ellipse cx="19" cy="12" rx="3" ry="3.4" fill="#3a3a40" /><path d="M8 17v4M14 17v4" stroke="#3a3a40" strokeWidth="1.6" strokeLinecap="round" /></svg>);
    case 'wheat': return (<svg {...p}><path d="M12 22V8" stroke="#a9781d" strokeWidth="1.6" strokeLinecap="round" /><g fill="#f0c43f" stroke="#b78a1c" strokeWidth=".8"><ellipse cx="12" cy="5" rx="2" ry="3.2" /><ellipse cx="8.6" cy="9" rx="2" ry="3.2" transform="rotate(-25 8.6 9)" /><ellipse cx="15.4" cy="9" rx="2" ry="3.2" transform="rotate(25 15.4 9)" /><ellipse cx="8.8" cy="14" rx="2" ry="3.2" transform="rotate(-25 8.8 14)" /><ellipse cx="15.2" cy="14" rx="2" ry="3.2" transform="rotate(25 15.2 14)" /></g></svg>);
    case 'ore': return (<svg {...p}><path d="M3 18l5-11 4 5 3-7 6 13z" fill="#8791a0" stroke="#4d5664" strokeWidth="1.2" strokeLinejoin="round" /><path d="M8 7l-2.2 4.8L8 11l2 1zM15 5l-1.6 4.4 1.6-.5 1.4 1.1z" fill="#dfe6ee" /></svg>);
  }
}

export const DevIcon = ({ type, size = 22 }: { type: string; size?: number }) => {
  const g: Record<string, string> = { knight: '⚔️', roadBuilding: '🛤️', yearOfPlenty: '🎁', monopoly: '👑', victoryPoint: '⭐' };
  return <span style={{ fontSize: size, lineHeight: 1 }} aria-hidden>{g[type] ?? '🂠'}</span>;
};
