import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import type { RoomSnapshot } from './room';

/** Persistence hook. Swap for Redis/Postgres by implementing this interface. */
export interface RoomStore {
  save(snap: RoomSnapshot): void;
  remove(code: string): void;
  loadAll(): RoomSnapshot[];
}

export class MemoryStore implements RoomStore {
  save() {} remove() {} loadAll() { return []; }
}

/** One JSON file per room; writes are debounced and atomic (tmp + rename). */
export class FileStore implements RoomStore {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private latest = new Map<string, RoomSnapshot>();
  constructor(private dir: string, private debounceMs = 500) { mkdirSync(dir, { recursive: true }); }
  private path(code: string) { return join(this.dir, `${code.replace(/[^A-Z0-9]/gi, '')}.json`); }
  save(snap: RoomSnapshot) {
    this.latest.set(snap.code, snap);
    if (this.timers.has(snap.code)) return;
    this.timers.set(snap.code, setTimeout(() => this.flush(snap.code), this.debounceMs));
  }
  private flush(code: string) {
    this.timers.delete(code);
    const snap = this.latest.get(code); if (!snap) return;
    const tmp = this.path(code) + '.tmp';
    writeFileSync(tmp, JSON.stringify(snap)); renameSync(tmp, this.path(code));
  }
  flushAll() { for (const c of [...this.timers.keys()]) { clearTimeout(this.timers.get(c)!); this.flush(c); } }
  remove(code: string) {
    clearTimeout(this.timers.get(code)); this.timers.delete(code); this.latest.delete(code);
    try { rmSync(this.path(code)); } catch { /* already gone */ }
  }
  loadAll(): RoomSnapshot[] {
    const out: RoomSnapshot[] = [];
    for (const f of readdirSync(this.dir)) {
      if (!f.endsWith('.json')) continue;
      try { out.push(JSON.parse(readFileSync(join(this.dir, f), 'utf8'))); } catch { /* skip corrupt */ }
    }
    return out;
  }
}
