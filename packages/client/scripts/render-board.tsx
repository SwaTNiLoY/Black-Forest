import { writeFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { Resvg } from '@resvg/resvg-js';
import { applyAction, chooseBotAction, createGame, getView, mulberry32, viewLegalSettlements, type GameState } from '@bf/shared';
import { Board } from '../src/board/Board';
import { COLOR_HEX } from '../src/ui/format';

const [n = '4', seed = '5', reveal = '0', out = '/tmp/board.png'] = process.argv.slice(2);
let s: GameState = createGame({ id: 'r', players: Array.from({ length: +n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), mapSeed: +seed, shufflePlayers: false });
const rnd = mulberry32(3);
for (let i = 0; i < 400 && s.step !== 'roll' && process.argv[6] !== 'start'; i++) { const a = chooseBotAction(s, s.current, rnd)!; const r = applyAction(s, s.current, a); if (!r.ok) throw new Error(r.error); s = r.state; }
if (reveal === '1') { s = { ...s, revealed: s.map.islands.filter((i) => i.hidden).slice(0, 7).map((i) => i.id) }; }
if (reveal === 'all') { s = { ...s, revealed: s.map.islands.filter((i) => i.hidden).map((i) => i.id) }; }
const view = getView(s, 'p0');
const colors = Object.fromEntries(view.players.map((p) => [p.id, COLOR_HEX[p.color]]));
const css = `.hl-pulse{fill:rgba(255,236,150,.95);stroke:#fff;stroke-width:2.5}`;
let svg = renderToStaticMarkup(<Board view={view} colors={colors} hl={{ vertices: process.argv[6] === 'start' ? viewLegalSettlements(view) : [], edges: [] }} />);
svg = svg.replace(/^<div[^>]*>/, '').replace(/<svg /, `<svg xmlns="http://www.w3.org/2000/svg" width="1100" `).replace('>', `><style>${css}</style>`);
svg = svg.slice(0, svg.lastIndexOf('</svg>') + 6);
writeFileSync('/tmp/board.svg', svg);
const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1100 } }).render().asPng();
writeFileSync(out, png);
console.log('ok', png.length, 'bytes');
