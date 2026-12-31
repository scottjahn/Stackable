import type { Storage } from '../src/game/saves';

/** A browser's storage, for tests. */
export function memory(start: Record<string, string> = {}): Storage & { all: Map<string, string> } {
  const all = new Map(Object.entries(start));
  return { all, getItem: (key) => all.get(key) ?? null, setItem: (key, value) => void all.set(key, value), removeItem: (key) => void all.delete(key) };
}
