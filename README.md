# Black Forest

An online multiplayer strategy board game for **2–8 players** with a fog-of-war exploration map.
Collect wood, brick, sheep, wheat and ore; build roads, settlements and cities; trade with players, the bank and ports;
and sail sea lanes into hidden islands covered by clouds. First to the victory target wins.
Original code and artwork, inspired by classic resource-trading board games.

## Quick start

Requires Node 20+.

```bash
npm install
npm run dev:server     # terminal 1 – game server on :3001
npm run dev:client     # terminal 2 – web app on http://localhost:5173
```
Open http://localhost:5173, create a game, then share the room code or the invite link
(or open a second browser/device, join the code and press "I'm ready"). Use **Add bot** to fill seats.

## Production

```bash
cp .env.example .env
npm install && npm run build      # builds client (packages/client/dist) and server bundle
PORT=3001 npm start               # one process serves the API, websockets and the built web app
```
Or with Docker (not exercised in CI here – please smoke-test on your host):
```bash
docker build -t black-forest .
docker run -p 3001:3001 -v bf-data:/data -e PUBLIC_URL=https://your.domain black-forest
```
Behind a reverse proxy, forward WebSocket upgrades on `/socket.io`. Set `PUBLIC_URL` to the public address so invite links are correct.
For several server instances you need a shared store and sticky routing (implement `RoomStore`; see below).

### Environment variables (`.env.example`)
| Variable | Meaning |
|---|---|
| `PORT` | HTTP/WebSocket port (default 3001) |
| `CLIENT_ORIGIN` | allowed browser origins, comma separated (omit in dev) |
| `PUBLIC_URL` | base URL used for invite links |
| `RECONNECT_WINDOW_SEC` | grace period before a bot plays an offline player's seat (default 90) |
| `MIN_TURN_TIMER_SEC` | smallest turn timer a host may choose (default 15) |
| `BOT_DELAY_MS` | think time of bots (default 700) |
| `ROOM_TTL_MIN` | delete rooms nobody is connected to after this long |
| `DATA_DIR` | persist rooms as JSON files so games survive restarts (empty = memory only) |
| `STATIC_DIR` | directory of the built client (default `../client/dist`) |

## How to play
Roll two dice each turn; hexes showing that number pay out to adjacent settlements (1) and cities (2). Spend resources on:
road (wood+brick), settlement (wood+brick+sheep+wheat), city (2 wheat+3 ore), development card (sheep+wheat+ore).
Trade with other players, the bank (4:1) or ports (3:1 / 2:1). A 7 makes players with 8+ cards discard half and moves the robber.
Longest Road (5+) and Largest Army (3+ knights) are worth 2 points each. **Exploration:** glowing dashed sea lanes lead into the fog —
build both road segments of a lane and the island is revealed to everyone.

## Architecture
```
packages/shared   pure TypeScript rules engine, map generator, fog filtering, protocol types      (no I/O)
packages/server   Express + Socket.IO: rooms, lobby, timers, bots, reconnection, persistence
packages/client   React + Vite SVG client (lobby, board, trading, dev cards, log, sound)
```
* **Server-authoritative.** All state changes go through `applyAction(state, playerId, action, rand)` in the shared engine; the server supplies a CSPRNG (`crypto.randomInt`) for dice, card draws and steals. Clients only send intents.
* **Fog of war.** The full map exists only in server memory. `getView()` is the only thing sent to a client: revealed tiles plus opaque cloud regions (island tiles padded with decoy sea hexes) and visible sea lanes. Revealing an island is one event delivered to everyone; its terrain/numbers were fixed at game creation.
* **Client legality hints** (`viewLegal*`) are computed from the filtered view and are tested to match the engine exactly; the server still re-validates every action.
* **Map scaling:** 2–4 players: 19-tile main island + 2 fog islands · 5–6: 30 tiles + 3 · 7–8: 42 tiles (2 deserts) + 4. Bank supply (19/24/30 per resource) and development deck (25/34/43) scale too. Tune in `mapgen.ts` (`presetFor`) and `engine.ts` (`supplyFor`).
* **Sea lanes:** each hidden island is reached by a 2-edge lane across one strait hex; lane edges are the only roads allowed on open water.
* **Persistence:** `RoomStore` interface (`packages/server/src/store.ts`) – file store included; implement it with Redis/Postgres for multi-instance deployments.
* **Disconnects:** seat state is kept; after the reconnect window a bot plays; reconnecting with the saved token (localStorage) takes control back. A second tab takes over and the first is kicked.

### Socket protocol
All client→server messages are acknowledged with `{ ok: true, … } | { ok: false, error }`.
`room:create {name, settings?}` · `room:join {code, name}` · `room:rejoin {code, playerId, token}` · `room:ready` · `room:settings` · `room:addBot` · `room:remove` · `room:start` · `room:rematch` · `room:leave` · `game:action {id, action}` (unique `id` per action).
Server→client: `lobby`, `game` (`{view, connected, botControlled, deadline, serverTime, events, reset}`), `kicked`.

## Tests
```bash
npm test             # engine (34) + server over real sockets (7) + client UI/E2E (13)
npm run typecheck
```
Covered: setup order and distance rule, production (settlement 1 / city 2 / robber block / bank shortage), costs, discards and robber, trades (atomic, validated, single-use), bank/port rates, all development cards and their restrictions, Longest Road (including cuts) and Largest Army, victory target, hidden VP cards, fog (no leakage, reveal consistency, building on revealed land), full 2–8 player games played by bots, lobby/limits, reconnection, duplicate tabs, timers, persistence, and the React UI driven against the real server.

## Known limitations
* No special build phase for 5–8 players yet; 8-player balance (bank supply, map size, game length) is reasoned but needs human playtesting.
* No accounts — guest identity (id + secret token stored in the browser).
* The UI has been verified with automated tests and rendered board images, not yet on real phones/tablets or with real audio output.
* Docker image is provided but untested in this environment.
