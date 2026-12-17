# Black Forest

An online multiplayer strategy board game for **2–8 players** on the **Black Forest** map: a ring of forest around a lake with a desert island and six 2:1 wood ports, surrounded by fog.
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
| `BOT_DELAY_MS` | pause before a bot acts (default 1400 ms; dice, robber and discoveries get a longer pause so you can follow) |
| `ROOM_TTL_MIN` | delete rooms nobody is connected to after this long |
| `DATA_DIR` | persist rooms as JSON files so games survive restarts (empty = memory only) |
| `STATIC_DIR` | directory of the built client (default `../client/dist`) |

## How to play
Roll two dice each turn; hexes showing that number pay out to adjacent settlements (1) and cities (2). Spend resources on:
road (wood+brick), settlement (wood+brick+sheep+wheat), city (2 wheat+3 ore), development card (sheep+wheat+ore).
Trade with other players, the bank (4:1) or ports (3:1 / 2:1). A 7 makes players with 8+ cards discard half and moves the robber.
Longest Road (5+) and Largest Army (3+ knights) are worth 2 points each. **Exploration:** every cloud hides one hex (land or sea, fixed when the game is created). Build a road or settlement next to a cloud and it lifts, revealing the hex for everyone.
build both road segments of a lane and the island is revealed to everyone.

## Architecture
```
packages/shared   pure TypeScript rules engine, map generator, fog filtering, protocol types      (no I/O)
packages/server   Express + Socket.IO: rooms, lobby, timers, bots, reconnection, persistence
packages/client   React + Vite SVG client (lobby, board, trading, dev cards, log, sound)
```
* **Server-authoritative.** All state changes go through `applyAction(state, playerId, action, rand)` in the shared engine; the server supplies a CSPRNG (`crypto.randomInt`) for dice, card draws and steals. Clients only send intents.
* **Fog of war.** The full map exists only in server memory. `getView()` is the only thing sent to a client: revealed tiles plus one opaque cloud per hidden hex (land and sea clouds are identical). Revealing a hex is one event delivered to everyone; its terrain/number were fixed at game creation and never change.
* **Client legality hints** (`viewLegal*`) are computed from the filtered view and are tested to match the engine exactly; the server still re-validates every action.
* **The map:** at the start only the 24 forest hexes, the desert island and the lake with its six 2:1 wood ports are visible (`FOREST_VISIBLE` in `packages/shared/src/mapgen.ts`). Everything else is under a cloud: 30 clouds for 2–4 players and 60 for 5–6. **Map sizes by table:** 2–4 players the original board (24 trees, 30 clouds); 5–6 players a compact board (the full 3-layer hexagon of 30 trees, 24 clouds); 7–8 players a big board with **a third layer of trees** (54 visible forest hexes instead of 24, with clouds beginning beyond them, 66 in total), so 16 opening settlements have room; the original ring keeps its exact numbers. The map seed decides what each cloud hides: about 8% empty sea hexes (outer edge only), the rest land split evenly between brick, sheep, wheat and ore (no extra wood, the forest has plenty), with number tokens never putting two red numbers side by side. The bank grows with the table (`supplyFor` in `engine.ts`; the lobby shows the size for the current number of players): 2–4 players 19 of each resource and the standard 25 development cards (14 Knight, 5 Victory Point, 2 Road Building, 2 Year of Plenty, 2 Monopoly); 5–6 players 24 and 34; 7–8 players 30 and 43.
* **Fog rules:** during the opening placement no road may lead into a cloud (exploring starts with the real game), so at the start of play every tile except the trees and the desert island is still covered.  no settlement may touch a cloud, in setup or later. A road along the edge beside a cloud lifts it (and any other cloud that road touches); then the corners next to it open up. The desert island is not buildable. As a last-resort safety valve, a player who has no legal corner left during the *opening placement* may settle at the cloud's edge (settling there lifts the cloud), so setup can never get stuck. With the third layer this essentially cannot happen.
* **Persistence:** `RoomStore` interface (`packages/server/src/store.ts`) – file store included; implement it with Redis/Postgres for multi-instance deployments.
* **Disconnects:** seat state is kept; after the reconnect window a bot plays; reconnecting with the saved token (localStorage) takes control back. A second tab takes over and the first is kicked.

