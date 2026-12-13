import { resolve } from 'node:path';
import { createGameServer } from './server';

const env = process.env;
const origin = env.CLIENT_ORIGIN ? env.CLIENT_ORIGIN.split(',').map((s) => s.trim()) : true;
const server = createGameServer({
  clientOrigin: origin,
  publicUrl: env.PUBLIC_URL,
  botDelayMs: env.BOT_DELAY_MS ? Number(env.BOT_DELAY_MS) : undefined,
  reconnectWindowMs: env.RECONNECT_WINDOW_SEC ? Number(env.RECONNECT_WINDOW_SEC) * 1000 : undefined,
  minTurnTimerSec: env.MIN_TURN_TIMER_SEC ? Number(env.MIN_TURN_TIMER_SEC) : undefined,
  roomTtlMs: env.ROOM_TTL_MIN ? Number(env.ROOM_TTL_MIN) * 60_000 : undefined,
  dataDir: env.DATA_DIR || undefined,
  staticDir: env.STATIC_DIR ? resolve(env.STATIC_DIR) : resolve(process.cwd(), '../client/dist'),
});
const port = Number(env.PORT ?? 3001);
server.listen(port).then((p) => console.log(`Black Forest server listening on :${p}`));
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => server.close().then(() => process.exit(0)));
