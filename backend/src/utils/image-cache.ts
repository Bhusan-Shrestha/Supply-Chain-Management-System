// Product images live in storage a continent away from the live API, and an uploaded object never
// changes (every upload gets a new name), so recently used ones are kept in memory.
// shortcut: per instance and lost on restart, which is enough for one small server.
const LIMIT = 32 * 1024 * 1024;
const cache = new Map<string, Buffer>();
let size = 0;

export async function cachedImage(name: string, load: () => Promise<Buffer>): Promise<Buffer> {
  const hit = cache.get(name);
  if (hit) {
    cache.delete(name); // Re-inserting marks it as the most recently used.
    cache.set(name, hit);
    return hit;
  }
  const body = await load();
  if (!cache.has(name) && body.length <= LIMIT) {
    cache.set(name, body);
    size += body.length;
    for (const [key, old] of cache) {
      if (size <= LIMIT) break;
      cache.delete(key);
      size -= old.length;
    }
  }
  return body;
}
