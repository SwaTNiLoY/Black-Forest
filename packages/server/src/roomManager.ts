import { Room, RoomError, newRoomCode, type RoomDeps } from './room';
import type { RoomStore } from './store';

export class RoomManager {
  rooms = new Map<string, Room>();
  private sweeper: ReturnType<typeof setInterval> | null = null;
  constructor(private deps: Omit<RoomDeps, 'onChange'>, private store: RoomStore, private ttlMs: number, private maxRooms = 2000) {
    for (const snap of store.loadAll()) {
      const r = Room.restore(snap, this.fullDeps());
      this.rooms.set(r.code, r);
    }
  }
  private fullDeps(): RoomDeps { return { ...this.deps, onChange: (r) => this.store.save(r.snapshot()) }; }
  create(): Room {
    if (this.rooms.size >= this.maxRooms) throw new RoomError('Server is busy, try again later');
    let code = newRoomCode();
    while (this.rooms.has(code)) code = newRoomCode();
    const r = new Room(code, this.fullDeps());
    this.rooms.set(code, r);
    return r;
  }
  get(code: unknown): Room | undefined { return typeof code === 'string' ? this.rooms.get(code.trim().toUpperCase()) : undefined; }
  persist(r: Room) { this.store.save(r.snapshot()); }
  remove(code: string) { const r = this.rooms.get(code); if (r) { r.dispose(); this.rooms.delete(code); this.store.remove(code); } }
  publicRooms() {
    return [...this.rooms.values()].filter((r) => r.settings.isPublic && !r.game && r.members.length < r.settings.maxPlayers && r.humansConnected())
      .map((r) => ({ code: r.code, host: r.members.find((m) => m.id === r.hostId)?.name ?? '', players: r.members.length, maxPlayers: r.settings.maxPlayers, victoryPoints: r.settings.victoryPoints }));
  }
  /** Remove rooms nobody is connected to for longer than the TTL, and empty rooms. */
  sweep(now: number) {
    for (const [code, r] of this.rooms) {
      if (!r.members.some((m) => !m.isBot && (m.token || r.game === null)) || (!r.humansConnected() && now - r.lastActivity > this.ttlMs)) this.remove(code);
    }
  }
  startSweeper(everyMs = 60_000) { this.sweeper = setInterval(() => this.sweep(Date.now()), everyMs); this.sweeper.unref?.(); }
  closeAll() { if (this.sweeper) clearInterval(this.sweeper); for (const r of this.rooms.values()) r.dispose(); }
}
