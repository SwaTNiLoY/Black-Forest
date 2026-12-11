import { writeFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { Resvg } from '@resvg/resvg-js';
import { applyAction, chooseBotAction, createGame, edgeEnds, getView, mulberry32, type GameState } from '@bf/shared';
import { Board } from '../src/board/Board';
import { COLOR_HEX } from '../src/ui/format';

const [n = '4', seed = '5', reveal = '0', out = '/tmp/board.png'] = process.argv.slice(2);
let s: GameState = createGame({ id: 'r', players: Array.from({ length: +n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), mapSeed: +seed, shufflePlayers: false });
const rnd = mulberry32(3);
for (let i = 0; i < 400 && s.step !== 'roll'; i++) { const a = chooseBotAction(s, s.current, rnd)!; const r = applyAction(s, s.current, a); if (!r.ok) throw new Error(r.error); s = r.state; }
if (reveal === '1') { // build a sea lane to reveal the first island
  s = structuredClone({ ...s, map: s.map }) as GameState; const isl = s.map.islands.find((i) => i.hidden)!;
  const [e1, e2] = isl.bridgeEdges.map(edgeEnds) as [[string, string], [string, string]];
  const mid = e1.find((v) => e2.includes(v))!; const start = e1.find((v) => v !== mid)!;
  s.players[0]!.settlements.push(start); s.players[0]!.roads.push(...isl.bridgeEdges); s.revealed.push(isl.id);
}
const view = getView(s, 'p0');
const colors = Object.fromEntries(view.players.map((p) => [p.id, COLOR_HEX[p.color]]));
const css = `.lane{stroke:#bfe9ff;stroke-width:3;stroke-dasharray:3 7;stroke-linecap:round;opacity:.45}.lane-hidden{stroke-width:5;stroke-dasharray:9 7;opacity:1}`;
let svg = renderToStaticMarkup(<Board view={view} colors={colors} hl={{ vertices: [view.players[0]!.settlements[0]!], edges: [] }} />);
svg = svg.replace(/^<div[^>]*>/, '').replace(/<svg /, `<svg xmlns="http://www.w3.org/2000/svg" width="1100" `).replace('>', `><style>${css}</style>`);
svg = svg.slice(0, svg.lastIndexOf('</svg>') + 6);
writeFileSync('/tmp/board.svg', svg);
const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1100 } }).render().asPng();
writeFileSync(out, png);
console.log('ok', png.length, 'bytes');
