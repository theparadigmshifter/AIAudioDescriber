/**
 * Take audio kept on this device (playback speed, owner, Dec 6, 2026).
 *
 * A take never changes once it is made, so its audio is fetched once from its
 * own address and kept: a line heard before, or one fetched ahead, plays at
 * once. Kept in memory for this page (a small number of takes), and in the
 * browser's own cache, which the server allows for the signed-in person.
 *
 * Fetching ahead is gentle on phones: fewer lines, one at a time, and none
 * when the phone asks to save data or is on a slow connection.
 */

type Connection = { saveData?: boolean; effectiveType?: string };

export function takeAudioUrl(fileId: number | string, takeId: number): string {
  return `/api/script/${fileId}/takes/${takeId}/audio`;
}

/** True when fetching ahead should be skipped: Data Saver, or a 2G connection. */
export function savingData(conn: Connection | undefined = (globalThis.navigator as { connection?: Connection } | undefined)?.connection): boolean {
  if (!conn) return false;
  return !!conn.saveData || conn.effectiveType === "2g" || conn.effectiveType === "slow-2g";
}

function narrowScreen(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 767px)").matches;
}

/** How many lines to fetch ahead of the one playing: 2 on a phone, 4 on a larger screen, 0 when saving data. */
export function aheadCount(): number {
  if (savingData()) return 0;
  return narrowScreen() ? 2 : 4;
}

/** A small memory cache, oldest out first. Takes of about 5 s are about 240 KB each as WAV. */
export class TakeCache {
  private items = new Map<number, Promise<Blob>>();
  constructor(private limit: number, private load: (url: string, low: boolean) => Promise<Blob> = fetchBlob) {}

  has(takeId: number): boolean {
    return this.items.has(takeId);
  }

  get size(): number {
    return this.items.size;
  }

  /** The take's audio, from memory if it was fetched before. A failed fetch is forgotten, so the next Play tries again. */
  get(fileId: number | string, takeId: number, low = false): Promise<Blob> {
    const kept = this.items.get(takeId);
    if (kept) {
      // Most recently used goes to the back of the line.
      this.items.delete(takeId);
      this.items.set(takeId, kept);
      return kept;
    }
    const p = this.load(takeAudioUrl(fileId, takeId), low);
    this.items.set(takeId, p);
    p.catch(() => { if (this.items.get(takeId) === p) this.items.delete(takeId); });
    while (this.items.size > this.limit) {
      const oldest = this.items.keys().next().value as number;
      this.items.delete(oldest);
    }
    return p;
  }

  /** Fetches the given takes one after another, at low priority. Stops early when asked. */
  async prefetch(fileId: number | string, takeIds: number[], shouldStop: () => boolean = () => false): Promise<void> {
    for (const id of takeIds) {
      if (shouldStop()) return;
      if (this.has(id)) continue;
      await this.get(fileId, id, true).catch(() => undefined);
    }
  }

  /** Keeps audio that just arrived another way (a take made by Listen). */
  put(takeId: number, blob: Blob): void {
    this.items.delete(takeId);
    this.items.set(takeId, Promise.resolve(blob));
    while (this.items.size > this.limit) this.items.delete(this.items.keys().next().value as number);
  }

  clear(): void {
    this.items.clear();
  }
}

async function fetchBlob(url: string, low: boolean): Promise<Blob> {
  const init: RequestInit & { priority?: "low" | "high" | "auto" } = { credentials: "include", priority: low ? "low" : "high" };
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`Could not load the voice-over (${res.status})`);
  return res.blob();
}

/** The lines after `fromId` (in script order) that have a take to fetch, up to `count`. */
export function takesAhead<T extends { id: number | string; type?: string; playTakeId?: number | null }>(segments: T[], fromId: number | string | null, count: number): number[] {
  if (count <= 0) return [];
  const start = fromId === null ? 0 : segments.findIndex((s) => s.id === fromId) + 1;
  const out: number[] = [];
  for (let i = Math.max(0, start); i < segments.length && out.length < count; i++) {
    const id = segments[i].playTakeId;
    if (segments[i].type !== "dialog" && typeof id === "number") out.push(id);
  }
  return out;
}

/** One cache for the editor page: a phone keeps fewer takes in memory. */
export const takeCache = new TakeCache(narrowScreen() ? 12 : 40);