### Socket protocol
All client→server messages are acknowledged with `{ ok: true, … } | { ok: false, error }`.
`room:create {name, settings?}` · `room:join {code, name}` · `room:rejoin {code, playerId, token}` · `room:ready` · `room:settings` · `room:addBot` · `room:remove` · `room:start` · `room:rematch` · `room:leave` · `game:action {id, action}` (unique `id` per action).
Server→client: `lobby`, `game` (`{view, connected, botControlled, deadline, serverTime, events, reset}`), `kicked`.

## Tests
```bash
npm test             # engine (54) + server over real sockets (13) + client UI/E2E (49)
npm run typecheck
```
Covered: setup order and distance rule, production (settlement 1 / city 2 / robber block / bank shortage), costs, discards and robber, trades (atomic, validated, single-use), bank/port rates, all development cards and their restrictions, Longest Road (including cuts) and Largest Army, victory target, hidden VP cards, fog (no leakage, reveal consistency, building on revealed land), full 2–8 player games played by bots, lobby/limits, reconnection, duplicate tabs, timers, persistence, and the React UI driven against the real server.

## Ports
The lake has six wood 2:1 ports (the original). Bigger tables get extra generic 3:1 ports beside some of them so more players can reach a port: 3 extra for 5–6 players (9 in total) and 6 extra for 7–8 players (12).

## Building
**Fast build** (on by default, switch in Settings): everything you can afford glows on the board — road spots, settlement spots, and your settlements that can be upgraded to cities. Click a glowing spot and it is built at once, with no confirm button; a ghost piece previews it while you hover. With it off you pick a build button, choose a spot and press Confirm. The robber moves at once too when there is nobody (or only one player) to steal from.

## Leaving and coming back
Pressing *Leave* (Settings → Leave game…) asks inside the game and keeps your seat: a bot plays while you are away, and the home screen shows **Return to game**. A dropped connection also keeps the seat (a bot takes over after the reconnect window), and a "signed in elsewhere" notice never deletes it.

## Trading
Open the trade window from the bottom bar. Click cards in the top row to ask for them (the `?` card means "any card — you choose"), click your own cards to offer them. The two rows show what you get and what you give; your hand shrinks as cards move. Then press the **players** button to offer to everyone, or the **bank** button to trade with the bank. Bank trades take any number of cards at once: every resource you give is worth (cards ÷ its rate) cards from the bank, so at a 2:1 port 4 wood buys 2 cards of your choice (any mix), 6 wood buys 3, and a mix such as 2 wood + 4 brick buys 2. The window explains what your selection is worth and what is missing; **✕** closes the window. Opponents can accept, decline or counter-offer; you see every answer and choose who to trade with. Offers are validated by the server and execute atomically, exactly once.

## House rules (chosen by the host in the lobby)
Hide the bank's cards · hide opponents' hand sizes · balanced dice (a shuffled bag of all 36 rolls) · discovery bonus (a card of the resource you uncover) · allow/forbid trading between players (the bank is always open) · discard limit on a 7 (7–15). Hidden information is hidden on the server: clients receive placeholders, never the real counts.

Played development cards leave the game; they are never returned to the bank (the tests check that deck + hands + played always equals the deck size).

## Interface
The in-game screen follows the familiar online-Catan layout (card art supplied by the project owner): ocean-blue stage with the board, log and chat top right, bank stacks, one card per player (avatar with victory points, resource cards, development cards, knights, longest road), your hand and the build/trade/end-turn buttons along the bottom, a turn pill with timer, large dice and a settings/rules/fullscreen/info column top left. All artwork is original vector art drawn for this project. The robber has its own panels (choose a hex, then choose whom to steal from). Sound is soft synthesized tones played one at a time with a volume slider; taking the Longest Road or Largest Army plays its own tune and shows a banner to everyone. Animations: the robber glides and hops, new pieces pop in and roads draw themselves, rolled numbers pulse, resource cards fly from producing hexes to their owner, clouds lift.

## Known limitations
* No special build phase for 5–8 players yet; 8-player balance (bank supply, map size, game length) is reasoned but needs human playtesting.
* No accounts — guest identity (id + secret token stored in the browser).
* The UI has been verified with automated tests and rendered board images, not yet in a real browser, on phones/tablets or with real audio output (no browser was available in the build environment).
* What lies in the fog is my own balanced mix (the original's hidden contents are unknown to me). Revealing a hex gives no bonus card unless the *discovery bonus* house rule is on.
* Docker image is provided but untested in this environment.
