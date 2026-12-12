// Small in-memory TTL cache with request coalescing: concurrent callers for the same key share one
// upstream call. Per serverless instance; that is enough to keep the shared CoinGecko budget low.
type Entry = { value: unknown; expires: number }
const store = new Map<string, Entry>()
const inflight = new Map<string, Promise<unknown>>()
const MAX_ENTRIES = 5000

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const hit = store.get(key)
  if (hit && hit.expires > now) return hit.value as T
  const running = inflight.get(key)
  if (running) return running as Promise<T>
  const p = (async () => {
    try {
      const value = await load()
      if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value as string)
      store.set(key, { value, expires: Date.now() + ttlMs })
      return value
    } finally {
      inflight.delete(key)
    }
  })()
  inflight.set(key, p)
  return p
}

export function clearCache() {
  store.clear()
  inflight.clear()
}
